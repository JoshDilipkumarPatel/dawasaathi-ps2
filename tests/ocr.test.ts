import assert from 'node:assert/strict'
import test from 'node:test'
import tesseract, { createWorker, OEM } from 'tesseract.js'
import { analyzeReport, extractDoctor, extractDocumentDate, extractHospital, parseLine, readPhotos } from '../src/ocr.ts'
import { cachedEngine } from '../src/engine.ts'

test('local engines retry failed downloads and reuse successful initialization', async () => {
  let calls = 0
  const load = cachedEngine(async () => {
    if (++calls === 1) throw new Error('offline')
    return {}
  })
  const attempt = load()
  assert.equal(load(), attempt)
  await assert.rejects(attempt, /offline/)
  assert.equal(await load(), await load())
  assert.equal(calls, 2)
})

test('a photo batch starts and releases one worker even when a page fails', async (t) => {
  const browser = globalThis as any
  browser.Image = class {
    naturalHeight = 100
    naturalWidth = 200
    src = ''
    async decode() {
      if (this.src === 'corrupt') throw new Error('decode failed')
    }
  }
  browser.document = {
    createElement: () => ({
      getContext: () => ({ fillRect() {}, drawImage() {} }),
      toDataURL: () => 'line crop',
    }),
  }
  t.after(() => {
    delete browser.Image
    delete browser.document
  })
  let calls = 0
  const release = t.mock.fn()
  const create = t.mock.method(tesseract, 'createWorker', async (_language, _mode, options) => ({
    setParameters: async () => {},
    recognize: async () => {
      if (++calls === 2) throw new Error('unreadable page')
      options.logger({ status: 'recognizing text', progress: 0.5 })
      const lines = [{ text: 'Tab Dolo 650 mg 1-0-0', confidence: 95, bbox: { y0: 10, y1: 30 } }]
      return { data: { blocks: [{ paragraphs: [{ lines }] }] } }
    },
    terminate: release,
  }))
  const complete: number[] = []
  const pages = await readPhotos(['one', 'two', 'three'], (index, fraction) => {
    if (fraction === 1) complete.push(index)
  })
  assert.equal(create.mock.callCount(), 1)
  assert.equal(release.mock.callCount(), 1)
  assert.deepEqual(complete, [0, 1, 2])
  assert.deepEqual(
    pages.map(([row]) => row.name),
    ['Dolo', '', 'Dolo'],
  )
  assert.equal(pages[1][0].crop, 'two')
  await assert.rejects(
    readPhotos(['one', 'corrupt'], () => {}),
    /decode failed/,
  )
  assert.equal(release.mock.callCount(), 2)
})

test('the local OCR model finds three separate crops in a synthetic printout', async () => {
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    langPath: 'public/ocr',
    cacheMethod: 'none',
  })
  try {
    const { data } = await worker.recognize(
      'tests/synthetic-lines.png',
      {},
      { text: true, blocks: true },
    )
    const rows = data.blocks!.flatMap((block) => block.paragraphs.flatMap((p) => p.lines))
    assert.equal(rows.length, 3)
    assert.ok(rows[0].bbox.y1 < rows[1].bbox.y0 && rows[1].bbox.y1 < rows[2].bbox.y0)
    const readings = rows.map((row) => parseLine(row.text.trim()))
    assert.deepEqual(
      readings.map((item) => [item.name, item.strength, item.dose, item.times.length]),
      [
        ['Dolo', '650 mg', 1, 2],
        ['Crocin', '500 mg', 1, 3],
        ['Omez', '20 mg', 1, 1],
      ],
    )
  } finally {
    await worker.terminate()
  }
})

test('a clear printed reading keeps its original text and still needs review', () => {
  const raw = '1. Tab. Dolo 650mg 1-0-1 PC'
  assert.deepEqual(parseLine(raw), {
    raw,
    crop: '',
    name: 'Dolo',
    strength: '650 mg',
    dose: 1,
    times: ['08:00', '20:00'],
    note: 'After food',
  })
})

test('preserves combination strengths, decimals, units and product suffixes', () => {
  for (const [raw, name, strength] of [
    ['Telma-H (40/12.5) 1-0-0 OD', 'Telma-H', '40/12.5'],
    ['Ecosprin-AV 75 mg (0-0-1)', 'Ecosprin-AV', '75 mg'],
    ['1/2 tab Thyronorm 50mcg before breakfast', 'Thyronorm', '50 mcg'],
    ['Zerodol-P 100 mg + 325 mg 1-0-1', 'Zerodol-P', '100 mg + 325 mg'],
  ]) {
    const line = parseLine(raw)
    assert.equal(line.name, name)
    assert.equal(line.strength, strength)
  }
})

test('parses unambiguous phrases, four doses, half tablets and explicit times', () => {
  const morning = parseLine('Omez 20mg 1 capsule O.D. A.C.')
  assert.deepEqual(morning.times, ['08:00'])
  assert.equal(morning.note, 'Before food')
  assert.equal(parseLine('Example 10 mg 1 tablet twice daily').times.length, 2)
  assert.equal(parseLine('Example 10 mg 1 tablet thrice daily').times.length, 3)
  assert.equal(parseLine('Example 10 mg 1-1-1-1 QID').times.length, 4)
  assert.equal(parseLine('Example 10 mg ½-0-½').dose, 0.5)
  assert.equal(parseLine('1/2 tab Example 10 mg').dose, 0.5)
  assert.equal(parseLine('0.5 tab Example 10 mg OD').dose, 0.5)
  assert.deepEqual(parseLine('Example 10 mg 1 tab at 08:30 and 9 pm').times, ['08:30', '21:00'])
})

