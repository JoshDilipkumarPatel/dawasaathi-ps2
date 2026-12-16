import { useState, useEffect } from 'react'
import { Search } from 'lucide-react'
import { searchCatalog } from './catalog'
import { searchExtended } from './extended'
import { searchSingle } from './single'
import { cleanIndianQuery, searchGenericSalts } from './generic'
import type { Brand } from './types'
import { saltLabel } from './model'
import { Modal, useT } from './ui'

export const singleSource = (b: Brand) => b.source?.startsWith('https://www.kaggle.com/')
export function useBrandSearch(term: string) {
  const query = term.trim().toLowerCase()
  const [state, setState] = useState<{ query: string; results: Brand[] }>({ query: '', results: [] })
  useEffect(() => {
    if (query.length < 2) return
    let live = true
    const timer = setTimeout(async () => {
      const cleaned = cleanIndianQuery(query)
      const q = cleaned.length >= 2 ? cleaned : query
      const curated = searchCatalog(query).length ? searchCatalog(query) : searchCatalog(q)
      const [extended, more, generics] = await Promise.all([
        searchExtended(query).then((r) => (r.length ? r : q !== query ? searchExtended(q) : [])),
        searchSingle(query)
          .then((r) => (r.length ? r : q !== query ? searchSingle(q) : []))
          .catch(() => []),
        searchGenericSalts(query).catch(() => []),
      ])
      if (!live) return
      const merged: Brand[] = []
      const seen = new Set<string>()
      for (const b of [...curated, ...generics, ...extended, ...more]) {
        const key = b.name.toLowerCase() + ':' + (b.form || 'tablet')
        if (seen.has(key)) continue
        seen.add(key)
        merged.push(b)
        if (merged.length === 24) break
      }
      setState({ query, results: merged })
    }, 150)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query])
  if (query.length < 2) return []
  return state.query === query ? state.results : undefined
}

export function Lookup({ close }: { close: () => void }) {
  const t = useT(),
    [term, setTerm] = useState('')
  const results = useBrandSearch(term)
  return (
    <Modal title={t('Look up a brand', 'ब्रांड के घटक खोजें')} close={close}>
      <label>
        {t('Brand and strength', 'ब्रांड और मात्रा')}
        <input
          type="search"
          autoFocus
          maxLength={80}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Dolo 650"
        />
      </label>
      <p className="muted">
        {t(
          'Compare each ingredient, strength and form with the pack. The catalog is incomplete and formulations can change.',
          'हर घटक, मात्रा और रूप पैक से मिलाएँ। सूची अधूरी हो सकती है और फ़ॉर्मूला बदल सकता है।',
        )}
      </p>
      {term.trim().length < 2 ? (
        <div className="checks">
          {['Dolo 650', 'Combiflam', 'Telma-H', 'Janumet'].map((name) => (
            <button key={name} className="secondary" onClick={() => setTerm(name)}>
              <Search size={15} />
              {name}
            </button>
          ))}
        </div>
      ) : !results ? (
        <p>{t('Searching…', 'खोज रहे हैं…')}</p>
      ) : !results.length ? (
        <div className="notice">
          {t(
            'No matching entry. Check the label with a pharmacist.',
            'कोई मिलान नहीं मिला। फ़ार्मासिस्ट से पैक जाँचें।',
          )}
        </div>
      ) : (
        results.map((b, i) => (
          <article className="detail" key={i}>
            <h3>
              {b.name} · {b.form}
            </h3>
            {saltLabel(b)}
            <br />
            {singleSource(b) && (
              <span className="muted">
                {t('Single-source suggestion. Verify on the pack.', 'एक स्रोत का सुझाव। पैक पर जाँचें।')}{' '}
                ·{' '}
              </span>
            )}
            {b.source?.startsWith('https://') && (
              <a target="_blank" rel="noreferrer" href={b.source}>
                {t('Source', 'स्रोत')} ↗
              </a>
            )}
          </article>
        ))
      )}
    </Modal>
  )
}
