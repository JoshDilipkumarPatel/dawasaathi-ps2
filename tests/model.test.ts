import test from 'node:test'
import assert from 'node:assert/strict'
import {
  archiveDay,
  canMarkTaken,
  demo,
  dueReminders,
  inDoseWindow,
  isAddedAfterSlot,
  nextUpcomingDose,
  opensAt,
  sanitizePhone,
  snapshot,
  schedule,
  spoken,
  spokenReport,
  timeOfDay,
  today,
  validateBackup,
} from '../src/model.ts'
import { matchBrand, searchCatalog } from '../src/catalog.ts'
import { parseLine } from '../src/ocr.ts'
import { bestPackBrand, courseLengthWritten, looksLikePrescription, ocrMedicineHint, stripBrand, stripCandidate } from '../src/verification.ts'
import { cleanIndianQuery, searchGenericSalts } from '../src/generic.ts'

test('display and Hindi read-out share all four time-of-day boundaries', () => {
  const data = snapshot(demo())
  assert.match(spoken(data), /शाम 8 बजे/)
  for (const [time, en, hi] of [
    ['00:00', 'Night', 'रात'],
    ['04:59', 'Night', 'रात'],
    ['05:00', 'Morning', 'सुबह'],
    ['11:59', 'Morning', 'सुबह'],
    ['12:00', 'Afternoon', 'दोपहर'],
    ['16:59', 'Afternoon', 'दोपहर'],
    ['17:00', 'Evening', 'शाम'],
    ['20:59', 'Evening', 'शाम'],
    ['21:00', 'Night', 'रात'],
    ['23:59', 'Night', 'रात'],
  ]) {
    const period = timeOfDay(time)
    assert.equal(period.en, en, time)
    assert.equal(period.hi, hi, time)
    const medicine = { ...data.medicines[0], times: [time] }
    const message = spoken({ ...data, medicines: [medicine], findings: [] })
    assert.ok(message.includes(hi + ' ' + (Number(time.slice(0, 2)) % 12 || 12) + ' बजे'), time)
  }
})

test('curated lookup handles aliases and spacing without weakening strength checks', () => {
  const row = parseLine('Tab Augmentin Duo 625 1-0-1')
  assert.equal(matchBrand(row.name, row.strength)?.name, 'Augmentin 625 Duo')
  assert.equal(matchBrand('Augmentin Duo', '625 mg')?.name, 'Augmentin 625 Duo')
  assert.equal(matchBrand('Augmentin Duo', '500 mg'), undefined)
  assert.equal(matchBrand('Augmentin Duo', '625 mcg'), undefined)
  assert.equal(matchBrand('Glycomet-GP', '2')?.name, 'Glycomet-GP 2')
  assert.equal(matchBrand('Glycomet-GP', '2000 mcg'), undefined)
  assert.equal(matchBrand('Glycomet-GP 2', '500 mg'), undefined)
  assert.equal(matchBrand('Thyronorm', '50 mg'), undefined)
  for (const label of ['Telma H', 'telma-h', 'TelmaH', 'Telma‑H']) {
    assert.deepEqual(
      searchCatalog(label).map((b) => b.name),
      ['Telma-H 40/12.5'],
    )
    assert.equal(matchBrand(label), undefined)
  }
  assert.deepEqual(
    searchCatalog('Augmentin Duo').map((b) => b.name),
    ['Augmentin 625 Duo'],
  )
  for (const text of ['Telma H 40', 'Telma H 40/12', 'Telma 4', 'Dolo 6-50', 'Glycomet GP 20'])
    assert.deepEqual(searchCatalog(text), [], text)
})

test('prescriptions with a finite course need an end date and leave the active list when expired', () => {
  for (const text of [
    'Omez 20 x 3 days',
    'Tab Dolo 650 1-1-1 ×5d',
    'Amlong 5 1-0-0 for 30 days',
    'Glycomet 500 1-0-1 for two weeks',
  ]) {
    assert.equal(courseLengthWritten(text), true, text)
  }
  for (const text of [
    'Telma 40 mg 1 tablet 08:00 after food',
    'Dolo 650 mg 1 tablet 06:00, 12:00, 18:00, 23:30',
  ])
    assert.equal(courseLengthWritten(text), false)
  const s = demo()
  s.day = '2026-01-29'
  s.prescriptions[0].medicines[0].through = s.day
  assert.equal(snapshot(s).medicines.length, 9)
  s.day = '2026-01-30'
  assert.equal(snapshot(s).medicines.length, 8)
  assert.equal(today(new Date('2026-01-29T18:30:00Z')), s.day)
})

