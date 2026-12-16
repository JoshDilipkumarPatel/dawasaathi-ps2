import { useState } from 'react'
import { ArrowRight, ChevronRight, ClipboardList, FileText, Files, Pencil, Phone, Plus, Stethoscope, Trash2, ZoomIn } from 'lucide-react'
import { Modal, useT } from './ui'
import { sampleImage } from './photos'
import { clock, doseLabel, saltLabel, sanitizePhone, type Prescription, type RecordSet } from './model'
import type { Doctor, LabReport } from './types'

export function Prescriptions({
  data,
  show,
  open,
  onAdd,
}: {
  data: RecordSet
  show?: () => void
  open: (p: Prescription) => void
  onAdd?: () => void
}) {
  const t = useT()
  return (
    <section className="card rxlist">
      <div className="cardtop">
        <h2>
          <Files />
          {t('Your prescriptions', 'आपके पर्चे')}
        </h2>
        <div className="actions">
          {show && (
            <button className="link" onClick={show}>
              {t('View all', 'सभी देखें')}
              <ArrowRight size={16} />
            </button>
          )}
          {onAdd && (
            <button type="button" className="secondary" onClick={onAdd}>
              <Plus size={16} />
              {t('Add', 'जोड़ें')}
            </button>
          )}
        </div>
      </div>
      <div className="rxgrid">
        {data.prescriptions.map((p, i) => (
          <button className="rx" key={p.id} onClick={() => open(p)}>
            {p.photo || data.demo ? (
              <img src={p.photo || sampleImage('rx' + (i + 1))} alt="" />
            ) : (
              <FileText />
            )}
            <span>
              <b>
                {data.demo
                  ? t(
                      p.name,
                      (
                        {
                          Cardiology: 'हृदय रोग',
                          'General medicine': 'सामान्य चिकित्सा',
                          'Family clinic': 'पारिवारिक क्लिनिक',
                        } as Record<string, string>
                      )[p.name] || p.name,
                    )
                  : p.name}
              </b>
              <small>
                {p.medicines.filter((m) => !m.through || m.through >= data.day).length}{' '}
                {t('medicines', 'दवाएँ')}
                {data.demo && (
                  <> · {i === 2 ? t('Handwriting sample', 'लिखावट का नमूना') : t('Printed', 'प्रिंटेड')}</>
                )}
              </small>
            </span>
            <ChevronRight size={18} />
          </button>
        ))}
      </div>
    </section>
  )
}

