// Item 1: clients are linked to cases by an accepted invite (never by e-mail) and never see private notes.
// Runs the real Express app on a stubbed model layer (see tests/helpers/fakeDb.js), not a real MongoDB.
const assert = require('assert');
const { test, run } = require('./helpers/tiny');
const h = require('./helpers/loadApp');
const { caseScope } = require('../utils/access');
const { serializeCase } = require('../utils/caseView');
const { hashInviteToken, generateInviteToken } = require('../utils/inviteToken');

const PRIVATE = 'PRIVATE strategy: settle below 5 lakh';
const SHARED = 'Shared update: next date fixed';
let server;

// A lawyer who owns a case whose client e-mail is victim@example.com, plus an attacker who signed up
// with exactly that e-mail (nothing verifies it), and the real client who signs up with another address.
const world = () => {
  h.reset();
  const lawyer = h.mkUser({ role: 'lawyer', email: 'lawyer@example.com' });
  const otherLawyer = h.mkUser({ role: 'lawyer', email: 'other.lawyer@example.com' });
  const admin = h.mkUser({ role: 'admin', email: 'admin@example.com' });
  const attacker = h.mkUser({ role: 'client', email: 'victim@example.com' });
  const realClient = h.mkUser({ role: 'client', email: 'real.client@example.com' });
  const kase = h.mkCase({
    lawyer,
    clientEmail: 'victim@example.com',
    notes: [{ content: PRIVATE, visibleToClient: false }, { content: SHARED, visibleToClient: true }],
    nextHearingDate: new Date(Date.now() + 3 * 864e5)
  });
  const as = (user) => (method, path, body) => server.call(method, path, { token: h.tokenFor(user), body });
  return { lawyer, otherLawyer, admin, attacker, realClient, kase, as, id: String(kase._id) };
};

const invite = async (w, user = w.lawyer) => {
  const res = await w.as(user)('POST', `/api/cases/${w.id}/invite`);
  assert.strictEqual(res.status, 201, res.text);
  return res.body.invite.token;
};

test('SETUP: server starts', async () => { server = await h.startServer(); });

// ---- the reported hole ----
test('attacker who signed up with the case\'s client e-mail sees NO cases (list, detail, stats, calendar, hearings)', async () => {
  const w = world();
  const me = w.as(w.attacker);
  const list = await me('GET', '/api/cases');
  assert.strictEqual(list.status, 200);
  assert.strictEqual(list.body.total, 0);
  assert.deepStrictEqual(list.body.cases, []);
  assert.strictEqual((await me('GET', `/api/cases/${w.id}`)).status, 404);
  const stats = await me('GET', '/api/cases/stats');
  assert.strictEqual(stats.body.total, 0);
  assert.deepStrictEqual(stats.body.upcomingHearings, []);
  assert.deepStrictEqual((await me('GET', '/api/cases/calendar')).body.cases, []);
  assert.strictEqual((await me('GET', `/api/hearings/case/${w.id}`)).status, 404);
  for (const r of [list, stats]) assert.ok(!r.text.includes(PRIVATE), 'private note leaked');
});

test('caseScope(client) is the account link, never the e-mail, and does not match the victim\'s case', () => {
  const w = world();
  const scope = caseScope(w.attacker);
  assert.deepStrictEqual(Object.keys(scope), ['clientUser']);
  assert.ok(!JSON.stringify(scope).includes('email'));
  assert.strictEqual(h.matches(w.kase.toObject(), scope), false);
  w.kase.clientUser = w.attacker._id;
  assert.strictEqual(h.matches(w.kase.toObject(), scope), true, 'matcher sanity: a linked client does match');
});

// ---- invite creation ----
test('lawyer creates an invite: 43-char token returned once, only its SHA-256 hash is stored, expires in ~7 days', async () => {
  const w = world();
  const res = await w.as(w.lawyer)('POST', `/api/cases/${w.id}/invite`);
  assert.strictEqual(res.status, 201);
  const { token, expiresAt, path } = res.body.invite;
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.strictEqual(path, `/accept-invite/${token}`);
  const stored = h.db.invites[0];
  assert.strictEqual(stored.tokenHash, hashInviteToken(token));
  assert.ok(!JSON.stringify(h.db.invites).includes(token), 'plaintext token must not be stored');
  const days = (new Date(expiresAt) - Date.now()) / 864e5;
  assert.ok(days > 6.9 && days <= 7.01, `expiry ${days} days`);
});

