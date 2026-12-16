import { useEffect, useRef, useState } from 'react'
import { Check, FileImage, FileText, Plus, ScanLine, X, ZoomIn, ChevronLeft } from 'lucide-react'
import { analyzeReport, lookupHospitalPhoneRemote, readPrescriptionPages, parseLine, type ReportInsights } from './ocr'
import type { LabReport, Medicine, Profile } from './types'
import { blankProfile, demo, istMinutes, saltLabel, today, type Prescription, type RecordSet } from './model'
import { Modal, useT } from './ui'
import { photo, PhotoButtons, samplePhoto } from './photos'
import { addConditionLabel, ChipField, ProfileFields } from './ProfileFields'
import { MedicineLine, draft, valid, toBrand, type Draft } from './MedicineLine'
import type { StripScan } from './Strip'

type PageDraft = {
  id: string
  kind: 'rx' | 'medicine' | 'report'
  name: string
  doctorName: string
  doctorPhone: string
  hospital?: string
  docDate?: string
  photo: string
  rows: Draft[]
  report?: ReportInsights
  checked?: boolean
}
function editPage(p: Prescription): PageDraft {
  return {
    id: p.id,
    kind: 'rx',
    name: p.name,
    doctorName: p.doctor?.name ?? '',
    doctorPhone: p.doctor?.phone ?? '',
    hospital: p.doctor?.specialty ?? '',
    docDate: p.date,
    photo: p.photo || '',
    checked: true,
    rows: p.medicines.map((m) => ({
      ...m,
      manual: !m.brand.source,
      sourceCrop: m.photo && m.photo !== p.photo ? m.photo : undefined,
      crop: '',
      raw: '',
      name: m.brand.name,
      strength: '',
      dose: String(m.dose),
      confirmed: true,
    })),
  }
}
function mergeReportProfile(prev: Profile, report?: ReportInsights): Profile {
  if (!report) return prev
  let conditions = prev.conditions ?? []
  for (const c of report.conditions) conditions = addConditionLabel(conditions, c)
  return {
    ...prev,
    liver: prev.liver || report.liver,
    kidney: prev.kidney || report.kidney,
    pregnant: prev.pregnant || !!report.pregnant,
    sex: prev.sex ?? report.sex,
    conditions,
  }
}