export function LabReports({
  reports,
  onAdd,
  onDelete,
}: {
  reports: LabReport[]
  onAdd: () => void
  onDelete: (id: string) => void
}) {
  const t = useT()
  const [viewing, setViewing] = useState<LabReport>()
  const [confirmId, setConfirmId] = useState<string>()
  return (
    <section className="card" id="lab-reports-card">
      <div className="cardtop">
        <h2>
          <ClipboardList />
          {t('Lab reports & history', 'जाँच रिपोर्ट और हिस्ट्री')}
        </h2>
        <button type="button" className="secondary" onClick={onAdd}>
          <Plus size={16} />
          {t('Add lab report', 'रिपोर्ट जोड़ें')}
        </button>
      </div>
      {reports.length ? (
        <div className="report-cards">
          {reports.map((r) => (
            <div className="dose report-item" key={r.id}>
              <div>
                <h3>{r.name}</h3>
                <span>
                  {r.reportDate && r.reportDate !== r.date
                    ? t('Report date: ' + r.reportDate, 'रिपोर्ट तिथि: ' + r.reportDate) + ' · '
                    : ''}
                  {r.date}
                  {r.kidney && ' · ' + t('Kidney flag', 'किडनी संकेत')}
                  {r.liver && ' · ' + t('Liver flag', 'लिवर संकेत')}
                  {r.pregnant && ' · ' + t('Pregnancy', 'गर्भावस्था')}
                </span>
                {!!r.conditions.length && (
                  <div className="chips">
                    {r.conditions.map((c) => (
                      <span className="chip" key={c}>
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="actions">
                <button type="button" className="secondary" onClick={() => setViewing(r)}>
                  <ZoomIn size={15} />
                  {t('View', 'देखें')}
                </button>
                {confirmId === r.id ? (
                  <>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setConfirmId(undefined)
                        onDelete(r.id)
                      }}
                    >
                      {t('Confirm delete', 'हटाएँ')}
                    </button>
                    <button type="button" className="link" onClick={() => setConfirmId(undefined)}>
                      {t('Cancel', 'रद्द करें')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="icon"
                    aria-label={t('Delete report ' + r.name, r.name + ' हटाएँ')}
                    onClick={() => setConfirmId(r.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">
          {t(
            'Upload blood tests, LFT/KFT, or diagnostic reports separately from prescriptions to track health conditions.',
            'खून, लिवर या किडनी की जाँच रिपोर्ट पर्चों से अलग यहाँ जोड़ें और देखें।',
          )}
        </p>
      )}
      {viewing && (
        <Modal title={viewing.name} close={() => setViewing(undefined)} wide>
          <p className="muted">{viewing.date}</p>
          {!!viewing.conditions.length && (
            <div className="chips">
              {viewing.conditions.map((c) => (
                <span className="chip" key={c}>
                  {c}
                </span>
              ))}
            </div>
          )}
          {!!viewing.findings.length && (
            <div className="report-findings">
              <strong>{t('Report lines scanned', 'रिपोर्ट से पढ़ी गई जाँच')}</strong>
              <ul>
                {viewing.findings.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {viewing.photo && <img className="photo" src={viewing.photo} alt={viewing.name} />}
        </Modal>
      )}
    </section>
  )
}

export function Doctors({
  prescriptions,
  reports = [],
  doctors = [],
  familyDoctor,
  onAddDoctor,
  onDeleteDoctor,
}: {
  prescriptions: Prescription[]
  reports?: LabReport[]
  doctors?: Doctor[]
  familyDoctor?: Doctor
  onAddDoctor?: (doctor: Doctor) => void
  onDeleteDoctor?: (id: string) => void
}) {
  const t = useT()
  const [adding, setAdding] = useState(false)
  const [confirmDocId, setConfirmDocId] = useState<string>()
  const [docStatus, setDocStatus] = useState('')
  const [docName, setDocName] = useState('')
  const [docSpec, setDocSpec] = useState('')
  const [docPhone, setDocPhone] = useState('')

  const entries = new Map<
    string,
    { id?: string; name?: string; phone?: string; clinics: string[]; manual?: boolean }
  >()
  const addOcrDoc = (d: Doctor | undefined, fallbackLabel: string) => {
    const name = d?.name?.trim()
    const phone = d?.phone?.trim()
    const hospital = d?.specialty?.trim()
    if (!name && !phone && !hospital) return
    const key = (sanitizePhone(phone) || name || hospital || '').toLowerCase()
    const row = entries.get(key) ?? { name, phone, clinics: [] }
    if (!row.name && name) row.name = name
    if (!row.phone && phone) row.phone = phone
    const label = hospital || fallbackLabel
    if (label && !row.clinics.includes(label)) row.clinics.push(label)
    entries.set(key, row)
  }
  for (const p of prescriptions) addOcrDoc(p.doctor, p.name)
  for (const r of reports) addOcrDoc(r.doctor, r.name)
  for (const d of doctors) {
    const name = d.name?.trim()
    const phone = d.phone?.trim()
    if (!name && !phone) continue
    const key = (d.id || sanitizePhone(phone) || name || '').toLowerCase()
    const clinics = d.specialty?.trim() ? [d.specialty.trim()] : []
    entries.set(key, { id: d.id, name, phone, clinics, manual: true })
  }
  const list = [...entries.values()]
  const hasFamily = !!(familyDoctor?.name?.trim() || familyDoctor?.phone?.trim())
  const familyTel = sanitizePhone(familyDoctor?.phone)

  function saveDoctor(e: React.FormEvent) {
    e.preventDefault()
    if (!onAddDoctor || (!docName.trim() && !docPhone.trim())) return
    onAddDoctor({
      id: crypto.randomUUID(),
      name: docName.trim() || undefined,
      specialty: docSpec.trim() || undefined,
      phone: docPhone.trim() || undefined,
    })
    setDocStatus(t('Doctor saved', 'डॉक्टर सहेजे गए'))
    setDocName('')
    setDocSpec('')
    setDocPhone('')
    setAdding(false)
  }

  return (
    <section className="card">
      <div className="cardtop">
        <h2>
          <Stethoscope />
          {t('Your doctors', 'आपके डॉक्टर')}
        </h2>
        {onAddDoctor && (
          <button type="button" className="secondary" onClick={() => setAdding(!adding)}>
            <Plus size={16} />
            {adding ? t('Cancel', 'रद्द करें') : t('Add a doctor', 'डॉक्टर जोड़ें')}
          </button>
        )}
      </div>
      {adding && (
        <form className="doc-form" onSubmit={saveDoctor}>
          <div className="fields">
            <label>
              {t('Doctor name', 'डॉक्टर का नाम')}
              <input
                required
                maxLength={60}
                placeholder={t('e.g. Dr. Arvind Sharma', 'जैसे डॉ. अरविंद शर्मा')}
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
              />
            </label>
            <label>
              {t('Clinic / specialty (optional)', 'क्लिनिक / विभाग (वैकल्पिक)')}
              <input
                maxLength={52}
                placeholder={t('e.g. General physician', 'जैसे जनरल फ़िज़िशियन')}
                value={docSpec}
                onChange={(e) => setDocSpec(e.target.value)}
              />
            </label>
            <label>
              {t('Phone number', 'फ़ोन नंबर')}
              <input
                type="tel"
                maxLength={24}
                placeholder="+91 98000 00101"
                value={docPhone}
                onChange={(e) => setDocPhone(e.target.value)}
              />
            </label>
          </div>
          <div className="actions">
            <button type="submit" className="primary" disabled={!docName.trim() && !docPhone.trim()}>
              {t('Save doctor', 'डॉक्टर सहेजें')}
            </button>
          </div>
        </form>
      )}
      {hasFamily && (
        <div className="dose">
          <div>
            <h3>
              {familyDoctor!.name || t('Family doctor', 'फ़ैमिली डॉक्टर')}{' '}
              <span className="pill moderate">{t('* Family doctor', '* फ़ैमिली डॉक्टर')}</span>
            </h3>
            {familyDoctor!.phone && <span>{familyDoctor!.phone}</span>}
          </div>
          <div className="actions">
            {familyTel && (
              <a className="secondary" href={'tel:' + familyTel}>
                <Phone size={16} />
                {t('Call', 'कॉल करें')}
              </a>
            )}
          </div>
        </div>
      )}
      {list.map((d, i) => {
        const tel = sanitizePhone(d.phone)
        return (
          <div className="dose" key={d.id || i}>
            <div>
              <h3>{d.name || d.clinics[0] || t('Prescribing doctor', 'इलाज करने वाले डॉक्टर')}</h3>
              <span>
                {d.clinics.join(', ')}
                {d.phone && (d.clinics.length ? ' · ' : '') + d.phone}
              </span>
            </div>
            <div className="actions">
              {tel && (
                <a className="secondary" href={'tel:' + tel}>
                  <Phone size={16} />
                  {t('Call', 'कॉल करें')}
                </a>
              )}
              {d.manual && d.id && onDeleteDoctor && (
                confirmDocId === d.id ? (
                  <>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setConfirmDocId(undefined)
                        onDeleteDoctor(d.id!)
                      }}
                    >
                      {t('Confirm delete', 'हटाएँ')}
                    </button>
                    <button type="button" className="link" onClick={() => setConfirmDocId(undefined)}>
                      {t('Cancel', 'रद्द करें')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="icon"
                    aria-label={t('Remove doctor ' + (d.name || ''), 'डॉक्टर हटाएँ')}
                    onClick={() => setConfirmDocId(d.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                )
              )}
            </div>
          </div>
        )
      })}
      {!hasFamily && !list.length && (
        <p className="muted">
          {t(
            'Add a doctor above, set your family doctor in profile, or upload a prescription or lab report.',
            'ऊपर डॉक्टर जोड़ें, प्रोफ़ाइल में फ़ैमिली डॉक्टर भरें, या पर्चा / जाँच रिपोर्ट अपलोड करें।',
          )}
        </p>
      )}
      <span className="visually-hidden" aria-live="polite">
        {docStatus}
      </span>
    </section>
  )
}

export function PrescriptionDetail({
  rx,
  patient,
  close,
  edit,
}: {
  rx: Prescription
  patient: RecordSet
  close: () => void
  edit: () => void
}) {
  const t = useT()
  const tel = sanitizePhone(rx.doctor?.phone)
  return (
    <Modal title={rx.name} close={close} wide>
      <div className="spread">
        <strong>
          {rx.medicines.length} {t('medicines', 'दवाएँ')}
        </strong>
        <button className="secondary" onClick={edit}>
          <Pencil size={16} />
          {t('Edit prescription', 'पर्चा बदलें')}
        </button>
      </div>
      {(rx.doctor?.name || rx.doctor?.phone) && (
        <div className="detail spread">
          <div>
            <strong>{rx.doctor.name || t('Prescribing doctor', 'इलाज करने वाले डॉक्टर')}</strong>
            {rx.doctor.phone && <div className="muted">{rx.doctor.phone}</div>}
          </div>
          {tel && (
            <a className="secondary" href={'tel:' + tel}>
              <Phone size={16} />
              {t('Call doctor', 'डॉक्टर को कॉल करें')}
            </a>
          )}
        </div>
      )}
      {rx.medicines.map((m) => (
        <article key={m.id} className="detail">
          <h3>
            {m.brand.name} · {m.brand.hindi || m.brand.form}
          </h3>
          <div>{saltLabel(m.brand)}</div>
          <p>
            {t(doseLabel(m), doseLabel(m, true))} · {m.times.map(clock).join(', ')}{' '}
            {m.through && t('through ', 'अंतिम दिन ') + m.through}
            {m.through && m.through < patient.day && t(' (ended)', ' (समाप्त)')}
          </p>
        </article>
      ))}
      {(rx.photo || patient.demo) && (
        <img
          className="photo"
          src={rx.photo || sampleImage('rx' + (patient.prescriptions.indexOf(rx) + 1))}
          alt="Prescription"
        />
      )}
    </Modal>
  )
}
