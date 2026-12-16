import { useEffect, useState } from 'react'
import { ArrowRight, Check, Plus, ScanLine, Search } from 'lucide-react'
import { lookupMedicineOnlineRemote, readPrescriptionPages, type ReportInsights } from './ocr'
import type { Brand, Doctor, Reading } from './types'
import { saltLabel, schedule, type Snapshot } from './model'
import { Modal, useT } from './ui'
import { photo, PhotoButtons, samplePhoto } from './photos'
import { bestPackBrand, looksLikePrescription, ocrMedicineHint, stripCandidate } from './verification'
import { useBrandSearch } from './Lookup'
import { DoseScheduleFields } from './MedicineLine'

export type StripScan = {
  photo: string
  kind: 'rx' | 'medicine' | 'report'
  rows: Reading[]
  doctor?: Doctor
  report?: ReportInsights
}

export function Strip({
  data,
  provider: initialProvider,
  close,
  onSortPrescription,
  onAddMedicine,
}: {
  data: Snapshot
  provider?: string
  close: () => void
  onSortPrescription: (scan: StripScan) => void
  onAddMedicine: (item: { brand: Brand; dose: number; times: string[]; note: string; photo?: string }) => void
}) {
  const [verified, verify] = useState(false)
  const t = useT(),
    [src, setSrc] = useState(''),
    [scan, setScan] = useState<StripScan>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(false),
    [forceStrip, setForceStrip] = useState(false),
    [addMode, setAddMode] = useState(false),
    [chosenBrand, setChosenBrand] = useState<Brand>(),
    [searchTerm, setSearchTerm] = useState(''),
    [webResults, setWebResults] = useState<Brand[]>([]),
    [searchingWeb, setSearchingWeb] = useState(false),
    [provider, setProvider] = useState(initialProvider ?? ''),
    [remote, consent] = useState(false),
    [dose, setDose] = useState('1'),
    [times, setTimes] = useState<string[]>([]),
    [note, setNote] = useState('')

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

  const searchResults = useBrandSearch(searchTerm)

  useEffect(() => {
    if (chosenBrand || searchTerm.trim().length < 2) {
      setWebResults([])
      setSearchingWeb(false)
      return
    }
    if (searchResults === undefined || searchResults.length > 0) return
    let active = true
    setSearchingWeb(true)
    lookupMedicineOnlineRemote(searchTerm)
      .then((res) => {
        if (!active) return
        setWebResults(res)
        if (res.length === 1) setChosenBrand(res[0])
      })
      .finally(() => {
        if (active) setSearchingWeb(false)
      })
    return () => {
      active = false
    }
  }, [chosenBrand, searchTerm, searchResults])

  async function read(file?: Blob) {
    wait(true)
    fail(false)
    setScan(undefined)
    setSrc('')
    verify(false)
    setForceStrip(false)
    setAddMode(false)
    setChosenBrand(undefined)
    setWebResults([])
    setSearchTerm('')
    setDose('1')
    setTimes([])
    setNote('')
    try {
      const nextSrc = await photo(file ?? (await samplePhoto('strip')))
      setSrc(nextSrc)
      const [page] = await readPrescriptionPages([nextSrc], () => {}, remote)
      const nextScan: StripScan = {
        photo: nextSrc,
        kind: page.kind,
        rows: page.rows,
        doctor: page.doctor,
        report: page.report,
      }
      setScan(nextScan)
      const hint = !stripCandidate(page.rows, data.medicines) && !bestPackBrand(page.rows)
        ? ocrMedicineHint(page.rows)
        : ''
      if (hint) setSearchTerm(hint)
      const rowTimes = page.rows.find((r) => r.times.length > 0)?.times ?? []
      if (rowTimes.length) setTimes(rowTimes)
      const rowDose = page.rows.find((r) => r.dose !== null)?.dose
      if (rowDose) setDose(String(rowDose))
      const rowNote = page.rows.find((r) => r.note)?.note
      if (rowNote) setNote(rowNote)
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }

  const rows = scan?.rows ?? []
  const isPrescription =
    !!scan &&
    (scan.kind === 'report' || (scan.kind === 'rx' && !forceStrip && looksLikePrescription(rows, !!scan.doctor)))
  const result = stripCandidate(rows, data.medicines)
  const held = result && schedule(data).held.has(result.id)
  const detectedBrand = chosenBrand ?? (!result ? bestPackBrand(rows) : undefined)
  const validDose = /^(?:\d+|\d*\.\d+)$/.test(dose) && Number(dose) > 0
  const validSchedule = !!detectedBrand && validDose && times.length > 0 && times.every(Boolean)

  return (
    <Modal title={t('Check a medicine strip', 'दवा की स्ट्रिप जाँचें')} close={close} wide={isPrescription || addMode}>
      <p>
        {t(
          'Photograph a medicine strip (or even a whole prescription). We identify the label, compare against your list, or ask your daily schedule to add it.',
          'दवा की स्ट्रिप (या पूरा पर्चा) फ़ोटो में लें। हम लेबल की जाँच करेंगे या समय पूछकर आपकी सूची में जोड़ेंगे।',
        )}
      </p>
      {busy ? (
        <div className="loading">
          <ScanLine />
          {t('Reading label at high detail…', 'लेबल विस्तार से पढ़ रहे हैं…')}
        </div>
      ) : (
        <>
          {src && <img className="photo" src={src} alt="Strip" />}
          {scan && scan.kind === 'report' && (
            <div className="strip-card">
              <div className="notice">
                <b>{t('Medical / Lab report detected', 'मेडिकल / जाँच रिपोर्ट मिली')}</b>
                <br />
                {t(
                  'Reports update your health conditions instead of medicines. Open in report review to save liver/kidney findings.',
                  'रिपोर्ट से दवाएँ नहीं जुड़तीं बल्कि स्वास्थ्य स्थितियाँ अपडेट होती हैं। पुष्टि के लिए रिपोर्ट समीक्षा खोलें।',
                )}
              </div>
              <button type="button" className="primary" onClick={() => onSortPrescription(scan)}>
                {t('Review lab report', 'रिपोर्ट की जाँच करें')}
                <ArrowRight size={17} />
              </button>
            </div>
          )}
          {scan && scan.kind === 'rx' && isPrescription && (
            <div className="strip-card">
              <p className="transcript">{rows.map((r) => r.raw).filter(Boolean).join(' · ')}</p>
              <div className="match">
                <b>
                  {t('Full prescription detected', 'पूरा पर्चा पहचाना गया')} ({rows.length}{' '}
                  {t('lines', 'पंक्तियाँ')})
                </b>
                <br />
                {t(
                  'We can sort all scanned medicines cleanly into your prescriptions and daily times, with handwriting tools for any unclear lines.',
                  'हम सभी दवाओं को आपके पर्चों और समय-सारणी में क्रम से जोड़ सकते हैं।',
                )}
              </div>
              <div className="actions">
                <button type="button" className="primary" onClick={() => onSortPrescription(scan)}>
                  {t('Sort all medicines into prescriptions', 'सभी दवाएँ पर्चों में क्रम से जोड़ें')}
                  <ArrowRight size={17} />
                </button>
                <button type="button" className="link" onClick={() => setForceStrip(true)}>
                  {t('Review as single strip instead', 'एक ही स्ट्रिप के रूप में देखें')}
                </button>
              </div>
            </div>
          )}
          {scan && (scan.kind === 'rx' || scan.kind === 'medicine') && !isPrescription && rows.length > 0 && (
            <>
              <p className="transcript">{rows.map((r) => r.raw).join(' · ')}</p>
              {result && !addMode ? (
                <>
                  <div className={result && !held && verified ? 'match' : 'notice'}>
                    <b>
                      {result.brand.name} ·{' '}
                      {held
                        ? t('Flagged for doctor review', 'डॉक्टर से पूछें')
                        : verified
                          ? t('Label matches schedule', 'लेबल सूची से मिला')
                          : t('Check this label', 'लेबल जाँचें')}
                    </b>
                    <br />
                    {result.brand.form} · {saltLabel(result.brand)}
                  </div>
                  {!held && (
                    <label className="check">
                      <input type="checkbox" checked={verified} onChange={(e) => verify(e.target.checked)} />
                      {t(
                        'I checked the full name, suffix, ingredients and strength on the strip.',
                        'मैंने स्ट्रिप पर पूरा नाम, प्रत्यय, घटक और मात्रा जाँची है।',
                      )}
                    </label>
                  )}
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      setChosenBrand(result.brand)
                      setAddMode(true)
                    }}
                  >
                    <Plus size={15} />
                    {t('Schedule another dose of this medicine', 'इस दवा की नई खुराक जोड़ें')}
                  </button>
                </>
              ) : (
                <div className="strip-card">
                  {detectedBrand ? (
                    <div className="match">
                      <div className="spread">
                        <div>
                          <b>
                            {t('This is the medicine:', 'पहचानी गई दवा:')} {detectedBrand.name}
                          </b>
                          <br />
                          {detectedBrand.form} · {saltLabel(detectedBrand)}
                        </div>
                        <button
                          type="button"
                          className="link"
                          onClick={() => {
                            setChosenBrand(undefined)
                            setSearchTerm(detectedBrand.name)
                          }}
                        >
                          {t('Change', 'बदलें')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="strip-search">
                      <div className="notice">
                        <b>{t('Which medicine is on this strip?', 'इस स्ट्रिप पर कौन-सी दवा है?')}</b>
                        <br />
                        {t(
                          'OCR could not match a known pack automatically. Search the medicine below, then tell us how many times a day you take it.',
                          'नाम साफ़ नहीं पढ़ा जा सका। नीचे दवा खोजें और दिन में कितनी बार लेनी है चुनें।',
                        )}
                      </div>
                      <label>
                        {t('Search medicine / salt', 'दवा या घटक खोजें')}
                        <div className="condition-add">
                          <input
                            type="search"
                            value={searchTerm}
                            maxLength={80}
                            placeholder={t('e.g. Dolo 650, Telma 40', 'जैसे Dolo 650, Telma 40')}
                            onChange={(e) => setSearchTerm(e.target.value)}
                          />
                        </div>
                      </label>
                      {(!!searchResults?.length || !!webResults.length || searchingWeb) && (
                        <div className="options">
                          {searchingWeb && (
                            <p className="muted">
                              {t('Searching online medicine references…', 'ऑनलाइन दवा जानकारी खोज रहे हैं…')}
                            </p>
                          )}
                          {(searchResults?.length ? searchResults : webResults).slice(0, 6).map((b, i) => (
                            <button
                              type="button"
                              key={i}
                              onClick={() => setChosenBrand(b)}
                            >
                              <Search size={14} /> <b>{b.name}</b> · {b.form} · {saltLabel(b)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {detectedBrand && (
                    <div className="strip-schedule">
                      <DoseScheduleFields
                        dose={dose}
                        note={note}
                        times={times}
                        onDose={setDose}
                        onNote={setNote}
                        onTimes={setTimes}
                        presetSuffix={t(' daily', ' बार')}
                        heading={
                          <strong>
                            {t(
                              'How many times a day should you take this?',
                              'यह दवा दिन में कितनी बार लेनी है?',
                            )}
                          </strong>
                        }
                      />
                      <button
                        type="button"
                        className="primary"
                        disabled={!validSchedule}
                        onClick={() =>
                          onAddMedicine({
                            brand: detectedBrand,
                            dose: Number(dose),
                            times: times.slice().sort(),
                            note,
                            photo: src,
                          })
                        }
                      >
                        <Check size={17} />
                        {data.demo
                          ? t('Replace sample & run checks', 'नमूना बदलें और जाँचें')
                          : t('Add to schedule & run checks', 'समय-सारणी में जोड़ें और जाँचें')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {error && <p role="alert">{t('Photo could not be read.', 'फोटो नहीं पढ़ सके।')}</p>}
          <div className="drop">
            <PhotoButtons add={(files) => read(files[0])} />
            <button className="link" onClick={() => read()}>
              {t('Try sample strip', 'उदाहरण देखें')}
            </button>
          </div>
          {provider && (
            <label className="check">
              <input type="checkbox" checked={remote} onChange={(e) => consent(e.target.checked)} />
              {t('Send photo to vision AI reader for handwriting at ', 'लिखावट पढ़ने के लिए ऑनलाइन विज़न रीडर चालू करें ')}
              {provider}
            </label>
          )}
        </>
      )}
    </Modal>
  )
}
