import type { ReactNode } from 'react'
import { Check, CircleAlert, Plus, Trash2, X, ZoomIn } from 'lucide-react'
import { matchBrand } from './catalog'
import { useBrandSearch, singleSource } from './Lookup'
import { parseLine } from './ocr'
import type { Brand, Reading, Salt } from './types'
import { saltLabel, today } from './model'
import { useT } from './ui'
import { HandwritingReader } from './HandwritingReader'
import { courseLengthWritten } from './verification'

// Keep decimal keystrokes intact, including a trailing dot or leading zeroes.
// Catalogue values stay numeric until the user edits them.
type DraftSalt = Omit<Salt, 'amount'> & { amount: string | number }
type DraftBrand = Omit<Brand, 'salts'> & { salts: DraftSalt[] }
export type Draft = Omit<Reading, 'dose'> & {
  id: string
  brand?: DraftBrand
  dose: string
  sourceCrop?: string
  manual?: boolean
  confirmed?: boolean
  through?: string
  verified?: boolean
}
export function draft(r: Reading): Draft {
  return {
    ...r,
    dose: String(r.dose ?? ''),
    id: crypto.randomUUID(),
    brand: matchBrand(r.name, r.strength),
  }
}
export function toBrand(brand: DraftBrand): Brand {
  return { ...brand, salts: brand.salts.map((s) => ({ ...s, amount: Number(s.amount) })) }
}
function positiveDecimal(value: number | string) {
  if (typeof value === 'string' && !/^(?:\d+|\d*\.\d+)$/.test(value)) return false
  return Number.isFinite(Number(value)) && Number(value) > 0
}
export function valid(row: Draft) {
  if (!row.confirmed && row.brand && singleSource(toBrand(row.brand)) && !row.verified) return false
  if (!row.confirmed && (row.through ? row.through < today() : courseLengthWritten(row.raw)))
    return false
  return (
    row.brand &&
    row.name.trim() &&
    row.brand.name.trim() &&
    row.brand.salts.length > 0 &&
    row.brand.salts.every((s) => s.name.trim() && positiveDecimal(s.amount)) &&
    positiveDecimal(row.dose) &&
    row.times.length > 0 &&
    row.times.every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) &&
    row.times.length === new Set(row.times).size
  )
}
function blankSalt(): DraftSalt {
  return { name: '', amount: '', unit: 'mg' }
}
export const frequencyPresets: [string, string[]][] = [
  ['1×', ['08:00']],
  ['2×', ['08:00', '20:00']],
  ['3×', ['08:00', '13:00', '20:00']],
  ['4×', ['05:00', '11:00', '17:00', '23:00']],
]

