import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { readVision, visionEnabled } from './vision.mjs'
import { checkAlignmentOnline, lookupHospitalPhone, lookupMedicineOnline } from './lookup.mjs'
if (existsSync('.env')) process.loadEnvFile()
const dev = process.argv.includes('--dev')
const root = resolve('dist')
const port = Number(process.env.PORT || 5194)
const host = process.env.HOST || '127.0.0.1'
const vaultFile = process.env.VAULT_FILE ? resolve(process.env.VAULT_FILE) : ''
const vault = new Map()
if (vaultFile && existsSync(vaultFile)) {
  try {
    const saved = JSON.parse(readFileSync(vaultFile, 'utf8'))
    for (const [k, v] of Object.entries(saved)) {
      if (v && v.expiry > Date.now()) vault.set(k, v)
    }
  } catch {
    // Ignore corrupt vault file on boot
  }
}
let vaultWriting = false
let vaultDirty = false
const persistVault = () => {
  if (!vaultFile) return
  if (vaultWriting) {
    vaultDirty = true
    return
  }
  vaultWriting = true
  const tmp = vaultFile + '.tmp'
  const data = JSON.stringify(Object.fromEntries(vault))
  void writeFile(tmp, data, 'utf8')
    .then(() => rename(tmp, vaultFile))
    .catch(() => {
      // Non-fatal persistence error
    })
    .finally(() => {
      vaultWriting = false
      if (vaultDirty) {
        vaultDirty = false
        persistVault()
      }
    })
}
const ttl = 86400000
let busy = false
let lookupInFlight = 0
const maxLookupInFlight = 4
const purge = () => {
  const now = Date.now()
  let changed = false
  for (const [id, entry] of vault) {
    if (entry.expiry <= now) {
      vault.delete(id)
      changed = true
    }
  }
  if (changed) persistVault()
}
setInterval(purge, 60000).unref()
async function body(req, max) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw Error()
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    size += buf.length
    if (size > max) throw Error()
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function api(req, res, path) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  const send = (status, value = {}) => {
    res.statusCode = status
    res.end(JSON.stringify(value))
  }
  if (
    req.headers['sec-fetch-site'] === 'cross-site' ||
    (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
  )
    return send(403)
  if (path === '/api/read') {
    if (req.method === 'GET')
      return send(200, {
        enabled: visionEnabled(),
        provider: visionEnabled()
          ? new URL(process.env.VISION_BASE_URL || 'https://api.openai.com/v1').hostname
          : '',
      })
    if (!visionEnabled() || req.method !== 'POST') return send(404)
    if (busy) return send(429)
    busy = true
    try {
      const { dataUrl } = await body(req, 8100000)
      return send(200, { lines: await readVision(dataUrl) })
    } catch {
      return send(422)
    } finally {
      busy = false
    }
  }
  if (path === '/api/medicine-lookup' || path === '/api/hospital-phone' || path === '/api/check-alignment') {
    if (req.method !== 'POST') return send(405)
    if (lookupInFlight >= maxLookupInFlight) return send(429)
    lookupInFlight++
    try {
      if (path === '/api/medicine-lookup') {
        const { query } = await body(req, 4096)
        return send(200, { results: await lookupMedicineOnline(query) })
      }
      if (path === '/api/hospital-phone') {
        const { hospital, doctor, city } = await body(req, 4096)
        return send(200, await lookupHospitalPhone({ hospital, doctor, city }))
      }
      const payload = await body(req, 16384)
      return send(200, { findings: await checkAlignmentOnline(payload) })
    } catch {
      return send(400)
    } finally {
      lookupInFlight--
    }
  }
  // The share reader only has an identifier and a decryption key. Updates
  // and revocation require the distinct writer secret, kept by the patient.
  const id = path.match(/^\/api\/share\/([a-f0-9]{64})$/)?.[1]
  if (!id) return send(404)
  const current = vault.get(id)
  if (req.method === 'GET')
    return current && !current.revoked && current.expiry > Date.now() ? send(200, current) : send(404)
  const writer = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if (!writer || createHash('sha256').update(writer).digest('hex') !== id) return send(403)
  if (req.method === 'DELETE') {
    // Forget the ciphertext immediately. An older tab may still have the writer key.
    if (!current && vault.size >= 512) purge()
    if (!current && vault.size >= 512) return send(503)
    vault.set(id, { revoked: true, expiry: current?.expiry ?? Date.now() + ttl })
    persistVault()
    return send(200)
  }
  if (req.method !== 'PUT') return send(405)
  if (current?.revoked) return send(403)
  const { payload } = await body(req, 180000)
  // DELETE or another PUT may have completed while the upload was streaming.
  // Keep the final checks and write synchronous, and never renew a link on update.
  const entry = vault.get(id)
  const now = Date.now()
  if (entry?.revoked || (entry && entry.expiry <= now)) return send(403)
  if (!entry && (current || req.headers['if-match'] === '*')) return send(403)
  if (!entry && vault.size >= 512) purge()
  if (!entry && vault.size >= 512) return send(503)
  if (typeof payload !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(payload)) return send(400)
  const expiry = entry?.expiry ?? now + ttl
  vault.set(id, { payload, expiry })
  persistVault()
  send(200, { expiry, now })
}
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.wasm': 'application/wasm',
}
let vite
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    if (path.startsWith('/api/')) return await api(req, res, path)
    if (vite) return vite.middlewares(req, res)
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
    const stream = createReadStream(file)
    stream.on('error', () => {
      if (res.headersSent) res.destroy()
      else res.writeHead(404).end()
    })
    stream.pipe(res)
  } catch {
    res.writeHead(400).end()
  }
})
if (dev)
  vite = await (await import('vite')).createServer({ server: { middlewareMode: true, hmr: { server } } })
server.listen(port, host, () =>
  console.log('DawaSaathi running at http://' + host + ':' + server.address().port),
)
