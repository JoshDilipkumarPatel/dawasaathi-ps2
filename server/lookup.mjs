import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'

function isPublicIp(ip) {
  if (!ip) return false
  const clean = ip.replace(/^::ffff:/i, '')
  if (isIP(clean) === 4) {
    const [a, b] = clean.split('.').map(Number)
    if (a === 0 || a === 10 || a === 127) return false
    if (a === 169 && b === 254) return false
    if (a === 172 && b >= 16 && b <= 31) return false
    if (a === 192 && b === 168) return false
    if (a === 100 && b >= 64 && b <= 127) return false
    if (a >= 224) return false
    return true
  }
  const low = clean.toLowerCase()
  if (low === '::' || low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80'))
    return false
  return isIP(clean) === 6
}

export async function isSafePublicUrl(rawUrl, resolveDns = dnsLookup) {
  let url
  try {
    url = new URL(rawUrl)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
  const host = url.hostname.toLowerCase()
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false
  if (isIP(host)) return isPublicIp(host)
  try {
    const resolved = await resolveDns(host, { all: true })
    return resolved.length > 0 && resolved.every((entry) => isPublicIp(entry.address))
  } catch {
    return false
  }
}

async function fetchLimited(url, fetchFn, maxBytes = 220_000, timeoutMs = 3800) {
  const res = await fetchFn(url, {
    redirect: 'error',
    headers: { 'User-Agent': 'DawaSaathi/1.0 (+health-safety-lookup)' },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error('HTTP ' + res.status)
  if (!res.body) return (await res.text()).slice(0, maxBytes)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = '',
    bytes = 0
  try {
    while (bytes < maxBytes) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
  return text.slice(0, maxBytes)
}

function decodeHtml(str) {
  return str
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseDdgUrl(href) {
  try {
    const u = new URL(href, 'https://html.duckduckgo.com')
    const uddg = u.searchParams.get('uddg')
    return uddg || u.toString()
  } catch {
    return ''
  }
}

export function extractDdgResults(html) {
  const results = []
  const linkRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  const snipRe = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi
  const snippets = [...html.matchAll(snipRe)].map((m) => decodeHtml(m[1] || m[2] || ''))
  let idx = 0
  for (const m of html.matchAll(linkRe)) {
    const url = parseDdgUrl(m[1])
    const title = decodeHtml(m[2])
    const snippet = snippets[idx] || ''
    idx++
    if (url && title) results.push({ url, title, snippet })
    if (results.length >= 6) break
  }
  return results
}

function parseSaltAmountPairs(text) {
  const salts = []
  const re = /\b([A-Za-z][A-Za-z\s-]{2,26}?)\s*\(?\s*(\d+(?:\.\d+)?)\s*(mg|mcg|iu|g)\b\)?/gi
  const ignore = /^(?:each|contains|tablet|capsule|strip|pack|price|buy|uses|side|effects|mg|ip|bp|usp|per|approx|rs|inr)$/i
  const seen = new Set()
  for (const m of text.matchAll(re)) {
    const name = m[1].trim().replace(/^(?:and|with|plus|contains|salt|composition)\s+/i, '')
    if (!name || name.length < 3 || ignore.test(name) || seen.has(name.toLowerCase())) continue
    const amount = Number(m[2])
    const unit = m[3].toLowerCase() === 'iu' ? 'IU' : m[3].toLowerCase()
    if (!Number.isFinite(amount) || amount <= 0) continue
    seen.add(name.toLowerCase())
    salts.push({ name: name.replace(/\b\w/g, (c) => c.toUpperCase()), amount, unit })
    if (salts.length >= 3) break
  }
  return salts
}

function parseRxTermsJson(data) {
  if (!Array.isArray(data) || !Array.isArray(data[1])) return []
  const names = data[1]
  const extra = data[2] || {}
  const formsList = extra.STRENGTHS_AND_FORMS || []
  const out = []
  for (let i = 0; i < names.length && out.length < 5; i++) {
    const base = String(names[i] || '').replace(/\s*\([^)]+\)\s*$/, '').trim()
    if (!base) continue
    const variants = Array.isArray(formsList[i]) ? formsList[i] : []
    for (const v of variants.slice(0, 2)) {
      const strMatch = /(\d+(?:\.\d+)?)\s*(mg|mcg|iu|g)\s*(tab|cap|oral)/i.exec(String(v))
      if (!strMatch) continue
      const amount = Number(strMatch[1])
      const unit = strMatch[2].toLowerCase() === 'iu' ? 'IU' : strMatch[2].toLowerCase()
      const form = /^cap/i.test(strMatch[3]) ? 'capsule' : 'tablet'
      out.push({
        name: `${base} ${amount} ${unit}`,
        form,
        salts: [{ name: base.replace(/\b\w/g, (c) => c.toUpperCase()), amount, unit }],
        source: 'https://clinicaltables.nlm.nih.gov/',
      })
    }
  }
  return out
}

export async function lookupMedicineOnline(query, fetchFn = fetch, resolveDns = dnsLookup) {
  const clean = String(query || '')
    .replace(/[^\w\s./+-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  if (clean.length < 2) return []

  const results = []
  // 1. NLM ClinicalTables RxTerms (reliable structured generic/strength API, no API key needed)
  try {
    const rxUrl = `https://clinicaltables.nlm.nih.gov/api/rxterms/v3/search?terms=${encodeURIComponent(clean)}&ef=STRENGTHS_AND_FORMS`
    const jsonText = await fetchLimited(rxUrl, fetchFn, 120_000, 3200)
    results.push(...parseRxTermsJson(JSON.parse(jsonText)))
  } catch {
    // Continue to web search fallback cleanly if RxTerms fails or query is an Indian-only brand.
  }

  // 2. Web search fallback for Indian-market brands & composition snippets
  if (results.length < 2) {
    try {
      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(clean + ' tablet capsule composition mg')}`
      const html = await fetchLimited(ddgUrl, fetchFn, 220_000, 3800)
      for (const hit of extractDdgResults(html)) {
        if (!(await isSafePublicUrl(hit.url, resolveDns))) continue
        const salts = parseSaltAmountPairs(`${hit.title} ${hit.snippet}`)
        if (!salts.length) continue
        const titleHead = hit.title.split(/[-|–:]/)[0].trim().slice(0, 48)
        results.push({
          name: titleHead || clean,
          form: /\bcapsule\b/i.test(`${hit.title} ${hit.snippet}`) ? 'capsule' : 'tablet',
          salts,
          source: hit.url,
        })
        if (results.length >= 8) break
      }
    } catch {
      // Offline or blocked network returns empty cleanly.
    }
  }

  const deduped = []
  const seen = new Set()
  for (const r of results) {
    const k = r.name.toLowerCase() + ':' + r.salts.map((s) => `${s.name}:${s.amount}${s.unit}`).join('+')
    if (seen.has(k)) continue
    seen.add(k)
    deduped.push(r)
  }
  return deduped.slice(0, 6)
}

export function extractBestPhone(text) {
  const telLink = /href=["']tel:([+\d][\d\s()-]{6,17}\d)["']/i.exec(text)
  if (telLink) {
    const d = telLink[1].replace(/\D/g, '')
    if (d.length >= 8 && d.length <= 15) return telLink[1].trim()
  }
  const clean = decodeHtml(text).replace(/[‐‑–—−]/g, '-')
  const labeled =
    /(?:ph(?:one)?|tel(?:ephone)?|mob(?:ile)?|helpline|contact|call|appointment|emergency)\b[:.\s-]*([+\d][\d\s()-]{6,17}\d)/i.exec(
      clean,
    )
  if (labeled) {
    const d = labeled[1].replace(/\D/g, '')
    if (d.length >= 8 && d.length <= 15) return labeled[1].trim()
  }
  const india = /(?:^|[\s(,;:])((?:\+91[\s-]?|0)?(?:[6-9]\d{4}[\s-]?\d{5}|[1-9]\d{1,3}[\s-]?\d{6,8}))(?=$|[\s),;.])/i.exec(
    clean,
  )
  if (india) {
    const d = india[1].replace(/\D/g, '')
    if (d.length >= 10 && d.length <= 14) return india[1].trim()
  }
  return undefined
}

export async function lookupHospitalPhone({ hospital = '', doctor = '', city = '' }, fetchFn = fetch, resolveDns = dnsLookup) {
  const hClean = String(hospital).replace(/[^\w\s.,&-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  const dClean = String(doctor).replace(/[^\w\s.,&-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  const cClean = String(city).replace(/[^\w\s.-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
  if (!hClean && !dClean) return {}

  const query = [hClean, dClean, cClean, 'official website contact phone number'].filter(Boolean).join(' ')
  try {
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`
    const searchHtml = await fetchLimited(ddgUrl, fetchFn, 220_000, 3800)
    const hits = extractDdgResults(searchHtml)

    // Prioritize visiting the hospital/clinic website directly first.
    for (const hit of hits.slice(0, 3)) {
      if (!(await isSafePublicUrl(hit.url, resolveDns))) continue
      try {
        const pageHtml = await fetchLimited(hit.url, fetchFn, 220_000, 3200)
        const phone = extractBestPhone(pageHtml)
        if (phone) return { phone, website: hit.url }
      } catch {
        // Fallback to next candidate or snippet below.
      }
    }
    // Fallback to labeled phone numbers inside search snippets if site blocks bots.
    for (const hit of hits) {
      if (!(await isSafePublicUrl(hit.url, resolveDns))) continue
      const phone = extractBestPhone(`${hit.title} ${hit.snippet}`)
      if (phone) return { phone, website: hit.url }
    }
  } catch {
    // Offline or blocked network leaves doctor phone empty cleanly.
  }
  return {}
}

export async function checkAlignmentOnline(
  { medicines = [], salts = [], reportSummary = '', conditions = [] },
  fetchFn = fetch,
  resolveDns = dnsLookup,
) {
  const medList = Array.isArray(medicines) ? medicines : []
  const saltList = Array.isArray(salts) ? salts : []
  const condList = Array.isArray(conditions) ? conditions : []
  const reportLow = `${String(reportSummary || '')} ${condList.join(' ')}`.toLowerCase()
  const hasKidney = /\b(?:kidney|renal|dialysis|haemodialysis|hemodialysis|creatinine|egfr|ckd|esrd)\b/i.test(reportLow)
  const hasLiver = /\b(?:liver|hepatic|sgpt|sgot|bilirubin|cirrhosis|jaundice)\b/i.test(reportLow)
  const hasPreg = /\b(?:pregnan|antenatal|obstetric|fetal|trimester|gestational)\b/i.test(reportLow)
  if (!hasKidney && !hasLiver && !hasPreg) return []

  const uniqueSalts = [...new Set(saltList.map((s) => String(s).trim()).filter((s) => s.length >= 3))].slice(0, 4)
  const findings = []

  await Promise.all(
    uniqueSalts.map(async (salt) => {
      let warnText = ''
      let source = ''
      try {
        const fdaUrl = `https://api.fda.gov/drug/label.json?search=openfda.generic_name:${encodeURIComponent(`"${salt}"`)}&limit=1`
        const raw = await fetchLimited(fdaUrl, fetchFn, 160_000, 3200)
        const doc = JSON.parse(raw)?.results?.[0]
        if (doc) {
          warnText = [
            doc.contraindications?.[0] || '',
            doc.boxed_warning?.[0] || '',
            doc.warnings_and_cautions?.[0] || doc.warnings?.[0] || '',
            doc.use_in_specific_populations?.[0] || '',
          ]
            .join(' ')
            .slice(0, 1200)
          source = 'https://open.fda.gov/apis/drug/label/'
        }
      } catch {
        // Fallback cleanly to DuckDuckGo web snippet when OpenFDA lacks the salt
      }

      if (!warnText) {
        try {
          const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(salt + ' contraindications kidney liver pregnancy')}`
          const html = await fetchLimited(ddgUrl, fetchFn, 180_000, 3200)
          const hits = extractDdgResults(html)
          for (const hit of hits) {
            if (!(await isSafePublicUrl(hit.url, resolveDns))) continue
            warnText += ' ' + hit.title + ' ' + hit.snippet
            if (!source) source = hit.url
          }
        } catch {
          // Offline returns cleanly without failing local checks
        }
      }

      if (!warnText.trim()) return
      const hitsWarn = []
      if (
        hasKidney &&
        /\b(?:contraindicated|avoid|do not use|severe renal|renal failure|kidney failure|dialysis|lactic acidosis)\b/i.test(
          warnText,
        )
      ) {
        hitsWarn.push('kidney failure / dialysis risk')
      }
      if (
        hasLiver &&
        /\b(?:contraindicated|avoid|hepatic impairment|liver failure|hepatotox|severe liver|cirrhosis)\b/i.test(warnText)
      ) {
        hitsWarn.push('liver impairment risk')
      }
      if (
        hasPreg &&
        /\b(?:contraindicated in pregnan|fetal harm|category x|teratogenic|avoid during pregnan|pregnancy:\s*avoid)\b/i.test(
          warnText,
        )
      ) {
        hitsWarn.push('pregnancy contraindication')
      }
      if (!hitsWarn.length) return

      const involvedIds = medList
        .filter((m) => Array.isArray(m?.salts) && m.salts.some((x) => String(x).toLowerCase() === salt.toLowerCase()))
        .map((m) => m.id)
      findings.push({
        id: 'online-align-' + salt.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        kind: 'profile',
        severity: 'high',
        medicineIds: involvedIds.length ? involvedIds : medList.map((m) => m?.id).filter(Boolean),
        source: source || 'https://open.fda.gov/',
        title: `Prescription and report may not align (${salt})`,
        titleHi: `पर्चा और रिपोर्ट मेल नहीं खा सकते (${salt})`,
        reason: `Your uploaded report and this prescription with ${salt} appear to point to different health needs. We cannot decide whether a medicine is right for you—please talk to your doctor with both your report and prescription before taking it.`,
        reasonHi: `आपकी जाँच रिपोर्ट और ${salt} वाला पर्चा अलग-अलग स्थिति के लग रहे हैं। हम यह तय नहीं कर सकते कि कौन-सी दवा सही है—कृपया लेने से पहले अपनी रिपोर्ट और पर्चा दोनों लेकर डॉक्टर से बात करें।`,
      })
    }),
  )
  return findings
}
