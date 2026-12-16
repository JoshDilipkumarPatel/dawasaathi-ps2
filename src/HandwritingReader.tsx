import { useEffect, useRef, useState } from 'react'
import { PenLine, ScanLine } from 'lucide-react'
import { Modal, useT } from './ui'

// Let the patient choose a complete row even when page segmentation missed it.
type ReaderProps = {
  image: string
  apply: (crop: string, text: string) => void
}
export function HandwritingReader(props: ReaderProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="link retry" onClick={() => setOpen(true)}>
        <PenLine size={16} />
        {t('Read handwriting', 'लिखावट पढ़ें')}
      </button>
      {open && <LineCropper {...props} close={() => setOpen(false)} />}
    </>
  )
}

function LineCropper({ image, apply, close }: ReaderProps & { close: () => void }) {
  const t = useT()
  const [ready, setReady] = useState(false)
  const ref = useRef<HTMLImageElement>(null)
  const [range, change] = useState([0, 100])
  const [first, last] = range
  const [pending, wait] = useState(false)
  const [result, show] = useState<{ crop: string; text: string }>()
  const anchor = useRef<number | null>(null)
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth) setReady(true)
  }, [image])
  function boundary(y: number) {
    const box = ref.current!.getBoundingClientRect()
    if (!box.height) return 0
    return Math.max(0, Math.min(100, Math.round((100 * (y - box.top)) / box.height)))
  }
  function select(range: number[]) {
    change(range)
    show(undefined)
  }
  async function read() {
    const original = ref.current!
    const canvas = document.createElement('canvas')
    canvas.width = original.naturalWidth
    canvas.height = Math.max(1, Math.round((original.naturalHeight * (last - first)) / 100))
    canvas.getContext('2d')!.drawImage(original, 0, -Math.round((original.naturalHeight * first) / 100))
    const crop = canvas.toDataURL('image/jpeg', 0.95)
    wait(true)
    try {
      const { readHandwriting } = await import('./handwriting')
      show({ crop, text: await readHandwriting(crop) })
    } catch {
      show({ crop, text: '' })
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={t('Read a handwritten line', 'लिखी हुई पंक्ति पढ़ें')} close={close} wide>
      <p>
        {t(
          'Drag over one complete line, including the dose. The second reader runs on this device.',
          'खुराक सहित एक पूरी पंक्ति पर उँगली खींचें। दूसरा रीडर इसी डिवाइस पर चलेगा।',
        )}
      </p>
      <div
        className="cropper"
        onPointerDown={(e) => {
          if (!ready || pending) return
          e.currentTarget.setPointerCapture(e.pointerId)
          anchor.current = boundary(e.clientY)
        }}
        onPointerMove={(e) => {
          if (anchor.current === null || pending) return
          const y = boundary(e.clientY)
          if (Math.abs(anchor.current - y) >= 1)
            select([Math.min(anchor.current, y), Math.max(anchor.current, y)])
        }}
        onPointerUp={() => (anchor.current = null)}
        onPointerCancel={() => (anchor.current = null)}
      >
        <img
          ref={ref}
          src={image}
          onLoad={() => setReady(true)}
          alt={t('Line to read', 'पढ़ने की पंक्ति')}
          draggable={false}
        />
        <div style={{ top: first + '%', height: last - first + '%' }} />
      </div>
      <div className="fields">
        <label>
          {t('Top edge', 'ऊपरी किनारा')}
          <input
            disabled={pending}
            type="range"
            min={0}
            max={99}
            value={first}
            onChange={(e) => select([Math.min(last - 1, +e.target.value), last])}
          />
        </label>
        <label>
          {t('Bottom edge', 'निचला किनारा')}
          <input
            disabled={pending}
            type="range"
            min={1}
            max={100}
            value={last}
            onChange={(e) => select([first, Math.max(first + 1, +e.target.value)])}
          />
        </label>
      </div>
      {result && (
        <>
          <img className="photo" src={result.crop} alt={t('Selected line', 'चुनी गई पंक्ति')} />
          {result.text ? (
            <>
              <p className="transcript">{result.text}</p>
              <p>
                {t(
                  'Using this draft replaces the fields on this line. Check each one before confirming.',
                  'इस पाठ से पंक्ति के खाने बदलेंगे। पुष्टि से पहले हर विवरण जाँचें।',
                )}
              </p>
            </>
          ) : (
            <div className="notice">
              {t(
                'Could not read this line. Compare the crop or ask a pharmacist.',
                'यह पंक्ति पढ़ी नहीं गई। फोटो मिलाएँ या फ़ार्मासिस्ट से पूछें।',
              )}
            </div>
          )}
        </>
      )}
      <div className="modal-foot">
        <button className="secondary" disabled={!ready || pending} onClick={read}>
          <ScanLine size={17} />
          {pending ? t('Reading…', 'पढ़ रहे हैं…') : t('Read selection', 'चयन पढ़ें')}
        </button>
        {result && (
          <button
            className="primary"
            disabled={pending}
            onClick={() => {
              apply(result.crop, result.text)
              close()
            }}
          >
            {result.text ? t('Use draft', 'पाठ इस्तेमाल करें') : t('Enter manually', 'खुद भरें')}
          </button>
        )}
      </div>
    </Modal>
  )
}
