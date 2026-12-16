import { useEffect, useRef, useState } from 'react'
import { startShare, publish, ShareUnavailable, type Share } from './share'
import type { Snapshot } from './model'

function stripPhotos(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    medicines: snapshot.medicines.map(({ photo: _, ...m }) => m),
  }
}

// Serialize changes from this tab. The server enforces revocation across tabs.
export function useSharing(initial: Share | undefined, data: Snapshot) {
  const [share, connect] = useState(initial)
  const [offline, notify] = useState(false)
  const [working, setWorking] = useState(false)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const sent = useRef<{ id: string; data: Snapshot } | undefined>(undefined)
  function enqueue(s: Parameters<typeof publish>[0], snapshot?: Snapshot) {
    const job = queue.current.then(async () => {
      if (snapshot && sent.current?.id === s.id && sent.current.data === snapshot) return
      const result = await publish(s, snapshot ? stripPhotos(snapshot) : undefined)
      sent.current = snapshot ? { id: s.id, data: snapshot } : undefined
      return result
    })
    queue.current = job.catch(() => {})
    return job
  }

  useEffect(() => {
    if (!share) return
    const remaining = (share.localExpiry ?? share.expiry) - Date.now()
    if (remaining <= 0) {
      connect(undefined)
      return
    }
    let active = true
    function sync() {
      enqueue(share!, data).then(
        () => {
          if (active) notify(false)
        },
        (error) => {
          if (!active) return
          if (error instanceof ShareUnavailable) connect(undefined)
          else notify(true)
        },
      )
    }
    sync()
    window.addEventListener('online', sync)
    const timer = setTimeout(() => connect(undefined), remaining)
    return () => {
      active = false
      window.removeEventListener('online', sync)
      clearTimeout(timer)
    }
  }, [share, data])

  async function toggleShare() {
    setWorking(true)
    try {
      if (share) {
        await enqueue(share)
        connect(undefined)
      } else {
        const created = await enqueue(await startShare(), data)
        connect(created)
      }
      notify(false)
    } finally {
      setWorking(false)
    }
  }
  return { share, offline, working, toggleShare }
}
