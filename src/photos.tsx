import { useEffect, useRef, useState } from 'react'
import { Camera, Check, ImagePlus, RotateCcw } from 'lucide-react'
import { Modal, useT } from './ui'

export async function photo(file: Blob) {
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 2200 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = image.naturalWidth * scale
    canvas.height = image.naturalHeight * scale
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.92)
  } finally {
    URL.revokeObjectURL(url)
  }
}
export function sampleImage(id: string) {
  return '/samples/' + id + '.png'
}

export async function samplePhoto(id: string) {
  const response = await fetch(sampleImage(id))
  if (!response.ok) throw Error('Sample photo unavailable')
  return response.blob()
}

function CameraModal({
  add,
  close,
}: {
  add: (files: File[]) => void
  close: () => void
}) {
  const t = useT()
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [shot, setShot] = useState<{ url: string; blob: Blob }>()
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  function stopStream() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    setReady(false)
  }

  useEffect(() => {
    let active = true
    async function start() {
      setError('')
      setReady(false)
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          t(
            'Live camera is unavailable in this browser. Choose or upload a camera photo instead.',
            'इस ब्राउज़र में लाइव कैमरा उपलब्ध नहीं है। नीचे से फोटो चुनें।',
          ),
        )
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        })
        if (!active) {
          for (const track of stream.getTracks()) track.stop()
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
          if (active) setReady(true)
        }
      } catch {
        if (active) {
          setError(
            t(
              'Camera access was blocked or no camera was found. Allow permission or pick a photo.',
              'कैमरा अनुमति नहीं मिली या कैमरा उपलब्ध नहीं है। अनुमति दें या फोटो चुनें।',
            ),
          )
        }
      }
    }
    void start()
    return () => {
      active = false
      stopStream()
    }
  }, [])

  useEffect(() => {
    return () => {
      if (shot) URL.revokeObjectURL(shot.url)
    }
  }, [shot])

  function capture() {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        setShot({ url: URL.createObjectURL(blob), blob })
      },
      'image/jpeg',
      0.94,
    )
  }

  function retake() {
    if (shot) URL.revokeObjectURL(shot.url)
    setShot(undefined)
  }

  function proceed() {
    if (!shot) return
    const file = new File([shot.blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' })
    stopStream()
    close()
    add([file])
  }

  return (
    <Modal title={t('Take photo', 'फोटो लें')} close={close} wide>
      <div className="camera-box">
        {error ? (
          <div className="notice">{error}</div>
        ) : (
          <div className={shot ? 'viewfinder visually-hidden' : 'viewfinder'}>
            <video ref={videoRef} autoPlay playsInline muted />
          </div>
        )}
        {shot && (
          <>
            <img className="photo" src={shot.url} alt={t('Captured preview', 'खींची गई फोटो')} />
            <p className="muted">
              {t(
                'Check that medicine name, strength, or handwriting looks sharp before continuing.',
                'आगे बढ़ने से पहले जाँचें कि दवा का नाम, मात्रा या लिखावट साफ़ दिख रही है।',
              )}
            </p>
            <div className="modal-foot">
              <button type="button" className="secondary" onClick={retake}>
                <RotateCcw size={17} />
                {t('Retake', 'दोबारा लें')}
              </button>
              <button type="button" className="primary" onClick={proceed}>
                <Check size={17} />
                {t('Proceed ahead', 'आगे बढ़ें')}
              </button>
            </div>
          </>
        )}
        {!shot && (
          <div className="modal-foot">
            <label className="secondary">
              <ImagePlus size={17} />
              {t('Choose file instead', 'फ़ाइल से चुनें')}
              <input
                className="visually-hidden"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    const files = Array.from(e.target.files)
                    stopStream()
                    close()
                    add(files)
                  }
                  e.target.value = ''
                }}
              />
            </label>
            {!error && (
              <button type="button" className="primary" disabled={!ready} onClick={capture}>
                <Camera size={17} />
                {t('Capture photo', 'फोटो खींचें')}
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

export function PhotoButtons({ add }: { add: (files: File[]) => void }) {
  const t = useT()
  const [cameraOpen, setCameraOpen] = useState(false)
  return (
    <div className="actions">
      <label className="primary">
        <ImagePlus size={18} />
        {t('Choose photos', 'फोटो चुनें')}
        <input
          className="visually-hidden"
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) add(Array.from(e.target.files))
            e.target.value = ''
          }}
        />
      </label>
      <button type="button" className="secondary" onClick={() => setCameraOpen(true)}>
        <Camera size={18} />
        {t('Take photo', 'फोटो लें')}
      </button>
      {cameraOpen && <CameraModal add={add} close={() => setCameraOpen(false)} />}
    </div>
  )
}
