import type { Worker as OcrWorker } from 'tesseract.js'
import type { Brand, Doctor, Finding, LabReport, Medicine, Profile, Reading, Sex } from './types.ts'
import { bestPackBrand, looksLikePrescription, ocrMedicineHint, packNoiseRe } from './verification.ts'

export type ReportInsights = {
  isReport: boolean
  liver: boolean
  kidney: boolean
  pregnant?: boolean
  sex?: Sex
  reportDate?: string
  domains: string[]
  conditions: string[]
  findings: string[]
}

// Clock times here are editable preview slots. The photograph and every field
// must be checked before scheduling, even with a high OCR confidence score.
// https://dfda.goa.gov.in/images/PDF-DOCUMENTS/indianpharma.pdf
// https://www.nhs.uk/nhs-app/help/understanding-abbreviations/
const slots = ['08:00', '13:00', '20:00']
const fourSlots = ['05:00', '11:00', '17:00', '23:00']
const frequencies: [RegExp, string[]][] = [
  [/\b(?:qid|qds|(?:four|4) times(?: daily| a day)?)\b/i, fourSlots],
  [/\b(?:tid|tds|thrice|(?:three|3) times(?: daily| a day)?)\b/i, slots],
  [/\b(?:bid|bd|twice(?: daily| a day)?|2 times(?: daily| a day)?)\b/i, [slots[0], slots[2]]],
  [/\b(?:od|qd|once(?: daily| a day)?)\b/i, [slots[0]]],
]

const pattern = /(?:^|[\s(])((?:(?:\d(?:\.\d)?|1\/2|½)\s*-\s*){2,3}(?:\d(?:\.\d)?|1\/2|½))(?=$|[\s,;.)])/
const tabletDose = /(?:^|\s)(1\/2|½|\d(?:\.\d)?)\s*(?:tab(?:let)?s?|cap(?:sule)?s?)\b/i
// A list marker may precede the name. Never strip the leading '0.' in '0.5 tab'.
const brandPrefix =
  /^(?:rx\b\s*[:.-]?\s*)?(?:\d{1,2}[).:](?!\d)\s*)?(?:(?:tab(?:let)?|cap(?:sule)?|t)\b[.:\s-]*)?/i
const strengthSuffix =
  /(?:^|[\s(\-])(\d+(?:\.\d+)?\s*(?:mcg|mg|[µμu]g|g|iu)?(?:\s*[/+]\s*\d+(?:\.\d+)?\s*(?:mcg|mg|[µμu]g|g|iu)?)*)\s*\)?$/i
const clock = /\b(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*[ap]m)?\b|\b(?:1[0-2]|0?[1-9])\s*[ap]m\b/gi
const dayPart = /\b(?:morning|afternoon|evening|bedtime|night|hs|nocte|breakfast|lunch|dinner)\b/gi
const meals = /\b(?:pc|ac|(?:before|after|with)\s+(?:meals?|food|breakfast|lunch|dinner))\b/i
const nonRoutine =
  /\b(?:sos|prn|stat|weekly|monthly|alternate|qod|as needed|as required|if|when|then|every (?:other|\d+)|q\d+h|drops?|eye|ear|syrup|inj|ml)\b/i

function asDose(part: string) {
  return part === '½' || part === '1/2' ? 0.5 : Number(part)
}

