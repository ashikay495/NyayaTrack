// Item 2: a date typed on the case form is never destroyed by hearing syncs.
const assert = require('assert');
const { test, run } = require('./helpers/tiny');
const h = require('./helpers/loadApp');
const { computeCaseHearingDates, effectiveNextHearingDate, interpretFormNextDate } = require('../utils/hearingSync');

const day = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const H = (hearingDate, status = 'Scheduled', nextDate) => ({ hearingDate, status, nextDate });
const t = (v) => (v ? new Date(v).getTime() : null);
const compute = (hearings, current) => computeCaseHearingDates(hearings, { current });

// ---------- pure rule ----------
test('RULE: manual date survives logging a completed hearing', () => {
  const r = compute([H(day(-2), 'Completed')], { manualNextHearingDate: day(20) });
  assert.strictEqual(t(r.nextHearingDate), t(day(20)));
  assert.strictEqual(r.nextHearingSource, 'manual');
  assert.strictEqual(t(r.lastHearingDate), t(day(-2)));
});

test('RULE: a Scheduled hearing overrides the manual date; deleting it restores the manual date', () => {
  const manual = { manualNextHearingDate: day(20) };
  const withHearing = compute([H(day(5))], manual);
  assert.strictEqual(t(withHearing.nextHearingDate), t(day(5)));
  assert.strictEqual(withHearing.nextHearingSource, 'scheduled');
  const afterDelete = compute([], { ...manual, nextHearingDate: day(5), nextHearingSource: 'scheduled' });
  assert.strictEqual(t(afterDelete.nextHearingDate), t(day(20)));
  assert.strictEqual(afterDelete.nextHearingSource, 'manual');
});

test('RULE: a past manual date is not returned', () => {
  const r = compute([], { manualNextHearingDate: day(-3) });
  assert.strictEqual(r.nextHearingDate, null);
  assert.strictEqual(r.nextHearingSource, null);
});

test('RULE order: scheduled > latest finished hearing\'s nextDate (if today+) > manual > null', () => {
  const manual = { manualNextHearingDate: day(30) };
  assert.strictEqual(t(compute([H(day(-5), 'Adjourned', day(12))], manual).nextHearingDate), t(day(12)));
  assert.strictEqual(t(compute([H(day(-5), 'Adjourned', day(-1))], manual).nextHearingDate), t(day(30)), 'past nextDate falls through to manual');
  assert.strictEqual(compute([H(day(-5), 'Adjourned', day(-1))], {}).nextHearingDate, null);
  assert.strictEqual(t(compute([H(day(-5), 'Adjourned', day(12)), H(day(9))], manual).nextHearingDate), t(day(9)));
});

test('RULE: manual date is never modified by a sync (so it cannot be lost)', () => {
  const r = compute([H(day(5), 'Completed')], { manualNextHearingDate: day(40) });
  assert.ok(!('manualNextHearingDate' in r), 'sync must not write the manual date');
});

test('LEGACY: an unexplained pre-existing nextHearingDate is adopted as the manual date instead of erased', () => {
  const legacy = { nextHearingDate: day(15) }; // typed by a person before this fix: no source, no manual copy
  const r = compute([H(day(-2), 'Completed')], legacy);
  assert.strictEqual(t(r.nextHearingDate), t(day(15)));
  assert.strictEqual(t(r.manualNextHearingDate), t(day(15)));
});

test('LEGACY: a date explained by a hearing (its date or its nextDate) is NOT adopted', () => {
  assert.ok(!('manualNextHearingDate' in compute([H(day(15), 'Completed')], { nextHearingDate: day(15) })));
  assert.ok(!('manualNextHearingDate' in compute([H(day(-5), 'Adjourned', day(15))], { nextHearingDate: day(15) })));
  assert.ok(!('manualNextHearingDate' in compute([], { nextHearingDate: day(15), nextHearingSource: 'scheduled' })), 'already-sourced values are not legacy');
});

test('READ: effectiveNextHearingDate expires fallbacks, keeps overdue scheduled hearings, passes legacy rows through', () => {
  assert.strictEqual(effectiveNextHearingDate({ nextHearingDate: day(-1), nextHearingSource: 'manual' }), null);
  assert.strictEqual(t(effectiveNextHearingDate({ nextHearingDate: day(-1), nextHearingSource: 'hearingNextDate', manualNextHearingDate: day(9) })), t(day(9)));
  assert.strictEqual(t(effectiveNextHearingDate({ nextHearingDate: day(-1), nextHearingSource: 'scheduled' })), t(day(-1)));
  assert.strictEqual(t(effectiveNextHearingDate({ nextHearingDate: day(-1) })), t(day(-1)), 'legacy row without a source is unchanged');
  assert.strictEqual(effectiveNextHearingDate({}), null);
});

test('FORM: interpretFormNextDate: clear, echo-of-returned-value and genuinely new date', () => {
  // Date-only form values are stored as UTC midnight of that date, so that is what the API returns.
  const returned = new Date(h.dateStr(5));
  assert.deepStrictEqual(interpretFormNextDate('', returned), { changed: true, value: null });
  assert.deepStrictEqual(interpretFormNextDate(null, returned), { changed: true, value: null });
  assert.deepStrictEqual(interpretFormNextDate(h.dateStr(5), returned), { changed: false });
  const typed = interpretFormNextDate(h.dateStr(9), returned);
  assert.strictEqual(typed.changed, true);
  assert.strictEqual(typed.value.toISOString().slice(0, 10), h.dateStr(9));
});