export function Review({
  current,
  editing,
  initialScan,
  mode = 'rx',
  provider: initialProvider,
  close,
  save,
}: {
  current: RecordSet
  editing?: Prescription
  initialScan?: StripScan
  mode?: 'rx' | 'report'
  provider?: string
  close: () => void
  save: (s: RecordSet) => void
}) {
  const t = useT(),
    [profile, setProfile] = useState(() =>
      mergeReportProfile(
        current.demo && !initialScan ? blankProfile : current.profile,
        initialScan?.kind === 'report' ? initialScan.report : undefined,
      ),
    )
  const [photos, setPhotos] = useState<string[]>(() => (initialScan ? [initialScan.photo] : [])),
    [sample, setSample] = useState(false)
  const [pages, setPages] = useState<PageDraft[]>(() =>
    editing
      ? [editPage(editing)]
      : initialScan
        ? [
            {
              id: crypto.randomUUID(),
              kind: initialScan.kind,
              name:
                initialScan.kind === 'report'
                  ? t('Lab report ', 'जाँच रिपोर्ट ') + ((current.reports?.length ?? 0) + 1)
                  : initialScan.kind === 'medicine'
                    ? initialScan.rows[0]?.name || t('Scanned medicine', 'स्कैन की गई दवा')
                    : 'Rx ' + (current.prescriptions.length + 1),
              doctorName: initialScan.doctor?.name ?? '',
              doctorPhone: initialScan.doctor?.phone ?? '',
              hospital: initialScan.doctor?.specialty ?? '',
              photo: initialScan.photo,
              report: initialScan.report,
              rows: initialScan.rows.map(draft),
            },
          ]
        : [],
  ),
    [index, select] = useState(0)
  const [busy, progress] = useState(''),
    [error, fail] = useState(''),
    [zoom, enlarge] = useState('')
  const [provider, setProvider] = useState(initialProvider ?? ''),
    [remote, consent] = useState(false)
  const [removed, undo] = useState<Draft[]>([]),
    [append, addMode] = useState(() => !current.demo && current.prescriptions.length > 0)
  useEffect(() => {
    if (initialProvider !== undefined) {
      setProvider(initialProvider)
      return
    }
    fetch('/api/read')
      .then((res) => res.json())
      .then((v) => setProvider(v.provider || ''))
      .catch(() => {})
  }, [initialProvider])
  const page = pages[index]
  const changePage = (fields: Partial<PageDraft>) =>
    setPages(
      pages.map((p, i) =>
        i === index ? { ...p, checked: fields.rows || fields.kind ? false : p.checked, ...fields } : p,
      ),
    )
  const min = 1,
    max = 4
  const rowsDone = (p: PageDraft) =>
    p.kind === 'report'
      ? !!p.name.trim()
      : p.rows.length > 0 && p.rows.every((r) => r.confirmed && valid(r)) && !!p.name.trim()
  const complete = (p: PageDraft) => rowsDone(p) && p.checked
  async function add(files: Blob[], examples = false) {
    fail('')
    if (!examples && files.length + photos.length > max) {
      fail(t('Up to four photos per set.', 'अधिकतम चार फोटो चुनें।'))
      return
    }
    progress(t('Opening photos…', 'फोटो खुल रही हैं…'))
    try {
      const loaded = await Promise.all(files.map(photo))
      if (
        !examples &&
        loaded.some(
          (url, i) =>
            photos.includes(url) ||
            loaded.indexOf(url) !== i ||
            (append && current.prescriptions.some((rx) => rx.photo === url)),
        )
      )
        throw Error('duplicate')
      setPhotos(examples ? loaded : [...photos, ...loaded])
      if (examples) {
        setProfile(demo().profile)
        setSample(true)
        addMode(false)
      }
    } catch (e) {
      fail(
        e instanceof Error && e.message === 'duplicate'
          ? t('Duplicate photo. Select different pages.', 'एक ही फोटो दो बार है।')
          : t('Cannot open photo. Try JPEG or PNG.', 'फोटो नहीं खुली। JPEG या PNG चुनें।'),
      )
    } finally {
      progress('')
    }
  }
  async function examples() {
    try {
      await add(await Promise.all(['rx1', 'rx2', 'rx3'].map(samplePhoto)), true)
    } catch {
      fail(t('Could not load samples.', 'उदाहरण नहीं खुला।'))
    }
  }
  async function read() {
    fail('')
    try {
      const pagesRead = await readPrescriptionPages(
        photos,
        (i, f) =>
          progress(
            t('Reading photo ', 'फोटो पढ़ रहे हैं ') +
              (i + 1) +
              ' / ' +
              photos.length +
              ' · ' +
              Math.round(f * 100) +
              '%',
          ),
        remote,
        mode === 'report',
      )
      const normalized = pagesRead.map((p) =>
        mode === 'report' && p.kind !== 'report'
          ? {
              ...p,
              kind: 'report' as const,
              rows: [],
              report: p.report ?? {
                isReport: true,
                liver: false,
                kidney: false,
                domains: [],
                conditions: [],
                findings: [],
              },
            }
          : p,
      )
      const drafts: PageDraft[] = normalized.map(({ kind, rows, doctor, docDate, report }, i) => ({
        id: crypto.randomUUID(),
        kind,
        name:
          kind === 'report'
            ? t('Lab report ', 'जाँच रिपोर्ट ') + (i + 1 + (current.demo ? 0 : current.reports?.length ?? 0))
            : kind === 'medicine'
              ? rows[0]?.name || t('Scanned medicine ', 'स्कैन की गई दवा ') + (i + 1)
              : sample
                ? demo().prescriptions[i].name
                : 'Rx ' + (i + 1 + (append ? current.prescriptions.length : 0)),
        doctorName: doctor?.name ?? (sample ? demo().prescriptions[i].doctor?.name ?? '' : ''),
        doctorPhone: doctor?.phone ?? (sample ? demo().prescriptions[i].doctor?.phone ?? '' : ''),
        hospital: doctor?.specialty ?? '',
        docDate: docDate ?? report?.reportDate,
        photo: photos[i],
        report,
        rows: rows.map(draft),
      }))
      setPages(drafts)
      setProfile((prev) => {
        let next = prev
        for (const p of normalized) {
          if (p.kind === 'report') next = mergeReportProfile(next, p.report)
        }
        return next
      })
      if (!sample) {
        for (const d of drafts) {
          if (!d.doctorPhone && (d.hospital || d.doctorName)) {
            void lookupHospitalPhoneRemote(d.hospital || '', d.doctorName, profile.city).then((res) => {
              if (!res.phone) return
              setPages((prev) =>
                prev.map((pg) => (pg.id === d.id && !pg.doctorPhone ? { ...pg, doctorPhone: res.phone! } : pg)),
              )
            })
          }
        }
      }
    } catch {
      fail(t('Could not read this page. Try a clearer photo.', 'पन्ना नहीं पढ़ सके। साफ़ फोटो लें।'))
    } finally {
      progress('')
    }
  }
  function finish() {
    const day = today()
    const todaysLog = current.day === day ? current.log : {}
    const buildDoctor = (p: PageDraft) => {
      const doctorName = p.doctorName.trim()
      const doctorPhone = p.doctorPhone.trim()
      const specialty = p.hospital?.trim()
      return doctorName || doctorPhone || specialty
        ? {
            name: doctorName || undefined,
            phone: doctorPhone || undefined,
            specialty: specialty || undefined,
          }
        : undefined
    }
    const nowMinutes = istMinutes()
    const updated = pages
      .filter((p) => p.kind === 'rx' || p.kind === 'medicine')
      .map((p) => ({
        id: p.id,
        name: p.name.trim(),
        date: p.docDate || day,
        doctor: buildDoctor(p),
        photo: p.photo,
        medicines: p.rows.map((r): Medicine => {
          const prev = editing?.medicines.find((x) => x.id === r.id)
          return {
            id: r.id,
            rx: p.id,
            through: r.through,
            added: prev?.added ?? (sample ? undefined : { day, minutes: nowMinutes }),
            photo: r.sourceCrop || prev?.photo || p.photo,
            dose: Number(r.dose),
            brand: toBrand(r.brand!),
            times: r.times.slice().sort(),
            note: r.note,
          }
        }),
      }))
    const newReports: LabReport[] = pages
      .filter((p) => p.kind === 'report')
      .map((p) => ({
        id: p.id,
        name: p.name.trim(),
        date: day,
        reportDate: p.report?.reportDate || p.docDate,
        photo: p.photo,
        doctor: buildDoctor(p),
        sex: p.report?.sex,
        domains: p.report?.domains ?? [],
        findings: p.report?.findings ?? [],
        conditions: [...(profile.conditions ?? [])],
        kidney: profile.kidney,
        liver: profile.liver,
        pregnant: profile.pregnant || !!p.report?.pregnant,
      }))
    if (editing) {
      const log = { ...todaysLog }
      for (const m of editing.medicines) {
        const next = updated[0].medicines.find((x) => x.id === m.id)
        if (
          !next ||
          !m.times.every((time) => next.times.includes(time)) ||
          next.brand.name !== m.brand.name ||
          next.dose !== m.dose ||
          saltLabel(next.brand) !== saltLabel(m.brand)
        )
          for (const time of m.times) delete log[m.id + '@' + time]
      }
      save({
        ...current,
        day,
        log,
        prescriptions: current.prescriptions.map((p) => (p === editing ? updated[0] : p)),
      })
    } else {
      const existing = current.demo ? [] : current.prescriptions
      const nextPrescriptions =
        updated.length === 0 ? existing : append ? [...existing, ...updated] : updated
      const prevReports = current.demo ? [] : (current.reports ?? [])
      const prevDoctors = current.demo ? [] : (current.doctors ?? [])
      save({
        demo: sample,
        profile,
        day,
        log: append || updated.length === 0 ? todaysLog : {},
        history: current.demo || sample ? {} : current.history,
        approved: current.demo || sample ? [] : append || updated.length === 0 ? current.approved : [],
        prescriptions: nextPrescriptions,
        reports: [...prevReports, ...newReports],
        doctors: prevDoctors,
      })
    }
  }
  const scrollRef = useRef<HTMLDivElement>(null)
  function switchPage(i: number) {
    undo([])
    select(i)
    scrollRef.current?.closest('dialog')?.scrollTo({ top: 0 })
  }
  return (
    <>
      <Modal
        wide
        close={close}
        title={
        page
          ? page.kind === 'report'
            ? t('Verify lab report', 'रिपोर्ट की जाँच करें')
            : page.kind === 'medicine'
              ? t('Verify single medicine', 'दवा की जाँच करें')
              : t('Verify prescription', 'पर्चे की जाँच करें')
          : mode === 'report'
            ? t('Add lab report', 'जाँच रिपोर्ट जोड़ें')
            : t('Add prescriptions', 'पर्चे जोड़ें')
      }
    >
      {busy ? (
        <div className="loading">
          <ScanLine />
          {busy}
        </div>
      ) : page ? (
        <>
          <div className="tabs">
            {pages.map((p, i) => (
              <button key={p.id} className={index === i ? 'selected' : ''} onClick={() => switchPage(i)}>
                {t('Photo ', 'फोटो ')}
                {i + 1}{' '}
                {p.kind === 'report' && <FileText size={14} />}
                {complete(p) && <Check size={16} />}
              </button>
            ))}
          </div>
          {!editing && (
            <div className="doc-kind" role="group" aria-label={t('Document type', 'दस्तावेज़ का प्रकार')}>
              <span>{t('This photo is a:', 'यह फोटो क्या है:')}</span>
              <button
                type="button"
                className={'preset' + (page.kind === 'rx' ? ' active' : '')}
                onClick={() =>
                  changePage({
                    kind: 'rx',
                    rows: page.rows.length ? page.rows : [draft({ ...parseLine(''), crop: page.photo })],
                  })
                }
              >
                {t('Prescription', 'दवा का पर्चा')}
              </button>
              <button
                type="button"
                className={'preset' + (page.kind === 'medicine' ? ' active' : '')}
                onClick={() =>
                  changePage({
                    kind: 'medicine',
                    rows: page.rows.length
                      ? [page.rows[0]]
                      : [draft({ ...parseLine(''), crop: page.photo })],
                  })
                }
              >
                {t('Single medicine / strip', 'एक दवा / स्ट्रिप')}
              </button>
              <button
                type="button"
                className={'preset' + (page.kind === 'report' ? ' active' : '')}
                onClick={() => {
                  const report =
                    page.report ??
                    analyzeReport(
                      page.rows.map((r) => ({ text: r.raw || `${r.name} ${r.strength}`.trim() })).filter((l) => l.text),
                      true,
                    )
                  setProfile((prev) => mergeReportProfile(prev, report))
                  changePage({ kind: 'report', report })
                }}
              >
                {t('Lab / Medical report', 'जाँच / मेडिकल रिपोर्ट')}
              </button>
            </div>
          )}
          <div className="notice">
            {page.kind === 'report'
              ? t(
                  'Lab or medical reports update patient medical history and organ-risk checks instead of adding medicines. Confirm detected conditions or add labels from this report.',
                  'जाँच रिपोर्ट से दवाएँ नहीं जुड़तीं, बल्कि मरीज़ की मेडिकल हिस्ट्री और अंग-जोखिम की जाँच अपडेट होती है। नीचे दी गई स्थितियों की पुष्टि करें या खुद जोड़ें।',
                )
              : page.kind === 'medicine'
                ? t(
                    'Single medicine pack detected — packaging notes are excluded so only this medicine and how many times a day you take it are saved.',
                    'एक दवा का पैक पहचाना गया — पैक का अतिरिक्त टेक्स्ट हटाया गया है, केवल दवा और रोज़ कितनी बार लेनी है चुनें।',
                  )
                : t(
                    'Check every line and all clock times against the prescription. Times from shorthand are suggestions. Add missing medicines and exclude non-medicine text. Only fixed daily tablets and capsules are supported.',
                    'हर पंक्ति और समय पर्चे से मिलाएँ। संक्षिप्त निर्देशों से निकला समय सुझाव है। छूटी दवाएँ जोड़ें और अन्य पंक्तियाँ हटाएँ। केवल रोज़ की निश्चित गोलियाँ और कैप्सूल मान्य हैं।',
                  )}
          </div>
          <div className="spread" ref={scrollRef}>
            <input
              aria-label={
                page.kind === 'report'
                  ? t('Report name', 'रिपोर्ट का नाम')
                  : t('Prescription name', 'पर्चे का नाम')
              }
              value={page.name}
              maxLength={52}
              onChange={(e) => changePage({ name: e.target.value })}
            />
            {page.photo && (
              <button className="secondary" onClick={() => enlarge(page.photo)}>
                <ZoomIn size={16} />
                {t('Full photo', 'पूरा फोटो')}
              </button>
            )}
          </div>
          {page.kind === 'report' ? (
            <section className="report-review">
              {(page.doctorName || page.hospital || page.doctorPhone) && (
                <div className="report-findings">
                  <strong>{t('Doctor / hospital detected from report', 'रिपोर्ट से पहचाने गए डॉक्टर / अस्पताल')}</strong>
                  <div>
                    {[page.doctorName, page.hospital, page.doctorPhone].filter(Boolean).join(' · ')}
                  </div>
                </div>
              )}
              {!!page.report?.findings.length && (
                <div className="report-findings">
                  <strong>{t('Report lines scanned', 'रिपोर्ट से पढ़ी गई जाँच')}</strong>
                  <ul>
                    {page.report.findings.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
              <fieldset>
                <legend>{t('Patient history & conditions from report', 'रिपोर्ट से मरीज़ की स्थिति / हिस्ट्री')}</legend>
                <div className="checks">
                  <label>
                    <input
                      type="checkbox"
                      checked={profile.kidney}
                      onChange={(e) => setProfile({ ...profile, kidney: e.target.checked })}
                    />
                    {t('Kidney condition', 'गुर्दे की समस्या')}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={profile.liver}
                      onChange={(e) => setProfile({ ...profile, liver: e.target.checked })}
                    />
                    {t('Liver condition', 'लिवर की समस्या')}
                  </label>
                  {profile.sex !== 'male' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={profile.pregnant}
                        onChange={(e) => setProfile({ ...profile, pregnant: e.target.checked })}
                      />
                      {t('Pregnancy', 'गर्भावस्था')}
                    </label>
                  )}
                </div>
                <ChipField
                  id="report-condition-input"
                  label={t('Label specific conditions', 'मरीज़ की विशेष स्थिति जोड़ें')}
                  placeholder={t('e.g. Fatty liver, Anaemia, Diabetes', 'जैसे फैटी लिवर, एनीमिया, मधुमेह')}
                  addLabel={t('Add condition', 'जोड़ें')}
                  items={profile.conditions ?? []}
                  onChange={(next) => setProfile({ ...profile, conditions: next })}
                />
              </fieldset>
              {rowsDone(page) && (
                <div className="pagecheck">
                  {page.photo && (
                    <button onClick={() => enlarge(page.photo)}>
                      <img
                        className="photo"
                        src={page.photo}
                        alt={t('Review original report', 'मूल रिपोर्ट जाँचें')}
                      />
                    </button>
                  )}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!page.checked}
                      onChange={(e) => changePage({ checked: e.target.checked })}
                    />
                    {t(
                      'I checked this lab report and confirmed the patient conditions above.',
                      'मैंने यह रिपोर्ट जाँची है और ऊपर दी गई मरीज़ की स्थितियों की पुष्टि करता/करती हूँ।',
                    )}
                  </label>
                </div>
              )}
            </section>
          ) : (
            <>
              <div className="fields">
                <label>
                  {t('Doctor name (optional)', 'डॉक्टर का नाम (वैकल्पिक)')}
                  <input
                    placeholder={t('e.g. Dr. Meera Kulkarni', 'जैसे डॉ. मीरा कुलकर्णी')}
                    value={page.doctorName}
                    maxLength={60}
                    onChange={(e) => changePage({ doctorName: e.target.value })}
                  />
                </label>
                <label>
                  {t('Doctor phone (optional)', 'डॉक्टर का फ़ोन (वैकल्पिक)')}
                  <input
                    type="tel"
                    placeholder="+91 98000 00101"
                    value={page.doctorPhone}
                    maxLength={24}
                    onChange={(e) => changePage({ doctorPhone: e.target.value })}
                  />
                </label>
              </div>
              {page.rows.map((r, n) => (
                <MedicineLine
                  key={r.id}
                  r={r}
                  update={(v) => changePage({ rows: page.rows.map((old, i) => (i === n ? v : old)) })}
                  drop={() => {
                    undo([...removed, r])
                    changePage({ rows: page.rows.filter((x) => x !== r) })
                  }}
                  zoom={enlarge}
                />
              ))}
              <div className="spread">
                <button
                  className="link"
                  onClick={() =>
                    changePage({ rows: [...page.rows, draft({ ...parseLine(''), crop: page.photo })] })
                  }
                >
                  <Plus size={17} />
                  {t('Add missed line', 'छूटी पंक्ति जोड़ें')}
                </button>
                {removed.length > 0 && (
                  <button
                    className="link"
                    onClick={() => {
                      changePage({ rows: [...page.rows, removed.at(-1)!] })
                      undo(removed.slice(0, -1))
                    }}
                  >
                    {t('Undo removal', 'वापस लाएँ')}
                  </button>
                )}
              </div>
              {rowsDone(page) && (
                <div className="pagecheck">
                  {page.photo && (
                    <button onClick={() => enlarge(page.photo)}>
                      <img
                        className="photo"
                        src={page.photo}
                        alt={t('Review original prescription', 'मूल पर्चा जाँचें')}
                      />
                    </button>
                  )}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!page.checked}
                      onChange={(e) => changePage({ checked: e.target.checked })}
                    />
                    {t(
                      'I checked the full page, all strengths and treatment dates. No current medicines are missing.',
                      'मैंने पूरा पर्चा, सभी मात्राएँ और तिथियाँ जाँची हैं। कोई चालू दवा नहीं छूटी है।',
                    )}
                  </label>
                </div>
              )}
            </>
          )}
          <div className="modal-foot">
            <span>
              {page.kind === 'report'
                ? page.checked
                  ? t('Report confirmed', 'रिपोर्ट की पुष्टि हुई')
                  : t('Confirm conditions above', 'ऊपर स्थितियों की पुष्टि करें')
                : `${page.rows.filter((r) => r.confirmed).length} / ${page.rows.length} ${t('confirmed', 'पुष्टि हुई')}`}
            </span>
            {complete(page) && !pages.every(complete) ? (
              <button
                className="primary"
                onClick={() => switchPage(pages.findIndex((p) => !complete(p)))}
              >
                {t('Next photo', 'अगला फोटो')} →
              </button>
            ) : (
              <button className="primary" disabled={!pages.every(complete)} onClick={finish}>
                {t('Save & run checks', 'सहेजें और जाँचें')}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p>
            {t(
              'Photograph 1–4 prescriptions or lab reports, one page per photo. Reports update medical history; handwriting may need manual entry.',
              'हर पर्चे या जाँच रिपोर्ट की अलग फोटो लें (1 से 4 फोटो)। रिपोर्ट से मेडिकल हिस्ट्री अपडेट होती है।',
            )}
          </p>
          {!current.demo && current.prescriptions.length > 0 && mode === 'rx' && (
            <label className="check">
              <input type="checkbox" checked={append} onChange={(e) => addMode(e.target.checked)} />
              {t('Add to existing prescriptions', 'मौजूदा पर्चों में जोड़ें')}
            </label>
          )}
          <div
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (!sample) add(Array.from(e.dataTransfer.files))
            }}
          >
            {photos.length ? (
              <div className="photos">
                {photos.map((url, i) => (
                  <div key={i}>
                    <img src={url} alt={'Rx ' + (i + 1)} />
                    <button
                      className="icon"
                      aria-label={t('Remove photo', 'फोटो हटाएँ')}
                      onClick={() => {
                        if (sample) {
                          setSample(false)
                          setPhotos([])
                          setProfile(current.demo ? blankProfile : current.profile)
                        } else setPhotos(photos.filter((_, n) => n !== i))
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <FileImage size={32} />
            )}
            {!sample && photos.length < max && <PhotoButtons add={add} />}
            {photos.length === 0 && (
              <button className="link" onClick={examples}>
                {t('Try 3 sample photos', '3 उदाहरण देखें')}
              </button>
            )}
            <small>
              {photos.length} / {max} ·{' '}
              {remote
                ? t('Online reader enabled', 'ऑनलाइन रीडर चालू')
                : t('On-device reading', 'इसी डिवाइस पर जाँच')}
            </small>
          </div>
          {provider && (
            <label className="check">
              <input type="checkbox" checked={remote} onChange={(e) => consent(e.target.checked)} />
              {t(
                'Send photos to the vision reader for handwriting at ',
                'हस्तलिखित पर्चे पढ़ने के लिए फोटो भेजें ',
              )}
              {provider}
            </label>
          )}
          {error && <div role="alert">{error}</div>}
          {current.demo || !profile.name.trim() ? (
            <ProfileFields profile={profile} set={setProfile} compact />
          ) : (
            <details className="optional-profile">
              <summary>
                {t(
                  `Patient: ${profile.name} (${profile.age}) — edit details or conditions`,
                  `मरीज़: ${profile.name} (${profile.age}) — विवरण बदलें`,
                )}
              </summary>
              <ProfileFields profile={profile} set={setProfile} />
            </details>
          )}
          <p className="muted">
            {append || mode === 'report'
              ? t(
                  'Saved locally in this browser. New entries will be added alongside existing records.',
                  'विवरण इसी ब्राउज़र में सहेजे जाएँगे। नई प्रविष्टियाँ पुराने रिकॉर्ड के साथ जुड़ेंगी।',
                )
              : t(
                  'Saved locally in this browser. Use a private device. Saving a new set replaces the current prescriptions and dose log.',
                  'विवरण इसी ब्राउज़र में सहेजे जाएँगे। नया सेट पुराने पर्चे और खुराक रिकॉर्ड को बदल देगा।',
                )}
          </p>
          <div className="modal-foot">
            <button className="secondary" onClick={close}>
              <ChevronLeft size={16} />
              {t('Cancel', 'रद्द करें')}
            </button>
            <button
              className="primary"
              disabled={
                photos.length < min ||
                !profile.name.trim() ||
                !profile.sex ||
                !Number.isInteger(profile.age) ||
                profile.age < 1 ||
                profile.age > 125
              }
              onClick={read}
            >
              <ScanLine size={18} />
              {mode === 'report'
                ? t('Read lab report', 'रिपोर्ट पढ़ें')
                : t('Read prescriptions', 'पर्चे पढ़ें')}
            </button>
          </div>
        </>
      )}
    </Modal>
      {zoom && (
        <Modal title={t('Source photo', 'मूल फोटो')} wide close={() => enlarge('')}>
          <img className="photo" src={zoom} alt={t('Prescription source photo', 'पर्चे का मूल फोटो')} />
        </Modal>
      )}
    </>
  )
}
