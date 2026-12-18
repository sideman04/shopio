import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const sourcePath = fileURLToPath(new URL('../src/lib/dateTime.ts', import.meta.url))
const source = await readFile(sourcePath, 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})
const dateTime = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)

test('relative time reports now and elapsed seconds, minutes, and hours accurately', () => {
  const now = Date.parse('2026-12-18T15:30:00Z')

  assert.equal(dateTime.relativeTime('2026-12-18T15:30:00Z', now, 'en'), 'Just now')
  assert.equal(dateTime.relativeTime('2026-12-18T15:29:55Z', now, 'en'), 'Just now')
  assert.equal(dateTime.relativeTime('2026-12-18T15:29:30Z', now, 'en'), '30 seconds ago')
  assert.equal(dateTime.relativeTime('2026-12-18T15:25:00Z', now, 'en'), '5 minutes ago')
  assert.equal(dateTime.relativeTime('2026-12-18T14:30:00Z', now, 'en'), '1 hour ago')
  assert.equal(dateTime.relativeTime('2026-12-18T12:30:00Z', now, 'en'), '3 hours ago')
})

test('timezone-less database timestamps are interpreted as UTC', () => {
  const timestamp = '2026-12-18 15:30:00'
  const now = Date.parse('2026-12-18T15:30:00Z')

  assert.equal(dateTime.relativeTime(timestamp, now, 'en'), 'Just now')
  assert.equal(dateTime.formatDateTime(timestamp, {
    locale: 'en-GB',
    timeZone: 'Africa/Dar_es_Salaam',
  }), '18 Dec 2026, 18:30')
})

test('UTC instants format in Tanzania and other browser timezones', () => {
  const timestamp = '2026-12-18T15:30:00Z'

  assert.equal(dateTime.formatDateTime(timestamp, {
    locale: 'en-GB',
    timeZone: 'Africa/Dar_es_Salaam',
  }), '18 Dec 2026, 18:30')
  assert.equal(dateTime.formatDateTime(timestamp, {
    locale: 'en-US',
    timeZone: 'America/Los_Angeles',
  }), 'Dec 18, 2026, 7:30 AM')
})

test('future and invalid timestamps are safe and never show negative elapsed time', () => {
  const now = Date.parse('2026-12-18T15:30:00Z')

  assert.equal(dateTime.relativeTime('2026-12-18T15:30:30Z', now, 'en'), 'in 30 seconds')
  assert.equal(dateTime.relativeTime('not-a-timestamp', now, 'en'), '—')
  assert.equal(dateTime.formatDateTime('2026-02-31T12:00:00Z'), '—')
})

test('formatters support date-only and time-only values', () => {
  assert.equal(dateTime.formatDate('2026-12-18', 'short', {
    locale: 'en-GB',
    timeZone: 'America/Los_Angeles',
  }), '18 Dec 2026')
  assert.equal(dateTime.formatTime('2026-12-18T15:30:00Z', {
    locale: 'en-GB',
    timeZone: 'Africa/Dar_es_Salaam',
  }), '18:30')
  assert.equal(dateTime.formatDateInput('2026-12-17T21:00:00Z', {
    timeZone: 'Africa/Dar_es_Salaam',
  }), '2026-12-18')
})

test('date form values round-trip through the browser timezone', () => {
  const timezone = process.env.TZ
  process.env.TZ = 'Africa/Dar_es_Salaam'
  try {
    const iso = dateTime.dateInputToIso('2026-12-18')
    assert.equal(iso, '2026-12-17T21:00:00.000Z')
    assert.equal(dateTime.formatDateInput(iso), '2026-12-18')
    assert.equal(dateTime.dateInputToIso('not-a-date'), null)
  } finally {
    if (timezone === undefined) delete process.env.TZ
    else process.env.TZ = timezone
  }
})

test('timezone-aware date formatting follows daylight-saving transitions', () => {
  const options = { locale: 'en-GB', timeZone: 'America/New_York' }

  assert.equal(dateTime.formatDateTime('2026-03-08T06:30:00Z', options), '8 Mar 2026, 01:30')
  assert.equal(dateTime.formatDateTime('2026-03-08T07:30:00Z', options), '8 Mar 2026, 03:30')
})