export function DoseScheduleFields({
  dose,
  note,
  times,
  onDose,
  onNote,
  onTimes,
  heading,
  presetSuffix = '',
  inlineHeader = false,
  warning,
}: {
  dose: string
  note: string
  times: string[]
  onDose: (value: string) => void
  onNote: (value: string) => void
  onTimes: (times: string[]) => void
  heading: ReactNode
  presetSuffix?: string
  inlineHeader?: boolean
  warning?: ReactNode
}) {
  const t = useT()
  const presets = (
    <div className="actions freq-presets">
      {frequencyPresets.map(([label, preset]) => (
        <button
          key={label}
          type="button"
          className={'preset' + (times.length === preset.length ? ' active' : '')}
          onClick={() => onTimes([...preset])}
        >
          {label}
          {presetSuffix}
        </button>
      ))}
      <button type="button" className="link" onClick={() => onTimes([...times, ''])}>
        <Plus size={16} />
        {t('Add time', 'समय जोड़ें')}
      </button>
    </div>
  )
  return (
    <>
      {inlineHeader ? (
        <div className="spread">
          {heading}
          {presets}
        </div>
      ) : (
        <>
          {heading}
          {presets}
        </>
      )}
      {warning}
      {times.length > 0 && (
        <div className="checks">
          {times.map((time, i) => (
            <div className="actions" key={i}>
              <input
                aria-label={t('Dose time', 'खुराक का समय')}
                type="time"
                value={time}
                onChange={(e) => onTimes(times.map((x, n) => (i === n ? e.target.value : x)))}
              />
              <button
                type="button"
                className="icon"
                aria-label={t('Remove time', 'समय हटाएँ')}
                onClick={() => onTimes(times.filter((_, n) => n !== i))}
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="fields">
        <label>
          {t('Units per dose', 'एक बार में गोलियाँ')}
          <input inputMode="decimal" placeholder="—" value={dose} onChange={(e) => onDose(e.target.value)} />
        </label>
        <label>
          {t('Food instructions', 'भोजन के साथ')}
          <select value={note} onChange={(e) => onNote(e.target.value)}>
            <option value="">{t('Not specified', 'निर्देश नहीं')}</option>
            <option value="After food">{t('After food', 'खाने के बाद')}</option>
            <option value="Before food">{t('Before food', 'खाने से पहले')}</option>
            <option value="With food">{t('With food', 'खाने के साथ')}</option>
          </select>
        </label>
      </div>
    </>
  )
}

export function MedicineLine({
  r,
  update,
  drop,
  zoom,
}: {
  r: Draft
  update: (d: Draft) => void
  drop: () => void
  zoom: (s: string) => void
}) {
  const t = useT(),
    options = useBrandSearch(r.brand ? '' : r.name + ' ' + r.strength) ?? []
  const change = (v: Partial<Draft>) => update({ ...r, confirmed: false, ...v })
  const revise = (name: string, strength: string) => {
    const brand = matchBrand(name, strength)
    if (!brand && r.manual && r.brand) {
      change({
        name,
        strength,
        verified: false,
        brand: { ...r.brand, name: [name, strength].join(' ').trim() },
      })
    } else {
      change({ name, strength, manual: false, verified: false, brand })
    }
  }
  const manual = (b: DraftBrand) => change({ brand: b, manual: true })
  const b = r.brand
  const suggested = b && !r.manual ? toBrand(b) : undefined
  return (
    <div className={'line ' + (r.confirmed ? 'confirmed' : '')}>
      <div className="spread">
        <b>
          {r.confirmed ? (
            <>
              <Check size={16} /> {b?.name} {r.through && r.through < today() && t('(ended)', '(समाप्त)')}
            </>
          ) : (
            <>
              <CircleAlert size={16} /> {t('Check against photo', 'फोटो से मिलाएँ')}
            </>
          )}
        </b>
        <div className="actions">
          {r.confirmed && (
            <button className="link" onClick={() => change({})}>
              {t('Edit', 'बदलें')}
            </button>
          )}
          <button className="icon" aria-label={t('Exclude this line', 'यह पंक्ति हटाएँ')} onClick={drop}>
            <Trash2 size={17} />
          </button>
        </div>
      </div>
      {!r.confirmed && (
        <>
          {r.crop && (
            <button className="crop" onClick={() => zoom(r.crop)}>
              <img src={r.crop} alt={t('Prescription line', 'पर्चे का भाग')} />
              <ZoomIn size={17} />
            </button>
          )}
          {r.raw && <p className="transcript">{r.raw}</p>}
          {r.crop && (
            <HandwritingReader
              image={r.sourceCrop ?? r.crop}
              apply={(crop, text) =>
                update({
                  ...draft({ ...parseLine(text), crop }),
                  id: r.id,
                  sourceCrop: r.sourceCrop ?? r.crop,
                })
              }
            />
          )}
          <div className="fields">
            <label>
              {t('Brand / variant', 'ब्रांड का नाम')}
              <input
                value={r.name}
                maxLength={100}
                onChange={(e) => revise(e.target.value, r.strength)}
              />
            </label>
            <label>
              {t('Strength on pack', 'पैक पर मात्रा')}
              <input
                placeholder={t('e.g. 650 mg', 'जैसे 650 mg')}
                value={r.strength}
                maxLength={50}
                onChange={(e) => revise(r.name, e.target.value)}
              />
            </label>
          </div>
          {!b && (
            <>
              <p className="muted">
                {t(
                  'Choose the exact pack or enter every ingredient from the label. Ask a pharmacist if unclear.',
                  'सही पैक चुनें या लेबल से सभी घटक भरें। संदेह हो तो फ़ार्मासिस्ट से पूछें।',
                )}
              </p>
              {options.length > 0 && (
                <div className="options">
                  {options.map((o, i) => (
                    <button
                      key={i}
                      onClick={() =>
                        change({
                          name: o.name,
                          strength: o.salts.map((s) => s.amount + ' ' + s.unit).join(' / '),
                          brand: o,
                        })
                      }
                    >
                      <b>
                        {o.name} · {o.form}
                      </b>{' '}
                      {saltLabel(o)}{' '}
                      {singleSource(o) && <small> · {t('Single source', 'एक स्रोत')}</small>}
                    </button>
                  ))}
                </div>
              )}
              <button
                className="link"
                disabled={!r.name.trim()}
                onClick={() =>
                  manual({
                    name: [r.name, r.strength].join(' ').trim(),
                    form: 'tablet',
                    salts: [blankSalt()],
                  })
                }
              >
                + {t('Enter salts from label', 'लेबल से घटक भरें')}
              </button>
            </>
          )}
          {suggested && (
            <div className="match">
              {suggested.name} · {suggested.form}
              <br />
              <strong>{saltLabel(suggested)}</strong>
              {suggested.source?.startsWith('https://') && (
                <>
                  {' '}
                  ·{' '}
                  <a href={suggested.source} target="_blank" rel="noreferrer">
                    {t('Source', 'स्रोत')} ↗
                  </a>
                </>
              )}
            </div>
          )}
          {suggested && singleSource(suggested) && (
            <label className="check">
              <input
                type="checkbox"
                checked={!!r.verified}
                onChange={(e) => change({ verified: e.target.checked })}
              />
              {t(
                'This suggestion comes from one source. I verified on the pack that this is the only active ingredient and the strength is correct.',
                'यह सुझाव एक स्रोत से है। मैंने पैक पर जाँचा है कि सिर्फ़ यही सक्रिय घटक है और इसकी मात्रा सही है।',
              )}
            </label>
          )}
          {suggested && !suggested.hindi && !singleSource(suggested) && (
            <p className="muted">
              {t(
                'Suggested label. Verify every ingredient and strength on this pack before confirming.',
                'यह एक सुझाव है। पुष्टि से पहले सभी घटक और उनकी मात्रा पैक से मिलाएँ।',
              )}
            </p>
          )}
          {b && r.manual && (
            <>
              <label>
                {t('Form', 'रूप')}
                <select value={b.form} onChange={(e) => manual({ ...b, form: e.target.value })}>
                  <option value="tablet">Tablet</option>
                  <option value="capsule">Capsule</option>
                </select>
              </label>
              {b.salts.map((s, i) => {
                const patch = (a: Partial<DraftSalt>) =>
                  manual({ ...b, salts: b.salts.map((x, n) => (i === n ? { ...s, ...a } : x)) })
                return (
                  <div className="fields salts" key={i}>
                    <label>
                      {t('Salt (English)', 'घटक (अंग्रेज़ी)')}
                      <input
                        value={s.name}
                        maxLength={64}
                        onChange={(e) => patch({ name: e.target.value })}
                      />
                    </label>
                    <label>
                      {t('Amount', 'मात्रा')}
                      <input
                        value={s.amount}
                        inputMode="decimal"
                        onChange={(e) => patch({ amount: e.target.value })}
                      />
                    </label>
                    <select
                      aria-label={t('Unit', 'इकाई')}
                      value={s.unit}
                      onChange={(e) => patch({ unit: e.target.value })}
                    >
                      {['mg', 'mcg', 'g', 'IU'].map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                    <button
                      className="icon"
                      aria-label={t('Remove salt', 'घटक हटाएँ')}
                      disabled={b.salts.length < 2}
                      onClick={() => manual({ ...b, salts: b.salts.filter((_, n) => n !== i) })}
                    >
                      <X size={15} />
                    </button>
                  </div>
                )
              })}
              <div className="spread">
                <button
                  className="link"
                  onClick={() => manual({ ...b, salts: [...b.salts, blankSalt()] })}
                >
                  + {t('Another salt', 'एक और घटक')}
                </button>
                <button
                  className="link"
                  onClick={() => change({ brand: undefined, manual: false, verified: false })}
                >
                  {t('Search catalog', 'सूची में खोजें')}
                </button>
              </div>
            </>
          )}
          <DoseScheduleFields
            dose={r.dose}
            note={r.note}
            times={r.times}
            onDose={(v) => change({ dose: v })}
            onNote={(v) => change({ note: v })}
            onTimes={(next) => change({ times: next })}
            inlineHeader
            heading={
              <strong>
                {t('Daily times', 'रोज़ का समय')} · {r.times.length}×
              </strong>
            }
            warning={(() => {
              const missing: string[] = []
              if (!b)
                missing.push(
                  t(
                    'Medicine not decoded cleanly — pick from catalog or enter manually.',
                    'दवा साफ़ नहीं पढ़ी गई — सूची से चुनें या स्वयं भरें।',
                  ),
                )
              if (!positiveDecimal(r.dose))
                missing.push(
                  t(
                    'Units per dose missing — enter how many tablets/capsules.',
                    'एक बार की खुराक नहीं मिली — गोलियों की संख्या भरें।',
                  ),
                )
              if (!r.times.length || r.times.some((x) => !x))
                missing.push(
                  t(
                    'Daily frequency not found on prescription — choose 1×–4× or add times.',
                    'दिन में कितनी बार लेनी है यह पर्चे में नहीं मिला — ऊपर 1×–4× चुनें या समय जोड़ें।',
                  ),
                )
              return missing.length ? (
                <div className="missing-prompt" role="note">
                  <CircleAlert size={16} />
                  <ul>
                    {missing.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                </div>
              ) : null
            })()}
          />
          <label className="enddate">
            {t('Last day of treatment', 'दवा का अंतिम दिन')}{' '}
            {courseLengthWritten(r.raw)
              ? t('(required for a short course)', '(अल्प अवधि के लिए आवश्यक)')
              : t('(blank repeats daily)', '(खाली छोड़ने पर रोज़ दोहराएँ)')}
            <input
              type="date"
              min={today()}
              value={r.through || ''}
              onChange={(e) => change({ through: e.target.value || undefined })}
            />
          </label>
          <button className="primary" disabled={!valid(r)} onClick={() => change({ confirmed: true })}>
            <Check size={17} />
            {t('Confirm medicine and times', 'दवा और समय की पुष्टि करें')}
          </button>
        </>
      )}
    </div>
  )
}
