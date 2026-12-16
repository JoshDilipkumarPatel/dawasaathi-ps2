import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { searchSingle } from '../src/single.ts'
import { catalog, matchBrand } from '../src/catalog.ts'
import extended from '../data/brands.json' with { type: 'json' }

const contents = readFileSync(new URL('../public/data/single.json', import.meta.url), 'utf8')

test('single-source suggestions fail closed, retry and never send the query', async (t) => {
  let available = false
  const requested: string[] = []
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    requested.push(path)
    return available ? new Response(contents) : new Response(null, { status: 404 })
  })
  assert.deepEqual(await searchSingle('Aceto 650'), [])
  available = true
  assert.deepEqual(
    (await searchSingle('Aceto')).map((b) => b.name),
    ['Aceto 500', 'Aceto 650'],
  )
  const [b] = await searchSingle('Tab. ACETO 650 mg')
  assert.equal(b.name, 'Aceto 650')
  assert.equal(b.form, 'tablet')
  assert.deepEqual(b.salts, [{ name: 'Paracetamol', amount: 650, unit: 'mg' }])
  assert.equal(new URL(b.source!).hostname, 'www.kaggle.com')
  assert.equal(matchBrand('Aceto 650'), undefined)
  assert.equal((await searchSingle('Abcid 20 capsule'))[0].form, 'capsule')
  assert.equal((await searchSingle('Adipin 2.5mg'))[0].salts[0].amount, 2.5)
  assert.equal((await searchSingle('Az')).length, 20)
  for (const term of [
    'Aceto 6',
    'Aceto 6-50',
    'Aceto 650 mcg',
    'Aceto 650 SR',
    'Aceto 650 capsule',
    'Adipin 2',
    'Adipin 25',
    'Dolo 650',
    'Abamlo 5',
    'Olmax 20',
    'Glycomet-GP 2',
    '500',
    '',
  ]) {
    assert.deepEqual(await searchSingle(term), [], term)
  }
  assert.deepEqual(requested, ['/data/single.json', '/data/single.json'])
})

test('candidates have unique product keys, separate brand stems and known ingredient amounts', () => {
  const { rows, salts } = JSON.parse(contents)
  const blocked = new Set([...catalog, ...extended].map((b) => b.name.toLowerCase().split(/[^a-z]/)[0]))
  const permitted = new Set(
    extended
      .filter((b) => b.salts.length === 1 && b.salts[0].unit === 'mg')
      .map((b) => b.salts[0].name + ':' + b.salts[0].amount),
  )
  const seen = new Set<string>()
  assert.ok(rows.length > 28000)
  for (const [name, amount, salt, kind] of rows) {
    const id = name.toLowerCase() + ':' + amount
    assert.ok(!seen.has(id) && !blocked.has(name.toLowerCase()), id)
    seen.add(id)
    assert.ok(kind === 0 || kind === 1)
    assert.ok(+amount > 0 && permitted.has(salts[salt] + ':' + amount), id)
  }
})
