import type { Snapshot } from './model'
type Secrets = { id: string; writer: string; key: string }
export type Share = Secrets & { expiry: number; localExpiry: number }
export class ShareUnavailable extends Error {}
const hex = (b: Uint8Array) => Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('')
const bytes = (s: string) => Uint8Array.from(s.match(/../g)!, (n) => parseInt(n, 16))
const getKey = (k: string) =>
  crypto.subtle.importKey('raw', bytes(k), 'AES-GCM', false, ['encrypt', 'decrypt'])
export async function startShare(): Promise<Secrets> {
  const writer = hex(crypto.getRandomValues(new Uint8Array(32)))
  const id = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(writer))))
  return {
    id,
    writer,
    key: hex(crypto.getRandomValues(new Uint8Array(32))),
  }
}
export function link(s: Share) {
  return location.origin + location.pathname + '#care/' + s.id + '/' + s.key
}
export async function publish(s: Secrets | Share, data?: Snapshot) {
  let body
  if (data) {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      await getKey(s.key),
      new TextEncoder().encode(JSON.stringify(data)),
    )
    const payload = btoa(
      Array.from(new Uint8Array([...iv, ...new Uint8Array(cipher)]), (c) => String.fromCharCode(c)).join(
        '',
      ),
    )
    body = JSON.stringify({ payload })
  }
  const result = await fetch('/api/share/' + s.id, {
    method: data ? 'PUT' : 'DELETE',
    body,
    headers: {
      Authorization: 'Bearer ' + s.writer,
      'Content-Type': 'application/json',
      // Updates must not recreate a link after server restart or expiry.
      ...('expiry' in s && data ? { 'If-Match': '*' } : {}),
    },
  })
  if (result.status === 403) throw new ShareUnavailable()
  if (!result.ok) throw Error()
  if (!data) return
  const { expiry, now } = await result.json()
  if (!Number.isFinite(expiry) || !Number.isFinite(now) || expiry <= now) throw Error()
  // Display the server's absolute expiry. Schedule the timer by duration so
  // a patient's device clock cannot shorten or extend access.
  return { ...s, expiry, localExpiry: Date.now() + (expiry - now) } as Share
}
export async function readShare(id: string, key: string): Promise<Snapshot> {
  if (!/^[a-f0-9]{64}$/.test(id) || !/^[a-f0-9]{64}$/.test(key)) throw Error()
  const res = await fetch('/api/share/' + id, { cache: 'no-store' })
  if (!res.ok) throw Error()
  const bytes = Uint8Array.from(atob((await res.json()).payload), (c) => c.charCodeAt(0))
  const data = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12) },
    await getKey(key),
    bytes.slice(12),
  )
  return JSON.parse(new TextDecoder().decode(data))
}
