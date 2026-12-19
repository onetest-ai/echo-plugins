import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSchedule, nextAfter, words } from '../../plugins/scheduler/main.js'
import * as client from '../../plugins/scheduler/client.js'

// Local times: the schedule is the computer's clock. 2026-12-19 is a Saturday.
const at = (s) => new Date(s).getTime()
const runs = (text, from, n) => {
  const sch = parseSchedule(text)
  const out = []
  let t = at(from)
  for (let i = 0; i < n; i++) { t = nextAfter(sch, t); const d = new Date(t); out.push(`${'MoTuWeThFrSaSu'.slice(((d.getDay() + 6) % 7) * 2, ((d.getDay() + 6) % 7) * 2 + 2)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`) }
  return out
}

test('the schedules of before read and run as before', () => {
  assert.deepEqual(runs('every 2h', '2026-12-19T21:30', 3), ['Sa 22:00', 'Su 00:00', 'Su 02:00'])
  assert.deepEqual(runs('every 30m', '2026-12-19T12:10', 2), ['Sa 12:30', 'Sa 13:00'])
  assert.deepEqual(runs('every 7h', '2026-12-19T22:00', 2), ['Su 00:00', 'Su 07:00'])
  assert.deepEqual(runs('weekdays 08:30', '2026-12-18T09:00', 2), ['Mo 08:30', 'Tu 08:30'])
  assert.deepEqual(runs('mon,thu 09:00', '2026-12-19T12:00', 2), ['Mo 09:00', 'Th 09:00'])
  assert.deepEqual(runs('daily 18:00', '2026-12-19T18:00', 1), ['Su 18:00'])
  // Longer than a day: from midnight of the day it is read on, as before (not once a day).
  assert.deepEqual(runs('every 48h', '2026-12-19T12:00', 3), ['Mo 00:00', 'We 00:00', 'Fr 00:00'])
  assert.deepEqual(runs('every 25h', '2026-12-19T12:00', 2), ['Su 01:00', 'Mo 01:00'])
  assert.equal(words(parseSchedule('every 48h')), 'Every 48 h')
  assert.equal(words(parseSchedule('every 2h')), 'Every 2 h')
  assert.equal(words(parseSchedule('every 30m')), 'Every 30 min')
  assert.equal(words(parseSchedule('weekdays 08:30')), 'Weekdays at 08:30')
  assert.equal(words(parseSchedule('daily 18:00')), 'Every day at 18:00')
  assert.equal(words(parseSchedule('mon,thu 09:00')), 'Mon, Thu at 09:00')
})

test('days, an interval and its hours: weekdays every 2 hours from 9 to 19, the end included', () => {
  assert.deepEqual(runs('weekdays every 2h 09:00-19:00', '2026-12-19T12:00', 7),
    ['Mo 09:00', 'Mo 11:00', 'Mo 13:00', 'Mo 15:00', 'Mo 17:00', 'Mo 19:00', 'Tu 09:00'])
  assert.deepEqual(runs('weekdays every 2h 09:00-19:00', '2026-12-21T19:00', 1), ['Tu 09:00'])
  assert.deepEqual(runs('weekdays every 2h 09:00-19:00', '2026-12-21T10:59', 1), ['Mo 11:00'])
  assert.equal(words(parseSchedule('weekdays every 2h 09:00-19:00')), 'Weekdays, every 2 h, 09:00–19:00')
  // An interval that doesn't reach the end exactly stops before it.
  assert.deepEqual(runs('every 45m 09:00-10:40', '2026-12-19T08:00', 4), ['Sa 09:00', 'Sa 09:45', 'Sa 10:30', 'Su 09:00'])
  assert.equal(words(parseSchedule('every 45 min 09:00–10:40')), 'Every 45 min, 09:00–10:40')
  // Days with no hours: all day on those days, from midnight.
  assert.deepEqual(runs('sat,sun every 6h', '2026-12-18T23:00', 5), ['Sa 00:00', 'Sa 06:00', 'Sa 12:00', 'Sa 18:00', 'Su 00:00'])
  assert.equal(words(parseSchedule('sat,sun every 6h')), 'Weekends, every 6 h')
  assert.equal(words(parseSchedule('mon,wed every 3 hours 10:00-16:00')), 'Mon, Wed, every 3 h, 10:00–16:00')
  // As people type it: capitals, spaces, "hours", 9:00, a dash with spaces.
  assert.deepEqual(parseSchedule('Weekdays  Every 2 hours 9:00 - 19:00'), parseSchedule('weekdays every 2h 09:00-19:00'))
})

test('several times a day, and a range of days', () => {
  assert.deepEqual(runs('mon-fri 17:30, 09:00,13:00', '2026-12-21T10:00', 4), ['Mo 13:00', 'Mo 17:30', 'Tu 09:00', 'Tu 13:00'])
  assert.equal(words(parseSchedule('mon-fri 17:30, 09:00,13:00')), 'Weekdays at 09:00, 13:00, 17:30')
  assert.deepEqual(parseSchedule('daily 09:00, 09:00').times, [540])
  assert.deepEqual(runs('fri-mon 07:00', '2026-12-21T08:00', 2), ['Fr 07:00', 'Sa 07:00'])
  assert.equal(words(parseSchedule('weekends 10:00')), 'Weekends at 10:00')
})

test('what it refuses, saying why', () => {
  assert.throws(() => parseSchedule('every 10m'), /at most every 15 minutes/)
  assert.throws(() => parseSchedule('every 2h 19:00-09:00'), /start before they end, within one day/)
  assert.throws(() => parseSchedule('every 2h 09:00-09:00'), /start before they end/)
  assert.throws(() => parseSchedule('weekdays every 48h'), /with days or hours, at most every 24 hours/)
  assert.throws(() => parseSchedule('every 25h 09:00-19:00'), /at most every 24 hours/)
  for (const s of ['09:00', 'weekdays', 'daily 24:00', 'daily 09:00-10:00', 'mon,xyz 09:00', 'every 2h 25:00-26:00', 'every day', 'someday every 2h', ''])
    assert.throws(() => parseSchedule(s), /schedule “/, s)
  assert.throws(() => parseSchedule(`daily ${Array.from({ length: 25 }, (_, i) => `${String(i % 24).padStart(2, '0')}:${i < 24 ? '00' : '30'}`).join(',')}`), /at most 24 times/)
})

test('the editor reads a schedule as the host half does: the same reading, the same next runs', () => {
  const texts = ['every 2h', 'every 30m', 'every 7h', 'daily 09:00', 'weekdays 08:30', 'mon,thu 09:00', 'mon-fri 09:00, 13:00',
    'weekdays every 2h 09:00-19:00', 'sat,sun every 3h 10:00-16:00', 'every 45m 09:00-10:40', 'weekends 10:00', 'every 2h 19:00-09:00', 'every 10m', 'nonsense', 'every 48h', 'every 25h', 'weekdays every 48h', 'every 2h 00:00-23:59']
  for (const s of texts) {
    let host, mine
    try { host = parseSchedule(s) } catch { host = 'refused' }
    try { mine = client.parseSchedule(s) } catch { mine = 'refused' }
    assert.deepEqual(mine, host, s)
    if (host === 'refused') continue
    let t = at('2026-12-19T12:00')
    for (let i = 0; i < 20; i++) { const a = nextAfter(host, t), b = client.nextAfter(mine, t); assert.equal(b, a, s); t = a }
  }
})