test('held medicines are named for review in Hindi, without actionable doses', () => {
  const s = demo()
  const initial = snapshot(s)
  assert.equal(schedule(initial).held.size, 4)
  assert.equal(schedule(initial).total, 6)
  assert.ok(spoken(initial).includes('डोलो'))
  assert.ok(!spoken(initial).includes('डोलो 650, 1 गोली'))
  s.log['b-0@20:00'] = 'missed'
  s.profile.kidney = true
  const view = schedule(snapshot(s))
  assert.ok(view.held.has('b-0'))
  assert.equal(view.missed[0].m.brand.name, 'Glycomet 500')
})
test('a strip needs a specific, consistent label and strength', () => {
  const medicines = snapshot(demo()).medicines
  const find = (...lines: string[]) => stripCandidate(lines.map(parseLine), medicines)
  assert.equal(find('Telma 40 mg')?.brand.name, 'Telma 40')
  assert.equal(find('Telma'), undefined)
  assert.equal(find('Telma 80 mg'), undefined)
  assert.equal(find('Glycomet 500', 'SR'), undefined)
  assert.equal(find('Telma 40 mg', 'Amlong 5 mg'), undefined)
  assert.equal(stripCandidate([{ ...parseLine(''), raw: 'Telma 40 mg' }], medicines), undefined)
  assert.equal(stripBrand(['Telma 40 mg', 'Batch 123'].map(parseLine))?.name, 'Telma 40')
  assert.equal(
    looksLikePrescription([
      parseLine('Tab. Telma 40 mg 1-0-0'),
      parseLine('Tab. Amlong 5 mg 0-0-1'),
    ]),
    true,
  )
  assert.equal(looksLikePrescription([parseLine('Paracetamol 500 mg')]), false)

  const packRows = [
    'Dolo-650',
    'Composition: Each uncoated tablet contains:',
    'Paracetamol IP 650 mg',
    'Dosage: As directed by the Physician',
    'Keep out of reach of children',
    'Mfg. Lic. No. MNB/09/712',
    'Batch No. A123 Exp. 12/2027 M.R.P. Rs 32',
  ].map(parseLine)
  assert.equal(bestPackBrand(packRows)?.name, 'Dolo 650')
  assert.equal(looksLikePrescription(packRows), false)

  const splitRows = ['Telma', 'Telmisartan 40 mg', 'Store below 30 C'].map(parseLine)
  assert.equal(bestPackBrand(splitRows)?.name, 'Telma 40')
})

test('cleans Indian packaging suffixes and searches medicines by generic salt name', async () => {
  assert.equal(cleanIndianQuery('Pantoprazole Gastro-Resistant Tablets IP 40 mg'), 'Pantoprazole 40 mg')
  assert.equal(cleanIndianQuery('Metformin Hydrochloride Prolonged-Release 500 mg'), 'Metformin 500 mg')
  assert.equal(
    ocrMedicineHint([parseLine('Keep out of reach of children'), parseLine('Azithromycin Tablets IP 500 mg')]),
    'Azithromycin 500 mg',
  )
  const panto = await searchGenericSalts('Pantoprazole 40')
  assert.ok(panto.some((b) => b.name === 'Pantoprazole 40 mg (Generic)' && b.salts[0].name === 'Pantoprazole'))
  const azithro = await searchGenericSalts('Azithromycin 500 mg')
  assert.ok(azithro.some((b) => b.name === 'Azithromycin 500 mg (Generic)'))
  assert.ok(azithro.some((b) => b.name === 'Azithral 500'))
})

