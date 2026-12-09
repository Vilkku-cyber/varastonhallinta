import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorktime, inspectWorktime } from '../src/worktime/data.js';
import { toInstant } from '../src/worktime/engine.js';
import { applyOperation } from '../src/worktime/state.js';
const at = (s) => toInstant(s);
const entry = {
  id: 'one',
  kind: 'work',
  revision: 1,
  start: at('2026-11-16T08:00'),
  end: at('2026-11-16T22:22'),
  breaks: [],
};
const operation = (type, extra = {}) => ({
  type,
  id: crypto.randomUUID(),
  actor: 'me',
  at: at('2026-11-19T10:00'),
  ...extra,
});
test('malformed entries, nonfinite settings, broken rest and active data are rejected without changing inputs', () => {
  const valid = {
    people: { me: { name: 'Testi' } },
    records: { me: { revision: 1, entries: { one: entry }, history: {} } },
  };
  validateWorktime(valid);
  for (const record of [
    { entries: { one: { ...entry, id: 'another' } } },
    { entries: { one: { ...entry, breaks: { bad: 1 } } } },
    { entries: { one: { ...entry, end: 'invalid' } } },
    { active: { id: 'timer', start: 'invalid', revision: 1 } },
    { rest: { allocations: { a: { minutes: NaN } } } },
    {
      settings: {
        startDate: '2026-11-01',
        workDays: [1],
        weeklyMinutes: Infinity,
        openingMinutes: 0,
      },
    },
  ])
    assert.throws(() => validateWorktime({ ...valid, records: { me: record } }));
  assert.equal(valid.records.me.entries.one.end, entry.end);
});
test('read-only audit detects overlapping, future and long-timer data without modifying the source', () => {
  const clock = Date.parse(at('2026-11-19T12:00'));
  const input = {
    people: { me: { name: 'Testi' } },
    records: {
      me: {
        revision: 1,
        entries: { one: entry, two: { ...entry, id: 'two', end: at('2026-11-20T12:00') } },
        active: { id: 'timer', start: at('2026-11-17T08:00'), revision: 1 },
      },
    },
  };
  const before = structuredClone(input),
    audit = inspectWorktime(input, clock);
  assert.deepEqual(input, before);
  assert.equal(audit.entries, 2);
  assert.deepEqual(audit.issues.map((i) => i.code).sort(), [
    'future-entry',
    'long-timer',
    'overlap',
  ]);
});
test('timer before/after history snapshots stay immutable through pause and resume', () => {
  const startOp = operation('start', { at: at('2026-11-16T08:00') });
  const s = applyOperation(null, startOp);
  const pauseOp = operation('pause', {
    at: at('2026-11-16T12:00'),
    activeId: s.active.id,
    activeRevision: 1,
    paid: false,
  });
  const paused = applyOperation(s, pauseOp);
  const resumed = applyOperation(
    paused,
    operation('resume', { at: at('2026-11-16T12:30'), activeId: s.active.id, activeRevision: 2 }),
  );
  assert.equal(resumed.history[startOp.id].activeAfter.pause, null);
  assert.equal(resumed.history[startOp.id].activeAfter.revision, 1);
  assert.equal(resumed.history[pauseOp.id].activeBefore.pause, null);
  assert.equal(resumed.history[pauseOp.id].activeAfter.pause.start, at('2026-11-16T12:00'));
  assert.equal(resumed.history[pauseOp.id].activeAfter.breaks.length, 0);
  assert.throws(
    () =>
      applyOperation(
        resumed,
        operation('save', { entries: [{ ...entry, id: resumed.active.id, revision: 0 }] }),
      ),
    /ajastin/,
  );
});
test('rest history retains the original reviewed reason after a correction', () => {
  const debtId = `daily-${Date.parse(entry.start)}`;
  const state = { entries: { one: entry }, history: {}, revision: 1 };
  const firstOp = operation('rest', {
    expectedRevision: 1,
    debtId,
    review: { confirmed: true, basis: 'continuity25', reason: 'Alkuperäinen', autoAllocate: false },
  });
  const first = applyOperation(state, firstOp);
  const second = applyOperation(
    first,
    operation('rest', {
      expectedRevision: 2,
      debtId,
      review: { confirmed: true, basis: 'continuity25', reason: 'Korjattu', autoAllocate: false },
    }),
  );
  assert.equal(second.rest.reviews[debtId].reason, 'Korjattu');
  assert.equal(second.history[firstOp.id].restAfter.reviews[debtId].reason, 'Alkuperäinen');
  assert.equal(second.history[firstOp.id].restCalculation.debts[0].review.reason, 'Alkuperäinen');
});

test('legacy live/history aliases are detached before a new rest correction', () => {
  const debtId = `daily-${Date.parse(entry.start)}`;
  const rest = {
    reviews: {
      [debtId]: { confirmed: true, basis: 'continuity25', reason: 'Vanha', autoAllocate: false },
    },
    allocations: {},
  };
  const state = {
    entries: { one: entry },
    history: { legacy: { restAfter: rest } },
    revision: 1,
    rest,
  };
  const updated = applyOperation(
    state,
    operation('rest', {
      expectedRevision: 1,
      debtId,
      review: { confirmed: true, basis: 'continuity25', reason: 'Uusi', autoAllocate: false },
    }),
  );
  assert.equal(updated.history.legacy.restAfter.reviews[debtId].reason, 'Vanha');
  assert.equal(updated.rest.reviews[debtId].reason, 'Uusi');
});
