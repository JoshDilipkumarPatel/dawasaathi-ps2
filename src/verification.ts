import { matchBrand, searchCatalog } from './catalog.ts'
import { cleanIndianQuery } from './generic.ts'
import { saltLabel } from './model.ts'
import type { Brand, Reading, Medicine } from './types.ts'

// These duration markers require a person to provide the last date. Do not
// turn "x 3 days" into an unlimited entry or guess the original start date.
export function courseLengthWritten(raw: string) {
  return /(?:\b(?:for|x|till|until)\s*\d+|×\s*\d+|\b\d+\s*(?:d|w|mo|days?|weeks?|months?)\b|\bfor\s+(?:one|two|three|four|five|six|seven|ten)\s+(?:days?|weeks?|months?)\b)/i.test(
    raw,
  )
}

const variant =
  /^(?:sr|er|xr|cr|xl|dr|mr|pr|la|od|ds|plus|forte|duo|advance|gold|retard|[a-z]{1,2})$|\b(?:prolonged|modified|delayed|sustained|extended|controlled)[ -]release\b/i
export function stripBrand(rows: Reading[]): Brand | undefined {
  const matches = new Set<string>()
  for (const row of rows) {
    const raw = row.raw.trim()
    if (!raw) continue
    if (!row.name || variant.test(raw)) return
    const brand = matchBrand(raw)
    if (!brand || !/\d/.test(raw)) {
      // Foil and expiry numbers can coexist with the product name. Another
      // strength or formulation on a different line makes a match ambiguous.
      if (
        /\d\s*(?:mg|mcg|g|iu|μg)\b|\b(?:sr|er|xr|cr|xl|dr|mr|pr|la|ds|plus|forte|duo|advance|gold|retard)\b/i.test(
          raw,
        )
      )
        return
      continue
    }
    matches.add(brand.name)
  }
  if (matches.size !== 1) return
  return matchBrand([...matches][0])
}

export const packNoiseRe =
  /\b(?:mfg|mfd|manufactured\s+by|marketed\s+by|lic\.?\s*no|batch|b\.?\s*no|exp\.?\s*date|expiry|m\.?r\.?p\.?|incl\.?\s+of\s+all\s+taxes|keep\s+out\s+of\s+reach|store\s+(?:in|below|at)|protect\s+from|cool\s*,?\s*dry|schedule\s+['"]?[ghh1x]['"]?\s+prescription|caution|warning|not\s+to\s+be\s+sold|for\s+therapeutic|indications?|composition|each\s+(?:film|sugar|uncoated|hard|soft)?\s*(?:coated\s+)?(?:tablet|capsule)s?\s+contains|colour|titanium\s+dioxide|excipients|q\.?s\.?|as\s+directed\s+by\s+(?:the\s+)?physician|regd\.?\s*office|trademark)\b/i

export function stripCandidate(rows: Reading[], medicines: Medicine[]) {
  const candidate = stripBrand(rows)
  if (!candidate) return
  return medicines.find(
    (m) =>
      m.brand.name === candidate.name &&
      m.brand.form === candidate.form &&
      saltLabel(m.brand) === saltLabel(candidate),
  )
}

export function bestPackBrand(rows: Reading[]): Brand | undefined {
  const strict = stripBrand(rows)
  if (strict) return strict
  const clean = rows.filter((r) => r.raw.trim() && !packNoiseRe.test(r.raw))
  const exact = new Map<string, Brand>()
  for (const r of clean) {
    const cleaned = cleanIndianQuery(r.raw)
    const b =
      matchBrand(r.raw) ??
      (cleaned ? matchBrand(cleaned) : undefined) ??
      (r.name ? matchBrand(r.name, r.strength) : undefined)
    if (b) exact.set(b.name, b)
  }
  if (exact.size === 1) return [...exact.values()][0]

  // Combine product words on one line with numeric strengths on another line (e.g. "Dolo" + "650 mg").
  const strengths = clean
    .flatMap((r) => [...r.raw.matchAll(/\b(\d+(?:\.\d+)?)\s*(mg|mcg|g|iu)\b/gi)].map((m) => `${m[1]} ${m[2]}`))
  for (const r of clean) {
    for (const token of cleanIndianQuery(r.raw).split(/[^a-zA-Z-]+/)) {
      if (token.length < 3 || packNoiseRe.test(token)) continue
      for (const str of strengths) {
        const paired = matchBrand(token, str)
        if (paired) exact.set(paired.name, paired)
      }
      if (!strengths.length) {
        const hits = searchCatalog(token)
        if (hits.length === 1) exact.set(hits[0].name, hits[0])
      }
    }
  }
  if (exact.size === 1) return [...exact.values()][0]
  return undefined
}

/** Extracts the clearest medicine or generic salt phrase from scanned strip/pack lines for live catalog search. */
export function ocrMedicineHint(rows: Reading[]): string {
  const clean = rows.filter((r) => r.raw.trim() && !packNoiseRe.test(r.raw))
  const candidates = (clean.length ? clean : rows)
    .map((r) => cleanIndianQuery(r.raw || `${r.name} ${r.strength}`))
    .filter((s) => /[a-z]{3,}/i.test(s))
  const withStrength = candidates.find((s) => /\d/.test(s))
  return (withStrength ?? candidates[0] ?? '').slice(0, 60)
}

export function looksLikePrescription(rows: Reading[], hasDoctor = false): boolean {
  const packHits = rows.filter((r) => packNoiseRe.test(r.raw)).length
  const clean = rows.filter((r) => r.raw.trim() && !packNoiseRe.test(r.raw))
  const brands = new Set<string>()
  let scheduledRows = 0
  let doseCues = 0
  for (const r of clean) {
    if (r.name) {
      const b = matchBrand(r.name, r.strength) ?? matchBrand(r.raw)
      if (b) brands.add(b.name)
    }
    if (r.times.length > 0 || r.dose !== null) scheduledRows++
    if (/\b(?:rx|1-0-1|1-1-1|0-0-1|1-0-0|bd|tds|qid|od|after food|before food|with food)\b/i.test(r.raw))
      doseCues++
  }
  if (packHits >= 1 && scheduledRows < 2) return false
  if (clean.length < 2) return scheduledRows === 1 && !packHits && doseCues >= 1
  return brands.size >= 2 || scheduledRows >= 2 || doseCues >= 2 || (hasDoctor && clean.length >= 2 && brands.size >= 1)
}