// ---------- through the real routes ----------
let server;
let lawyer, token;
const caseBody = (extra = {}) => ({
  caseNumber: 'CN-1', title: 'Sharma v. State', caseType: 'Civil',
  court: { name: 'District Court', type: 'District Court' },
  petitioner: { name: 'A' }, respondent: { name: 'B' }, filingDate: '2024-01-01', ...extra
});
const call = (method, path, body) => server.call(method, path, { token, body });
const getCase = async (id) => (await call('GET', `/api/cases/${id}`)).body.case;
const addHearing = (caseId, extra) => call('POST', '/api/hearings', { case: caseId, hearingDate: h.dateStr(-2), purpose: 'Arguments', ...extra });

test('SETUP', async () => {
  server = await h.startServer();
  h.reset();
  lawyer = h.mkUser({ role: 'lawyer', email: 'l@example.com' });
  token = h.tokenFor(lawyer);
});

test('API: the date typed on the form is returned as nextHearingDate and survives logging a completed hearing (the reported bug)', async () => {
  const created = await call('POST', '/api/cases', caseBody({ nextHearingDate: h.dateStr(20) }));
  assert.strictEqual(created.status, 201, created.text);
  assert.strictEqual(created.body.case.nextHearingDate.slice(0, 10), h.dateStr(20));
  assert.ok(!('manualNextHearingDate' in created.body.case) && !('nextHearingSource' in created.body.case), 'internal fields are not exposed');
  const id = created.body.case._id;

  const done = await addHearing(id, { status: 'Completed' });
  assert.strictEqual(done.status, 201, done.text);
  assert.strictEqual((await getCase(id)).nextHearingDate.slice(0, 10), h.dateStr(20), 'manual date must survive');
  assert.strictEqual((await getCase(id)).lastHearingDate.slice(0, 10), h.dateStr(-2));
});

test('API: a scheduled hearing overrides it, and deleting that hearing restores the typed date', async () => {
  const id = h.db.cases[0]._id;
  const sched = await addHearing(id, { hearingDate: h.dateStr(6), status: 'Scheduled' });
  assert.strictEqual((await getCase(id)).nextHearingDate.slice(0, 10), h.dateStr(6));
  assert.strictEqual((await call('DELETE', `/api/hearings/${sched.body.hearing._id}`)).status, 200);
  assert.strictEqual((await getCase(id)).nextHearingDate.slice(0, 10), h.dateStr(20));
});

test('API: editing the case form unchanged (it echoes the returned date) does not turn a scheduled date into a manual one', async () => {
  const id = h.db.cases[0]._id;
  const sched = await addHearing(id, { hearingDate: h.dateStr(6), status: 'Scheduled' });
  const shown = (await getCase(id)).nextHearingDate.slice(0, 10); // what EditCase pre-fills the form with
  assert.strictEqual(shown, h.dateStr(6));
  const save = await call('PUT', `/api/cases/${id}`, { title: 'Sharma v. State (edited)', nextHearingDate: shown });
  assert.strictEqual(save.status, 200, save.text);
  assert.strictEqual(h.db.cases[0].manualNextHearingDate.toISOString().slice(0, 10), h.dateStr(20), 'manual date untouched by the echo');
  await call('DELETE', `/api/hearings/${sched.body.hearing._id}`);
  assert.strictEqual((await getCase(id)).nextHearingDate.slice(0, 10), h.dateStr(20));
});

test('API: typing a new date updates it; clearing the field removes the manual date', async () => {
  const id = h.db.cases[0]._id;
  assert.strictEqual((await call('PUT', `/api/cases/${id}`, { nextHearingDate: h.dateStr(30) })).body.case.nextHearingDate.slice(0, 10), h.dateStr(30));
  const cleared = await call('PUT', `/api/cases/${id}`, { nextHearingDate: '' });
  assert.strictEqual(cleared.body.case.nextHearingDate, null);
  assert.strictEqual(h.db.cases[0].manualNextHearingDate, null);
});

test('API: a past typed date is not returned, and an expired stored fallback is dropped at read time (case, calendar)', async () => {
  const past = await call('POST', '/api/cases', caseBody({ caseNumber: 'CN-2', nextHearingDate: h.dateStr(-4) }));
  assert.strictEqual(past.body.case.nextHearingDate, null);
  const stale = h.mkCase({ lawyer, title: 'Stale', nextHearingDate: day(-3), nextHearingSource: 'manual', manualNextHearingDate: day(-3) });
  assert.strictEqual((await getCase(stale._id)).nextHearingDate, null);
  const cal = await call('GET', '/api/cases/calendar');
  assert.ok(!cal.body.cases.some((c) => c.title === 'Stale'));
});

test('API: other fields still update without touching dates (status change like CaseDetail sends)', async () => {
  const id = h.db.cases[0]._id;
  await call('PUT', `/api/cases/${id}`, { nextHearingDate: h.dateStr(25) });
  const r = await call('PUT', `/api/cases/${id}`, { status: 'Pending' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.case.status, 'Pending');
  assert.strictEqual(r.body.case.nextHearingDate.slice(0, 10), h.dateStr(25));
  assert.strictEqual((await call('PUT', `/api/cases/${id}`, {})).status, 400);
});

test('TEARDOWN', async () => { await server.close(); });

run('manualNextDate (item 2)');
