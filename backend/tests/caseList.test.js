// Item 4: GET /api/cases sorts soonest next hearing first, cases without one last, newest-created as the
// stable tie-break, correctly across pages. Uses the real route and the real aggregation pipeline, run by the
// small pipeline emulator in tests/helpers/fakeDb.js (it models MongoDB's "null sorts first" rule).
const assert = require('assert');
const { test, run } = require('./helpers/tiny');
const h = require('./helpers/loadApp');
const { buildCaseListPipeline, NO_NEXT_HEARING } = require('../utils/caseList');

const day = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const at = (n) => new Date(Date.UTC(2025, 0, n)); // createdAt: bigger n = newer

let server, token, lawyer;
const titles = (res) => res.body.cases.map((c) => c.title);

test('SETUP: 7 cases for one lawyer (+ one archived, one belonging to someone else)', async () => {
  server = await h.startServer();
  h.reset();
  lawyer = h.mkUser({ role: 'lawyer', email: 'l@example.com' });
  const other = h.mkUser({ role: 'lawyer', email: 'o@example.com' });
  token = h.tokenFor(lawyer);
  // title: next hearing / createdAt
  h.mkCase({ lawyer, title: 'A', nextHearingDate: day(3), createdAt: at(1) });
  h.mkCase({ lawyer, title: 'B', nextHearingDate: day(1), createdAt: at(2) });
  h.mkCase({ lawyer, title: 'C-none-newest', createdAt: at(7) });                 // no next hearing (missing)
  const nullDate = h.mkCase({ lawyer, title: 'D-null', createdAt: at(6) });
  nullDate.nextHearingDate = null;                                                // no next hearing (explicit null)
  h.mkCase({ lawyer, title: 'E', nextHearingDate: day(3), createdAt: at(5) });    // same date as A, created later
  h.mkCase({ lawyer, title: 'F', nextHearingDate: day(10), createdAt: at(3) });
  h.mkCase({ lawyer, title: 'G-none-oldest', createdAt: at(4) });
  const archived = h.mkCase({ lawyer, title: 'ARCHIVED', nextHearingDate: day(0), createdAt: at(8) });
  archived.isArchived = true;
  h.mkCase({ lawyer: other, title: 'NOT-MINE', nextHearingDate: day(0), createdAt: at(9) });
});

test('ORDER: soonest first, no-date cases last, ties broken by newest created', async () => {
  const res = await server.call('GET', '/api/cases?limit=50', { token });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(titles(res), ['B', 'E', 'A', 'F', 'C-none-newest', 'D-null', 'G-none-oldest']);
  assert.strictEqual(res.body.total, 7);
});

test('PAGINATION: 3 per page over 3 pages is correct, with no repeats and no gaps', async () => {
  const pages = [];
  for (const page of [1, 2, 3]) {
    const res = await server.call('GET', `/api/cases?limit=3&page=${page}`, { token });
    assert.strictEqual(res.body.total, 7);
    assert.strictEqual(res.body.pages, 3);
    assert.strictEqual(res.body.page, page);
    pages.push(titles(res));
  }
  assert.deepStrictEqual(pages, [['B', 'E', 'A'], ['F', 'C-none-newest', 'D-null'], ['G-none-oldest']]);
  assert.strictEqual(new Set(pages.flat()).size, 7);
  assert.deepStrictEqual((await server.call('GET', '/api/cases?limit=3&page=4', { token })).body.cases, []);
});

test('PAGINATION: two pages of 4 keep the date-less cases together at the end', async () => {
  const p1 = titles(await server.call('GET', '/api/cases?limit=4&page=1', { token }));
  const p2 = titles(await server.call('GET', '/api/cases?limit=4&page=2', { token }));
  assert.deepStrictEqual(p1, ['B', 'E', 'A', 'F']);
  assert.deepStrictEqual(p2, ['C-none-newest', 'D-null', 'G-none-oldest']);
});

test('FILTERS still apply with the new sort (search, status) and the response shape is unchanged', async () => {
  const res = await server.call('GET', '/api/cases?search=none', { token });
  assert.deepStrictEqual(titles(res), ['C-none-newest', 'G-none-oldest']);
  assert.strictEqual(res.body.success, true);
  assert.ok(!('_nextHearingSortKey' in res.body.cases[0]) && !('__v' in res.body.cases[0]), 'helper fields must not leak');
  assert.strictEqual((await server.call('GET', '/api/cases?status=Disposed', { token })).body.total, 0);
});

test('BASELINE: the old sort (nextHearingDate ascending) really did put no-date cases first under MongoDB\'s ordering', () => {
  const rows = h.db.cases.filter((c) => !c.isArchived && String(c.assignedLawyer) === String(lawyer._id)).map((c) => c.toObject());
  const old = h.runPipeline(rows, [{ $sort: { nextHearingDate: 1, createdAt: -1 } }]).map((c) => c.title);
  assert.deepStrictEqual(old.slice(0, 3), ['C-none-newest', 'D-null', 'G-none-oldest'], 'the reported bug, reproduced');
});

test('PIPELINE: shape is $match, computed key, $sort (with _id tie-break), $skip, $limit, then the key is projected away', () => {
  const p = buildCaseListPipeline({ isArchived: false }, 3, 10);
  assert.deepStrictEqual(p.map((s) => Object.keys(s)[0]), ['$match', '$addFields', '$sort', '$skip', '$limit', '$project']);
  assert.strictEqual(p[3].$skip, 20);
  assert.strictEqual(p[4].$limit, 10);
  assert.deepStrictEqual(Object.keys(p[2].$sort), ['_nextHearingSortKey', 'createdAt', '_id']);
  assert.ok(NO_NEXT_HEARING.getTime() > Date.now());
});

test('TEARDOWN', async () => { await server.close(); });

run('caseList (item 4)');
