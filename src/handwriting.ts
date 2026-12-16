import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { cachedEngine } from './engine.ts'

// This module is loaded on the first explicit retry. Reuse the model, never
// the selected pixels or transcription, for later lines in the same session.
const loadReader = cachedEngine(async () => {
  env.wasm.numThreads = 1
  env.wasm.wasmPaths = { wasm: new URL(wasm, location.href).href }
  const response = await fetch('/handwriting/alphabet.json')
  if (!response.ok) throw new Error('Line reader dictionary unavailable')
  const dictionary: string = await response.json()
  if (typeof dictionary !== 'string' || [...dictionary].length !== 436)
    throw new Error('Invalid line reader dictionary')
  const model = await InferenceSession.create('/handwriting/english.onnx', {
    executionProviders: ['wasm'],
    logSeverityLevel: 3,
  })
  return { model, alphabet: ['', ...dictionary, ' '] }
})

// One English line at a time. Keep the source crop intact for comparison.
// PaddleOCR input and dictionary details are in public/handwriting/inference.yml.
async function linePixels(crop: string) {
  const img = new Image()
  img.src = crop
  await img.decode()
  const canvas = document.createElement('canvas')
  const w = (canvas.width = img.naturalWidth)
  const h = (canvas.height = img.naturalHeight)
  if (!w || !h || w < h) return
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0)
  // The review image intentionally includes wide margins. Trim whitespace
  // only for this inference pass so the handwriting fills the 48px input.
  const rgba = ctx.getImageData(0, 0, w, h).data
  let left = w,
    right = 0,
    top = h,
    bottom = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x)
      if (rgba[i] + rgba[i + 1] + rgba[i + 2] > 480) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  if (right <= left || bottom <= top) return
  const pad = Math.ceil((bottom - top) * 0.12)
  const height = bottom - top + 1 + pad * 2
  const width = right - left + 1 + pad * 2
  const scaled = Math.min(1600, Math.ceil((width * 48) / height))
  const stride = (canvas.width = Math.max(320, Math.ceil(scaled / 8) * 8))
  canvas.height = 48
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, scaled, 48)
  ctx.drawImage(img, left - pad, top - pad, width, height, 0, 0, scaled, 48)
  const pixels = ctx.getImageData(0, 0, scaled, 48).data
  const values = new Float32Array(stride * 48 * 3)
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < scaled; x++) {
      for (let c = 0; c < 3; c++) {
        values[(c * 48 + y) * stride + x] = pixels[4 * (y * scaled + x) + 2 - c] / 127.5 - 1
      }
    }
  }
  return { values, stride }
}

/** An alternative transcription for review. Empty means no single line could be read. */
export async function readHandwriting(crop: string): Promise<string> {
  const input = await linePixels(crop)
  if (!input) return ''
  const { model, alphabet } = await loadReader()
  const tensor = new Tensor('float32', input.values, [1, 3, 48, input.stride])
  const results = await model.run({ [model.inputNames[0]]: tensor })
  const output = results[model.outputNames[0]]
  try {
    // Greedy CTC decoding collapses repeated classes except across blanks.
    const count = alphabet.length
    if (output.dims[2] !== count || output.type !== 'float32')
      throw Error('Unexpected line reader format')
    const scores = output.data
    let text = '',
      previous = 0
    for (let i = 0; i < scores.length; i += count) {
      let best = 0
      for (let j = 1; j < count; j++) {
        if (scores[i + j] > scores[i + best]) best = j
      }
      if (best && best !== previous) text += alphabet[best]
      previous = best
    }
    return text.trim()
  } finally {
    tensor.dispose()
    output.dispose()
  }
}
