import { useState } from 'react'
import type { Country, Profile, Sex } from './types'
import { useT } from './ui'

export function addConditionLabel(list: string[] | undefined, value: string) {
  const clean = value.trim().slice(0, 60)
  if (!clean) return list ?? []
  const prev = list ?? []
  return prev.some((c) => c.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
}

export function ChipField({
  id,
  label,
  placeholder,
  addLabel,
  items,
  onChange,
  presets,
}: {
  id: string
  label: string
  placeholder: string
  addLabel: string
  items: string[]
  onChange: (next: string[]) => void
  presets?: string[]
}) {
  const t = useT()
  const [draft, setDraft] = useState('')
  const add = (val: string) => {
    const next = addConditionLabel(items, val)
    if (next !== items) onChange(next)
  }
  return (
    <div className="condition-box">
      <label htmlFor={id}>{label}</label>
      <div className="condition-add">
        <input
          id={id}
          maxLength={60}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            add(draft)
            setDraft('')
          }}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="secondary"
          disabled={!draft.trim()}
          onClick={() => {
            add(draft)
            setDraft('')
          }}
        >
          {addLabel}
        </button>
      </div>
      {presets && (
        <div className="chips">
          {presets
            .filter((p) => !items.some((i) => i.toLowerCase() === p.toLowerCase()))
            .map((p) => (
              <button type="button" className="preset" key={p} onClick={() => add(p)}>
                + {p}
              </button>
            ))}
        </div>
      )}
      {items.length > 0 && (
        <div className="chips">
          {items.map((item) => (
            <span className="chip" key={item}>
              {item}
              <button
                type="button"
                aria-label={t('Remove ' + item, item + ' हटाएँ')}
                onClick={() => onChange(items.filter((c) => c !== item))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function ProfileFields({
  profile: p,
  set,
  compact = false,
}: {
  profile: Profile
  set: (p: Profile) => void
  compact?: boolean
}) {
  const t = useT()
  const conditions = p.sex === 'male' ? (['kidney', 'liver'] as const) : (['kidney', 'liver', 'pregnant'] as const)
  const labels = p.conditions ?? []
  const allergies = p.allergies ?? []
  const extras = (
    <>
      <ChipField
        id="patient-condition-input"
        label={t('Diagnosed conditions / medical history', 'मरीज़ की अन्य स्वास्थ्य स्थितियाँ / मेडिकल हिस्ट्री')}
        placeholder={t('e.g. Diabetes, Hypertension, Elevated SGPT', 'जैसे मधुमेह, ब्लड प्रेशर, SGPT बढ़ा हुआ')}
        addLabel={t('Add condition', 'जोड़ें')}
        items={labels}
        onChange={(next) => set({ ...p, conditions: next })}
      />
      <ChipField
        id="patient-allergy-input"
        label={t('Drug allergies (optional)', 'दवा से एलर्जी (वैकल्पिक)')}
        placeholder={t('e.g. Penicillin, Sulfa, Ibuprofen', 'जैसे पेनिसिलिन, सल्फ़ा, आइबुप्रोफ़ेन')}
        addLabel={t('Add allergy', 'जोड़ें')}
        items={allergies}
        presets={['Penicillin', 'Sulfa', 'Aspirin / NSAIDs', 'Paracetamol']}
        onChange={(next) => set({ ...p, allergies: next })}
      />
    </>
  )
  return (
    <fieldset>
      <legend>{t('Patient details', 'मरीज़ की जानकारी')}</legend>
      <div className="fields patient">
        <label>
          {t('Name', 'नाम')} *
          <input
            required
            aria-label={t('Name', 'नाम')}
            maxLength={48}
            value={p.name}
            onChange={(e) => set({ ...p, name: e.target.value })}
          />
        </label>
        <label>
          {t('Age', 'उम्र')} *
          <input
            required
            aria-label={t('Age', 'उम्र')}
            type="number"
            min="1"
            max="125"
            value={p.age || ''}
            onChange={(e) => set({ ...p, age: +e.target.value })}
          />
        </label>
        <label>
          {t('Sex', 'लिंग')} *
          <select
            required
            aria-label={t('Sex', 'लिंग')}
            value={p.sex ?? ''}
            onChange={(e) => {
              const sex = (e.target.value || undefined) as Sex | undefined
              set({ ...p, sex, pregnant: sex === 'male' ? false : p.pregnant })
            }}
          >
            <option value="">{t('Select…', 'चुनें…')}</option>
            <option value="female">{t('Female', 'महिला')}</option>
            <option value="male">{t('Male', 'पुरुष')}</option>
            <option value="other">{t('Other', 'अन्य')}</option>
          </select>
        </label>
        <label>
          {t('City (optional)', 'शहर (वैकल्पिक)')}
          <input maxLength={42} value={p.city} onChange={(e) => set({ ...p, city: e.target.value })} />
        </label>
        <label>
          {t('Country', 'देश')}
          <select
            value={p.country ?? 'IN'}
            onChange={(e) => set({ ...p, country: e.target.value as Country })}
          >
            <option value="IN">{t('India', 'भारत')}</option>
            <option value="AU">{t('Australia', 'ऑस्ट्रेलिया')}</option>
            <option value="GB">{t('United Kingdom', 'यूनाइटेड किंगडम')}</option>
            <option value="US">{t('United States', 'संयुक्त राज्य अमेरिका')}</option>
          </select>
        </label>
      </div>
      <div className="checks">
        {conditions.map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={p[k]}
              onChange={(e) => set({ ...p, [k]: e.target.checked })}
            />
            {
              {
                kidney: t('Kidney condition', 'गुर्दे की समस्या'),
                liver: t('Liver condition', 'लिवर की समस्या'),
                pregnant: t('Pregnancy', 'गर्भावस्था'),
              }[k]
            }
          </label>
        ))}
      </div>
      {compact ? (
        <details className="optional-profile">
          <summary>
            {t('Diagnosed conditions & drug allergies (optional)', 'अन्य स्थितियाँ और दवा एलर्जी (वैकल्पिक)')}
          </summary>
          {extras}
        </details>
      ) : (
        extras
      )}
      <div className="fields family-doc-fields">
        <label>
          {t('Family doctor name (optional)', 'फ़ैमिली डॉक्टर का नाम (वैकल्पिक)')}
          <input
            maxLength={60}
            placeholder={t('e.g. Dr. Sunita Joshi', 'जैसे डॉ. सुनीता जोशी')}
            value={p.familyDoctor?.name ?? ''}
            onChange={(e) => {
              const name = e.target.value
              const phone = p.familyDoctor?.phone ?? ''
              set({
                ...p,
                familyDoctor: name || phone ? { name, phone } : undefined,
              })
            }}
          />
        </label>
        <label>
          {t('Family doctor phone (optional)', 'फ़ैमिली डॉक्टर का फ़ोन (वैकल्पिक)')}
          <input
            type="tel"
            maxLength={24}
            placeholder="+91 98000 00103"
            value={p.familyDoctor?.phone ?? ''}
            onChange={(e) => {
              const name = p.familyDoctor?.name ?? ''
              const phone = e.target.value
              set({
                ...p,
                familyDoctor: name || phone ? { name, phone } : undefined,
              })
            }}
          />
        </label>
      </div>
    </fieldset>
  )
}
