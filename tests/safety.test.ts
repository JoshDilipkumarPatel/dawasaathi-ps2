import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog, matchBrand } from '../src/catalog.ts'
import { checkSafety, findingReferences } from '../src/safety.ts'
import type { Medicine, Profile } from '../src/types.ts'

const profile: Profile = {
  name: 'Example',
  age: 72,
  city: 'Indore',
  pregnant: false,
  kidney: false,
  liver: false,
}
function med(name: string, n = 1, dose = 1, rx = 'A'): Medicine {
  const brand = matchBrand(name)
  assert.ok(brand, name)
  return {
    id: rx + '-' + name,
    rx,
    brand,
    dose,
    times: ['06:00', '12:00', '18:00', '23:00'].slice(0, n),
    note: '',
  }
}
function rules(medicines: Medicine[], changes: Partial<Profile> = {}) {
  return checkSafety(medicines, { ...profile, ...changes }).map((r) => r.id)
}

test('all curated identities round-trip with source, form and per-unit composition', () => {
  for (const brand of catalog) {
    assert.equal(matchBrand(brand.name), brand, brand.name)
    const strength = brand.salts.map((s) => `${s.amount} ${s.unit}`).join(' + ')
    assert.equal(matchBrand(brand.name, strength), brand)
    assert.ok(brand.salts.length > 0 && brand.salts.every((s) => s.amount > 0))
    assert.match(brand.source!, /^https:\/\//)
    assert.ok(brand.hindi && brand.form)
  }
})

test('exact variant and strength are required, even with OCR punctuation and forms', () => {
  assert.equal(matchBrand('Tab. Dolo-650mg')?.name, 'Dolo 650')
  assert.equal(matchBrand('dolo', '650 mg')?.name, 'Dolo 650')
  assert.equal(matchBrand('Omez capsule', '20mg')?.name, 'Omez 20')
  assert.equal(matchBrand('Omez tablet', '20mg'), undefined)
  assert.equal(matchBrand('Glycomet SR', '500 mg')?.name, 'Glycomet 500 SR')
  assert.equal(matchBrand('Glycomet-GP', '2mg/500mg')?.name, 'Glycomet-GP 2')
  assert.equal(matchBrand('Telma H', '40/12.5 mg')?.name, 'Telma-H 40/12.5')
  assert.equal(matchBrand('Telma H', '40+125mg'), undefined)
  assert.equal(matchBrand('Telma H', '40mg'), undefined)
  assert.equal(matchBrand('Shelcal 500', '500 mg + 250 IU')?.name, 'Shelcal 500')
  assert.equal(matchBrand('Shelcal 500', '500mg/250mg'), undefined)
  assert.equal(matchBrand('Dolo 650', '500 mg'), undefined)
  assert.equal(matchBrand('Dolo 650', '650 mcg'), undefined)
  assert.equal(matchBrand('Thyronorm', '0.05mg')?.name, 'Thyronorm 50 mcg')
  assert.equal(matchBrand('Thyronorm', '50mg'), undefined)
  for (const name of [
    'Dol0 650',
    'Dolo',
    'Dolo 6-50',
    'Dolo 65 0',
    'Dolo 650 Plus',
    'Dolo 650 SR',
    'Telma',
    'Glycomet GP 20',
    '',
  ]) {
    assert.equal(matchBrand(name), undefined, name)
  }
})

test('nine medicines, three prescriptions, two duplicate brands and one interaction', () => {
  const medicines = [
    med('Telma 40'),
    med('Atorva 10'),
    med('Clopilet 75'),
    med('Omez 20', 1, 1, 'B'),
    med('Glycomet 500', 2, 1, 'B'),
    med('Dolo 650', 4, 1, 'B'),
    med('Crocin 500', 3, 1, 'C'),
    med('Shelcal 500', 1, 1, 'C'),
    med('Amlong 5', 1, 1, 'C'),
  ]
  const findings = checkSafety(medicines, profile)
  assert.deepEqual(
    findings.map((f) => f.kind),
    ['limit', 'duplicate', 'interaction'],
  )
  assert.deepEqual(
    findings.map((f) => f.severity),
    ['high', 'moderate', 'high'],
  )
  assert.equal(findings[0].total, 4100)
  assert.equal(findings[0].limit, 4000)
  assert.equal(findings[0].unit, 'mg')
  assert.deepEqual(findings[0].medicineIds, ['B-Dolo 650', 'C-Crocin 500'])
  assert.deepEqual(findings[1].medicineIds, findings[0].medicineIds)
  assert.deepEqual(findings[2].medicineIds, ['A-Clopilet 75', 'B-Omez 20'])
  assert.ok(findings.every((f) => f.source && f.reason && /[\u0900-\u097F]/.test(f.reasonHi)))
})

test('fixed-dose combinations contribute every salt, including hidden paracetamol', () => {
  const medicines = [
    med('Telma-H 40/12.5'),
    med('Ecosprin-AV 75'),
    med('Clopilet 75'),
    med('Glycomet-GP 2', 2),
    med('Zerodol-P', 2, 1, 'B'),
    med('Shelcal 500', 1, 1, 'B'),
    med('Dolo 650', 4, 1, 'C'),
    med('Combiflam', 3, 1, 'C'),
    med('Omez 20', 1, 1, 'C'),
  ]
  const findings = checkSafety(medicines, profile)
  assert.equal(findings.find((f) => f.id === 'limit-paracetamol')?.total, 4225)
  assert.equal(findings.find((f) => f.id === 'duplicate-paracetamol')?.medicineIds.length, 3)
  for (const id of [
    'double-nsaid',
    'age-nsaid',
    'age-glimepiride',
    'clopidogrel-ppi',
    'aspirin-ibuprofen',
    'nsaid-kidney',
  ]) {
    assert.ok(
      findings.some((f) => f.id === id),
      id,
    )
  }
})

test('threshold is strictly greater, mixed mass units and synonyms contribute to the same total', () => {
  assert.deepEqual(rules([med('Crocin 500', 4, 2)]), [])
  const item = med('Dolo 650')
  const custom = {
    ...item,
    brand: { name: 'Custom', salts: [{ name: 'Acetaminophen', amount: 0.65, unit: 'g' }] },
  }
  const findings = checkSafety([med('Crocin 500', 4, 2), custom], profile)
  assert.equal(findings[0].total, 4650)
  assert.equal(findings[1].salt, 'Paracetamol')
  assert.deepEqual(rules([med('Atorva 80', 2, 0.5)]), [])
  assert.deepEqual(rules([med('Atorva 80', 3, 0.5)]), ['limit-atorvastatin'])
  assert.deepEqual(rules([med('Amlong 5', 2), med('Telma-AM 40/5')]), [
    'limit-amlodipine',
    'duplicate-amlodipine',
  ])
})

test('distinct salts with the same indication need specific evidence for a warning', () => {
  assert.deepEqual(rules([med('Clopilet 75'), med('Pan 40')]), [])
  assert.deepEqual(rules([med('Clopilet 75'), med('Nexpro 40')]), ['clopidogrel-ppi'])
  assert.deepEqual(rules([med('Clopilet 75'), med('Ecosprin 75')]), [])
  assert.deepEqual(rules([med('Omez 20'), med('Pan 40')]), ['double-ppi'])
  assert.deepEqual(rules([med('Thyronorm 50 mcg'), med('Shelcal 500')]), ['thyroid-absorption'])
  assert.deepEqual(rules([med('Atorva 10'), med('Azithral 500')]), [])
  assert.deepEqual(rules([med('Atorva 10'), med('Claribid 500')]), ['statin-antibiotic'])
  assert.ok(rules([med('Warf 5'), med('Brufen 400')]).includes('warfarin-bleeding'))
})

test('patient flags are applied without inventing laboratory values or pregnancy week', () => {
  assert.deepEqual(rules([med('Glycomet-GP 2')], { age: 64 }), [])
  assert.deepEqual(rules([med('Glycomet-GP 2')], { age: 65 }), ['age-glimepiride'])
  assert.deepEqual(rules([med('Glycomet 500')], { kidney: true }), ['kidney-metformin'])
  assert.deepEqual(rules([med('Dolo 650')], { liver: true }), ['liver-paracetamol'])
  assert.deepEqual(rules([med('Telma 40')], { age: 30, sex: 'female', pregnant: true }), ['pregnancy-bp'])
  assert.deepEqual(rules([med('Telma 40')], { age: 30, sex: 'male', pregnant: true }), [])
  assert.deepEqual(rules([med('Dolo 650', 4, 2)], { age: 10 }), ['adult-only'])
})

test('missing timing or incompatible dose unit cannot pass silently', () => {
  assert.deepEqual(rules([med('Dolo 650', 0)]), ['incomplete'])
  assert.deepEqual(rules([med('Dolo 650', 2, NaN)]), ['incomplete'])
  assert.deepEqual(
    rules([
      {
        ...med('Dolo 650'),
        brand: { name: 'Unknown', salts: [{ name: 'Paracetamol', amount: 5, unit: 'ml' }] },
      },
    ]),
    ['incomplete'],
  )
})

test('an invalid entry cannot hide a known overdose of the same salt', () => {
  const scheduled = {
    ...med('Dolo 650'),
    times: ['01:00', '04:00', '07:00', '10:00', '13:00', '16:00', '19:00'],
  }
  for (const [amount, unit] of [
    [1, 'IU'],
    [-650, 'mg'],
    [NaN, 'mg'],
  ] as const) {
    const invalid = {
      ...med('Crocin 500'),
      brand: { name: 'Manual', salts: [{ name: 'Paracetamol', amount, unit }] },
    }
    const findings = checkSafety([scheduled, invalid], profile)
    assert.deepEqual(findings.find((f) => f.id === 'incomplete')?.medicineIds, [invalid.id])
    const excess = findings.find((f) => f.id === 'limit-paracetamol')
    assert.equal(excess?.severity, 'high')
    assert.equal(excess?.total, 4550)
    assert.equal(excess?.limit, 4000)
  }
})

test('safety report references follow patient country, product source and medicine origin', () => {
  const dolo = med('Dolo 650', 4)
  const crocin = med('Crocin 500', 3, 1, 'C')
  const [limit] = checkSafety([dolo, crocin], profile)
  const indiaRefs = findingReferences(limit, [dolo, crocin], 'IN')
  assert.deepEqual(
    indiaRefs.map((r) => [r.label, new URL(r.url).hostname]),
    [
      ['India regulator (CDSCO)', 'cdsco.gov.in'],
      ['Dolo 650 · Product source', 'ima-india.org'],
      ['Crocin 500 · Product source', 'www.crocin.com'],
      ['Clinical reference', 'www.fda.gov'],
    ],
  )
  const australian = {
    ...med('Dolo 650'),
    brand: {
      name: 'Panadol AU',
      origin: 'AU' as const,
      source: 'https://www.tga.gov.au/products/medicines',
      salts: [{ name: 'Paracetamol', amount: 500, unit: 'mg' }],
    },
  }
  const importedRefs = findingReferences(limit, [australian], 'IN')
  assert.deepEqual(
    importedRefs.map((r) => [r.label, new URL(r.url).hostname]),
    [
      ['India regulator (CDSCO)', 'cdsco.gov.in'],
      ['Panadol AU · Product source', 'www.tga.gov.au'],
      ['Australia regulator (TGA)', 'www.tga.gov.au'],
      ['Clinical reference', 'www.fda.gov'],
    ],
  )
  const auRefs = findingReferences(limit, [dolo, crocin], 'AU')
  assert.equal(auRefs[0].label, 'Australia regulator (TGA)')
  assert.match(auRefs[0].url, /recommended-paracetamol-doses/)
  assert.equal(auRefs[2].label, 'India regulator (CDSCO)')
  const [ppi] = checkSafety([med('Clopilet 75'), med('Omez 20')], profile)
  assert.equal(findingReferences(ppi, [], 'GB')[0].url, ppi.source)
  assert.equal(findingReferences(limit, [], 'US')[0].url, limit.source)
})

test('drug allergies and condition-linked rules flag dangerous prescriptions cleanly', () => {
  const allergic = rules([med('Combiflam')], { allergies: ['Aspirin / NSAIDs'] })
  assert.ok(allergic.some((id) => id.startsWith('allergy-')))

  const penicillin = rules([med('Augmentin 625 Duo')], { allergies: ['Penicillin'] })
  assert.ok(penicillin.includes('allergy-penicillin'))

  const synonymAllergies = rules([med('Dolo 650'), med('Augmentin 625 Duo')], {
    allergies: ['Acetaminophen', 'Amoxycillin'],
  })
  assert.ok(synonymAllergies.includes('allergy-paracetamol'))
  assert.ok(synonymAllergies.includes('allergy-amoxicillin'))

  const ulcer = rules([med('Combiflam')], { conditions: ['Gastric ulcer'] })
  assert.ok(ulcer.includes('condition-ulcer-nsaid'))

  const asthma = rules([med('Brufen 400')], { conditions: ['Asthma'] })
  assert.ok(asthma.includes('condition-asthma-bb-nsaid'))

  const azithroOver = rules([med('Azithral 500', 2)])
  assert.ok(azithroOver.includes('limit-azithromycin'))
})

test('report vs prescription alignment flags dialysis/liver/pregnancy mismatches and outdated timelines only when reports exist', () => {
  const noReports = checkSafety([med('Glycomet 500', 2)], profile, [])
  assert.ok(!noReports.some((f) => f.id.startsWith('mismatch-') || f.id.startsWith('timeline-')))

  const dialysisMismatch = checkSafety(
    [med('Glycomet 500', 2), med('Combiflam')],
    profile,
    [
      {
        id: 'rep-1',
        name: 'Renal panel',
        date: '2026-12-16',
        reportDate: '2023-01-10',
        sex: 'male',
        kidney: true,
        domains: ['kidney', 'dialysis'],
        findings: ['Creatinine 6.4 mg/dL'],
        conditions: ['Kidney failure / Dialysis'],
      },
    ],
    new Date('2026-12-16T10:00:00Z'),
  )
  const idsList = dialysisMismatch.map((f) => f.id)
  assert.ok(idsList.includes('mismatch-report-kidney'))
  assert.ok(idsList.includes('timeline-report-rep-1'))

  const pregMismatch = checkSafety(
    [med('Telma 40'), med('Atorva 10')],
    { ...profile, sex: 'female' },
    [
      {
        id: 'rep-2',
        name: 'Antenatal report',
        date: '2026-12-16',
        pregnant: true,
        domains: ['pregnancy'],
        findings: ['Antenatal positive'],
        conditions: ['Pregnancy / Antenatal care'],
      },
    ],
  )
  assert.ok(pregMismatch.some((f) => f.id === 'mismatch-report-pregnancy'))

  const wrongSex = checkSafety(
    [med('Telma 40')],
    { ...profile, sex: 'female' },
    [
      {
        id: 'rep-3',
        name: 'Other patient report',
        date: '2026-12-16',
        sex: 'male',
        findings: [],
        conditions: [],
      },
    ],
  )
  assert.ok(wrongSex.some((f) => f.id === 'mismatch-sex-rep-3'))

  const multiOrgan = checkSafety([med('Atorva 10')], profile, [
    {
      id: 'rep-4',
      name: 'Combined LFT/KFT',
      date: '2026-12-16',
      kidney: true,
      liver: true,
      domains: ['kidney', 'liver'],
      findings: ['Creatinine 3.1', 'SGPT 140'],
      conditions: ['Kidney & liver review'],
    },
  ])
  assert.ok(multiOrgan.some((f) => f.id === 'mismatch-report-liver'))

  const refs = findingReferences(
    { ...multiOrgan[0], source: 'https://[invalid' },
    [{ ...med('Atorva 10'), brand: { ...med('Atorva 10').brand, source: 'https://[bad' } }],
    'GB',
  )
  assert.ok(refs.some((r) => r.url.startsWith('https://')))
})
