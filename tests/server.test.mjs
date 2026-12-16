import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { startShare, publish, readShare, ShareUnavailable } from '../src/share.ts'
import { demo, snapshot } from '../src/model.ts'
import { checkAlignmentOnline, isSafePublicUrl, lookupHospitalPhone, lookupMedicineOnline } from '../server/lookup.mjs'

const fetchHTTP = globalThis.fetch
let server, url
const json = { 'Content-Type': 'application/json' }
const address = (s) => '/api/share/' + s.id
const headers = (s) => ({ ...json, Authorization: 'Bearer ' + s.writer })
const data = snapshot(demo())

before(async () => {
  server = spawn(process.execPath, ['server/start.mjs'], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', VISION_API_KEY: '', VISION_MODEL: '' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const lines = createInterface({ input: server.stdout })
  const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(10000) })
  url = new URL(line.split(' ').at(-1))
  assert.ok(Number(url.port) > 0)
  // Resolve same-origin URLs as a browser would, against the isolated test server.
  globalThis.fetch = (path, options) => fetchHTTP(new URL(path, url), options)
})
after(async () => {
  globalThis.fetch = fetchHTTP
  if (server && server.exitCode === null) {
    const exit = once(server, 'exit')
    server.kill()
    await exit
  }
})

test('server rejects cross-site calls, unsafe static paths and unconfigured image reading', async () => {
  assert.equal((await fetch('/api/read', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
  assert.equal((await fetch('/api/read', { headers: { Origin: 'https://other.invalid' } })).status, 403)
  assert.deepEqual(await (await fetch('/api/read')).json(), { enabled: false, provider: '' })
  assert.equal((await fetch('/api/read', { method: 'POST', headers: json, body: '{}' })).status, 404)
  // Send the path without client-side path normalization.
  const req = request(url, { path: '/../server/start.mjs' })
  req.end()
  const [res] = await once(req, 'response')
  res.resume()
  assert.equal(res.statusCode, 404)
  assert.equal((await fetch('/..%2Fserver%2Fstart.mjs')).status, 404)
  assert.equal((await fetch('/api/share/bad-id')).status, 404)
})
test('the relay requires the writer secret, same origin and a valid payload', async () => {
  const s = await startShare(),
    other = await startShare()
  const path = address(s)
  for (const method of ['PUT', 'DELETE']) {
    for (const h of [json, headers(other), { ...headers(s), Origin: 'https://invalid.example' }]) {
      assert.equal((await fetch(path, { method, headers: h, body: '{}' })).status, 403)
    }
  }
  assert.equal((await fetch(path, { method: 'PATCH', headers: headers(s) })).status, 405)
  for (const body of [
    'not-json',
    '{}',
    '{"payload":"!"}',
    JSON.stringify({ payload: 'a'.repeat(180001) }),
  ]) {
    assert.equal((await fetch(path, { method: 'PUT', headers: headers(s), body })).status, 400)
  }
  assert.equal((await fetch(path)).status, 404)
})

test('AES-GCM round trip, independent IVs and rejection of tampered ciphertext', async () => {
  const s = await publish(await startShare(), data)
  const path = address(s)
  const res = await fetch(path)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const first = await res.json()
  assert.ok(!JSON.stringify(first).includes(data.name))
  assert.deepEqual(await readShare(s.id, s.key), data)
  await assert.rejects(readShare(s.id, (await startShare()).key))
  await publish(s, data)
  const second = await (await fetch(path)).json()
  assert.notEqual(first.payload, second.payload)
  const bytes = Buffer.from(second.payload, 'base64')
  bytes[bytes.length - 1] ^= 1
  const tampered = await fetch(path, {
    method: 'PUT',
    headers: headers(s),
    body: JSON.stringify({ payload: bytes.toString('base64') }),
  })
  assert.equal(tampered.status, 200)
  await assert.rejects(readShare(s.id, s.key))
})

test('clock offsets do not affect expiry and updates cannot extend a link', async (t) => {
  const keys = await startShare()
  const now = Date.now()
  const day = 86400000
  t.mock.method(Date, 'now', () => now + 120000)
  const s = await publish(keys, data)
  assert.ok(Math.abs(s.expiry - (now + day)) < 5000)
  assert.ok(Math.abs(s.localExpiry - (now + day + 120000)) < 5000)
  const reply = await fetch(address(s), {
    method: 'PUT',
    headers: headers(s),
    body: JSON.stringify({ payload: 'YWJj', expiry: now + day * 10 }),
  })
  assert.equal(reply.status, 200)
  assert.equal((await reply.json()).expiry, s.expiry)
})

test('revocation removes the snapshot and blocks an older writer, including repeated DELETE', async () => {
  const keys = await startShare()
  const s = await publish(keys, data)
  await publish(s)
  await publish(s)
  assert.equal((await fetch(address(s))).status, 404)
  await assert.rejects(publish(s, data), ShareUnavailable)
  await assert.rejects(publish(keys, data), ShareUnavailable)
  await assert.rejects(readShare(s.id, s.key))
  const stale = { ...(await startShare()), expiry: s.expiry }
  await assert.rejects(publish(stale, data), ShareUnavailable)
})

test('a pending upload cannot undo a concurrent revocation', async () => {
  const s = await publish(await startShare(), data)
  // Wait for the server to accept headers, then leave JSON deliberately incomplete.
  const pending = request(url, {
    method: 'PUT',
    path: address(s),
    headers: { ...headers(s), Expect: '100-continue' },
  })
  const accepted = once(pending, 'continue')
  const response = once(pending, 'response')
  pending.flushHeaders()
  await accepted
  pending.write('{"payload":"')
  await publish(s)
  pending.end('YWJj"}')
  const [res] = await response
  res.resume()
  assert.equal(res.statusCode, 403)
  assert.equal((await fetch(address(s))).status, 404)
})

test('online medicine and hospital lookups validate URLs and parse results safely', async () => {
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }]
  assert.equal(await isSafePublicUrl('http://127.0.0.1/secret', publicDns), false)
  assert.equal(await isSafePublicUrl('http://169.254.169.254/latest', publicDns), false)
  assert.equal(await isSafePublicUrl('http://localhost:8080', publicDns), false)
  assert.equal(await isSafePublicUrl('https://clinicaltables.nlm.nih.gov/', publicDns), true)

  const rxFetch = async () =>
    new Response(
      JSON.stringify([1, ['Empagliflozin (Oral Pill)'], { STRENGTHS_AND_FORMS: [['10 mg Tab', '25 mg Tab']] }]),
    )
  const meds = await lookupMedicineOnline('Jardiance', rxFetch, publicDns)
  assert.equal(meds[0].name, 'Empagliflozin 10 mg')
  assert.deepEqual(meds[0].salts, [{ name: 'Empagliflozin', amount: 10, unit: 'mg' }])

  const hospFetch = async (targetUrl) => {
    if (targetUrl.startsWith('https://html.duckduckgo.com')) {
      return new Response(
        '<a class="result__a" href="https://apollodiagnostics.in/">Apollo Diagnostics</a><div class="result__snippet">Diagnostics</div>',
      )
    }
    return new Response('<footer>Call us: <a href="tel:+917922233445">+91 79222 33445</a></footer>')
  }
  const hosp = await lookupHospitalPhone(
    { hospital: 'Apollo Diagnostics', city: 'Indore' },
    hospFetch,
    publicDns,
  )
  assert.equal(hosp.phone, '+917922233445')
  assert.equal(hosp.website, 'https://apollodiagnostics.in/')

  assert.equal((await fetch('/api/medicine-lookup')).status, 405)
  assert.equal(
    (await fetch('/api/medicine-lookup', { method: 'POST', headers: { Origin: 'https://other.invalid' } })).status,
    403,
  )
  assert.equal((await fetch('/api/hospital-phone')).status, 405)

  const fdaFetch = async () =>
    Response.json({
      results: [
        {
          indications_and_usage: ['Type 2 diabetes mellitus'],
          contraindications: ['Contraindicated in severe renal failure and patients on dialysis due to lactic acidosis.'],
        },
      ],
    })
  const alignFindings = await checkAlignmentOnline(
    {
      medicines: [{ id: 'm1', name: 'Glycomet 500', salts: ['Metformin'] }],
      salts: ['Metformin'],
      reportSummary: 'Kidney failure / Dialysis Creatinine 6.4',
      conditions: ['Kidney failure / Dialysis'],
    },
    fdaFetch,
    publicDns,
  )
  assert.equal(alignFindings.length, 1)
  assert.equal(alignFindings[0].id, 'online-align-metformin')
  assert.equal((await fetch('/api/check-alignment')).status, 405)

  // Verify redirect: 'error' is passed to fetchFn so lookups cannot follow redirects onto loopback/private IPs.
  let seenRedirectMode
  const redirectSpy = async (_u, opts) => {
    seenRedirectMode = opts?.redirect
    throw new Error('redirect blocked')
  }
  const blocked = await lookupHospitalPhone({ hospital: 'Test Clinic' }, redirectSpy, publicDns)
  assert.deepEqual(blocked, {})
  assert.equal(seenRedirectMode, 'error')

  // Verify UTF-8 multi-byte Hindi text sent in separate TCP chunks arrives intact at POST handlers.
  const utfBody = Buffer.from(
    JSON.stringify({ salts: [], medicines: [], reportSummary: 'रिपोर्ट लिवर जाँच · साफ़', conditions: [] }),
    'utf8',
  )
  const mid = utfBody.indexOf(0xe0) + 1 // split cleanly inside a 3-byte Devanagari character
  const chunked = request(url, {
    method: 'POST',
    path: '/api/check-alignment',
    headers: { ...json, 'Content-Length': String(utfBody.length) },
  })
  chunked.write(utfBody.subarray(0, mid))
  chunked.end(utfBody.subarray(mid))
  const [chunkedRes] = await once(chunked, 'response')
  chunkedRes.resume()
  assert.equal(chunkedRes.statusCode, 200)

  // Verify snippet fallback refuses non-public / unsafe website URLs.
  const unsafeHosp = await lookupHospitalPhone(
    { hospital: 'Bad Clinic' },
    async () =>
      new Response(
        '<a class="result__a" href="javascript:alert(1)">Bad Clinic</a><div class="result__snippet">Phone: +91 98000 00199</div>',
      ),
    publicDns,
  )
  assert.deepEqual(unsafeHosp, {})
})

test('VAULT_FILE persists active shares across server restart and drops expired entries', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'dawasaathi-vault-'))
  const vf = join(dir, 'vault.json')
  const spawnVault = async () => {
    const child = spawn(process.execPath, ['server/start.mjs'], {
      env: { ...process.env, PORT: '0', HOST: '127.0.0.1', VAULT_FILE: vf, VISION_API_KEY: '', VISION_MODEL: '' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const lines = createInterface({ input: child.stdout })
    const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(10000) })
    lines.close()
    const base = new URL(line.split(' ').at(-1))
    return { child, base }
  }
  const stop = async (child) => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'exit')
      child.kill()
      await exit
    }
  }
  let p1, p2
  try {
    writeFileSync(vf, JSON.stringify({ ['0'.repeat(64)]: { payload: 'YWJj', expiry: Date.now() - 1000 } }), 'utf8')
    p1 = await spawnVault()
    const keys = await startShare()
    const put = await fetchHTTP(new URL('/api/share/' + keys.id, p1.base), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keys.writer },
      body: JSON.stringify({ payload: 'YWJj' }),
    })
    assert.equal(put.status, 200)
    await new Promise((r) => setTimeout(r, 120))
    await stop(p1.child)

    p2 = await spawnVault()
    assert.equal((await fetchHTTP(new URL('/api/share/' + '0'.repeat(64), p2.base))).status, 404)
    const got = await fetchHTTP(new URL('/api/share/' + keys.id, p2.base))
    assert.equal(got.status, 200)
    assert.equal((await got.json()).payload, 'YWJj')
  } finally {
    await stop(p1?.child)
    await stop(p2?.child)
    rmSync(dir, { recursive: true, force: true })
  }
})
