// Item 3: auth hardening. Password length, JWT default, login for legacy accounts, rate limiting, security headers.
// The rate-limit and header tests need the real `helmet` and `express-rate-limit` packages; if they are not
// installed yet (npm install not run) those tests are reported as SKIPPED, never as passed.
const assert = require('assert');
const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const { test, skip, run } = require('./helpers/tiny');
const h = require('./helpers/loadApp');
const { registerRules, loginRules } = require('../validators/auth');
const { signToken } = require('../utils/token');

const validate = async (rules, body) => {
  const req = { body };
  for (const rule of rules) await rule.run(req);
  return validationResult(req).array({ onlyFirstError: true });
};
const register = (body) => ({ name: 'Adv. Test', email: 'new@example.com', password: 'Password123', ...body });

// ---------- password length ----------
test('PASSWORD: 7 characters is rejected by the register validator, 8 and 72 are accepted, 73 is rejected', async () => {
  const seven = await validate(registerRules, register({ password: '1234567' }));
  assert.strictEqual(seven.length, 1);
  assert.strictEqual(seven[0].msg, 'Password must be at least 8 characters');
  assert.deepStrictEqual(await validate(registerRules, register({ password: '12345678' })), []);
  assert.deepStrictEqual(await validate(registerRules, register({ password: 'a'.repeat(72) })), []);
  assert.strictEqual((await validate(registerRules, register({ password: 'a'.repeat(73) })))[0].msg, 'Password cannot exceed 72 characters');
});

test('PASSWORD: the User model enforces the same minimum', () => {
  const { User } = h.models;
  const bad = new User({ name: 'x', email: 'a@b.co', password: '1234567' }).validateSync();
  assert.ok(bad.errors.password && /at least 8/.test(bad.errors.password.message));
  assert.strictEqual(new User({ name: 'x', email: 'a@b.co', password: '12345678' }).validateSync(), undefined);
});

test('PASSWORD: login rules do not enforce length, so existing 6/7-character passwords still work', async () => {
  assert.deepStrictEqual(await validate(loginRules, { email: 'old@example.com', password: '123456' }), []);
});

let server;
test('SETUP', async () => { server = await h.startServer(); h.reset(); });

test('API register: 7 chars -> 400 in the standard error shape; 8 chars -> 201 with a token', async () => {
  const bad = await server.call('POST', '/api/auth/register', { body: register({ email: 'a1@example.com', password: '1234567' }) });
  assert.strictEqual(bad.status, 400);
  assert.strictEqual(bad.body.success, false);
  assert.strictEqual(bad.body.message, 'Password must be at least 8 characters');
  assert.deepStrictEqual(bad.body.errors, [{ field: 'password', message: 'Password must be at least 8 characters' }]);
  const ok = await server.call('POST', '/api/auth/register', { body: register({ email: 'a2@example.com', password: '12345678' }) });
  assert.strictEqual(ok.status, 201);
  assert.ok(ok.body.token && ok.body.success === true);
  assert.strictEqual(ok.body.user.password, undefined);
});

test('API login: an existing account with a 6-character password can still log in', async () => {
  const legacy = h.mkUser({ role: 'lawyer', email: 'legacy@example.com', password: '123456' });
  const res = await server.call('POST', '/api/auth/login', { body: { email: 'legacy@example.com', password: '123456' } });
  assert.strictEqual(res.status, 200, res.text);
  assert.strictEqual(String(res.body.user._id), String(legacy._id));
});

test('API login: wrong password -> 401, deactivated account -> 403 (unchanged behaviour)', async () => {
  h.mkUser({ email: 'inactive@example.com', password: 'Password123', isActive: false });
  assert.strictEqual((await server.call('POST', '/api/auth/login', { body: { email: 'legacy@example.com', password: 'nope' } })).status, 401);
  assert.strictEqual((await server.call('POST', '/api/auth/login', { body: { email: 'inactive@example.com', password: 'Password123' } })).status, 403);
});

