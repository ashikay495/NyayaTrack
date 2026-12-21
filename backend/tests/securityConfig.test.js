// Item 3 (our side only): checks the OPTIONS middleware/security.js hands to express-rate-limit and helmet.
// The libraries are replaced by capturing stand-ins here, so this does NOT prove the libraries enforce anything;
// that is what the skipped-until-installed tests in auth.test.js are for.
const assert = require('assert');
const Module = require('module');
const { test, run } = require('./helpers/tiny');

const captured = [];
let helmetCalls = 0;
const limiterStub = { rateLimit: (opts) => { captured.push(opts); return (req, res, next) => next(); }, ipKeyGenerator: (ip) => `ipkey(${ip})` };
const helmetStub = () => { helmetCalls += 1; return (req, res, next) => next(); };

const load = Module._load;
Module._load = function patched(request, ...rest) {
  if (request === 'express-rate-limit') return limiterStub;
  if (request === 'helmet') return helmetStub;
  return load.call(this, request, ...rest);
};
const security = require('../middleware/security');
Module._load = load;

test('helmet() is created with defaults and exported as securityHeaders', () => {
  assert.strictEqual(helmetCalls, 1);
  assert.strictEqual(typeof security.securityHeaders, 'function');
});

test('two separate limiters (login, register), each 10 attempts per 15 minutes, counting failures only', () => {
  assert.strictEqual(captured.length, 2);
  for (const o of captured) {
    assert.strictEqual(o.limit, 10);
    assert.strictEqual(o.windowMs, 15 * 60 * 1000);
    assert.strictEqual(o.skipSuccessfulRequests, true);
    assert.strictEqual(o.legacyHeaders, false);
  }
  assert.notStrictEqual(security.loginLimiter, security.registerLimiter);
});

test('key = IP (via ipKeyGenerator when the library provides it) + normalised e-mail', () => {
  const { keyGenerator } = captured[0];
  assert.strictEqual(keyGenerator({ ip: '1.2.3.4', body: { email: ' Victim@Example.COM ' } }), 'ipkey(1.2.3.4)|victim@example.com');
  assert.strictEqual(keyGenerator({ ip: '1.2.3.4', body: { email: 'victim@example.com' } }), keyGenerator({ ip: '1.2.3.4', body: { email: 'VICTIM@example.com' } }));
  assert.notStrictEqual(keyGenerator({ ip: '1.2.3.4', body: { email: 'a@x.com' } }), keyGenerator({ ip: '1.2.3.4', body: { email: 'b@x.com' } }));
  assert.notStrictEqual(keyGenerator({ ip: '1.2.3.4', body: { email: 'a@x.com' } }), keyGenerator({ ip: '5.6.7.8', body: { email: 'a@x.com' } }));
  assert.strictEqual(keyGenerator({ ip: '1.2.3.4' }), 'ipkey(1.2.3.4)|', 'missing body must not throw');
  assert.strictEqual(keyGenerator({ ip: '1.2.3.4', body: { email: 12345 } }), 'ipkey(1.2.3.4)|12345', 'non-string e-mail must not throw');
});

test('the limit handler forwards a 429 AppError, which the error handler turns into { success:false, message }', () => {
  let forwarded;
  captured[0].handler({}, {}, (err) => { forwarded = err; });
  assert.strictEqual(forwarded.statusCode, 429);
  assert.match(forwarded.message, /Too many failed attempts/);
  let sent;
  const res = { headersSent: false, status(c) { sent = { code: c }; return this; }, json(b) { sent.body = b; } };
  require('../middleware/errorHandler').errorHandler(forwarded, { method: 'POST', originalUrl: '/api/auth/login' }, res, () => {});
  assert.strictEqual(sent.code, 429);
  assert.deepStrictEqual(sent.body, { success: false, message: forwarded.message });
});

test('the limiters sit BEFORE validation on /login and /register (so malformed floods are counted too)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'routes', 'auth.js'), 'utf8');
  assert.match(src, /router\.post\('\/login', loginLimiter, validate\(loginRules\)/);
  assert.match(src, /router\.post\('\/register', registerLimiter, validate\(registerRules\)/);
});

run('securityConfig (item 3, our side only)');
