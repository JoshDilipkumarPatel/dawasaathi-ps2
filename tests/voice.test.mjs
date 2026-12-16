import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import { createEspeak } from '@spelling-creator/spellophone/node'
import { phonemeIds, speakHindi } from '../src/voice.ts'

test('the bundled Hindi neural model synthesizes clear audio with clean IPA pauses', async () => {
  const engine = await createEspeak({
    data: 'public/voice',
    wasm: 'public/voice/espeak-ng.wasm',
    languages: ['hi'],
  })
  try {
    const audio = engine.synthesize('सुबह आठ बजे। एक गोली।', { voice: 'hi', rate: 145 })
    assert.equal(engine.voice.name, 'Hindi')
    assert.ok(audio.duration > 1)
    assert.ok(audio.samples.some((n) => Math.abs(n) > 1000))
    if (existsSync('public/voice/hi.onnx')) {
      const config = JSON.parse(readFileSync('public/voice/hi.onnx.json', 'utf8'))
      const ids = phonemeIds('Janumet 50/500, 1 गोली , खाने के बाद।', config, (s) =>
        engine.phonemes(s, { voice: 'hi', ipa: true }),
      )
      assert.equal(ids[0], 1)
      assert.equal(ids.at(-1), 2)
      const comma = config.phoneme_id_map[','][0]
      assert.ok(ids.includes(comma))
      // Language switch tags like (en)/(hi) must be stripped before phoneme lookup.
      const fake = phonemeIds('test', config, () => '(en)tɛst(hi)')
      assert.ok(!fake.includes(config.phoneme_id_map['('][0]))
      env.wasm.numThreads = 1
      const session = await InferenceSession.create(readFileSync('public/voice/hi.onnx'), {
        executionProviders: ['wasm'],
        logSeverityLevel: 3,
      })
      const input = new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
      const lengths = new Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1])
      const scales = new Tensor(
        'float32',
        Float32Array.from([config.inference.noise_scale, config.inference.length_scale, config.inference.noise_w]),
        [3],
      )
      const out = await session.run({ input, input_lengths: lengths, scales })
      const samples = out[session.outputNames[0]].data
      assert.ok(samples.length > config.audio.sample_rate)
      assert.ok(samples.some((n) => Math.abs(n) > 0.1))
      input.dispose()
      lengths.dispose()
      scales.dispose()
      out[session.outputNames[0]].dispose()
    }
    if (existsSync('public/voice/hi-female.onnx')) {
      const fConfig = JSON.parse(readFileSync('public/voice/hi-female.onnx.json', 'utf8'))
      const fIds = phonemeIds('सुबह 8 बजे। एक गोली।', fConfig, (s) =>
        engine.phonemes(s, { voice: 'hi', ipa: true }),
      )
      env.wasm.numThreads = 1
      const fSession = await InferenceSession.create(readFileSync('public/voice/hi-female.onnx'), {
        executionProviders: ['wasm'],
        logSeverityLevel: 3,
      })
      const fIn = new Tensor('int64', BigInt64Array.from(fIds, BigInt), [1, fIds.length])
      const fLen = new Tensor('int64', BigInt64Array.from([BigInt(fIds.length)]), [1])
      const fScales = new Tensor(
        'float32',
        Float32Array.from([fConfig.inference.noise_scale, fConfig.inference.length_scale, fConfig.inference.noise_w]),
        [3],
      )
      const fOut = await fSession.run({ input: fIn, input_lengths: fLen, scales: fScales })
      assert.ok(fOut[fSession.outputNames[0]].data.some((n) => Math.abs(n) > 0.1))
      fIn.dispose()
      fLen.dispose()
      fScales.dispose()
      fOut[fSession.outputNames[0]].dispose()
    }
  } finally {
    engine.dispose()
  }
})

test('speech uses the installed Hindi voice and cancellation is silent', () => {
  const localHindi = { lang: 'hi-IN', localService: true }
  const spoken = []
  let ended = 0
  globalThis.window = {
    speechSynthesis: {
      getVoices: () => [{ lang: 'hi-IN', localService: false }, localHindi],
      speak: (u) => spoken.push(u),
      cancel: () => spoken.at(-1).onerror(),
    },
  }
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text
    }
  }
  try {
    const stop = speakHindi('सुबह आठ बजे। एक गोली।', () => ended++, assert.fail)
    assert.equal(spoken[0].voice, localHindi)
    assert.equal(spoken[0].text, 'सुबह आठ बजे।')
    spoken[0].onend()
    assert.equal(spoken[1].text, 'एक गोली।')
    stop()
    assert.equal(ended, 0)
  } finally {
    delete globalThis.window
    delete globalThis.SpeechSynthesisUtterance
  }
})