test('no silent completion of ambiguous, inconsistent or variable schedules', () => {
  for (const raw of [
    '',
    'Example 500 mg 1-0-2',
    'Example 500 mg 1-1-1 PRN',
    'Example 500 1-0-? BD',
    'Example 500 1-0-0 BD',
    'Example 500 2 tablets 1-0-1',
    'Example 500 mg 1 SOS',
    'Example 500 mg 1 tab once weekly',
    'Example drops 1 OD',
    'Example 500 1 tab morning 2 tabs night',
    'Example 500 mg 1-0-1 if fever',
    'Example 10 mg 1-0-0 / 0-0-1',
    'Example 10 mg 1 tab every other day',
  ]) {
    const line = parseLine(raw)
    assert.equal(line.dose, null, raw)
    assert.deepEqual(line.times, [], raw)
  }
  assert.equal(parseLine('Crocin 500 TDS').dose, null)
  assert.equal(parseLine('Dolo 1-0-1').strength, '')
  assert.equal(parseLine('D?lo 650 1-0-1').name, '')
})

test('extracts doctor name and phone from prescription headers without matching reg numbers', () => {
  assert.deepEqual(
    extractDoctor([
      { text: 'City Heart Clinic' },
      { text: 'Dr. Meera Kulkarni, MD (Cardiology)' },
      { text: 'Reg No: 1234567890  Date: 16/12/2026' },
      { text: 'Mob: +91 98000 00101' },
      { text: 'Tab. Telma 40 mg 1-0-0' },
    ]),
    { name: 'Dr. Meera Kulkarni', phone: '+91 98000 00101' },
  )
  assert.deepEqual(
    extractDoctor([
      { text: 'Dr. R. K. Verma | Ph: 0731-2456789' },
      { text: 'Patient: Rameshwar Sharma  Phone: 99999 88888' },
    ]),
    { name: 'Dr. R. K. Verma', phone: '0731-2456789' },
  )
  assert.equal(
    extractDoctor([
      { text: 'Patient: Rameshwar Sharma  Phone: 99999 88888' },
      { text: 'Regn: 6876543210' },
    ]),
    undefined,
  )
  assert.deepEqual(
    extractDoctor([
      { text: 'Akshay R. Patel' },
      { text: 'Mo.9157637025' },
      { text: 'Ref By : DR. ARUNSINH Date 14/12/2026' },
    ]),
    { name: 'Dr. ARUNSINH', phone: '9157637025' },
  )
  assert.equal(
    extractHospital([
      { text: 'Apollo Diagnostic Centre, Indore' },
      { text: 'Ref By : DR. ARUNSINH Date 14/12/2026' },
    ]),
    'Apollo Diagnostic Centre, Indore',
  )
})

test('classifies lab reports and extracts liver/kidney condition insights without confusing prescriptions', () => {
  const report = analyzeReport([
    { text: 'Computerised Laboratory' },
    { text: 'Name : PATEL KASHISH AgeiSex Yrs/F' },
    { text: 'Ref By : DR. ARUNSINH Date 14/12/2026' },
    { text: 'HAEMATOLOGY ANALYSIS' },
    { text: 'Haemoglobin 12.0 gm%' },
    { text: 'POV 28.00 % 37-47%' },
    { text: 'BIOCHEMISTRY ANALYSIS' },
    { text: 'LIVER FUNCTION' },
    { text: 'SGPT : 96.0 U/L UPTO 40 U/L' },
    { text: 'END OF REPORT' },
  ])
  assert.equal(report.isReport, true)
  assert.equal(report.liver, true)
  assert.equal(report.kidney, false)
  assert.equal(report.sex, 'female')
  assert.ok(report.conditions.includes('Elevated SGPT / Liver function'))
  assert.ok(report.conditions.includes('Low PCV / Anaemia review'))
  assert.ok(report.findings.length >= 2)

  const rx = analyzeReport([
    { text: 'Dr. Meera Kulkarni' },
    { text: 'Tab. Telma 40 mg 1-0-0' },
    { text: 'Tab. Dolo 650 mg 1-1-1-1' },
    { text: 'Tab. Haemoglobin Iron folic 1-0-0' },
  ])
  assert.equal(rx.isReport, false)

  assert.equal(extractDocumentDate([{ text: 'Ref By : DR. ARUNSINH Date 14/12/2026' }]), '2026-12-14')
  assert.equal(extractDocumentDate([{ text: 'Exp. Date 12/2028' }, { text: 'Reported 05-01-2023' }]), '2023-01-05')

  const dialysis = analyzeReport([
    { text: 'Nephrology Lab' },
    { text: 'Diagnosis: ESRD / Hemodialysis maintenance' },
    { text: 'Creatinine : 6.4 mg/dL (High)' },
  ])
  assert.equal(dialysis.kidney, true)
  assert.ok(dialysis.domains.includes('dialysis'))
  assert.ok(dialysis.conditions.includes('Kidney failure / Dialysis'))

  const forced = analyzeReport(
    [{ text: 'Impression: Grade II Fatty liver, Antenatal gravid uterus, Creatinine 2.1 mg/dL' }],
    true,
  )
  assert.equal(forced.isReport, true)
  assert.equal(forced.liver, true)
  assert.equal(forced.kidney, true)
  assert.equal(forced.pregnant, true)
  assert.ok(forced.conditions.includes('Fatty liver'))
  assert.ok(forced.conditions.includes('Pregnancy / Antenatal care'))

  const highBili = analyzeReport([{ text: 'Total Bilirubin : 1.8 mg/dL (0.2 - 1.2)' }], true)
  assert.equal(highBili.liver, true)
  const normalBili = analyzeReport([{ text: 'Total Bilirubin : 0.8 mg/dL (Ref 0.2 - 2.0)' }], true)
  assert.equal(normalBili.liver, false)
})
