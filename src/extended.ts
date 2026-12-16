import { matchBrand } from './catalog.ts'
import type { Brand } from './types.ts'

// Keep strength separators and decimal points intact. Suggest names only. The user
// must check the entire composition and strength against the pack before selecting.
function key(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s‐‑–-]/g, '')
}

export async function searchExtended(query: string): Promise<Brand[]> {
  const text = query.trim().toLowerCase()
  const formPattern = /^(tab|tablet|cap|capsule)\.?\s+|\s+(tab|tablet|cap|capsule)\.?$/
  const form = text.match(formPattern)?.[0].trim()
  const name = key(text.replace(formPattern, ''))
  if (name.length < 2 || !/[a-z]/.test(name)) return []

  // A failed optional chunk load must leave manual entry and the curated index usable.
  const data = await import('../data/brands.json', { with: { type: 'json' } }).catch(() => null)
  if (!data) return []
  const unit = name.match(/\d(mg|mcg|iu)$/)?.[1]
  const term = unit ? name.slice(0, -unit.length) : name
  const suggestions: Brand[] = []
  for (const brand of data.default) {
    const candidate = key(brand.name)
    if (!candidate.startsWith(term) && !term.startsWith(candidate)) continue
    if (form && !brand.form.startsWith(form.slice(0, 3))) continue
    if (unit && brand.salts.some((s) => s.unit.toLowerCase() !== unit)) continue
    const amounts = brand.salts.map((s) => s.amount).join('/')
    const exact = candidate === term || (!/\d/.test(candidate) && candidate + amounts === term)
    // A numeric query must never turn e.g. 2 into 2.5 or 20.
    if (!exact && (/\d/.test(term) || !candidate.startsWith(term))) continue
    const strength = brand.salts.map((s) => s.amount + s.unit).join('/')
    if (matchBrand(brand.name) || matchBrand(brand.name, strength)) continue
    if (exact) suggestions.unshift(brand)
    else suggestions.push(brand)
  }
  return suggestions.slice(0, 20)
}
