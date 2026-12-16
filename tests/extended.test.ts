import assert from 'node:assert/strict'
import { test } from 'node:test'
import products from '../data/brands.json' with { type: 'json' }
import { matchBrand } from '../src/catalog.ts'
import { searchExtended } from '../src/extended.ts'

test('ingredient strengths remain attached to the right salt on mixed products', async () => {
  const [brand] = await searchExtended('Tab. Janumet 50/500 mg')
  assert.equal(brand.name, 'Janumet 50/500')
  assert.deepEqual(brand.salts, [
    { name: 'Sitagliptin', amount: 50, unit: 'mg' },
    { name: 'Metformin', amount: 500, unit: 'mg' },
  ])
  assert.deepEqual(await searchExtended('Janumet 50/500 capsule'), [])
})

test('search preserves units, decimals and variant suffixes', async () => {
  const [brand] = await searchExtended('Ab-amlo 5 mg')
  assert.equal(brand.salts[0].amount, 5)
  assert.equal(brand.salts[0].name, 'Amlodipine')
  assert.equal((await searchExtended('Amlong 2.5'))[0].salts[0].amount, 2.5)
  assert.equal((await searchExtended('Acuvin 37.5/325 mg'))[0].name, 'Acuvin')
  for (const term of [
    'Amlong 2',
    'Amlong 25',
    'Abamlo 5 mcg',
    'Abamlo 5 SR',
    'Abamlo 0.5mg',
    '500',
    '',
  ]) {
    assert.deepEqual(await searchExtended(term), [])
  }
})

test('cross-source conflicts and products already in the curated index stay out of suggestions', async () => {
  for (const term of ['Glycomet-GP 0.5', 'Glycomet-GP 2', 'Olmax 20', 'Dolo 650', 'Omez 20']) {
    assert.deepEqual(await searchExtended(term), [])
  }
  const results = await searchExtended('Te')
  assert.equal(results.length, 20)
  assert.ok(results.every((b) => !matchBrand(b.name)))
})

test('bundled candidates are unique oral solids with source links and complete numeric data', () => {
  const names = new Set<string>()
  assert.ok(products.length > 700)
  for (const brand of products) {
    const key = brand.name.toLowerCase().replace(/[\s-]/g, '')
    assert.ok(key && !names.has(key), key)
    names.add(key)
    assert.match(brand.form, /^(tablet|capsule)$/)
    assert.match(brand.source, /^https:\/\/medicinenutri\.com\/medicine\/[a-z0-9-]+\/$/)
    assert.ok(brand.salts.length)
    for (const salt of brand.salts) {
      assert.ok(salt.name && salt.amount > 0 && Number.isFinite(salt.amount))
      assert.match(salt.unit, /^(mg|mcg|IU)$/)
    }
    const curated = matchBrand(brand.name)
    if (curated) {
      const keyOf = ({ name, amount, unit }: (typeof brand.salts)[number]) =>
        name.toLowerCase() + ':' + amount + unit
      assert.deepEqual(curated.salts.map(keyOf).sort(), brand.salts.map(keyOf).sort(), key)
    }
  }
})
