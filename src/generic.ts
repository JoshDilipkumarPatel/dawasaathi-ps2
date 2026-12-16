import { catalog } from './catalog.ts'
import type { Brand } from './types.ts'

const indianPackWords =
  /\b(?:i\.?p\.?|b\.?p\.?|u\.?s\.?p\.?|tab(?:let)?s?|cap(?:sule)?s?|gastro[- ]?resistant|enteric[- ]?coated|prolonged[- ]?release|sustained[- ]?release|modified[- ]?release|extended[- ]?release|controlled[- ]?release|film[- ]?coated|uncoated|dispersible|chewable|hydrochloride|hcl|sodium|potassium|trihydrate|dihydrate|monohydrate|besylate|besilate|maleate|tartrate|mesylate|succinate|fumarate|phosphate|citrate|acetate|bromide|sulphate|sulfate|anhydrous|usp|bp|ip|rx)\b/gi

/** Strips Indian packaging/pharmacopeia qualifiers while keeping medicine name, decimals, and ratios intact. */
export function cleanIndianQuery(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(indianPackWords, ' ')
    .replace(/\b(?:jan\s*aushadhi|generic)\b/gi, ' ')
    .replace(/[^\w\s./+-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseSaltQuery(query: string): { stem: string; amounts?: string[]; unit?: string } | undefined {
  const clean = cleanIndianQuery(query).toLowerCase()
  const unit = /\b(\d+(?:\.\d+)?)\s*(mg|mcg|g|iu)\b/i.exec(clean)?.[2]?.toLowerCase()
  const stripped = clean.replace(/\b(mg|mcg|g|iu)\b/gi, '').replace(/\s+/g, ' ').trim()
  const match = /^([a-z][a-z\s-]{1,36}?)(?:\s+(\d+(?:\.\d+)?(?:\s*[+/]\s*\d+(?:\.\d+)?)*))?$/.exec(
    stripped,
  )
  if (!match) return undefined
  const stem = match[1].replace(/\s+/g, ' ').trim()
  if (stem.length < 3) return undefined
  const amounts = match[2]?.split(/\s*[+/]\s*/)
  return { stem, amounts, unit }
}

/** Searches curated + bundled Indian datasets by generic salt name and suggests generic + branded formulations. */
export async function searchGenericSalts(query: string): Promise<Brand[]> {
  const parsed = parseSaltQuery(query)
  if (!parsed) return []
  const data = await import('../data/brands.json', { with: { type: 'json' } }).catch(() => null)
  const pool: Brand[] = [...catalog, ...(data?.default ?? [])]

  const generics = new Map<string, Brand>()
  const branded: Brand[] = []
  const seenBrands = new Set<string>()

  for (const b of pool) {
    const matchesSalt = b.salts.some((s) => {
      const saltLow = s.name.toLowerCase()
      return saltLow.startsWith(parsed.stem) || saltLow.split(/\s+/).some((w) => w.startsWith(parsed.stem))
    })
    if (!matchesSalt) continue

    if (parsed.amounts?.length) {
      if (b.salts.length === 1 && parsed.amounts.length === 1) {
        if (String(b.salts[0].amount) !== parsed.amounts[0]) continue
      } else if (parsed.amounts.length === b.salts.length) {
        const allMatch = parsed.amounts.every((amt, i) => String(b.salts[i].amount) === amt)
        if (!allMatch) continue
      } else {
        continue
      }
    }
    if (parsed.unit && b.salts.some((s) => s.unit.toLowerCase() !== parsed.unit)) continue

    if (b.salts.length === 1) {
      const s = b.salts[0]
      const gKey = `${s.name.toLowerCase()}:${s.amount}:${s.unit}:${b.form}`
      if (!generics.has(gKey)) {
        generics.set(gKey, {
          name: `${s.name} ${s.amount} ${s.unit} (Generic)`,
          form: b.form || 'tablet',
          salts: b.salts,
          source: b.source,
          origin: b.origin,
        })
      }
    }
    const brandKey = `${b.name.toLowerCase()}:${b.form || 'tablet'}`
    if (!seenBrands.has(brandKey)) {
      seenBrands.add(brandKey)
      branded.push(b)
    }
  }

  return [...generics.values(), ...branded].slice(0, 18)
}
