import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  X,
  Volume2,
  Square,
  Check,
  ChevronRight,
  AlertTriangle,
  Copy,
  ShieldAlert,
  ArrowLeftRight,
  Gauge,
  UserRound,
  ArrowUpRight,
  Printer,
  Moon,
  Sunrise,
  Sun,
  Sunset,
  Clock3,
  ArrowRight,
  CircleCheck,
  CircleX,
  Bell,
  BellOff,
} from 'lucide-react'
import {
  canMarkTaken,
  clock,
  clockNow,
  dayLabel,
  dueReminders,
  inDoseWindow,
  isAddedAfterSlot,
  istMinutes,
  nextUpcomingDose,
  opensAt,
  timeOfDay,
  spoken,
  spokenReport,
  doseLabel,
  saltLabel,
  schedule,
  sexLabel,
  type Translate,
  type Snapshot,
  type Log,
} from './model'
import type { Finding } from './types'
import { findingReferences } from './safety'
import { speakHindi } from './voice'

export const Language = createContext<Translate>((en) => en)
export const useT = () => useContext(Language)
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const t = useT()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      aria-modal="true"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-content">
        <div className="modal-title">
          <h2>{title}</h2>
          <button className="icon" aria-label={t('Close', 'बंद करें')} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Voice({ data, text }: { data: Snapshot; text?: string }) {
  const t = useT(),
    [playing, set] = useState(false),
    [error, fail] = useState(false)
  const stop = useRef<() => void>(() => {})
  const script = text ?? spoken(data)
  const voiceGender = data.sex === 'female' ? 'female' : 'male'
  useEffect(() => {
    set(false)
    return () => stop.current()
  }, [script, voiceGender])
  function play() {
    if (playing) {
      stop.current()
      set(false)
      return
    }
    set(true)
    fail(false)
    stop.current = speakHindi(
      script,
      () => set(false),
      () => {
        set(false)
        fail(true)
      },
      voiceGender,
    )
  }
  return (
    <button
      className="listen"
      lang="hi"
      onClick={play}
      title={t('Read the schedule in Hindi', 'दवा सूची सुनें')}
    >
      {playing ? <Square size={14} fill="currentColor" /> : <Volume2 size={18} />}{' '}
      {playing ? 'रोकें' : error ? 'फिर कोशिश करें' : 'हिंदी में सुनें'}
    </button>
  )
}

export function chime(alarm = false) {
  try {
    const AudioCtx = window.AudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    void ctx.resume()
    const now = ctx.currentTime
    const notes = alarm
      ? [
          [0, 783.99],
          [0.2, 987.77],
          [0.42, 783.99],
          [0.64, 987.77],
        ]
      : [
          [0, 523.25],
          [0.18, 659.25],
        ]
    for (const [offset, freq] of notes) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = alarm ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(freq, now + offset)
      gain.gain.setValueAtTime(0.001, now + offset)
      gain.gain.exponentialRampToValueAtTime(alarm ? 0.25 : 0.15, now + offset + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + offset)
      osc.stop(now + offset + 0.3)
    }
    setTimeout(() => void ctx.close(), 1200)
  } catch {
    // Ignore audio blocks when autoplay is disallowed.
  }
}

export function activeReminders(data: Snapshot, now: Date, silenced: Record<string, number>) {
  return dueReminders(data, now).filter(
    (g) => (silenced[data.day + '@' + g.time + ':' + g.stage] ?? 0) <= now.getTime(),
  )
}

