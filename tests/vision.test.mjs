import assert from 'node:assert/strict'
import test from 'node:test'
import { readVision, visionEnabled } from '../server/vision.mjs'

test('vision is opt-in and only extracts text and vertical coordinates', async (t) => {
  // Node isolates each test file. This stub handles all outbound requests.
  const dataUrl = 'data:image/png;base64,YWJj'
  delete process.env.VISION_API_KEY
  assert.equal(visionEnabled(), false)
  await assert.rejects(readVision(dataUrl), /unavailable/)
  process.env.VISION_API_KEY = '  mock  '
  process.env.VISION_MODEL = ' test-reader '
  process.env.VISION_BASE_URL = 'http://reader.example.test/v1'
  assert.equal(visionEnabled(), false)
  process.env.VISION_BASE_URL = 'https://reader.example.test/v1'
  assert.equal(visionEnabled(), true)
  await assert.rejects(readVision('https://example.test/x.png'), /photo/)
  const lines = [
    { text: 'Example 10 mg 1-0-1', top: 150, bottom: 190, omit: 23 },
    { text: '?', top: 800, bottom: -20 },
  ]
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://reader.example.test/v1/chat/completions')
    assert.equal(options.headers.Authorization, 'Bearer mock')
    assert.equal(JSON.parse(options.body).model, 'test-reader')
    assert.equal(JSON.parse(options.body).messages[1].content[0].image_url.url, dataUrl)
    return Response.json({ choices: [{ message: { content: JSON.stringify({ lines }) } }] })
  })
  assert.deepEqual(await readVision(dataUrl), [
    { text: 'Example 10 mg 1-0-1', top: 150, bottom: 190 },
    { text: '?', top: 0, bottom: 1000 },
  ])
})
