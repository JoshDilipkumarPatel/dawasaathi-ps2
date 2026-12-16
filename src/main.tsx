import { useState, useMemo, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { get, set as store } from 'idb-keyval'
import {
  LayoutGrid,
  CalendarDays,
  CalendarClock,
  UsersRound,
  Files,
  FileText,
  ChevronDown,
  Plus,
  ScanLine,
  Languages,
  ChevronRight,
  Pill,
  MapPin,
  RefreshCw,
  ListChecks,
  Search,
  Check,
} from 'lucide-react'
import { Lookup } from './Lookup'
import {
  Language,
  useT,
  AlarmModal,
  AlertCard,
  Modal,
  ReminderBanner,
  Report,
  Schedule,
  SafetyNote,
  activeReminders,
  chime,
} from './ui'
import { Review } from './Review'
import { Strip, type StripScan } from './Strip'
import { ProfileFields } from './ProfileFields'
import { Prescriptions, PrescriptionDetail, Doctors, LabReports } from './Prescriptions'
import { Caregiver, Remote, SharePanel } from './Caregiver'
import { useSharing } from './useSharing'
import { checkReportAlignmentRemote } from './ocr'
import {
  archiveDay,
  clock,
  dayLabel,
  demo,
  istMinutes,
  saltLabel,
  schedule,
  sexLabel,
  snapshot,
  today,
  type Log,
  type Page,
  type Prescription,
  type RecordSet,
  type Translate,
} from './model'
import type { Doctor, Profile } from './types'
import type { Share } from './share'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/noto-sans-devanagari'
import './style.css'

const storage = 'dawasaathi-v1'
window.addEventListener('hashchange', () => location.reload())
const sharePath = location.hash.startsWith('#care/') ? location.hash.slice(6).split('/') : null
const wordmark = (
  <span className="logo">
    <img src="/mark.svg" alt="" />
    <span>
      Dawa<span>Saathi</span>
    </span>
  </span>
)

const blankProfile: Profile = {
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

type Stored = { patient: RecordSet; share?: Share; signedIn?: boolean }
type Panel = 'lookup' | 'add' | 'add-report' | 'strip' | 'report' | 'profile' | 'detail' | 'edit' | 'reset'
function App({ initial }: { initial: Stored }) {
  const [hi, toggle] = useState(() => {
    try {
      return localStorage.getItem('lang') === 'hi'
    } catch {
      return false
    }
  })
  const t: Translate = (en, hindi) => (hi ? hindi : en)
  const [signedIn, setSignedIn] = useState(!!initial.signedIn)
  const [loginDraft, setLoginDraft] = useState<Profile>(
    initial.patient.demo ? blankProfile : initial.patient.profile,
  )
  const [page, navigate] = useState<Page>('overview')
  const [patient, change] = useState(initial.patient)
  const [panel, modal] = useState<Panel>(),
    [focus, target] = useState<string>(),
    [rx, choose] = useState<Prescription>(),
    [pendingScan, setPendingScan] = useState<StripScan>()
  const [profile, update] = useState(patient.profile)
  const data = useMemo(() => snapshot(patient), [patient])
  const [saveError, warn] = useState(false)
  const [revokeError, setRevokeError] = useState(false)
  const [alarms, setAlarms] = useState(() => {
    try {
      return localStorage.getItem('alarms') === '1'
    } catch {
      return false
    }
  })
  const [now, setNow] = useState(() => new Date())
  const [silenced, setSilenced] = useState<Record<string, number>>({})
  const alerted = useRef(new Set<string>())
  const plan = useMemo(() => schedule(data), [data])
  const activeDue = useMemo(
    () => (alarms ? activeReminders(data, now, silenced).filter((g) => g.stage === 'due') : []),
    [alarms, data, now, silenced],
  )
  const { share, working, offline, toggleShare } = useSharing(initial.share, data)
  const tabs: [Page, string, typeof LayoutGrid][] = [
    ['overview', t('Overview', 'सारांश'), LayoutGrid],
    ['prescriptions', t('Prescriptions', 'पर्चे'), Files],
    ['schedule', t('Schedule', 'समय सूची'), CalendarClock],
    ['caregiver', t('Caregiver', 'परिवार'), UsersRound],
  ]
  const p = patient.profile
  const fullName = patient.demo && hi && p.name === 'Rameshwar Sharma' ? 'रामेश्वर शर्मा' : p.name
  const close = () => {
    setPendingScan(undefined)
    modal(undefined)
  }
  function go(next: Page, time?: string) {
    close()
    navigate(next)
    target(time)
    window.scrollTo({ top: 0 })
  }
  function openReport(id?: string) {
    target(id)
    modal('report')
  }
  function showRx(item: Prescription) {
    choose(item)
    modal('detail')
  }
  function mark(key: string, state?: Log[string]) {
    change((current) => {
      const rolled = archiveDay(current, today())
      const log = { ...rolled.log }
      if (state) log[key] = state
      else delete log[key]
      return {
        ...rolled,
        log,
        history: { ...(rolled.history ?? {}), [rolled.day]: log },
      }
    })
  }
  function markMany(keys: string[], state: Log[string]) {
    change((current) => {
      const rolled = archiveDay(current, today())
      const log = { ...rolled.log }
      for (const key of keys) log[key] = state
      return {
        ...rolled,
        log,
        history: { ...(rolled.history ?? {}), [rolled.day]: log },
      }
    })
  }
  function snoozeAlarm(alertKey: string) {
    alerted.current.delete(alertKey)
    setSilenced((s) => ({ ...s, [alertKey]: now.getTime() + 10 * 60_000 }))
  }
  function dismissAlarm(alertKey: string) {
    setSilenced((s) => ({ ...s, [alertKey]: Number.MAX_SAFE_INTEGER }))
  }
  function toggleAlarms() {
    const next = !alarms
    setAlarms(next)
    try {
      localStorage.setItem('alarms', next ? '1' : '0')
    } catch {
      // Reminder preference still works for this session when storage is blocked.
    }
    if (next) {
      chime(activeReminders(data, now, silenced).some((g) => g.stage === 'due'))
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'default')
          void Notification.requestPermission()
      } catch {
        // Ignore Notification errors on restricted browsers.
      }
    }
  }
  useEffect(() => {
    document.documentElement.lang = hi ? 'hi' : 'en'
    try {
      localStorage.setItem('lang', hi ? 'hi' : 'en')
    } catch {
      // Language selection still works for this session when storage is blocked.
    }
  }, [hi])
  useEffect(() => {
    if (sharePath) return
    async function save() {
      try {
        // shortcut: photos live inline in dawasaathi-v1 (~1-2MB per 4 pages); split to a blob store if multi-page sets grow
        await store(storage, { patient, share, signedIn })
        warn(false)
      } catch {
        warn(true)
      }
    }
    void save()
  }, [patient, share, signedIn])
  useEffect(() => {
    if (sharePath) return
    function roll() {
      const current = new Date()
      const day = today(current)
      setNow(current)
      change((s) => (s.day === day ? s : archiveDay(s, day)))
    }
    const timer = setInterval(roll, 15000)
    window.addEventListener('focus', roll)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', roll)
    }
  }, [])
  useEffect(() => {
    if (sharePath || !alarms) return
    let rang = false
    for (const g of activeReminders(data, now, silenced)) {
      const alertKey = data.day + '@' + g.time + ':' + g.stage
      if (alerted.current.has(alertKey)) continue
      alerted.current.add(alertKey)
      if (!rang) {
        rang = true
        chime(g.stage === 'due')
      }
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const names = g.items.map(({ m }) => (hi ? m.brand.hindi || m.brand.name : m.brand.name)).join(', ')
          const title =
            g.stage === 'pre'
              ? t('Medicine in ' + g.minutesLeft + ' min', g.minutesLeft + ' मिनट में दवा का समय')
              : t('Medicine alarm', 'दवा का अलार्म')
          new Notification(title, {
            body: clock(g.time) + ' · ' + names,
            tag: alertKey,
          })
        }
      } catch {
        // Ignore Notification errors on restricted environments.
      }
    }
  }, [alarms, data, now, silenced, hi])
  useEffect(() => {
    if (sharePath || !alarms || panel || !activeDue.length) return
    const ring = setInterval(() => chime(true), 3500)
    return () => clearInterval(ring)
  }, [alarms, panel, activeDue.length])
  const alignKey = useMemo(() => {
    if (sharePath || patient.demo || !data.medicines.length || !(patient.reports?.length ?? 0)) return ''
    const medSig = data.medicines.map((m) => m.brand.name + ':' + m.brand.salts.map((s) => s.name).join(',')).join('|')
    const repSig = (patient.reports ?? []).map((r) => [r.id, r.reportDate || '', ...r.conditions].join(',')).join('|')
    return medSig + '::' + repSig + '::' + (patient.profile.conditions ?? []).join(',')
  }, [patient.demo, patient.reports, patient.profile.conditions, data.medicines])
  useEffect(() => {
    if (!alignKey) {
      if (!patient.demo && patient.alignmentFindings?.length) {
        change((cur) => (cur.alignmentFindings?.length ? { ...cur, alignmentFindings: [] } : cur))
      }
      return
    }
    let active = true
    void checkReportAlignmentRemote(data.medicines, patient.reports ?? [], patient.profile).then((found) => {
      if (!active) return
      change((cur) => {
        const prev = cur.alignmentFindings ?? []
        if (!found.length && !prev.length) return cur
        return { ...cur, alignmentFindings: found }
      })
    })
    return () => {
      active = false
    }
  }, [alignKey])
  async function replace(next: RecordSet, nextPanel?: Panel, nextSignedIn = true) {
    if (
      share &&
      (!next.prescriptions.some((p) => patient.prescriptions.some((r) => r.id === p.id)) ||
        panel === 'reset' ||
        !nextSignedIn)
    ) {
      try {
        await toggleShare()
      } catch {
        setRevokeError(true)
        return
      }
    }
    try {
      await store(storage, { patient: next, share, signedIn: nextSignedIn })
    } catch {
      // useEffect below surfaces the storage warning banner.
    }
    change(next)
    setSignedIn(nextSignedIn)
    navigate('overview')
    target(undefined)
    modal(nextPanel)
    window.scrollTo({ top: 0 })
  }
  function signIn(nextProfile: Profile, nextPanel?: Panel) {
    const next: RecordSet = {
      demo: false,
      profile: nextProfile,
      day: today(),
      log: {},
      prescriptions: [],
      reports: [],
      doctors: [],
    }
    void replace(next, nextPanel, true)
  }
  function addDoctor(doctor: Doctor) {
    change((cur) => ({ ...cur, doctors: [...(cur.doctors ?? []), doctor] }))
  }
  function deleteDoctor(id: string) {
    change((cur) => ({ ...cur, doctors: (cur.doctors ?? []).filter((d) => d.id !== id) }))
  }
  function deleteReport(id: string) {
    change((cur) => ({ ...cur, reports: (cur.reports ?? []).filter((r) => r.id !== id) }))
  }
  function toggleApproveMedicine(id: string) {
    change((cur) => {
      const prev = cur.approved ?? []
      return {
        ...cur,
        approved: prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      }
    })
  }
  const language = (
    <button
      className="language"
      onClick={() => toggle(!hi)}
      aria-label={t('Switch to Hindi', 'Switch to English')}
    >
      <Languages size={18} />
      {t('हिन्दी', 'English')}
    </button>
  )
  return (
    <Language.Provider value={t}>
      <header className="top">
        <div className="shell bar">
          <button className="brand" disabled={!!sharePath || !signedIn} onClick={() => go('overview')}>
            {wordmark}
          </button>
          {!sharePath && signedIn && (
            <nav>
              {tabs.map(([key, label, Icon]) => (
                <button
                  key={key}
                  aria-current={page === key ? 'page' : undefined}
                  aria-describedby={key === 'caregiver' && plan.missed.length > 0 ? 'caregiver-missed' : undefined}
                  onClick={() => go(key)}
                >
                  <Icon size={18} />
                  {label}
                  {key === 'caregiver' && plan.missed.length > 0 && <i className="signal" aria-hidden="true" />}
                </button>
              ))}
              {plan.missed.length > 0 && (
                <span id="caregiver-missed" className="visually-hidden">
                  {t(plan.missed.length + ' missed doses', plan.missed.length + ' खुराकें छूट गईं')}
                </span>
              )}
            </nav>
          )}
          <div className="bar-end">
            {language}
            {!sharePath && signedIn && (
              <>
                <span className="divider" />
                <button
                  className="profilebtn"
                  aria-label={t('Edit patient profile', 'प्रोफ़ाइल बदलें')}
                  onClick={() => {
                    update(p)
                    modal('profile')
                  }}
                >
                  <span className={patient.demo ? 'avatar' : 'initial'}>
                    {!patient.demo && p.name.charAt(0)}
                  </span>
                  <ChevronDown size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      {sharePath ? (
        <Remote path={sharePath} />
      ) : !signedIn ? (
        <main className="shell stack narrow">
          <section className="card">
            <div className="cardtop">
              <h1>{t('Patient sign-in', 'मरीज़ लॉगिन')}</h1>
            </div>
            <p>
              {t(
                'Enter patient details first so DawaSaathi can tailor clinical checks, local regulatory links, and the Hindi voice to the patient.',
                'सही सुरक्षा जाँच, स्थानीय सरकारी स्रोत और हिंदी आवाज़ के लिए पहले मरीज़ की जानकारी भरें।',
              )}
            </p>
            <p className="muted">
              {t(
                'Covers daily dose limits, salt duplicates, drug interactions, allergy checks, and bilingual alarms.',
                'दैनिक खुराक सीमा, समान घटक, दवाओं के परस्पर असर, एलर्जी जाँच और हिंदी अलार्म शामिल हैं।',
              )}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                signIn(loginDraft, 'add')
              }}
            >
              <ProfileFields profile={loginDraft} set={setLoginDraft} compact />
              {(!loginDraft.name.trim() ||
                !loginDraft.sex ||
                !Number.isInteger(loginDraft.age) ||
                loginDraft.age < 1 ||
                loginDraft.age > 125) && (
                <p className="muted" role="note">
                  {t(
                    'Enter Name, Age (1–125), and Sex marked with * to continue.',
                    'आगे बढ़ने के लिए * से चिह्नित नाम, उम्र (1–125) और लिंग भरें।',
                  )}
                </p>
              )}
              <div className="modal-foot">
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    !loginDraft.name.trim() ||
                    !loginDraft.sex ||
                    !Number.isInteger(loginDraft.age) ||
                    loginDraft.age < 1 ||
                    loginDraft.age > 125
                  }
                  onClick={() => signIn(loginDraft, undefined)}
                >
                  {t('Continue to dashboard', 'डैशबोर्ड खोलें')}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    !loginDraft.name.trim() ||
                    !loginDraft.sex ||
                    !Number.isInteger(loginDraft.age) ||
                    loginDraft.age < 1 ||
                    loginDraft.age > 125
                  }
                  onClick={() => signIn(loginDraft, 'add-report')}
                >
                  <Plus size={18} />
                  {t('Sign in & add lab report', 'लॉगिन करें और रिपोर्ट जोड़ें')}
                </button>
                <button
                  className="primary"
                  disabled={
                    !loginDraft.name.trim() ||
                    !loginDraft.sex ||
                    !Number.isInteger(loginDraft.age) ||
                    loginDraft.age < 1 ||
                    loginDraft.age > 125
                  }
                >
                  <Plus size={18} />
                  {t('Sign in & add prescriptions', 'लॉगिन करें और पर्चे जोड़ें')}
                </button>
              </div>
            </form>
          </section>
          <section className="card spread sample-bar">
            <div>
              <strong>{t('Want to inspect a full sample prescription set first?', 'पहले एक भरा हुआ नमूना केस देखना चाहते हैं?')}</strong>
              <p className="muted">
                {t(
                  'Loads Rameshwar Sharma (72, Male, Indore) with 3 prescriptions and 9 medicines.',
                  'रामेश्वर शर्मा (72, पुरुष, इंदौर) के 3 पर्चे और 9 दवाएँ लोड करता है।',
                )}
              </p>
            </div>
            <button className="secondary" onClick={() => void replace(demo(), undefined, true)}>
              {t('Open sample patient', 'नमूना मरीज़ खोलें')}
            </button>
          </section>
        </main>
      ) : (
        <main className={'shell stack ' + (page === 'overview' ? '' : 'subpage')}>
          {saveError && (
            <div role="alert">
              {t('Storage not available. Changes will be lost on reload.', 'ब्राउज़र में सहेज नहीं पाए।')}
            </div>
          )}
          {offline && share && (
            <div role="alert">
              {t(
                'Caregiver update failed. Check your connection.',
                'परिवार को जानकारी नहीं मिली। इंटरनेट जाँचें।',
              )}
            </div>
          )}
          {page === 'overview' ? (
            <>
              <section className="hero">
                <img src="/indore.png" alt="" />
                <div className="herocontent">
                  <div className="date">
                    <CalendarDays size={16} />
                    {dayLabel(patient.day, hi)}
                  </div>
                  <h1>
                    {t('Namaste, ', 'नमस्ते, ')}
                    {fullName.trim().split(/\s+/)[0]}
                    <span className="bang">!</span>
                  </h1>
                  <div className="summary">
                    <span>
                      <Pill size={17} />
                      {data.medicines.length} {t('medicines', 'दवाएँ')}
                    </span>
                    <i />
                    <span>
                      <Files size={17} />
                      {patient.prescriptions.length} {t('prescriptions', 'पर्चे')}
                    </span>
                    {p.city && (
                      <>
                        <i />
                        <span>
                          <MapPin size={16} />
                          {patient.demo && hi && p.city === 'Indore' ? 'इंदौर' : p.city}
                        </span>
                      </>
                    )}
                  </div>
                  {(() => {
                    const chips: string[] = [...(p.conditions ?? [])]
                    if (p.kidney && !chips.some((c) => /kidney|renal|dialysis/i.test(c)))
                      chips.unshift(t('Kidney condition', 'गुर्दे की समस्या'))
                    if (p.liver && !chips.some((c) => /liver|hepatic|sgpt|sgot/i.test(c)))
                      chips.unshift(t('Liver condition', 'लिवर की समस्या'))
                    if (p.pregnant && p.sex !== 'male' && !chips.some((c) => /pregnan|antenatal/i.test(c)))
                      chips.unshift(t('Pregnancy', 'गर्भावस्था'))
                    for (const a of p.allergies ?? []) chips.push(t('Allergy: ' + a, 'एलर्जी: ' + a))
                    return (
                      !!chips.length && (
                        <div className="chips hero-chips">
                          {chips.map((c) => (
                            <span className="chip" key={c}>
                              {c}
                            </span>
                          ))}
                        </div>
                      )
                    )
                  })()}
                  <div className="actions">
                    {patient.prescriptions.length > 0 ? (
                      <div className="split-action">
                        <button className="primary" onClick={() => go('prescriptions')}>
                          <Files size={18} />
                          {t('View prescriptions', 'पर्चे देखें')} ({patient.prescriptions.length})
                        </button>
                        <button
                          className="primary split-plus"
                          aria-label={t('Add prescriptions', 'पर्चे जोड़ें')}
                          title={t('Add prescriptions', 'पर्चे जोड़ें')}
                          onClick={() => modal('add')}
                        >
                          <Plus size={19} />
                        </button>
                      </div>
                    ) : (
                      <button className="primary" onClick={() => modal('add')}>
                        <Plus size={20} />
                        {t('Add prescriptions', 'पर्चे जोड़ें')}
                      </button>
                    )}
                    {!patient.demo && (patient.reports?.length ?? 0) > 0 ? (
                      <div className="split-action">
                        <button
                          className="secondary"
                          onClick={() =>
                            document
                              .getElementById('lab-reports-card')
                              ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          }
                        >
                          <FileText size={18} />
                          {t('View lab report', 'रिपोर्ट देखें')} ({patient.reports!.length})
                        </button>
                        <button
                          className="secondary split-plus"
                          aria-label={t('Add lab report', 'रिपोर्ट जोड़ें')}
                          title={t('Add lab report', 'रिपोर्ट जोड़ें')}
                          onClick={() => modal('add-report')}
                        >
                          <Plus size={18} />
                        </button>
                      </div>
                    ) : (
                      <button className="secondary" onClick={() => modal('add-report')}>
                        <Plus size={19} />
                        {t('Add lab report', 'रिपोर्ट जोड़ें')}
                      </button>
                    )}
                    <button className="secondary" onClick={() => modal('strip')}>
                      <ScanLine size={19} />
                      {t('Check strip', 'स्ट्रिप जाँचें')}
                    </button>
                  </div>
                </div>
              </section>
              <ReminderBanner
                data={data}
                now={now}
                silenced={silenced}
                alarms={alarms}
                onToggleAlarms={toggleAlarms}
                take={(keys) => markMany(keys, 'taken')}
                dismiss={dismissAlarm}
              />
              <div className="columns">
                <AlertCard data={data} open={openReport} />
                <Schedule
                  data={data}
                  now={now}
                  alarms={alarms}
                  onToggleAlarms={toggleAlarms}
                  log={mark}
                  onApprove={toggleApproveMedicine}
                  report={() => openReport()}
                  go={(time) => go('schedule', time)}
                />
              </div>
              <Prescriptions
                data={patient}
                open={showRx}
                show={() => go('prescriptions')}
                onAdd={() => modal('add')}
              />
              <div className="columns records-row">
                <LabReports
                  reports={patient.demo ? [] : patient.reports ?? []}
                  onAdd={() => modal('add-report')}
                  onDelete={deleteReport}
                />
                <Doctors
                  prescriptions={patient.prescriptions}
                  reports={patient.demo ? [] : patient.reports}
                  doctors={patient.demo ? [] : patient.doctors}
                  familyDoctor={patient.profile.familyDoctor}
                  onAddDoctor={addDoctor}
                  onDeleteDoctor={deleteDoctor}
                />
              </div>
            </>
          ) : (
            <>
              <div className="pagetitle spread">
                <div>
                  <p>
                    {fullName} · {p.age} {t('years', 'वर्ष')}
                    {p.sex && ' · ' + sexLabel(p.sex, hi)} {p.city && '· ' + p.city}
                  </p>
                  <h1>{tabs.find((v) => v[0] === page)?.[1]}</h1>
                </div>
                {page === 'prescriptions' ? (
                  <div className="actions">
                    <button className="primary" onClick={() => modal('add')}>
                      <Plus size={18} />
                      {t('Add prescriptions', 'पर्चे जोड़ें')}
                    </button>
                    <button className="secondary" onClick={() => modal('add-report')}>
                      <Plus size={18} />
                      {t('Add lab report', 'रिपोर्ट जोड़ें')}
                    </button>
                  </div>
                ) : (
                  <button className="secondary" onClick={() => openReport()}>
                    <ListChecks size={18} />
                    {t('Safety report', 'सुरक्षा रिपोर्ट')}
                  </button>
                )}
              </div>
              {page === 'prescriptions' && (
                <>
                  <Prescriptions data={patient} open={showRx} />
                  <LabReports
                    reports={patient.demo ? [] : patient.reports ?? []}
                    onAdd={() => modal('add-report')}
                    onDelete={deleteReport}
                  />
                  <Doctors
                    prescriptions={patient.prescriptions}
                    reports={patient.demo ? [] : patient.reports}
                    doctors={patient.demo ? [] : patient.doctors}
                    familyDoctor={patient.profile.familyDoctor}
                    onAddDoctor={addDoctor}
                    onDeleteDoctor={deleteDoctor}
                  />
                  <section className="card">
                    <div className="cardtop">
                      <h2>
                        <Pill />
                        {t('All medicines', 'सभी दवाएँ')} ({data.medicines.length})
                      </h2>
                      <div className="actions">
                        <button className="link" onClick={() => modal('lookup')}>
                          <Search size={17} />
                          {t('Look up a brand', 'ब्रांड खोजें')}
                        </button>
                        <button className="link" onClick={() => modal('strip')}>
                          <ScanLine size={18} />
                          {t('Check strip', 'स्ट्रिप जाँचें')}
                        </button>
                      </div>
                    </div>
                    {data.medicines.map((m) => (
                      <button
                        className="med"
                        key={m.id}
                        onClick={() => showRx(patient.prescriptions.find((p) => p.id === m.rx)!)}
                      >
                        <span>
                          <strong>{m.brand.name}</strong> <small>{m.brand.hindi}</small>
                          <br />
                          {saltLabel(m.brand)}
                        </span>
                        <span>
                          {m.dose} × {m.times.length} {t('per day', 'प्रति दिन')}
                        </span>
                        {plan.held.has(m.id) ? (
                          <span className="pill high">{t('Review', 'जाँचें')}</span>
                        ) : (
                          <span />
                        )}
                        <ChevronRight size={18} />
                      </button>
                    ))}
                  </section>
                </>
              )}
              {page === 'schedule' && (
                <>
                  <ReminderBanner
                    data={data}
                    now={now}
                    silenced={silenced}
                    alarms={alarms}
                    onToggleAlarms={toggleAlarms}
                    take={(keys) => markMany(keys, 'taken')}
                    dismiss={dismissAlarm}
                  />
                  <Schedule
                    data={data}
                    now={now}
                    alarms={alarms}
                    onToggleAlarms={toggleAlarms}
                    focus={focus}
                    log={mark}
                    onApprove={toggleApproveMedicine}
                    report={() => openReport()}
                  />
                </>
              )}
              {page === 'caregiver' && (
                <>
                  <SharePanel share={share} working={working} toggleShare={toggleShare} />
                  <Caregiver data={data} report={() => openReport()} />
                </>
              )}
            </>
          )}
          <footer>
            {page !== 'schedule' && page !== 'caregiver' && <SafetyNote />}
            <div className="actions">
              <button className="link" onClick={() => modal('reset')}>
                <RefreshCw size={14} />
                {t('Switch patient / reset', 'मरीज़ बदलें / रीसेट करें')}
              </button>
              <a href="/data/credits.txt" target="_blank" rel="noreferrer">
                {t('Data credits', 'डेटा स्रोत')}
              </a>
            </div>
          </footer>
          {revokeError && (
            <Modal
              title={t('Sharing is still active', 'लिंक अभी सक्रिय है')}
              close={() => setRevokeError(false)}
            >
              <p>
                {t(
                  'Could not revoke the caregiver link. Your existing records are unchanged. Check your connection and retry saving.',
                  'परिवार का लिंक बंद नहीं हो सका। पुराने रिकॉर्ड सुरक्षित हैं। इंटरनेट जाँचें और फिर सहेजें।',
                )}
              </p>
            </Modal>
          )}
          {panel === 'profile' && (
            <Modal title={t('Patient profile', 'मरीज़ की प्रोफ़ाइल')} close={close}>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  change({ ...patient, profile })
                  close()
                }}
              >
                <ProfileFields profile={profile} set={update} />
                <p>
                  {t(
                    'Age and selected conditions are included in the safety checks. Unselected conditions are not checked.',
                    'उम्र और चुनी गई स्थितियाँ जाँच में शामिल हैं। अन्य स्थितियों की जाँच नहीं होगी।',
                  )}
                </p>
                <div className="record-tools">
                  <strong className="muted">{t('Backup & patient data', 'डेटा बैकअप और रीसेट')}</strong>
                  <div className="actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        const blob = new Blob([JSON.stringify(patient, null, 2)], { type: 'application/json' })
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `dawasaathi-${patient.profile.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'backup'}-${today()}.json`
                        a.click()
                        URL.revokeObjectURL(url)
                      }}
                    >
                      {t('Export backup', 'बैकअप डाउनलोड')}
                    </button>
                    <label className="secondary">
                      {t('Import backup', 'बैकअप लोड करें')}
                      <input
                        className="visually-hidden"
                        type="file"
                        accept=".json,application/json"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          if (!file) return
                          try {
                            const parsed = JSON.parse(await file.text()) as RecordSet
                            if (!parsed?.profile?.name || !Array.isArray(parsed.prescriptions)) return
                            update(parsed.profile)
                            void replace(archiveDay({ ...parsed, demo: false }, today()), undefined, true)
                          } catch {
                            // Ignore malformed backup file cleanly
                          }
                        }}
                      />
                    </label>
                    <button type="button" className="link" onClick={() => modal('reset')}>
                      {t('Clear & reset', 'हटाएँ और रीसेट करें')}
                    </button>
                  </div>
                </div>
                <div className="modal-foot">
                  <button type="button" className="secondary" onClick={close}>
                    {t('Cancel', 'रद्द करें')}
                  </button>
                  <button className="primary" disabled={!profile.name.trim() || !profile.sex}>
                    <Check size={18} />
                    {t('Save profile', 'सहेजें')}
                  </button>
                </div>
              </form>
            </Modal>
          )}
          {panel === 'reset' && (
            <Modal title={t('Switch patient or reset?', 'मरीज़ बदलें या रीसेट करें?')} close={close}>
              <p>
                {t(
                  'Return to the patient sign-in window, or clear current records and load the built-in sample patient case.',
                  'मरीज़ लॉगिन स्क्रीन पर जाएँ, या मौजूदा रिकॉर्ड हटाकर नमूना मरीज़ का डेटा लोड करें।',
                )}
              </p>
              <div className="modal-foot">
                <button className="secondary" onClick={close}>
                  {t('Cancel', 'रद्द करें')}
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    setLoginDraft(blankProfile)
                    void replace(
                      { demo: false, profile: blankProfile, day: today(), log: {}, prescriptions: [] },
                      undefined,
                      false,
                    )
                  }}
                >
                  {t('Sign out', 'लॉगआउट')}
                </button>
                <button className="primary" onClick={() => void replace(demo(), undefined, true)}>
                  {t('Load sample patient', 'नमूना मरीज़ लोड करें')}
                </button>
              </div>
            </Modal>
          )}
          {!panel && activeDue[0] && (
            <AlarmModal
              data={data}
              slot={activeDue[0]}
              take={(keys) => markMany(keys, 'taken')}
              snooze={snoozeAlarm}
              dismiss={dismissAlarm}
            />
          )}
          {panel === 'report' && (
            <Report data={data} focus={focus} onToggleApprove={toggleApproveMedicine} close={close} />
          )}
          {panel === 'add' && (
            <Review current={patient} initialScan={pendingScan} close={close} save={replace} />
          )}
          {panel === 'add-report' && (
            <Review
              current={patient}
              mode="report"
              initialScan={pendingScan}
              close={close}
              save={replace}
            />
          )}
          {panel === 'lookup' && <Lookup close={close} />}
          {panel === 'strip' && (
            <Strip
              data={data}
              close={close}
              onSortPrescription={(scan) => {
                setPendingScan(scan)
                modal(scan.kind === 'report' ? 'add-report' : 'add')
              }}
              onAddMedicine={({ brand, dose, times, note, photo }) => {
                const day = today()
                const rxId = crypto.randomUUID()
                const newRx: Prescription = {
                  id: rxId,
                  name: t('Scanned medicine', 'स्कैन की गई दवा'),
                  photo,
                  medicines: [
                    {
                      id: crypto.randomUUID(),
                      rx: rxId,
                      added: { day, minutes: istMinutes() },
                      photo,
                      brand,
                      dose,
                      times,
                      note,
                    },
                  ],
                }
                const base = archiveDay({ ...patient, demo: false }, day)
                void replace({
                  ...base,
                  prescriptions: patient.demo ? [newRx] : [...base.prescriptions, newRx],
                })
              }}
            />
          )}
          {panel === 'edit' && rx && (
            <Review current={patient} editing={rx} close={close} save={replace} />
          )}
          {panel === 'detail' && rx && (
            <PrescriptionDetail rx={rx} patient={patient} close={close} edit={() => modal('edit')} />
          )}
        </main>
      )}
    </Language.Provider>
  )
}
async function init() {
  let saved: Stored | undefined
  try {
    if (!sharePath) saved = await get<Stored>(storage)
  } catch {
    // IndexedDB.open may throw synchronously. The save effect shows a warning.
  }
  const initial = saved ?? { patient: demo(), signedIn: false }
  if (initial.patient.day !== today()) initial.patient = archiveDay(initial.patient, today())
  if ('serviceWorker' in navigator && !location.port.startsWith('517') && !navigator.webdriver) {
    void navigator.serviceWorker.register('/sw.js').catch(() => {})
  }
  createRoot(document.getElementById('root')!).render(<App initial={initial} />)
}
void init()