export function AlarmModal({
  data,
  slot,
  take,
  snooze,
  dismiss,
}: {
  data: Snapshot
  slot: ReturnType<typeof dueReminders>[number]
  take: (keys: string[]) => void
  snooze: (alertKey: string) => void
  dismiss: (alertKey: string) => void
}) {
  const t = useT()
  const [speaking, setSpeaking] = useState(false)
  const stopVoice = useRef<() => void>(() => {})
  const alertKey = data.day + '@' + slot.time + ':' + slot.stage
  useEffect(() => () => stopVoice.current(), [alertKey])
  function speakAlarm() {
    if (speaking) {
      stopVoice.current()
      setSpeaking(false)
      return
    }
    const items = slot.items
      .map(({ m }) => (m.brand.hindi || m.brand.name) + ', ' + doseLabel(m, true).replace('·', ', '))
      .join('। ')
    setSpeaking(true)
    stopVoice.current = speakHindi(
      'दवा लेने का समय हो गया है। ' + items + '।',
      () => setSpeaking(false),
      () => setSpeaking(false),
      data.sex === 'female' ? 'female' : 'male',
    )
  }
  return (
    <Modal title={t('Medicine alarm · ' + clock(slot.time), 'दवा का अलार्म · ' + clock(slot.time))} close={() => snooze(alertKey)}>
      <div className="alarm-hero">
        <span className="alarm-bell">
          <Bell size={28} />
        </span>
        <div>
          <strong>{t('Time to take your medicine', 'दवा लेने का समय हो गया है')}</strong>
          <p className="muted">
            {data.name} · {clock(slot.time)}
          </p>
        </div>
      </div>
      {slot.items.map(({ m, key }) => (
        <article className="detail dose-med" key={key}>
          {m.photo && <img className="med-thumb" src={m.photo} alt={m.brand.name} />}
          <div>
            <h3>
              {m.brand.name} {m.brand.hindi && <small lang="hi">· {m.brand.hindi}</small>}
            </h3>
            <p>
              {doseLabel(m)} / <span lang="hi">{doseLabel(m, true)}</span>
            </p>
          </div>
        </article>
      ))}
      <div className="spread">
        <button className="listen" lang="hi" onClick={speakAlarm}>
          {speaking ? <Square size={14} fill="currentColor" /> : <Volume2 size={18} />}{' '}
          {speaking ? 'रोकें' : 'हिंदी में सुनें'}
        </button>
        <button className="link" onClick={() => dismiss(alertKey)}>
          {t('Stop alarm', 'अलार्म बंद करें')}
        </button>
      </div>
      <div className="modal-foot alarm-actions">
        <button className="secondary" onClick={() => snooze(alertKey)}>
          {t('Snooze 10 min', '10 मिनट बाद')}
        </button>
        <button className="primary" onClick={() => take(slot.items.map((i) => i.key))}>
          <Check size={18} />
          {t('Mark taken', 'ली गई दर्ज करें')}
        </button>
      </div>
    </Modal>
  )
}

export function ReminderBanner({
  data,
  now,
  silenced,
  alarms,
  onToggleAlarms,
  take,
  dismiss,
}: {
  data: Snapshot
  now: Date
  silenced: Record<string, number>
  alarms: boolean
  onToggleAlarms: () => void
  take: (keys: string[]) => void
  dismiss: (slotKey: string) => void
}) {
  const t = useT()
  const active = activeReminders(data, now, silenced).filter((g) => !alarms || g.stage === 'pre')
  if (!active.length) return null
  return (
    <section className="card reminder" aria-label={t('Dose reminders', 'दवा का अलार्म')}>
      {active.map((g) => {
        const alertKey = data.day + '@' + g.time + ':' + g.stage
        const names = g.items.map(({ m }) => t(m.brand.name, m.brand.hindi || m.brand.name)).join(', ')
        return (
          <div className="spread" key={alertKey}>
            <div>
              <strong>
                <Bell size={16} /> {clock(g.time)} · {names}{' '}
                <span className="pill due">
                  {g.stage === 'pre'
                    ? t('In ' + g.minutesLeft + ' min', g.minutesLeft + ' मिनट में')
                    : t('Due now', 'अभी का समय')}
                </span>
              </strong>
              <p className="muted">
                {g.stage === 'pre'
                  ? t(
                      '30-min early reminder. Taking up to 1 hr early counts as taken and cancels the follow-up alarm.',
                      '30 मिनट पहले की याद। 1 घंटे पहले तक दवा लेना मान्य है और अगला अलार्म बंद हो जाएगा।',
                    )
                  : t(
                      'Scheduled time reached. Turn on Alarms for ringing alerts or mark taken once you take your medicine.',
                      'दवा का समय हो गया है। अलार्म की आवाज़ के लिए अलार्म चालू करें या दवा लेने के बाद ली गई दर्ज करें।',
                    )}
              </p>
            </div>
            <div className="actions">
              {!alarms && g.stage === 'due' && (
                <button className="alarm" onClick={onToggleAlarms}>
                  <Bell size={15} />
                  {t('Turn on alarm', 'अलार्म चलाएँ')}
                </button>
              )}
              <button className="secondary" onClick={() => dismiss(alertKey)}>
                {t('Dismiss', 'बंद करें')}
              </button>
              <button className="primary" onClick={() => take(g.items.map((i) => i.key))}>
                <Check size={16} />
                {t('Mark taken', 'ली गई दर्ज करें')}
              </button>
            </div>
          </div>
        )
      })}
    </section>
  )
}

