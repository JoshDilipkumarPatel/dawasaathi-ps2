import { mkdirSync, copyFileSync, readdirSync } from 'node:fs'
const ocr = 'public/ocr/'
mkdirSync(ocr, { recursive: true })
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', ocr + 'worker.min.js')
copyFileSync(
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  ocr + 'eng.traineddata.gz',
)
for (const file of readdirSync('node_modules/tesseract.js-core')) {
  if (file.endsWith('-lstm.wasm.js')) copyFileSync('node_modules/tesseract.js-core/' + file, ocr + file)
}
const voice = 'public/voice/'
const speech = 'node_modules/@spelling-creator/spellophone/'
mkdirSync(voice, { recursive: true })
for (const file of ['manifest.json', 'core.bin.gz', 'hi_dict.gz', 'en_dict.gz'])
  copyFileSync(speech + 'espeak-ng-data/' + file, voice + file)
copyFileSync(speech + 'wasm/espeak-ng.wasm', voice + 'espeak-ng.wasm')
copyFileSync(speech + 'LICENSE', voice + 'LICENSE')