test('only the owning lawyer or an admin can create an invite (client 403, other lawyer 404, admin 201)', async () => {
  const w = world();
  assert.strictEqual((await w.as(w.attacker)('POST', `/api/cases/${w.id}/invite`)).status, 403);
  assert.strictEqual((await w.as(w.otherLawyer)('POST', `/api/cases/${w.id}/invite`)).status, 404);
  assert.strictEqual((await w.as(w.admin)('POST', `/api/cases/${w.id}/invite`)).status, 201);
});

// ---- accepting ----
test('invited client accepts, then sees the case; the attacker with the same e-mail still sees nothing', async () => {
  const w = world();
  const token = await invite(w);
  const accept = await w.as(w.realClient)('POST', '/api/invites/accept', { token });
  assert.strictEqual(accept.status, 200, accept.text);
  assert.strictEqual(String(w.kase.clientUser), String(w.realClient._id));
  const detail = await w.as(w.realClient)('GET', `/api/cases/${w.id}`);
  assert.strictEqual(detail.status, 200);
  assert.strictEqual(detail.body.case.title, w.kase.title);
  assert.strictEqual((await w.as(w.realClient)('GET', '/api/cases')).body.total, 1);
  assert.strictEqual((await w.as(w.attacker)('GET', `/api/cases/${w.id}`)).status, 404);
  assert.strictEqual((await w.as(w.attacker)('GET', '/api/cases')).body.total, 0);
});

test('a used invite cannot be used again (same client or a different one)', async () => {
  const w = world();
  const token = await invite(w);
  assert.strictEqual((await w.as(w.realClient)('POST', '/api/invites/accept', { token })).status, 200);
  assert.strictEqual((await w.as(w.realClient)('POST', '/api/invites/accept', { token })).status, 400);
  assert.strictEqual((await w.as(w.attacker)('POST', '/api/invites/accept', { token })).status, 400);
  assert.strictEqual(String(w.kase.clientUser), String(w.realClient._id), 'link must not change');
});

test('an expired invite fails and links nothing', async () => {
  const w = world();
  const token = await invite(w);
  h.db.invites[0].expiresAt = new Date(Date.now() - 1000);
  const res = await w.as(w.realClient)('POST', '/api/invites/accept', { token });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(w.kase.clientUser, undefined);
  assert.strictEqual((await w.as(w.realClient)('GET', `/api/cases/${w.id}`)).status, 404);
});

test('creating a new invite cancels the previous unused one', async () => {
  const w = world();
  const first = await invite(w);
  const second = await invite(w);
  assert.strictEqual((await w.as(w.realClient)('POST', '/api/invites/accept', { token: first })).status, 400);
  assert.strictEqual((await w.as(w.realClient)('POST', '/api/invites/accept', { token: second })).status, 200);
});

test('a lawyer/admin opening the link is refused (403) and does NOT burn the invite', async () => {
  const w = world();
  const token = await invite(w);
  assert.strictEqual((await w.as(w.otherLawyer)('POST', '/api/invites/accept', { token })).status, 403);
  assert.strictEqual((await w.as(w.admin)('POST', '/api/invites/accept', { token })).status, 403);
  assert.strictEqual(h.db.invites[0].usedAt, undefined);
  assert.strictEqual((await w.as(w.realClient)('POST', '/api/invites/accept', { token })).status, 200);
});

test('accepting needs a login (401) and a well-formed token (400); unknown tokens fail the same way as expired ones', async () => {
  const w = world();
  assert.strictEqual((await server.call('POST', '/api/invites/accept', { body: { token: generateInviteToken() } })).status, 401);
  const me = w.as(w.realClient);
  assert.strictEqual((await me('POST', '/api/invites/accept', {})).status, 400);
  assert.strictEqual((await me('POST', '/api/invites/accept', { token: 'short' })).status, 400);
  const unknown = await me('POST', '/api/invites/accept', { token: generateInviteToken() });
  assert.strictEqual(unknown.status, 400);
  assert.match(unknown.body.message, /invalid, has expired or was already used/);
});

test('revoking client access removes the link: the client is locked out again', async () => {
  const w = world();
  const token = await invite(w);
  await w.as(w.realClient)('POST', '/api/invites/accept', { token });
  assert.strictEqual((await w.as(w.realClient)('GET', `/api/cases/${w.id}`)).status, 200);
  assert.strictEqual((await w.as(w.realClient)('DELETE', `/api/cases/${w.id}/client-link`)).status, 403);
  assert.strictEqual((await w.as(w.lawyer)('DELETE', `/api/cases/${w.id}/client-link`)).status, 200);
  assert.strictEqual((await w.as(w.realClient)('GET', `/api/cases/${w.id}`)).status, 404);
});