export function SafetyNote() {
  const t = useT()
  return (
    <div className="safety-note">
      <ShieldAlert size={18} />
      <span>
        {t(
          'These checks cover selected medicines and risks. Ask your doctor or pharmacist before changing any medicine.',
          'जाँच कुछ दवाओं और जोखिमों तक सीमित है। दवा में कोई भी बदलाव करने से पहले डॉक्टर या फ़ार्मासिस्ट से पूछें।',
        )}
      </span>
    </div>
  )
}

function findingLabel(f: Finding, t: Translate) {
  if (f.kind === 'profile') return t(f.title, f.titleHi)
  return {
    limit: t('Daily dose exceeded', 'दैनिक सीमा पार'),
    interaction: t('Drug interaction', 'दवाओं का परस्पर असर'),
    duplicate: t('Duplicate salt', 'एक ही घटक दो बार'),
  }[f.kind]
}
export function AlertCard({ data, open }: { data: Snapshot; open: (id?: string) => void }) {
  const t = useT()
  const findings = data.findings.slice().sort((a, b) => a.severity.localeCompare(b.severity))
  return (
    <section className="card alerts">
      <div className="cardtop">
        <h2>
          <ShieldAlert />
          {t('Safety alerts', 'सुरक्षा चेतावनियाँ')} <span className="count">{findings.length}</span>
        </h2>
        <button className="link" onClick={() => open()}>
          {t('View report', 'रिपोर्ट देखें')}
          <ArrowUpRight size={17} />
        </button>
      </div>
      <div className="alertlist">
        {findings.slice(0, 3).map((f) => {
          const meds = data.medicines.filter((m) => f.medicineIds.includes(m.id))
          const Icon = {
            limit: Gauge,
            interaction: ArrowLeftRight,
            duplicate: Copy,
            profile: UserRound,
          }[f.kind]
          const names = meds.map((m) => t(m.brand.name, m.brand.hindi || m.brand.name))
          return (
            <button key={f.id} onClick={() => open(f.id)} className={'alert ' + f.severity}>
              <span className="alerticon">
                <Icon size={22} />
              </span>
              <span className="alertbody">
                <span className="alerttitle">
                  {findingLabel(f, t)}
                  <span className={'pill ' + f.severity}>
                    {f.severity === 'high' ? t('High', 'गंभीर') : t('Moderate', 'मध्यम')}
                  </span>
                </span>
                <span className="reason">
                  {f.kind === 'limit' ? (
                    <>
                      {t(f.salt!, ' ' + f.titleHi.split(' की ')[0])} · {f.total?.toLocaleString('en-IN')}{' '}
                      {f.unit}
                      {t('/day', '/दिन')}{' '}
                      <span className="small-dim">
                        ({t('limit', 'सीमा')} {f.limit?.toLocaleString('en-IN')} {f.unit})
                      </span>
                    </>
                  ) : (
                    names.join(f.kind === 'interaction' ? ' + ' : ' & ')
                  )}
                  {f.kind === 'duplicate' ? ' · ' + t(f.salt!, f.titleHi.split(' दोहराई')[0]) : ''}
                </span>
              </span>
              <ChevronRight className="chev" size={19} />
            </button>
          )
        })}
      </div>
      {!findings.length && (
        <div className="empty">
          {t(
            'No flags in the checks performed. Other risks are possible.',
            'सीमित जाँच में कोई चेतावनी नहीं मिली। अन्य जोखिम हो सकते हैं।',
          )}
        </div>
      )}
      {findings.length > 3 && (
        <button className="link" onClick={() => open()}>
          + {findings.length - 3} {t('more alerts', 'अन्य चेतावनियाँ')}
        </button>
      )}
      <div className="alerts-foot">
        <AlertTriangle size={17} />
        {t('Review flagged medicines with your doctor.', 'चिह्नित दवाओं की जाँच डॉक्टर से करवाएँ।')}
      </div>
    </section>
  )
}