test('dose reminders fire 30 min before and follow up at/after time, and block >1 hr early taken', () => {
  const s = demo()
  s.day = '2026-12-16'
  const snap = snapshot(s)
  // 20:00 Glycomet 500 (b-0@20:00), 13:00 Shelcal 500 (b-1@13:00)
  // At 16:00 IST (10:30Z): 4 hours before 20:00 -> cannot mark 20:00 taken, while 13:00 (past) is still allowed.
  const at1600 = new Date('2026-12-16T10:30:00Z')
  assert.equal(canMarkTaken('20:00', s.day, at1600), false)
  assert.equal(canMarkTaken('13:00', s.day, at1600), true)
  assert.equal(opensAt('20:00'), '7:00 PM')
  assert.equal(opensAt('00:30'), '12:00 AM')

  // At 19:00 IST (13:30Z, exactly 1 hr before 20:00): Taken unlocks, no 30-min reminder yet.
  const at1900 = new Date('2026-12-16T13:30:00Z')
  assert.equal(canMarkTaken('20:00', s.day, at1900), true)
  assert.equal(inDoseWindow('20:00', 19 * 60), true)
  assert.equal(dueReminders(snap, at1900).some((g) => g.time === '20:00'), false)

  // At 19:30 IST (14:00Z, 30 min before 20:00): Stage 1 pre-reminder fires.
  const at1930 = new Date('2026-12-16T14:00:00Z')
  const pre = dueReminders(snap, at1930).find((g) => g.time === '20:00')
  assert.equal(pre?.stage, 'pre')
  assert.equal(pre?.minutesLeft, 30)

  // If pre-reminder bounced / unlogged, Stage 2 due reminder fires at 20:00 IST (14:30Z) and afterwards (20:30 IST).
  const at2000 = new Date('2026-12-16T14:30:00Z')
  const at2030 = new Date('2026-12-16T15:00:00Z')
  assert.equal(dueReminders(snap, at2000).find((g) => g.time === '20:00')?.stage, 'due')
  assert.equal(dueReminders(snap, at2030).find((g) => g.time === '20:00')?.stage, 'due')

  // If taken during the 30-min early reminder at 19:30, 20:00 follow-up does NOT fire.
  s.log['b-0@20:00'] = 'taken'
  const takenSnap = snapshot(s)
  assert.equal(dueReminders(takenSnap, at2000).some((g) => g.time === '20:00'), false)
  assert.equal(dueReminders(takenSnap, at2030).some((g) => g.time === '20:00'), false)
  assert.equal(sanitizePhone('+91 98000-00101'), '+919800000101')
  assert.equal(sanitizePhone('12345'), undefined)
  assert.ok(!spoken(takenSnap).includes('उदाहरण'))
})

test('schedule skips false alarms for slots earlier than added time, shows next follow-up, and supports doctor-approved alerts', () => {
  const s = demo()
  s.day = '2026-12-16'
  // Patient signs in at 17:00 IST (1020 mins) with a medicine scheduled for 08:00 & 20:00.
  s.prescriptions[0].medicines[0].added = { day: s.day, minutes: 17 * 60 } // Telma 40 @ 08:00
  s.prescriptions[1].medicines[0].added = { day: s.day, minutes: 17 * 60 } // Glycomet 500 @ 08:00 & 20:00
  const at1705 = new Date('2026-12-16T11:35:00Z') // 17:05 IST
  const snap = snapshot(s)

  assert.equal(isAddedAfterSlot(s.prescriptions[0].medicines[0], '08:00', s.day), true)
  assert.equal(isAddedAfterSlot(s.prescriptions[1].medicines[0], '20:00', s.day), false)
  // 08:00 must NOT ring due at 17:05 when added at 17:00
  assert.equal(dueReminders(snap, at1705).some((g) => g.time === '08:00'), false)
  // Next upcoming follow-up at 17:05 IST (with 13:00 past or logged) resolves to 20:00
  s.log['b-1@13:00'] = 'taken'
  const next = nextUpcomingDose(snapshot(s), at1705)
  assert.equal(next?.time, '20:00')
  assert.equal(next?.when, 'today')
  assert.equal(next?.minutesUntil, 175)

  // Approving an alerted medicine puts it into the tracker with flagged: true
  const baseHeldCount = schedule(snapshot(s)).held.size
  assert.ok(baseHeldCount > 0)
  const firstHeldId = [...schedule(snapshot(s)).held][0]
  s.approved = [firstHeldId]
  const approvedSched = schedule(snapshot(s))
  assert.equal(approvedSched.held.has(firstHeldId), false)
  assert.ok(approvedSched.groups.some((g) => g.items.some((i) => i.m.id === firstHeldId && i.flagged)))

  // Day archive keeps up to 30 days of dose adherence history, handles missing log safely, and speaks findings.
  s.history = Object.fromEntries(
    Array.from({ length: 32 }, (_, idx) => [`2026-11-${String((idx % 28) + 1).padStart(2, '0')}-${idx}`, { 'a-0@08:00': 'taken' as const }]),
  )
  const nextDay = archiveDay(s, '2026-12-17')
  assert.equal(Object.keys(nextDay.log).length, 0)
  assert.equal(Object.keys(nextDay.history ?? {}).length, 30)
  assert.equal(nextDay.history?.['2026-12-16']?.['b-1@13:00'], 'taken')
  const noLog = archiveDay({ ...s, log: undefined as never }, '2026-12-17')
  assert.deepEqual(noLog.log, {})
  assert.match(spokenReport(snapshot(s)), /चेतावनियाँ/)

  // Backup validation rejects malformed JSON payloads and accepts well-formed snapshots.
  assert.equal(validateBackup({ profile: { name: 'Asha' }, prescriptions: [{}] }), null)
  assert.equal(validateBackup({ profile: { name: 'Asha' }, prescriptions: [{ medicines: [{ dose: 0 }] }] }), null)
  const okBackup = validateBackup(s)
  assert.ok(okBackup && okBackup.demo === false && okBackup.profile.name === s.profile.name)
})
