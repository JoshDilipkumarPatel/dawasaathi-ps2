import type { Brand, Country, Doctor, LabReport, Profile, Medicine, Finding, Sex } from './types.ts'
import { matchBrand } from './catalog.ts'
import { checkSafety } from './safety.ts'

export type Prescription = {
  id: string
  name: string
  date?: string
  photo?: string
  doctor?: Doctor
  medicines: Medicine[]
}
export type Log = Record<string, 'taken' | 'missed'>
export type RecordSet = {
  profile: Profile
  prescriptions: Prescription[]
  reports?: LabReport[]
  doctors?: Doctor[]
  approved?: string[]
  alignmentFindings?: Finding[]
  history?: Record<string, Log>
  day: string
  log: Log
  demo: boolean
}
export type Snapshot = {
  name: string
  sex?: Sex
  country?: Country
  conditions?: string[]
  allergies?: string[]
  approved?: string[]
  history?: Record<string, Log>
  demo: boolean
  day: string
  medicines: Medicine[]
  findings: Finding[]
  log: Log
}
export type Page = 'overview' | 'prescriptions' | 'schedule' | 'caregiver'
export type Translate = (en: string, hi: string) => string
export const blankProfile: Profile = {
  name: '',
  age: 0,
  sex: undefined,
  city: '',
  country: 'IN',
  kidney: false,
  liver: false,
  pregnant: false,
  conditions: [],
}
export function validateBackup(raw: unknown): RecordSet | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const p = r.profile as Record<string, unknown> | undefined
  if (!p || typeof p.name !== 'string' || !p.name.trim() || !Array.isArray(r.prescriptions)) return null
  for (const rx of r.prescriptions) {
    if (!rx || typeof rx !== 'object' || !Array.isArray((rx as Record<string, unknown>).medicines)) return null
    for (const m of (rx as { medicines: unknown[] }).medicines) {
      if (!m || typeof m !== 'object') return null
      const med = m as Record<string, unknown>
      const b = med.brand as Record<string, unknown> | undefined
      if (
        !b ||
        typeof b.name !== 'string' ||
        !Array.isArray(b.salts) ||
        !Array.isArray(med.times) ||
        typeof med.dose !== 'number' ||
        !Number.isFinite(med.dose) ||
        med.dose <= 0
      )
        return null
    }
  }
  const day = typeof r.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.day) ? r.day : today()
  const log = r.log && typeof r.log === 'object' && !Array.isArray(r.log) ? (r.log as Log) : {}
  return { ...(r as RecordSet), day, log, demo: false }
}
export function today(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(now)
}
export function istMinutes(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
  return h * 60 + m
}
export function slotMinutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}
export function inDoseWindow(time: string, nowMinutes: number, windowMinutes = 60) {
  return Math.abs(nowMinutes - slotMinutes(time)) <= windowMinutes
}
export function canMarkTaken(time: string, day: string, now = new Date(), earlyMinutes = 60) {
  if (day !== today(now)) return day < today(now)
  return istMinutes(now) >= slotMinutes(time) - earlyMinutes
}
export function opensAt(time: string, earlyMinutes = 60) {
  const mins = Math.max(0, slotMinutes(time) - earlyMinutes)
  return clock(String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0'))
}
export function dayLabel(date: string, hindi = false) {
  return new Intl.DateTimeFormat(hindi ? 'hi-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(date))
}
export function clock(time: string) {
  const h = +time.slice(0, 2)
  return (h % 12 || 12) + ':' + time.slice(3) + (h >= 12 ? ' PM' : ' AM')
}
export function clockNow(now = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now)
}
export function sanitizePhone(phone?: string) {
  if (!phone) return undefined
  const clean = phone.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '')
  const digits = clean.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 ? clean : undefined
}
export function sexLabel(sex: Sex | undefined, hi = false) {
  if (!sex) return ''
  return hi
    ? { male: 'पुरुष', female: 'महिला', other: 'अन्य' }[sex]
    : { male: 'Male', female: 'Female', other: 'Other' }[sex]
}
const periods = {
  morning: { style: 'morning', en: 'Morning', hi: 'सुबह' },
  noon: { style: 'noon', en: 'Afternoon', hi: 'दोपहर' },
  evening: { style: 'evening', en: 'Evening', hi: 'शाम' },
  night: { style: 'night', en: 'Night', hi: 'रात' },
} as const

