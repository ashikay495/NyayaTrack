// Run with:  npm test   (plain Node, no database or extra packages needed)
const assert = require('assert');
const path = require('path');
const { computeCaseHearingDates } = require('../utils/hearingSync');

const day = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const H = (hearingDate, status = 'Scheduled', nextDate) => ({ hearingDate, status, nextDate });
const t = (v) => (v ? new Date(v).getTime() : null);
const run = (hearings, opts) => {
  const r = computeCaseHearingDates(hearings, opts);
  return { next: t(r.nextHearingDate), last: t(r.lastHearingDate) };
};

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok  ${name}`); };

console.log('computeCaseHearingDates');

test('only scheduled hearing becomes Completed -> next cleared, last = that hearing', () => {
  assert.deepStrictEqual(run([H(day(5), 'Completed')]), { next: null, last: t(day(5)) });
});

test('only scheduled hearing is Cancelled -> next cleared', () => {
  assert.strictEqual(run([H(day(5), 'Cancelled')]).next, null);
});

test('only scheduled hearing is Adjourned (no nextDate) -> next cleared', () => {
  assert.strictEqual(run([H(day(5), 'Adjourned')]).next, null);
});

test('another Scheduled hearing remains -> next is the earliest remaining Scheduled one', () => {
  const r = run([H(day(5), 'Completed'), H(day(30)), H(day(12))]);
  assert.strictEqual(r.next, t(day(12)));
  assert.strictEqual(r.last, t(day(5)));
});

test('adding a LATER scheduled hearing does not override an earlier scheduled one', () => {
  assert.strictEqual(run([H(day(10)), H(day(40))]).next, t(day(10)));
});

test('rescheduling a hearing moves next to the new earliest date', () => {
  assert.strictEqual(run([H(day(3)), H(day(20))]).next, t(day(3)));
  assert.strictEqual(run([H(day(25)), H(day(20))]).next, t(day(20)));
});

test('Adjourned with a FUTURE nextDate and nothing scheduled -> next = nextDate (existing behaviour kept)', () => {
  const r = run([H(day(-1), 'Adjourned', day(14))]);
  assert.deepStrictEqual(r, { next: t(day(14)), last: t(day(-1)) });
});

test('Adjourned with a PAST nextDate and nothing scheduled -> next cleared (never stale)', () => {
  assert.strictEqual(run([H(day(-10), 'Adjourned', day(-3))]).next, null);
});

test('a Scheduled hearing wins over a non-scheduled hearing\'s nextDate', () => {
  assert.strictEqual(run([H(day(-1), 'Adjourned', day(30)), H(day(7))]).next, t(day(7)));
});

test('nextDate is read from the most recent finished hearing only', () => {
  const r = run([H(day(-20), 'Adjourned', day(40)), H(day(-2), 'Completed')]);
  assert.strictEqual(r.next, null);
});

test('deleting the scheduled hearing that drove next -> falls back to the next scheduled one', () => {
  assert.strictEqual(run([H(day(30))], { affectedDates: [day(5)] }).next, t(day(30)));
});

test('deleting the last hearing -> next cleared', () => {
  assert.strictEqual(run([], { affectedDates: [day(5)] }).next, null);
});

test('deleting the only finished hearing clears a last date that pointed at it', () => {
  const r = run([H(day(9))], { current: { lastHearingDate: day(-4) }, affectedDates: [day(-4)] });
  assert.strictEqual(r.last, null);
  assert.strictEqual(r.next, t(day(9)));
});

test('a lastHearingDate not tied to the changed hearing is left alone', () => {
  const r = run([H(day(9))], { current: { lastHearingDate: day(-60) }, affectedDates: [day(9)] });
  assert.strictEqual(r.last, t(day(-60)));
});

test('re-opening a Completed hearing (back to Scheduled) restores next and recomputes last', () => {
  const r = run([H(day(5))], { current: { lastHearingDate: day(5) }, affectedDates: [day(5)] });
  assert.deepStrictEqual(r, { next: t(day(5)), last: null });
});

test('last = latest finished hearing, even if an older one is edited afterwards', () => {
  const r = run([H(day(-30), 'Completed'), H(day(-5), 'Completed')]);
  assert.strictEqual(r.last, t(day(-5)));
});

test('no hearings and no dates -> both null', () => {
  assert.deepStrictEqual(run([]), { next: null, last: null });
});

// ---- syncCaseHearingDates: full read-recompute-write cycle with the two models stubbed ----
const stub = (file, exports) => {
  const resolved = require.resolve(path.join(__dirname, '..', 'models', file));
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
};

const store = { hearings: [], caseDoc: null, update: null };
stub('Hearing.js', {
  find: () => ({ select: () => ({ lean: async () => store.hearings }) })
});
stub('Case.js', {
  findById: () => ({ select: () => ({ lean: async () => store.caseDoc }) }),
  updateOne: async (filter, change) => { store.update = change.$set; }
});
const { syncCaseHearingDates } = require('../utils/hearingSync');

(async () => {
  console.log('syncCaseHearingDates (models stubbed)');

  store.hearings = [H(day(-2), 'Completed'), H(day(21))];
  store.caseDoc = { lastHearingDate: day(-50) };
  await syncCaseHearingDates('case1', [day(-2)]);
  assert.strictEqual(t(store.update.nextHearingDate), t(day(21)));
  assert.strictEqual(t(store.update.lastHearingDate), t(day(-2)));
  passed += 1; console.log('  ok  writes recomputed next and last to the case');

  store.hearings = [H(day(-2), 'Completed')];
  await syncCaseHearingDates('case1', [day(21)]);
  assert.strictEqual(store.update.nextHearingDate, null);
  passed += 1; console.log('  ok  clears next on the case when nothing is scheduled');

  store.update = null; store.caseDoc = null;
  assert.strictEqual(await syncCaseHearingDates('gone', []), null);
  assert.strictEqual(store.update, null);
  passed += 1; console.log('  ok  does nothing if the case no longer exists');

  console.log(`\n${passed} checks passed`);
})().catch((e) => { console.error('\nFAILED:', e.message); process.exit(1); });