// ---- private notes ----
test('an invited client receives ONLY shared notes, with only {_id, content, addedAt}, in every response that carries notes', async () => {
  const w = world();
  await w.as(w.realClient)('POST', '/api/invites/accept', { token: await invite(w) });
  const me = w.as(w.realClient);
  const responses = [
    await me('GET', `/api/cases/${w.id}`),
    await me('GET', '/api/cases?limit=50'),
    await me('GET', '/api/cases/stats'),
    await me('GET', '/api/cases/calendar')
  ];
  for (const r of responses) {
    assert.strictEqual(r.status, 200);
    assert.ok(!r.text.includes(PRIVATE), `private note leaked in ${r.text.slice(0, 60)}`);
  }
  const notes = responses[0].body.case.notes;
  assert.strictEqual(notes.length, 1);
  assert.strictEqual(notes[0].content, SHARED);
  assert.deepStrictEqual(Object.keys(notes[0]).sort(), ['_id', 'addedAt', 'content']);
  assert.ok(responses[1].text.includes(SHARED) && responses[2].text.includes(SHARED));
});

test('lawyers and admins still see every note, including the visibleToClient flag', async () => {
  const w = world();
  for (const user of [w.lawyer, w.admin]) {
    const r = await w.as(user)('GET', `/api/cases/${w.id}`);
    assert.strictEqual(r.body.case.notes.length, 2);
    assert.deepStrictEqual(r.body.case.notes.map((n) => n.visibleToClient), [false, true]);
  }
});

test('new notes are private by default; visibleToClient:true shares them; a non-boolean is rejected; clients cannot add notes', async () => {
  const w = world();
  const lawyer = w.as(w.lawyer);
  const def = await lawyer('POST', `/api/cases/${w.id}/notes`, { content: 'default note' });
  assert.strictEqual(def.status, 200);
  const shared = await lawyer('POST', `/api/cases/${w.id}/notes`, { content: 'shared note', visibleToClient: true });
  const notes = shared.body.case.notes;
  assert.strictEqual(notes[notes.length - 2].visibleToClient, false);
  assert.strictEqual(notes[notes.length - 1].visibleToClient, true);
  assert.strictEqual((await lawyer('POST', `/api/cases/${w.id}/notes`, { content: 'x', visibleToClient: 'yes' })).status, 400);
  assert.strictEqual((await w.as(w.attacker)('POST', `/api/cases/${w.id}/notes`, { content: 'x' })).status, 403);
});

test('serializeCase treats legacy notes without the flag as private for clients, and leaves other roles untouched', () => {
  const legacy = { _id: '1', title: 't', notes: [{ _id: 'n1', content: 'old note' }, { _id: 'n2', content: 'ok', visibleToClient: true, addedBy: 'secret-id', addedAt: 'd' }] };
  const forClient = serializeCase(legacy, { role: 'client' });
  assert.deepStrictEqual(forClient.notes, [{ _id: 'n2', content: 'ok', addedAt: 'd' }]);
  assert.strictEqual(serializeCase(legacy, { role: 'lawyer' }).notes.length, 2);
  assert.strictEqual(serializeCase(legacy, { role: 'admin' }).notes.length, 2);
});

// ---- existing RBAC must be unchanged ----
test('RBAC regression: client is read-only; a lawyer cannot read another lawyer\'s case; admin sees all; admin cannot self-register', async () => {
  const w = world();
  await w.as(w.realClient)('POST', '/api/invites/accept', { token: await invite(w) });
  assert.strictEqual((await w.as(w.realClient)('PUT', `/api/cases/${w.id}`, { status: 'Pending' })).status, 403);
  assert.strictEqual((await w.as(w.realClient)('DELETE', `/api/cases/${w.id}`)).status, 403);
  assert.strictEqual((await w.as(w.realClient)('POST', '/api/cases', { title: 'x' })).status, 403);
  assert.strictEqual((await w.as(w.otherLawyer)('GET', `/api/cases/${w.id}`)).status, 404);
  assert.strictEqual((await w.as(w.admin)('GET', `/api/cases/${w.id}`)).status, 200);
  const reg = await server.call('POST', '/api/auth/register', { body: { name: 'Eve', email: 'eve@example.com', password: 'Password123', role: 'admin' } });
  assert.strictEqual(reg.status, 403);
});

test('TEARDOWN', async () => { await server.close(); });

run('clientAccess (item 1)');