export function Report({
  data,
  focus,
  onToggleApprove,
  close,
}: {
  data: Snapshot
  focus?: string
  onToggleApprove?: (medicineId: string) => void
  close: () => void
}) {
  const t = useT()
  const approvedIds = new Set(data.approved ?? [])
  return (
    <Modal title={t('Safety report', 'सुरक्षा रिपोर्ट')} close={close} wide>
      <div className="spread">
        <div>
          <b>{data.name}</b>
          {data.sex && ' · ' + sexLabel(data.sex, t('', 'hi') === 'hi')}
          <br />
          {dayLabel(data.day, t('', 'hi') === 'hi')}
          {!!data.conditions?.length && (
            <div className="chips">
              {data.conditions.map((c) => (
                <span className="chip" key={c}>
                  {c}
                </span>
              ))}
            </div>
          )}
          {!!data.allergies?.length && (
            <div className="chips">
              {data.allergies.map((a) => (
                <span className="pill high" key={a}>
                  {t('Allergy: ', 'एलर्जी: ')}
                  {a}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="actions">
          <Voice data={data} text={spokenReport(data)} />
          <button className="secondary" onClick={() => window.print()}>
            <Printer size={17} />
            {t('Print / PDF', 'प्रिंट / PDF')}
          </button>
        </div>
      </div>
      <SafetyNote />
      {data.findings
        .slice()
        .sort((a, b) => Number(b.id === focus) - Number(a.id === focus))
        .map((f) => {
          const involved = data.medicines.filter((m) => f.medicineIds.includes(m.id))
          const refs = findingReferences(f, involved, data.country ?? 'IN', t)
          return (
            <article className="detail" key={f.id}>
              <div className="alerttitle">
                {t(f.title, f.titleHi)}{' '}
                <span className={'pill ' + f.severity}>
                  {f.severity === 'high' ? t('High', 'गंभीर') : t('Moderate', 'मध्यम')}
                </span>
              </div>
              <p>{t(f.reason, f.reasonHi)}</p>
              {involved.map((m) => {
                const isApproved = approvedIds.has(m.id)
                return (
                  <div className="breakdown approve-row" key={m.id}>
                    <div>
                      <strong>{m.brand.name}</strong>{' '}
                      <span>
                        {saltLabel(m.brand)} × {m.dose} × {m.times.length}
                        {t('/day', '/दिन')}
                      </span>
                    </div>
                    {onToggleApprove && (
                      <div className="actions">
                        {isApproved ? (
                          <>
                            <span className="pill taken">
                              {t('In schedule (Doctor approved)', 'समय-सारणी में (डॉक्टर स्वीकृत)')}
                            </span>
                            <button
                              type="button"
                              className="link"
                              onClick={() => onToggleApprove(m.id)}
                            >
                              {t('Remove', 'हटाएँ')}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => onToggleApprove(m.id)}
                          >
                            <Check size={14} />
                            {t('Doctor approved — add to schedule', 'डॉक्टर ने स्वीकृत किया — समय-सारणी में जोड़ें')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
              {refs.length > 0 && (
                <div className="refs">
                  {refs.map((ref) => (
                    <a key={ref.url} href={ref.url} target="_blank" rel="noreferrer">
                      {ref.label} ↗
                    </a>
                  ))}
                </div>
              )}
            </article>
          )
        })}
      <h3>
        {t('Medicines reviewed', 'जाँची गई दवाएँ')} ({data.medicines.length})
      </h3>
      {data.medicines.map((m) => (
        <div className="breakdown" key={m.id}>
          <strong>{m.brand.name}</strong>
          <span>
            {saltLabel(m.brand)} · {m.dose} × {m.times.length}
            {t('/day', '/दिन')} {m.through && t('through ', 'अंतिम दिन ') + m.through}
          </span>
        </div>
      ))}
      <p className="muted">
        {t(
          'This is a screening summary. Dose checks cover selected adult daily limits only. No checks for allergies, duration, spacing or as-needed doses.',
          'यह प्रारंभिक जाँच है। केवल कुछ दवाओं की वयस्क दैनिक सीमा जाँची जाती है। एलर्जी, अवधि, अंतराल या ज़रूरत पर ली जाने वाली खुराक की जाँच नहीं होती।',
        )}
      </p>
    </Modal>
  )
}

const periodIcons = { morning: Sunrise, noon: Sun, evening: Sunset, night: Moon }
function period(time: string, t: Translate) {
  const { style, en, hi } = timeOfDay(time)
  return { icon: periodIcons[style], title: t(en, hi), style }
}
type SProps = {
  data: Snapshot
  now?: Date
  alarms?: boolean
  onToggleAlarms?: () => void
  go?: (time?: string) => void
  log?: (key: string, value?: Log[string]) => void
  onApprove?: (medicineId: string) => void
  focus?: string
  report?: () => void
}
function formatRemaining(mins: number, t: Translate) {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h && m) return t(`${h}h ${m}m`, `${h} घंटे ${m} मिनट`)
  if (h) return t(`${h}h`, `${h} घंटे`)
  return t(`${m} min`, `${m} मिनट`)
}
export function Schedule({ data, now, alarms, onToggleAlarms, go, log, onApprove, focus, report }: SProps) {
  const t = useT()
  const [zoomPhoto, setZoomPhoto] = useState<{ url: string; name: string }>()
  const [statusMsg, setStatusMsg] = useState('')
  const { groups, held, total, taken } = schedule(data)
  const nowMinutes = istMinutes(now)
  const next = nextUpcomingDose(data, now)
  const pc = total ? Math.round((taken / total) * 100) : 0
  const compact = !!go
  useEffect(() => {
    if (focus)
      document.getElementById('time' + focus)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focus])
  const shown = groups.slice(0, compact ? 4 : undefined)
  const heldMeds = data.medicines.filter((m) => held.has(m.id))
  return (
    <section className={'card schedule ' + (compact ? 'compact' : 'full')}>
      <div className="cardtop">
        <h2>
          <Clock3 />
          {compact ? t('Today’s schedule', 'आज की दवाएँ') : t('Daily schedule', 'दैनिक दवा सूची')}
        </h2>
        <div className="actions">
          {log && onToggleAlarms && (
            <button
              className={'alarm ' + (alarms ? 'on' : '')}
              onClick={onToggleAlarms}
              aria-pressed={alarms}
            >
              {alarms ? <Bell size={16} /> : <BellOff size={16} />}
              {alarms ? t('Alarms on', 'अलार्म चालू') : t('Reminders', 'अलार्म')}
            </button>
          )}
          <Voice data={data} />
        </div>
      </div>
      {!compact && (
        <div className="spread">
          <span>
            {data.name} · {data.day} · {clockNow(now)} IST
          </span>
          <button
            className="icon"
            onClick={() => window.print()}
            aria-label={t('Print schedule', 'सूची प्रिंट करें')}
          >
            <Printer size={18} />
          </button>
        </div>
      )}
      {next && (
        <div className="next-dose" role="status">
          <strong>
            {next.when === 'now'
              ? t('Due right now', 'अभी की खुराक')
              : next.when === 'tomorrow'
                ? t('Next follow-up · Tomorrow ' + clock(next.time), 'अगली खुराक · कल ' + clock(next.time))
                : t(
                    'Next upcoming · ' + clock(next.time) + ' (in ' + formatRemaining(next.minutesUntil, t) + ')',
                    'अगली खुराक · ' + clock(next.time) + ' (' + formatRemaining(next.minutesUntil, t) + ' में)',
                  )}
          </strong>{' '}
          <span>· {next.items.map(({ m }) => t(m.brand.name, m.brand.hindi || m.brand.name)).join(', ')}</span>
        </div>
      )}
      {held.size > 0 && (
        <div className="notice alert-schedule">
          <strong>
            {t('Needs doctor review before taking', 'लेने से पहले डॉक्टर से पूछें')} · {held.size}{' '}
            {held.size === 1 ? t('medicine', 'दवा') : t('medicines', 'दवाएँ')}
          </strong>
          {compact ? (
            <p className="muted">
              {heldMeds.map((m) => t(m.brand.name, m.brand.hindi || m.brand.name)).join(', ')}{' '}
              —{' '}
              <button type="button" className="link" onClick={report}>
                {t('Review alerts', 'चेतावनियाँ देखें')} →
              </button>
            </p>
          ) : (
            <div className="held-list">
              {heldMeds.map((m) => {
                const medFinding = data.findings.find((f) => f.medicineIds.includes(m.id))
                return (
                  <div className="dose held-row" key={m.id}>
                    <div>
                      <strong>{t(m.brand.name, m.brand.hindi || m.brand.name)}</strong>{' '}
                      {medFinding && (
                        <span className={'pill ' + medFinding.severity}>
                          {t(medFinding.title, medFinding.titleHi)}
                        </span>
                      )}
                      <br />
                      <span className="muted">
                        {m.times.map(clock).join(', ')} · {doseLabel(m)}
                      </span>
                    </div>
                    <div className="actions">
                      <button type="button" className="link" onClick={report}>
                        {t('View alert', 'चेतावनी देखें')}
                      </button>
                      {onApprove && (
                        <button type="button" className="secondary" onClick={() => onApprove(m.id)}>
                          <Check size={15} />
                          {t('Doctor approved — include in schedule', 'डॉक्टर ने स्वीकृत किया — जोड़ें')}
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
      {!!total && (
        <div className="progress">
          <div className="spread">
            <span>
              {t(taken + ' of ' + total + ' doses taken', total + ' में से ' + taken + ' खुराक ली गईं')}
            </span>
            <strong>{pc}%</strong>
          </div>
          <progress max={100} value={pc} />
        </div>
      )}
      {!total && (
        <div className="empty">
          {t(
            'No doses to track. Review all alerts with your doctor.',
            'अभी कोई खुराक सूची में नहीं है। डॉक्टर से चेतावनियाँ जाँचें।',
          )}
        </div>
      )}
      <div className="times">
        {shown.map(({ time, items }) => {
          const { icon: Icon, title, style } = period(time, t)
          const done = items.every((i) => i.state === 'taken'),
            missed = items.some((i) => i.state === 'missed'),
            dueNow = !!log && items.some((i) => !i.state) && inDoseWindow(time, nowMinutes),
            allowTaken = !log || canMarkTaken(time, data.day, now)
          const line = (
            <>
              <span className={'sun ' + style}>
                <Icon size={21} />
              </span>
              <span className="time-name">
                {title}
                {dueNow && !compact && <span className="pill due">{t('±1 hr', '±1 घंटा')}</span>}
              </span>
              <span className="time-hour">{clock(time)}</span>
              <span className="time-num">
                {items.length} {items.length === 1 ? t('medicine', 'दवा') : t('medicines', 'दवाएँ')}
              </span>
            </>
          )
          return compact ? (
            <button className="timerow" key={time} onClick={() => go(time)}>
              {line}
              {done ? (
                <CircleCheck className="done" size={19} />
              ) : missed ? (
                <CircleX className="miss" size={19} />
              ) : (
                <ChevronRight size={18} />
              )}
            </button>
          ) : (
            <div
              className={'slot ' + (time === focus ? 'focus' : '') + (dueNow ? ' due' : '')}
              id={'time' + time}
              key={time}
            >
              <div className="timerow">{line}</div>
              {items.map(({ m, key, state, flagged }) => {
                const afterAdded = !state && isAddedAfterSlot(m, time, data.day)
                const flaggedFinding = flagged ? data.findings.find((f) => f.medicineIds.includes(m.id)) : undefined
                return (
                <div className="dose" key={key}>
                  <div className="dose-med">
                    {m.photo && (
                      <button
                        type="button"
                        className="thumb-btn"
                        aria-label={t('View photo of ' + m.brand.name, m.brand.name + ' की तस्वीर देखें')}
                        onClick={() => setZoomPhoto({ url: m.photo!, name: m.brand.name })}
                      >
                        <img className="med-thumb" src={m.photo} alt={m.brand.name} />
                      </button>
                    )}
                    <div>
                      <h3>
                        {m.brand.name} {m.brand.hindi && <small lang="hi">· {m.brand.hindi}</small>}{' '}
                        {flagged && (
                          <button type="button" className="pill moderate" onClick={report}>
                            {t('Safety alert · Doctor confirmed', 'सुरक्षा चेतावनी · डॉक्टर द्वारा स्वीकृत')}
                            {flaggedFinding ? ' · ' + t(flaggedFinding.title, flaggedFinding.titleHi) : ''}
                          </button>
                        )}
                      </h3>
                      <span>
                        {doseLabel(m)} <span lang="hi">/ {doseLabel(m, true)}</span>
                      </span>
                      {afterAdded && (
                        <p className="muted">
                          {t(
                            'Added after this slot time today — starts on next scheduled dose.',
                            'इस समय के बाद जोड़ा गया — अगली तय खुराक से अलार्म चलेगा।',
                          )}
                        </p>
                      )}
                      {m.through && (
                        <p className="muted">
                          {t('Through ', 'अंतिम दिन ')}
                          {m.through}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="actions">
                    {state ? (
                      <>
                        <span className={'pill ' + state}>
                          {state === 'taken' ? t('Taken', 'ली गई') : t('Missed', 'छूट गई')}
                        </span>
                        {log && (
                          <button
                            className="link"
                            onClick={() => {
                              log(key)
                              setStatusMsg(t('Marked undone', 'रिकॉर्ड वापस लिया गया'))
                            }}
                          >
                            {t('Undo', 'वापस लें')}
                          </button>
                        )}
                      </>
                    ) : log ? (
                      <>
                        {!allowTaken && (
                          <span className="muted" id={'opens-' + key}>
                            {t('Opens ' + opensAt(time), opensAt(time) + ' से')}
                          </span>
                        )}
                        <button
                          className="secondary"
                          onClick={() => {
                            log(key, 'missed')
                            setStatusMsg(t(m.brand.name + ' marked missed', m.brand.name + ' छूट गई दर्ज'))
                          }}
                        >
                          {t('Missed', 'छूट गई')}
                        </button>
                        <button
                          className="primary"
                          disabled={!allowTaken}
                          aria-describedby={!allowTaken ? 'opens-' + key : undefined}
                          title={
                            allowTaken
                              ? undefined
                              : t(
                                  'Cannot mark taken more than 1 hour early.',
                                  '1 घंटे से पहले दवा ली गई दर्ज नहीं कर सकते।',
                                )
                          }
                          onClick={() => {
                            log(key, 'taken')
                            setStatusMsg(t(m.brand.name + ' marked taken', m.brand.name + ' ली गई दर्ज'))
                          }}
                        >
                          <Check size={16} />
                          {t('Taken', 'ली गई')}
                        </button>
                      </>
                    ) : (
                      <span className="muted">{t('Pending', 'बाकी है')}</span>
                    )}
                  </div>
                </div>
              )})}
            </div>
          )
        })}
      </div>
      {compact ? (
        <button className="link schedlink" onClick={() => go()}>
          {t('View full schedule', 'पूरी सूची देखें')} <ArrowRight size={17} />
        </button>
      ) : (
        <>
          {!!Object.keys(data.history ?? {}).length && total > 0 && (
            <div className="adherence-history">
              <strong>{t('Recent daily adherence', 'पिछले दिनों का रिकॉर्ड')}</strong>
              <div className="chips">
                {Object.entries({ ...(data.history ?? {}), [data.day]: data.log })
                  .sort(([a], [b]) => a.localeCompare(b))
                  .slice(-7)
                  .map(([d, dLog]) => {
                    const doneCount = Object.values(dLog).filter((v) => v === 'taken').length
                    const pct = Math.min(100, Math.round((doneCount / total) * 100))
                    return (
                      <span className="chip" key={d}>
                        {d.slice(5)} · {pct}%
                      </span>
                    )
                  })}
              </div>
            </div>
          )}
          <SafetyNote />
        </>
      )}
      <span className="visually-hidden" aria-live="polite">
        {statusMsg}
      </span>
      {zoomPhoto && (
        <Modal title={zoomPhoto.name} close={() => setZoomPhoto(undefined)} wide>
          <img className="photo" src={zoomPhoto.url} alt={zoomPhoto.name} />
        </Modal>
      )}
    </section>
  )
}
