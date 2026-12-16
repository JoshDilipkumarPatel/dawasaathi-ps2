import { useEffect, useState } from 'react'
import { BellRing, Share2, Copy, Check, ExternalLink, Link2 } from 'lucide-react'
import { readShare, link, type Share } from './share'
import { Report, Schedule, useT } from './ui'
import { clock, schedule, today, type Snapshot } from './model'

export function SharePanel({
  share,
  working,
  toggleShare,
}: {
  share?: Share
  working: boolean
  toggleShare: () => Promise<void>
}) {
  const t = useT()
  const [copied, copiedLink] = useState(false)
  const [failed, trouble] = useState(false)
  async function shareControl() {
    trouble(false)
    copiedLink(false)
    try {
      await toggleShare()
    } catch {
      trouble(true)
    }
  }
  return (
    <section className="card share">
      <h2>
        <Share2 />
        {t('Share today’s schedule', 'आज की सूची साझा करें')}
      </h2>
      <p>
        {t(
          'Anyone with this private link can see the name, medicine list, alerts and dose log for 24 hours. Photos stay on this device. Keep the view open for live missed-dose alerts.',
          'निजी लिंक से 24 घंटे तक नाम, दवा, चेतावनी और खुराक रिकॉर्ड दिखेंगे। फोटो इसी डिवाइस पर रहेंगे। छूटी खुराक की सूचना पाने के लिए पन्ना खुला रखें।',
        )}
      </p>
      {share && (
        <>
          <div className="actions">
            <input
              readOnly
              aria-label={t('Private link', 'निजी लिंक')}
              value={link(share)}
              onFocus={(e) => e.target.select()}
            />
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link(share))
                  copiedLink(true)
                } catch {
                  trouble(true)
                }
              }}
            >
              {copied ? <Check size={18} /> : <Copy size={18} />}
              {copied ? t('Copied', 'कॉपी हुआ') : t('Copy', 'कॉपी करें')}
            </button>
            <a className="link" href={link(share)} target="_blank" rel="noreferrer">
              {t('Open', 'खोलें')}
              <ExternalLink size={16} />
            </a>
          </div>
          <p className="muted">
            {t('Expires', 'समाप्ति')} {new Date(share.expiry).toLocaleString(t('en-IN', 'hi-IN'))}.{' '}
            {['127.0.0.1', 'localhost'].includes(location.hostname) &&
              t(
                'Local links only open on this computer. Use an HTTPS host for remote access.',
                'लोकल लिंक केवल इसी कंप्यूटर पर खुलेगा। दूर से देखने के लिए HTTPS होस्ट चाहिए।',
              )}
          </p>
        </>
      )}
      <button className={share ? 'secondary' : 'primary'} disabled={working} onClick={shareControl}>
        <Link2 size={17} />
        {share ? t('Revoke link', 'लिंक बंद करें') : t('Create private link', 'निजी लिंक बनाएँ')}
      </button>
      {failed && (
        <div role="alert">
          {t(
            'Could not complete this request. Use localhost or HTTPS and check your connection.',
            'लोकलहोस्ट या HTTPS और इंटरनेट कनेक्शन जाँचें।',
          )}
        </div>
      )}
    </section>
  )
}

export function Caregiver({
  data,
  remote,
  report,
}: {
  data: Snapshot
  remote?: boolean
  report: () => void
}) {
  const t = useT()
  const { missed } = schedule(data)
  return (
    <>
      <section className="card">
        <div className="cardtop">
          <h2>
            <BellRing />
            {t('Missed doses', 'छूटी खुराकें')}
          </h2>
          <span className="pill taken">
            {remote ? t('Read only', 'केवल देखने के लिए') : t('Caregiver preview', 'देखभालकर्ता का दृश्य')}
          </span>
        </div>
        {missed.length ? (
          missed.map(({ m, key }) => (
            <div className="notice" role="alert" key={key}>
              <strong>{m.brand.name}</strong> · {clock(key.split('@')[1])} ·{' '}
              {t('Marked missed', 'खुराक छूटी')}
            </div>
          ))
        ) : (
          <p>{t('No doses marked missed today.', 'आज कोई खुराक छूटी हुई दर्ज नहीं है।')}</p>
        )}
      </section>
      <Schedule data={data} report={report} />
    </>
  )
}

export function Remote({ path }: { path: string[] }) {
  const t = useT()
  const [snap, show] = useState<Snapshot>(),
    [error, fail] = useState(false),
    [report, open] = useState(false)
  useEffect(() => {
    let stopped = false
    let timer: number
    async function update() {
      try {
        const next = await readShare(path[0], path[1])
        if (stopped) return
        show(next)
        fail(false)
      } catch {
        if (!stopped) fail(true)
      }
      if (!stopped) timer = window.setTimeout(update, 4000)
    }
    update()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [path])
  if (error || !snap)
    return (
      <main>
        <div className="card">
          {error
            ? t('This link is expired, revoked or unavailable.', 'लिंक समाप्त हो गया है या उपलब्ध नहीं है।')
            : t('Opening shared schedule…', 'सूची खुल रही है…')}
        </div>
      </main>
    )
  return (
    <main className="stack narrow">
      <h1>
        {snap.name} · {t('Caregiver view', 'परिवार के लिए')}
      </h1>
      {snap.day !== today() && (
        <p role="alert">{t('This schedule is from a previous day.', 'यह सूची पिछले दिन की है।')}</p>
      )}
      <Caregiver data={snap} remote report={() => open(true)} />
      {report && <Report data={snap} close={() => open(false)} />}
    </main>
  )
}
