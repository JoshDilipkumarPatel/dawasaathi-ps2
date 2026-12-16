import { cachedEngine } from './engine.ts'

export type PiperConfig = {
  audio: { sample_rate: number }
  inference: { noise_scale: number; length_scale: number; noise_w: number }
  phoneme_id_map: Record<string, number[]>
}

export function phonemeIds(
  text: string,
  config: PiperConfig,
  phonemize: (sentence: string) => string,
) {
  const clean = text.replace(/।/g, '.').replace(/\s+([,.;!?])/g, '$1').trim()
  const clauses = phonemize(clean)
    .replace(/\([a-z-]+\)/gi, '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!clauses.length) return []
  const ipa = clauses.join(', ') + (/[?!.]$/.test(clean) ? clean.slice(-1) : '.')
  const ids = [1, 0]
  for (const ch of ipa.normalize('NFD')) {
    const mapped = config.phoneme_id_map[ch]
    if (mapped) for (const id of mapped) ids.push(id, 0)
  }
  ids.push(2)
  return ids
}

const loadVoice = cachedEngine(async () => {
  const { createEspeak, toFloat32 } = await import('@spelling-creator/spellophone/browser')
  const voice = await createEspeak({
    dataUrl: '/voice/',
    wasmUrl: '/voice/espeak-ng.wasm',
    languages: ['hi'],
  })
  return { voice, toFloat32 }
})

type VoiceGender = 'male' | 'female'

function createNeuralLoader(prefix: string) {
  return cachedEngine(async () => {
    const configRes = await fetch(prefix + '.onnx.json')
    if (!configRes.ok) throw new Error('Neural voice config unavailable')
    const config: PiperConfig = await configRes.json()
    const [{ env, InferenceSession, Tensor }, { default: wasm }] = await Promise.all([
      import('onnxruntime-web/wasm'),
      import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
    ])
    env.wasm.numThreads = 1
    env.wasm.wasmPaths = { wasm: new URL(wasm, location.href).href }
    const model = await InferenceSession.create(prefix + '.onnx', {
      executionProviders: ['wasm'],
      logSeverityLevel: 3,
    })
    return { model, config, Tensor }
  })
}

const loadNeural = {
  male: createNeuralLoader('/voice/hi'),
  female: createNeuralLoader('/voice/hi-female'),
}

const femaleVoiceName = /(?:kalpana|lekha|swara|heera|female|woman)/i
const maleVoiceName = /(?:hemant|madhur|ravi|male|man)/i

function pickLocalHindiVoice(voices: SpeechSynthesisVoice[], gender: VoiceGender) {
  const local = voices.filter((v) => v.localService && /^hi(?:-|_|$)/i.test(v.lang))
  if (!local.length) return undefined
  const match = local.find((v) =>
    gender === 'female' ? femaleVoiceName.test(v.name || '') : maleVoiceName.test(v.name || ''),
  )
  if (match) return match
  const opposite = gender === 'female' ? maleVoiceName : femaleVoiceName
  return local.find((v) => !opposite.test(v.name || ''))
}

/** Only installed voices and the locally served Hindi engine see the schedule.
 * Stop silently cancels playback, including a pending first-use download.
 */
export function speakHindi(
  text: string,
  onEnd: () => void,
  onError: () => void,
  gender: VoiceGender = 'male',
): () => void {
  let done = false
  let context: AudioContext | undefined
  let activeSource: AudioBufferSourceNode | undefined
  let active: SpeechSynthesisUtterance | undefined
  const speech = window.speechSynthesis
  const hindi = pickLocalHindiVoice(speech?.getVoices() ?? [], gender)
  const sentences = text
    .trim()
    .split(/(?<=[।!?])\s+/)
    .filter(Boolean)
  let index = 0

  function finish(callback?: () => void) {
    if (done) return
    done = true
    if (active) speech.cancel()
    try {
      activeSource?.stop()
    } catch {
      // Ignore already-stopped nodes during cleanup.
    }
    if (context) void context.close()
    callback?.()
  }

  function playSamples(audio: AudioContext, samples: Float32Array, sampleRate: number) {
    return new Promise<void>((resolve) => {
      if (done) return resolve()
      const buffer = audio.createBuffer(1, samples.length, sampleRate)
      buffer.copyToChannel(new Float32Array(samples), 0)
      const source = (activeSource = audio.createBufferSource())
      source.buffer = buffer
      source.connect(audio.destination)
      source.onended = () => {
        if (activeSource === source) activeSource = undefined
        resolve()
      }
      source.start()
    })
  }

  async function useBundledVoice() {
    try {
      // Start in the button gesture, before asynchronously loading WebAssembly.
      const audio = (context = new AudioContext())
      await audio.resume()
      if (done) return
      const [{ voice, toFloat32 }, neural] = await Promise.all([
        loadVoice(),
        loadNeural[gender]().catch(() => null),
      ])
      if (done) return
      if (neural) {
        const { model, config, Tensor } = neural
        const synth = async (sentence: string) => {
          const ids = phonemeIds(sentence, config, (s) => voice.phonemes(s, { voice: 'hi', ipa: true }))
          if (!ids.length) return null
          const input = new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
          const lengths = new Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1])
          const scales = new Tensor(
            'float32',
            Float32Array.from([
              config.inference.noise_scale,
              config.inference.length_scale,
              config.inference.noise_w,
            ]),
            [3],
          )
          let out: Record<string, { data: unknown; dispose(): void }> | undefined
          try {
            out = await model.run({ input, input_lengths: lengths, scales })
            const audioTensor = out[model.outputNames[0]]
            return new Float32Array(audioTensor.data as Float32Array)
          } finally {
            input.dispose()
            lengths.dispose()
            scales.dispose()
            if (out) for (const t of Object.values(out)) t.dispose()
          }
        }
        let next = synth(sentences[index])
        let played = false
        for (let i = index; i < sentences.length && !done; i++) {
          const samples = await next
          if (done) return
          next = i + 1 < sentences.length ? synth(sentences[i + 1]) : Promise.resolve(null)
          if (!samples?.length) continue
          played = true
          await playSamples(audio, samples, config.audio.sample_rate)
        }
        if (!done && played) return finish(onEnd)
        if (done) return
      }
      const { samples, sampleRate } = voice.synthesize(sentences.slice(index).join(' '), {
        voice: 'hi',
        rate: 145,
        endPause: true,
      })
      if (!samples.length) throw new Error('Empty audio')
      await playSamples(audio, toFloat32(samples), sampleRate)
      finish(onEnd)
    } catch {
      finish(onError)
    }
  }

  // Short utterances keep native playback reliable for longer schedules.
  function next() {
    if (done) return
    if (index >= sentences.length) return finish(onEnd)
    if (!hindi) return void useBundledVoice()
    const utterance = (active = new SpeechSynthesisUtterance(sentences[index]))
    utterance.lang = 'hi-IN'
    utterance.voice = hindi
    utterance.rate = 0.88
    utterance.onend = () => {
      if (active !== utterance) return
      active = undefined
      index++
      next()
    }
    utterance.onerror = () => {
      if (done || active !== utterance) return
      active = undefined
      void useBundledVoice()
    }
    speech.speak(utterance)
  }

  next()
  return () => finish()
}