function parseSchedule(text: string): Pick<Reading, 'dose' | 'times'> {
  const blank = { dose: null, times: [] }
  if (nonRoutine.test(text) || /[?]/.test(text)) return blank
  const codes = frequencies.filter(([re]) => re.test(text))
  if (codes.length > 1) return blank
  const frequency = codes[0]?.[1] ?? (/\bdaily\b/i.test(text) ? [slots[0]] : undefined)
  const amounts = [...text.matchAll(new RegExp(tabletDose, 'ig'))].map((m) => asDose(m[1]))
  if (new Set(amounts).size > 1 || amounts.includes(0)) return blank
  const explicitDose = amounts[0] ?? null
  const stamps = text.match(clock)?.map((stamp) => {
    const [h, m = '00'] = stamp.replace(/\s*[ap]m$/i, '').split(':')
    if (/[ap]m/i.test(stamp) && (+h < 1 || +h > 12)) return ''
    const hour = /[ap]m/i.test(stamp) ? (+h % 12) + (/pm/i.test(stamp) ? 12 : 0) : +h
    return String(hour).padStart(2, '0') + ':' + m
  })
  if (
    stamps &&
    (stamps.includes('') ||
      new Set(stamps).size !== stamps.length ||
      (frequency && frequency.length !== stamps.length))
  )
    return blank
  const patterns = [...text.matchAll(new RegExp(pattern, 'g'))]
  if (patterns.length > 1) return blank
  const digits = patterns[0]
  if (digits) {
    const counts = digits[1].split(/\s*-\s*/).map(asDose)
    const doses = counts.filter((n) => n > 0)
    // Variable doses and contradictory shorthand cannot be encoded as
    // one dose repeated at different times.
    if (
      !doses.length ||
      new Set(doses).size !== 1 ||
      (explicitDose !== null && explicitDose !== doses[0]) ||
      (frequency && frequency.length !== doses.length)
    )
      return blank
    const times = (counts.length === 4 ? fourSlots : slots).filter((_, i) => counts[i] > 0)
    if (stamps && stamps.length !== times.length) return blank
    return { dose: doses[0], times: stamps ?? times }
  }
  if (stamps) return { dose: explicitDose, times: stamps }
  const parts = text.match(dayPart)
  const times = parts?.map((part) =>
    /^(morning|breakfast)$/i.test(part)
      ? slots[0]
      : /^(afternoon|lunch)$/i.test(part)
        ? slots[1]
        : slots[2],
  )
  if (
    times &&
    (new Set(times).size !== times.length || (frequency && frequency.length !== times.length))
  )
    return blank
  return { dose: explicitDose || null, times: [...(times ?? frequency ?? [])] }
}

export function parseLine(raw: string): Reading {
  const text = raw
    .replace(/[‐‑–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b([a-z])\.([a-z])\.(?:([a-z])\.)?/gi, '$1$2$3')
    .replace(brandPrefix, '')
  const identity = text.replace(
    /^(?:1\/2|½|\d(?:\.\d)?)\s*(?:tabs?|tablets?|caps?|capsules?)\b[.:\s-]*/i,
    '',
  )
  const breaks = [
    pattern,
    tabletDose,
    meals,
    dayPart,
    nonRoutine,
    clock,
    ...frequencies.map(([re]) => re),
    /\b(?:daily|take|for|every|at|dose|x\s*\d+|tabs?|tablets?|caps?|capsules?)\b/i,
  ]
  const start = Math.min(
    identity.length,
    ...breaks.map((re) => identity.search(re)).filter((i) => i >= 0),
  )
  const head = identity.slice(0, start).replace(/[\s•|,;:.-]+$/, '')
  const strength = head.match(strengthSuffix)
  const name = head.slice(0, strength?.index).trim()
  const meal = text.match(meals)?.[0] ?? ''
  const note = /^(pc|after)/i.test(meal)
    ? 'After food'
    : /^(ac|before)/i.test(meal)
      ? 'Before food'
      : /^with/i.test(meal)
        ? 'With food'
        : ''
  return {
    crop: '',
    raw,
    name: /[?]/.test(name) ? '' : name,
    strength: strength?.[1].trim().replace(/(\d)([a-zµμ])/gi, '$1 $2') ?? '',
    ...parseSchedule(text),
    note,
  }
}

type Line = { text: string; top: number; bottom: number; confidence?: number }

// Crops retain the full width so a missed decimal, a suffix or a separate
// right-hand frequency column is visible during the mandatory human check.
function crop(image: HTMLImageElement, { top, bottom }: Line) {
  const pad = Math.max(6, (bottom - top) * 0.5)
  const y = (Math.max(0, top - pad) / 1000) * image.naturalHeight
  const h = (Math.min(1000, bottom + pad) / 1000) * image.naturalHeight - y
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(image.naturalWidth, 1800)
  canvas.height = Math.max(1, Math.round((h * canvas.width) / image.naturalWidth))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, y, image.naturalWidth, h, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.92)
}