export function timeOfDay(time: string) {
  const hour = Number(time.slice(0, 2))
  if (hour < 5 || hour >= 21) return periods.night
  if (hour < 12) return periods.morning
  if (hour < 17) return periods.noon
  return periods.evening
}
export function saltLabel(b: Brand) {
  return b.salts.map((s) => s.name + ' ' + s.amount + ' ' + s.unit).join(' + ')
}
export function doseLabel(m: Medicine, hi = false) {
  const capsule = m.brand.form?.toLowerCase().includes('cap')
  const unit = hi
    ? capsule
      ? 'कैप्सूल'
      : 'गोली'
    : (capsule ? 'capsule' : 'tablet') + (m.dose > 1 ? 's' : '')
  const food = hi
    ? (
        { 'After food': 'खाने के बाद', 'Before food': 'खाने से पहले', 'With food': 'खाने के साथ' } as Record<
          string,
          string
        >
      )[m.note] || m.note
    : m.note
  return m.dose + ' ' + unit + (food ? ' · ' + food : '')
}
export function demo(): RecordSet {
  function rx(id: string, name: string, doctor: Doctor, rows: string[][]): Prescription {
    return {
      id,
      name,
      doctor,
      medicines: rows.map(([brand, note, ...times], i) => ({
        id: id + '-' + i,
        rx: id,
        brand: matchBrand(brand)!,
        dose: 1,
        note,
        times,
      })),
    }
  }
  return {
    demo: true,
    profile: {
      name: 'Rameshwar Sharma',
      age: 72,
      sex: 'male',
      city: 'Indore',
      country: 'IN',
      kidney: false,
      liver: false,
      pregnant: false,
    },
    day: today(),
    log: { 'a-0@08:00': 'taken', 'a-1@08:00': 'taken', 'b-0@08:00': 'taken' },
    prescriptions: [
      rx('a', 'Cardiology', { name: 'Dr. Meera Kulkarni', phone: '+91 98000 00101' }, [
        ['Telma 40', 'After food', '08:00'],
        ['Amlong 5', '', '08:00'],
        ['Clopilet 75', 'After food', '08:00'],
        ['Atorva 10', '', '22:00'],
      ]),
      rx('b', 'General medicine', { name: 'Dr. Rajesh Verma', phone: '+91 98000 00102' }, [
        ['Glycomet 500', 'With food', '08:00', '20:00'],
        ['Shelcal 500', 'After food', '13:00'],
        ['Dolo 650', '', '06:00', '12:00', '18:00', '23:30'],
      ]),
      rx('c', 'Family clinic', { name: 'Dr. Sunita Joshi', phone: '+91 98000 00103' }, [
        ['Crocin 500', '', '08:00', '14:00', '20:00'],
        ['Omez 20', 'Before food', '07:30'],
      ]),
    ],
  }
}
export function snapshot(data: RecordSet): Snapshot {
  const medicines = data.prescriptions
    .flatMap((r, i) =>
      r.medicines.map((m) => ({
        ...m,
        photo: m.photo || r.photo || (data.demo ? `/samples/rx${i + 1}.png` : undefined),
      })),
    )
    .filter((m) => !m.through || m.through >= data.day)
  const localFindings = checkSafety(medicines, data.profile, data.demo ? [] : data.reports)
  const findings = [...localFindings]
  for (const extra of data.demo ? [] : (data.alignmentFindings ?? [])) {
    if (!findings.some((f) => f.id === extra.id)) findings.push(extra)
  }
  return {
    name: data.profile.name,
    sex: data.profile.sex,
    country: data.profile.country ?? 'IN',
    conditions: data.profile.conditions ?? [],
    allergies: data.profile.allergies ?? [],
    approved: data.approved ?? [],
    history: data.history ?? {},
    demo: data.demo,
    day: data.day,
    medicines,
    findings,
    log: data.log,
  }
}
export function archiveDay(current: RecordSet, nextDay: string): RecordSet {
  const curLog = current.log ?? {}
  const history = { ...(current.history ?? {}) }
  if (Object.keys(curLog).length > 0) history[current.day] = { ...curLog }
  const kept = Object.entries(history)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-30)
  return {
    ...current,
    day: nextDay,
    log: current.day === nextDay ? curLog : {},
    history: Object.fromEntries(kept),
  }
}
export function isAddedAfterSlot(m: Medicine, time: string, day: string) {
  return !!m.added && m.added.day === day && slotMinutes(time) < m.added.minutes - 15
}
export function schedule(s: Snapshot) {
  const flagged = new Set(s.findings.flatMap((f) => f.medicineIds))
  const approved = new Set(s.approved ?? [])
  const held = new Set([...flagged].filter((id) => !approved.has(id)))
  const active = s.medicines.filter((m) => !held.has(m.id))
  const times = [...new Set(active.flatMap((m) => m.times))].sort()
  const groups = times.map((time) => ({
    time,
    items: active
      .filter((m) => m.times.includes(time))
      .map((m) => {
        const key = m.id + '@' + time
        return { m, key, state: s.log[key], flagged: flagged.has(m.id) }
      }),
  }))
  const all = groups.flatMap((g) => g.items)
  // A later safety flag must never erase a previously reported missed dose.
  const missed = s.medicines
    .flatMap((m) => m.times.map((time) => ({ m, key: m.id + '@' + time })))
    .filter((d) => s.log[d.key] === 'missed')
  return {
    groups,
    held,
    flagged,
    missed,
    taken: all.filter((d) => d.state === 'taken').length,
    total: all.length,
  }
}
export function dueReminders(s: Snapshot, now = new Date(), preMinutes = 30) {
  if (s.day !== today(now)) return []
  const nowMinutes = istMinutes(now)
  const out: {
    time: string
    stage: 'pre' | 'due'
    minutesLeft: number
    items: ReturnType<typeof schedule>['groups'][number]['items']
  }[] = []
  for (const g of schedule(s).groups) {
    const items = g.items.filter((i) => !i.state && !isAddedAfterSlot(i.m, g.time, s.day))
    if (!items.length) continue
    const diff = nowMinutes - slotMinutes(g.time)
    if (diff >= -preMinutes && diff < 0) out.push({ time: g.time, stage: 'pre', minutesLeft: -diff, items })
    else if (diff >= 0) out.push({ time: g.time, stage: 'due', minutesLeft: 0, items })
  }
  return out
}
export function nextUpcomingDose(s: Snapshot, now = new Date()) {
  const { groups } = schedule(s)
  if (!groups.length) return undefined
  const isToday = s.day === today(now)
  const nowMinutes = istMinutes(now)
  if (isToday) {
    for (const g of groups) {
      const pending = g.items.filter((i) => !i.state && !isAddedAfterSlot(i.m, g.time, s.day))
      if (!pending.length) continue
      const diff = slotMinutes(g.time) - nowMinutes
      if (diff >= -60) {
        return {
          time: g.time,
          items: pending,
          when: (diff <= 0 ? 'now' : 'today') as 'now' | 'today' | 'tomorrow',
          minutesUntil: Math.max(0, diff),
        }
      }
    }
  }
  for (const g of groups) {
    const continuing = g.items.filter((i) => !i.m.through || i.m.through > s.day)
    if (continuing.length) {
      return {
        time: g.time,
        items: continuing,
        when: 'tomorrow' as const,
        minutesUntil: Math.max(1, 24 * 60 - nowMinutes + slotMinutes(g.time)),
      }
    }
  }
  return undefined
}
export function spoken(s: Snapshot, now = new Date()) {
  const { groups, held } = schedule(s)
  const lines = ['आज की दवा सूची।']
  const upcoming = nextUpcomingDose(s, now)
  if (upcoming) {
    const h = +upcoming.time.slice(0, 2)
    const min = +upcoming.time.slice(3)
    const medsText = upcoming.items.map(({ m }) => m.brand.hindi || m.brand.name).join(', ')
    const whenText =
      upcoming.when === 'now'
        ? 'अभी की खुराक'
        : upcoming.when === 'tomorrow'
          ? 'अगली खुराक कल'
          : 'अगली खुराक आज'
    lines.push(
      `${whenText} ${timeOfDay(upcoming.time).hi} ${h % 12 || 12} बजे${min ? ' ' + min + ' मिनट' : ''} है: ${medsText}।`,
    )
  }
  if (held.size) {
    const names = s.medicines.filter((m) => held.has(m.id)).map((m) => m.brand.hindi || m.brand.name)
    lines.push(
      'इन दवाओं की जाँच डॉक्टर से कराएँ। ' +
        names.join(', ') +
        '। इन्हें याद दिलाने वाली सूची से अलग रखा है। डॉक्टर से पूछे बिना दवा न बदलें।',
    )
  }
  for (const { time, items } of groups) {
    const h = +time.slice(0, 2),
      min = +time.slice(3)
    lines.push(timeOfDay(time).hi + ' ' + (h % 12 || 12) + ' बजे ' + (min ? min + ' मिनट' : '') + '।')
    for (const { m, state, flagged } of items)
      lines.push(
        (m.brand.hindi || m.brand.name) +
          ', ' +
          doseLabel(m, true).replace('·', ', ') +
          (flagged ? ', डॉक्टर द्वारा स्वीकृत चेतावनी सहित' : '') +
          (state === 'taken' ? ', ली गई' : state === 'missed' ? ', छूट गई' : '') +
          '।',
      )
  }
  return lines.join(' ')
}
export function spokenReport(s: Snapshot) {
  if (!s.findings.length) {
    return 'सुरक्षा जाँच में कोई मुख्य चेतावनी नहीं मिली। फिर भी दवा में बदलाव करने से पहले डॉक्टर या फ़ार्मासिस्ट से पूछें।'
  }
  const lines = [`सुरक्षा रिपोर्ट। ${s.findings.length} चेतावनियाँ मिली हैं।`]
  for (const f of s.findings) {
    lines.push(f.titleHi + '। ' + f.reasonHi)
  }
  lines.push('दवा बंद करने या बदलने से पहले अपने डॉक्टर से बात करें।')
  return lines.join(' ')
}
