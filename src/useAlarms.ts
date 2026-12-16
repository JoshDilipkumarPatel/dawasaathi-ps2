import { useEffect, useMemo, useRef, useState } from 'react'
import { archiveDay, clock, today, type RecordSet, type Snapshot, type Translate } from './model'
import { activeReminders, chime } from './ui'

export function useAlarms(
  data: Snapshot,
  hi: boolean,
  t: Translate,
  paused: boolean,
  disabled: boolean,
  onRoll: (updater: (s: RecordSet) => RecordSet) => void,
) {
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
  const activeDue = useMemo(
    () => (alarms ? activeReminders(data, now, silenced).filter((g) => g.stage === 'due') : []),
    [alarms, data, now, silenced],
  )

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
    if (disabled) return
    function roll() {
      const current = new Date()
      const day = today(current)
      setNow(current)
      onRoll((s) => (s.day === day ? s : archiveDay(s, day)))
    }
    const timer = setInterval(roll, 15000)
    window.addEventListener('focus', roll)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', roll)
    }
  }, [disabled, onRoll])

  useEffect(() => {
    if (disabled || !alarms) return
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
  }, [disabled, alarms, data, now, silenced, hi])

  useEffect(() => {
    if (disabled || !alarms || paused || !activeDue.length) return
    const ring = setInterval(() => chime(true), 3500)
    return () => clearInterval(ring)
  }, [disabled, alarms, paused, activeDue.length])

  return { alarms, now, silenced, activeDue, snoozeAlarm, dismissAlarm, toggleAlarms }
}