async function createReader(onProgress: (fraction: number) => void) {
  const { default: tesseract } = await import('tesseract.js')
  // Tesseract reports some language-loading failures to errorHandler only.
  // Always unblock manual review if the worker or a bundled asset fails.
  const worker = await new Promise<OcrWorker>((resolve, reject) => {
    tesseract
      .createWorker('eng', tesseract.OEM.LSTM_ONLY, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr',
        langPath: '/ocr',
        workerBlobURL: false,
        logger(event) {
          if (event.status === 'recognizing text') onProgress(0.12 + event.progress * 0.85)
        },
        errorHandler: reject,
      })
      .then(resolve, reject)
  })
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: tesseract.PSM.SINGLE_BLOCK,
      user_defined_dpi: '300',
    })
    return worker
  } catch (error) {
    await worker.terminate()
    throw error
  }
}

const furnitureRe =
  /^(?:dr\.?\s|rx$|patient\b|age\b|name\b|date\b|address\b|phone\b|reg(?:istration)?\b|follow[- ]?up\b|signature\b|prescription\b|diagnosis\b|tel\b|mobile\b|mo\.?\b|clinic\b|hospital\b|dept\b|advice\b|bp[ :])/i
const phoneLabel =
  /(?:ph(?:one)?|tel(?:ephone)?|mob(?:ile)?|mo|contact|call|helpline|whatsapp)\b[:.\s-]*([+\d][\d\s()-]{6,16}\d)/i
const indianMobile = /(?:^|[\s(,;:])((?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5})(?=$|[\s),;.])/
const doctorNameRe = /(?:^|\b)(?:consultant\s+)?dr\.?\s+([a-z][a-z.\s-]{1,48})/i

export function extractDoctor(lines: { text: string }[]): Doctor | undefined {
  let name: string | undefined
  let phone: string | undefined
  for (const { text } of lines) {
    const clean = text.replace(/[‐‑–—−]/g, '-').replace(/\s+/g, ' ').trim()
    if (!clean) continue
    if (!name) {
      const m = doctorNameRe.exec(clean)
      if (m) {
        const candidate = m[1]
          .split(
            /\b(?:mbbs|md|ms|dm|mch|dnb|bams|bhms|reg|ph|phone|mob|mobile|tel|call|date|age|sex|yrs|ref|id|report)\b|[|,;(\d]/i,
          )[0]
          .replace(/[.-]+$/, '')
          .trim()
        if (candidate.length >= 2) name = 'Dr. ' + candidate
      }
    }
    if (!phone && !(/^patient\b/i.test(clean) && !/\b(?:dr\.?|doctor|clinic|hospital)\b/i.test(clean))) {
      const labeled = phoneLabel.exec(clean)
      const rawPhone =
        labeled?.[1] ??
        (!/\b(?:reg(?:istration|n)?|uhid|mrn|pin|date|age)\b/i.test(clean)
          ? indianMobile.exec(clean)?.[1]
          : undefined)
      if (rawPhone) {
        const digits = rawPhone.replace(/\D/g, '')
        if (digits.length >= (labeled ? 8 : 10) && digits.length <= 15) phone = rawPhone.trim()
      }
    }
  }
  return name || phone ? { name, phone } : undefined
}

const hospitalRe =
  /\b(?:hospital|clinic|medical\s+cent(?:re|er)|nursing\s+home|institute|healthcare|diagnostic|laboratory|pathology|polyclinic|medicity|apollo|fortis|medanta|aiims|manipal|narayana|aster|care\s+hospital)\b/i

export function extractHospital(lines: { text: string }[]): string | undefined {
  for (const { text } of lines.slice(0, 12)) {
    const clean = text.replace(/[‐‑–—−]/g, '-').replace(/^[—\s|]+|[—\s|]+$/g, '').replace(/\s+/g, ' ').trim()
    if (!clean || /^end of report$/i.test(clean) || /\b(?:mo|ph|tel|age|sex|date|ref)\b[:.]/i.test(clean))
      continue
    if (hospitalRe.test(clean) && clean.length >= 5) return clean.slice(0, 72)
  }
  return undefined
}

export async function lookupMedicineOnlineRemote(query: string): Promise<Brand[]> {
  try {
    const res = await fetch('/api/medicine-lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return []
    const json = await res.json()
    return Array.isArray(json.results) ? json.results : []
  } catch {
    return []
  }
}

export async function lookupHospitalPhoneRemote(
  hospital: string,
  doctor: string,
  city: string,
): Promise<{ phone?: string; website?: string }> {
  try {
    const res = await fetch('/api/hospital-phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hospital, doctor, city }),
      signal: AbortSignal.timeout(5500),
    })
    if (!res.ok) return {}
    return await res.json()
  } catch {
    return {}
  }
}

export async function checkReportAlignmentRemote(
  medicines: Medicine[],
  reports: LabReport[],
  profile: Profile,
): Promise<Finding[]> {
  if (!medicines.length || !reports.length) return []
  try {
    const salts = [...new Set(medicines.flatMap((m) => m.brand.salts.map((s) => s.name)))]
    const medicineList = medicines.map((m) => ({
      id: m.id,
      name: m.brand.name,
      salts: m.brand.salts.map((s) => s.name),
    }))
    const reportSummary = reports
      .map((r) =>
        [
          r.name,
          r.reportDate ? `date ${r.reportDate}` : '',
          r.kidney ? 'kidney condition' : '',
          r.liver ? 'liver condition' : '',
          r.pregnant ? 'pregnancy' : '',
          ...(r.domains ?? []),
          ...r.conditions,
          ...r.findings,
        ]
          .filter(Boolean)
          .join(' '),
      )
      .join(' | ')
    const res = await fetch('/api/check-alignment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        salts,
        medicines: medicineList,
        reportSummary,
        conditions: [...(profile.conditions ?? []), ...reports.flatMap((r) => r.conditions)],
      }),
      signal: AbortSignal.timeout(6500),
    })
    if (!res.ok) return []
    const json = await res.json()
    return Array.isArray(json.findings) ? json.findings : []
  } catch {
    return []
  }
}

