import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, toInstant } from '../src/worktime/engine.js';
import { monthGrid, shiftMonth } from '../src/worktime/calendar.js';
const at = (s) => toInstant(s);
const now = Date.parse(at('2026-11-13T12:00'));
const entry = (date, start = '08:00', end = '16:00', id = date) => ({
  id,
  kind: 'work',
  start: at(`${date}T${start}`),
  end: at(`${date}T${end}`),
  breaks: [],
});
test('calendar separates missing tracked weekdays, weekends, today, future and pre-tracking dates', () => {
  const entries = [entry('2026-11-02')],
    result = calculate(entries, now);
  const c = monthGrid('2026-11', entries, result, now);
  const day = (date) => c.days.find((d) => d.date === date);
  assert.equal(day('2026-11-02').minutes, 480);
  assert.equal(day('2026-11-05').status, 'Ei kirjausta');
  assert.equal(day('2026-11-05').movement, -480);
  assert.equal(day('2026-11-07').status, 'Vapaa');
  assert.equal(day('2026-11-07').missing, false);
  assert.equal(day('2026-11-13').status, 'Ei vielä kirjausta');
  assert.equal(day('2026-11-13').movement, null);
  assert.equal(day('2026-11-16').status, 'Tuleva päivä');
  assert.equal(day('2026-11-16').missing, false);
  assert.equal(day('2026-11-01').status, 'Ei seurannassa');
  assert.equal(c.days.length % 7, 0);
  assert.equal(new Date(`${c.days[0].date}T12:00Z`).getUTCDay(), 1);
});
test('split entries, long days and holiday premiums use exactly the same summary calculation', () => {
  const entries = [
    entry('2026-12-06', '08:00', '19:00'),
    entry('2026-12-07', '08:00', '12:00', 'a'),
    entry('2026-12-07', '13:00', '17:00', 'b'),
  ];
  const clock = Date.parse(at('2026-12-08T12:00')),
    r = calculate(entries, clock),
    c = monthGrid('2026-12', entries, r, clock);
  const sunday = c.days.find((d) => d.date === '2026-12-06');
  assert.equal(sunday.minutes, 660);
  assert.equal(sunday.intensity, 'high');
  assert.equal(sunday.premium, 780);
  assert.equal(sunday.movement, 1440);
  assert.equal(c.days.find((d) => d.date === '2026-12-07').minutes, 480);
  assert.equal(c.minutes, 1140);
  assert.equal(c.premium, 780);
  entries[0].deleted = true;
  assert.equal(monthGrid('2026-12', entries, calculate(entries, clock), clock).minutes, 480);
});
test('overnight timers and saved unfinished shifts never appear as missing days', () => {
  const entries = [entry('2026-11-02')],
    active = { id: 'timer', start: at('2026-11-11T22:00') };
  const r = calculate(entries, now, active),
    c = monthGrid('2026-11', entries, r, now, active);
  assert.equal(c.days.find((d) => d.date === '2026-11-12').status, 'Kesken');
  assert.equal(c.days.find((d) => d.date === '2026-11-12').missing, false);
  const saved = [...entries, { ...entry('2026-11-11'), end: at('2026-11-14T06:00') }];
  assert.equal(
    monthGrid('2026-11', saved, calculate(saved, now), now).days.find(
      (d) => d.date === '2026-11-12',
    ).status,
    'Kesken',
  );
});
test('Helsinki autumn DST, midnight end, explicit leave and future records retain their meaning', () => {
  const clock = Date.parse(at('2026-10-27T12:00'));
  const entries = [
    entry('2026-10-25', '00:00', '04:00'),
    { ...entry('2026-10-26', '20:00', '23:00'), end: at('2026-10-27T00:00') },
    { id: 'off', kind: 'off', date: '2026-10-26' },
  ];
  const c = monthGrid('2026-10', entries, calculate(entries, clock), clock);
  assert.equal(c.days.find((d) => d.date === '2026-10-25').minutes, 300);
  assert.equal(c.days.find((d) => d.date === '2026-10-27').shifts.length, 0);
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.throws(() => monthGrid('2026-13', [], {}, clock), /kalenterikuukausi/);
});