// ---------- JWT lifetime ----------
test('JWT: default lifetime is 1 day; JWT_EXPIRE still overrides it', () => {
  const saved = process.env.JWT_EXPIRE;
  try {
    delete process.env.JWT_EXPIRE;
    const d = jwt.decode(signToken('507f1f77bcf86cd799439011'));
    assert.strictEqual(d.exp - d.iat, 24 * 60 * 60);
    process.env.JWT_EXPIRE = '2h';
    const o = jwt.decode(signToken('507f1f77bcf86cd799439011'));
    assert.strictEqual(o.exp - o.iat, 2 * 60 * 60);
  } finally {
    if (saved === undefined) delete process.env.JWT_EXPIRE; else process.env.JWT_EXPIRE = saved;
  }
});

// ---------- needs the real packages ----------
const NEED = 'helmet / express-rate-limit not installed: run `npm install` in backend/ (needs network), then `npm test`';
if (!h.realSecurity) {
  skip('HEADERS: helmet security headers are present, x-powered-by is absent', NEED);
  skip('RATE LIMIT: 10 failed logins per IP+email are answered normally, the 11th gets 429 in the standard error shape', NEED);
  skip('RATE LIMIT: the limit is per e-mail, so another account from the same IP is unaffected', NEED);
  skip('RATE LIMIT: successful logins are not counted and a legitimate login still works', NEED);
  skip('RATE LIMIT: failed registrations are limited per IP+email too', NEED);
} else {
  test('HEADERS: helmet security headers are present, x-powered-by is absent', async () => {
    const res = await server.call('GET', '/api/health');
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('x-frame-options'));
    assert.ok(res.headers.get('strict-transport-security'));
    assert.ok(res.headers.get('content-security-policy'));
    assert.strictEqual(res.headers.get('x-powered-by'), null);
  });

  test('RATE LIMIT: 10 failed logins per IP+email are answered normally, the 11th gets 429 in the standard error shape', async () => {
    h.mkUser({ email: 'victim.rl@example.com', password: 'Password123' });
    for (let i = 1; i <= 10; i += 1) {
      const r = await server.call('POST', '/api/auth/login', { body: { email: 'victim.rl@example.com', password: 'wrong' } });
      assert.strictEqual(r.status, 401, `attempt ${i}`);
    }
    const blocked = await server.call('POST', '/api/auth/login', { body: { email: 'victim.rl@example.com', password: 'wrong' } });
    assert.strictEqual(blocked.status, 429);
    assert.strictEqual(blocked.body.success, false);
    assert.match(blocked.body.message, /Too many failed attempts/);
    const stillBlocked = await server.call('POST', '/api/auth/login', { body: { email: 'VICTIM.RL@example.com ', password: 'Password123' } });
    assert.strictEqual(stillBlocked.status, 429, 'e-mail is normalised, and even the right password is blocked while limited');
  });

  test('RATE LIMIT: the limit is per e-mail, so another account from the same IP is unaffected', async () => {
    h.mkUser({ email: 'other.rl@example.com', password: 'Password123' });
    const r = await server.call('POST', '/api/auth/login', { body: { email: 'other.rl@example.com', password: 'Password123' } });
    assert.strictEqual(r.status, 200);
  });

  test('RATE LIMIT: successful logins are not counted and a legitimate login still works', async () => {
    h.mkUser({ email: 'busy.rl@example.com', password: 'Password123' });
    for (let i = 0; i < 12; i += 1) {
      const r = await server.call('POST', '/api/auth/login', { body: { email: 'busy.rl@example.com', password: 'Password123' } });
      assert.strictEqual(r.status, 200, `login ${i + 1}`);
    }
  });

  test('RATE LIMIT: failed registrations are limited per IP+email too', async () => {
    let last;
    for (let i = 0; i < 11; i += 1) last = await server.call('POST', '/api/auth/register', { body: register({ email: 'reg.rl@example.com', password: 'short' }) });
    assert.strictEqual(last.status, 429);
  });
}

test('TEARDOWN', async () => { await server.close(); });

run('auth (item 3)');
