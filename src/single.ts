import type { Brand } from './types.ts'

type Index = { salts: string[]; rows: [string, string, number, 0 | 1][] }
const source = 'https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india'

// Only the static file is requested. No query, profile or photo is sent.
function localIndex() {
  let loading: Promise<Index> | undefined
  return () =>
    (loading ??= fetch('/data/single.json')
      .then(async (response) => {
        if (!response.ok) throw new Error('Optional index unavailable')
        return response.json() as Promise<Index>
      })
      .catch((error) => {
        loading = undefined
        throw error
      }))
}
const load = localIndex()

/** User-selected suggestions only. Never use this single-source file for automatic matching. */
export async function searchSingle(query: string): Promise<Brand[]> {
  const parts =
    /^(?:(tab(?:let)?|cap(?:sule)?)\.?\s+)?([a-z]{2,24})(?:\s*(\d+(?:\.\d+)?)\s*(?:mg)?)?(?:\s+(tab(?:let)?|cap(?:sule)?)\.?)?$/.exec(
      query.trim().toLowerCase(),
    )
  if (!parts || (parts[1] && parts[4])) return []
  const [, prefix, stem, number, suffix] = parts
  const form = (prefix || suffix)?.slice(0, 3)
  const data = await load().catch(() => null)
  if (!data) return []
  const suggestions: Brand[] = []
  for (const [name, amount, salt, capsule] of data.rows) {
    const label = name.toLowerCase()
    if (number ? label !== stem || number !== amount : !label.startsWith(stem)) continue
    const kind = capsule ? 'capsule' : 'tablet'
    if (form && !kind.startsWith(form)) continue
    suggestions.push({
      name: name + ' ' + amount,
      form: kind,
      source,
      salts: [{ name: data.salts[salt], amount: Number(amount), unit: 'mg' }],
    })
    if (suggestions.length === 20) break
  }
  return suggestions
}