export function extractDocumentDate(lines: { text: string }[]): string | undefined {
  const months: Record<string, string> = {
    jan: '01',
    feb: '02',
    mar: '03',
    apr: '04',
    may: '05',
    jun: '06',
    jul: '07',
    aug: '08',
    sep: '09',
    oct: '10',
    nov: '11',
    dec: '12',
  }
  for (const { text } of lines) {
    if (/\b(?:exp|expiry|mfg|mfd|dob|birth)\b/i.test(text)) continue
    const dmy = /\b(0?[1-9]|[12]\d|3[01])[\/\-.](0?[1-9]|1[0-2])[\/\-.]((?:19|20)\d{2})\b/.exec(text)
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
    }
    const ymd = /\b((?:19|20)\d{2})[\/\-](0?[1-9]|1[0-2])[\/\-](0?[1-9]|[12]\d|3[01])\b/.exec(text)
    if (ymd) {
      return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`
    }
    const named = /\b(0?[1-9]|[12]\d|3[01])\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]+((?:19|20)\d{2})\b/i.exec(
      text,
    )
    if (named) {
      return `${named[3]}-${months[named[2].toLowerCase()]}-${named[1].padStart(2, '0')}`
    }
  }
  return undefined
}

const reportStrongRe =
  /\b(?:laboratory|computerised lab|pathology|diagnostic|biochemistry|ha?ematology|end of report|biological ref|reference range|normal range|liver function|kidney function|renal function|dialysis|ha?emodialysis|kidney failure|renal failure|esrd|ckd|antenatal|pregnancy test|lipid profile|thyroid profile|complete blood count)\b/i
const analyteLineRe =
  /\b(?:ha?emoglobin|h[ae]?matocrit|platelet|wbc|rbc|pcv|pov|mcv|mchc|s\.?g\.?p\.?t|s\.?g\.?o\.?t|bilirubin|alkaline phosphatase|creatinine|blood urea|egfr|dialysis|ha?emodialysis|kidney failure|renal failure|hba1c|fasting glucose|uric acid|cholesterol|triglyceride|tsh|liver function|kidney function|renal function|pregnancy|beta[- ]?hcg)\b/i

function firstDecimal(text: string, min = 0.1, max = 5000): number | undefined {
  for (const m of text.matchAll(/\b(\d{1,4}(?:\.\d{1,2})?)\b/g)) {
    const n = Number(m[1])
    if (n >= min && n <= max) return n
  }
  return undefined
}

export function analyzeReport(lines: { text: string }[], force = false): ReportInsights {
  const joined = lines.map((l) => l.text).join('\n')
  const strongHits = lines.filter((l) => reportStrongRe.test(l.text)).length
  const analyteLines = lines.filter((l) => analyteLineRe.test(l.text))
  const rxDoseLines = lines.filter((l) => pattern.test(l.text) || tabletDose.test(l.text)).length
  const isReport =
    force ||
    (strongHits > 0 && (strongHits >= 2 || rxDoseLines === 0)) ||
    (analyteLines.length >= 2 && rxDoseLines === 0)
  if (!isReport) {
    return { isReport: false, liver: false, kidney: false, domains: [], conditions: [], findings: [] }
  }

  let liver = false
  let kidney = false
  let pregnant = false
  let sex: Sex | undefined
  const domains = new Set<string>()
  const conditions: string[] = []
  const addCondition = (label: string) => {
    if (!conditions.includes(label)) conditions.push(label)
  }

  const reportDate = extractDocumentDate(lines)

  for (const { text } of lines) {
    const sexMatch =
      /\b(?:yrs|age\s*[\/|]?\s*sex|ageisex|sex|gender)\b[^a-z\n]{0,14}\b(female|f|male|m)\b/i.exec(text) ??
      /\/\s*(female|male|f|m)\b/i.exec(text)
    if (!sex && sexMatch) {
      const code = sexMatch[1].toLowerCase()
      sex = code === 'f' || code === 'female' ? 'female' : 'male'
    }

    if (/\b(?:dialysis|ha?emodialysis|kidney failure|renal failure|esrd|ckd)\b/i.test(text)) {
      kidney = true
      domains.add('kidney')
      domains.add('dialysis')
      addCondition('Kidney failure / Dialysis')
    }
    if (/\b(?:liver failure|hepatic encephalopathy|cirrhosis|jaundice|ascites|fatty liver|hepatomegaly)\b/i.test(text)) {
      liver = true
      domains.add('liver')
      addCondition(/\bfatty liver\b/i.test(text) ? 'Fatty liver' : 'Liver disease / Hepatic review')
    }
    if (/\b(?:pregnancy|pregnant|antenatal|obstetric|trimester|gestational|gravid|fo?etal|beta[- ]?hcg\s*(?:positive|\+))\b/i.test(text)) {
      domains.add('pregnancy')
      if (!/\b(?:negative|absent)\b/i.test(text)) {
        pregnant = true
        addCondition('Pregnancy / Antenatal care')
      }
    }

    if (/\b(?:s\.?g\.?p\.?t|alt|s\.?g\.?o\.?t|ast|bilirubin)\b/i.test(text)) {
      domains.add('liver')
      const isBili = /\bbilirubin\b/i.test(text)
      const val = firstDecimal(text, isBili ? 0.1 : 2, 3000)
      const upper = isBili ? 1.5 : 45
      if ((val !== undefined && val > upper) || /\b(?:high|elevated|abnormal)\b/i.test(text)) {
        liver = true
        addCondition('Elevated SGPT / Liver function')
      }
    }
    if (/\b(?:creatinine|egfr|blood urea|bun\b)\b/i.test(text)) {
      domains.add('kidney')
      const val = firstDecimal(text, 0.3, 500)
      const flagged =
        (/\bcreatinine\b/i.test(text) && val !== undefined && val > 1.3) ||
        (/\begfr\b/i.test(text) && val !== undefined && val < 60) ||
        /\b(?:high|low|abnormal|impaired)\b/i.test(text)
      if (flagged) {
        kidney = true
        addCondition('Kidney function review')
      }
    }
    if (/\b(?:hba1c|fasting glucose|fasting blood sugar)\b/i.test(text)) {
      domains.add('diabetes')
      const val = firstDecimal(text, 4, 500)
      if ((/\bhba1c\b/i.test(text) && val !== undefined && val >= 6.5) || /\b(?:high|diabetes)\b/i.test(text)) {
        addCondition('High blood sugar / Diabetes review')
      }
    }
    if (/\b(?:ha?emoglobin|pcv|pov)\b/i.test(text)) {
      domains.add('haematology')
      const val = firstDecimal(text, 3, 120)
      if (/\b(?:pcv|pov)\b/i.test(text) && val !== undefined && val >= 15 && val <= 35) {
        addCondition('Low PCV / Anaemia review')
      } else if (/\bha?emoglobin\b/i.test(text) && val !== undefined && val >= 4 && val <= 11.5) {
        addCondition('Low Haemoglobin / Anaemia review')
      }
    }
  }

  if (/\b(?:liver function|lft|s\.?g\.?p\.?t|s\.?g\.?o\.?t)\b/i.test(joined) && !liver) {
    domains.add('liver')
    addCondition('Liver function test recorded')
  }
  if (/\b(?:kidney function|renal function|kft|rft|creatinine)\b/i.test(joined) && !kidney) {
    domains.add('kidney')
    addCondition('Kidney function test recorded')
  }

  const findings = analyteLines
    .map((l) => l.text.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 3)
    .slice(0, 6)

  return {
    isReport: true,
    liver,
    kidney,
    pregnant: pregnant || undefined,
    sex,
    reportDate,
    domains: [...domains],
    conditions,
    findings,
  }
}

async function runOcrPass(
  image: HTMLImageElement,
  worker: OcrWorker,
  maxTarget: number,
  filter: string,
): Promise<Line[]> {
  const page = document.createElement('canvas')
  const maxSide = Math.max(image.naturalWidth, image.naturalHeight)
  const scale = Math.min(2.6, maxTarget / maxSide, Math.max(1, 1600 / maxSide))
  page.width = Math.max(1, Math.round(image.naturalWidth * scale))
  page.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const ctx = page.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, page.width, page.height)
  ctx.filter = filter
  ctx.drawImage(image, 0, 0, page.width, page.height)
  const { data } = await worker.recognize(page, {}, { text: true, blocks: true })
  const rows = data.blocks?.flatMap((block) => block.paragraphs.flatMap((p) => p.lines)) ?? []
  return rows
    .map((line) => ({
      text: line.text.trim(),
      top: (line.bbox.y0 * 1000) / page.height,
      bottom: (line.bbox.y1 * 1000) / page.height,
      confidence: line.confidence,
    }))
    .filter(({ text }) => !!text)
}

function passQuality(lines: Line[]) {
  if (!lines.length) return 0
  const avgConf = lines.reduce((sum, l) => sum + (l.confidence ?? 0), 0) / lines.length
  const parsedHits = lines.filter((l) => {
    const r = parseLine(l.text)
    return !!(r.name && (r.strength || r.times.length > 0))
  }).length
  return lines.length * 10 + parsedHits * 45 + avgConf
}

async function readLocal(image: HTMLImageElement, worker: OcrWorker): Promise<Line[]> {
  const first = await runOcrPass(image, worker, 2400, 'grayscale(1) contrast(1.3)')
  const avgConf = first.length
    ? first.reduce((sum, l) => sum + (l.confidence ?? 0), 0) / first.length
    : 0
  if (first.length > 0 && avgConf >= 56) return first

  // Second adaptive pass for glare on foil strips, faint scans, or mixed columns.
  const { default: tesseract } = await import('tesseract.js')
  try {
    await worker.setParameters({ tessedit_pageseg_mode: tesseract.PSM.AUTO })
    const second = await runOcrPass(
      image,
      worker,
      2600,
      'grayscale(1) contrast(1.85) brightness(1.08)',
    )
    return passQuality(second) > passQuality(first) ? second : first
  } catch {
    return first
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: tesseract.PSM.SINGLE_BLOCK }).catch(() => {})
  }
}

async function readRemote(dataUrl: string): Promise<Line[]> {
  const response = await fetch('/api/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
    signal: AbortSignal.timeout(45_000),
  })
  if (!response.ok) throw new Error('Vision reader unavailable.')
  return (await response.json()).lines
}

function readings(image: HTMLImageElement, lines: Line[]): Reading[] {
  // Keep an unreadable page visible. Nothing goes to the schedule by default.
  if (!lines.length || lines.length > 60) return [{ ...parseLine(''), crop: image.src }]
  return lines.map((line) => {
    const transcription = line.text.slice(0, 300)
    const reading = parseLine((line.confidence ?? 100) < 30 ? '' : transcription)
    return { ...reading, raw: transcription, crop: crop(image, line) }
  })
}

export async function readPrescriptionPages(
  dataUrls: string[],
  onProgress: (index: number, fraction: number) => void,
  useVision = false,
  forceReport = false,
): Promise<
  {
    kind: 'rx' | 'report' | 'medicine'
    rows: Reading[]
    doctor?: Doctor
    docDate?: string
    report?: ReportInsights
  }[]
> {
  const pages: {
    kind: 'rx' | 'report' | 'medicine'
    rows: Reading[]
    doctor?: Doctor
    docDate?: string
    report?: ReportInsights
  }[] = []
  let worker: OcrWorker | undefined
  let index = 0
  const report = (fraction: number) => onProgress(index, fraction)
  try {
    for (const dataUrl of dataUrls) {
      const image = new Image()
      image.src = dataUrl
      await image.decode()
      report(0.03)
      let rawLines = useVision ? await readRemote(dataUrl).catch(() => []) : []
      if (!rawLines?.length) {
        try {
          worker ??= await createReader(report)
          report(0.12)
          rawLines = await readLocal(image, worker)
        } catch {
          // Preserve the original page for manual review on OCR failure.
          rawLines = []
        }
      }
      const extractedDoctor = extractDoctor(rawLines)
      const hospital = extractHospital(rawLines)
      const doctor: Doctor | undefined =
        extractedDoctor || hospital
          ? { ...extractedDoctor, ...(hospital ? { specialty: hospital } : {}) }
          : undefined
      const docDate = extractDocumentDate(rawLines)
      const reportInsights = analyzeReport(rawLines, forceReport)
      if (reportInsights.isReport) {
        pages.push({ kind: 'report', rows: [], doctor, docDate, report: reportInsights })
      } else {
        // Discard obvious page furniture, preserving uncertain non-header rows.
        const nonHeader = rawLines.filter(({ text }) => text && !furnitureRe.test(text))
        const allRows = readings(image, nonHeader)
        const hasPackNoise = nonHeader.some(({ text }) => packNoiseRe.test(text))
        const isRx = looksLikePrescription(allRows, !!doctor)
        if (hasPackNoise && !isRx) {
          const brand = bestPackBrand(allRows)
          const useful = allRows.filter((r) => !packNoiseRe.test(r.raw))
          const firstSchedule = useful.find((r) => r.times.length > 0 || r.dose !== null)
          const singleRow: Reading = {
            crop: image.src,
            raw: useful.map((r) => r.raw).filter(Boolean).slice(0, 3).join(' · '),
            name: brand?.name ?? (useful.find((r) => r.name)?.name || ocrMedicineHint(useful)),
            strength: brand
              ? brand.salts.map((s) => s.amount + ' ' + s.unit).join(' / ')
              : useful.find((r) => r.strength)?.strength ?? '',
            dose: firstSchedule?.dose ?? null,
            times: firstSchedule?.times ?? [],
            note: useful.find((r) => r.note)?.note ?? '',
          }
          pages.push({ kind: 'medicine', rows: [singleRow], doctor, docDate })
        } else {
          const cleanLines = nonHeader.filter(
            ({ text }) => !packNoiseRe.test(text) || parseSchedule(text).times.length > 0,
          )
          pages.push({ kind: 'rx', rows: readings(image, cleanLines), doctor, docDate })
        }
      }
      report(1)
      index++
    }
    return pages
  } finally {
    await worker?.terminate()
  }
}

export async function readPhotos(
  dataUrls: string[],
  onProgress: (index: number, fraction: number) => void,
  useVision = false,
): Promise<Reading[][]> {
  return (await readPrescriptionPages(dataUrls, onProgress, useVision)).map((p) => p.rows)
}
