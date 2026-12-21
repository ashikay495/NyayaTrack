// Starts the real Express app (server.js) on a random port, backed by tests/helpers/fakeDb.js.
const http = require('http');
const path = require('path');
const Module = require('module');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-'.repeat(5);
process.env.MONGO_URI = 'mongodb://127.0.0.1:1/never-connected';

const backendDir = path.join(__dirname, '..', '..');
const installed = (name) => { try { require.resolve(name, { paths: [backendDir] }); return true; } catch { return false; } };

// helmet / express-rate-limit are real dependencies, but they may not be installed yet (they were added to
// package.json without network access). When missing, pass-through stand-ins let the rest of the suite run
// and the tests that need the real packages report themselves as SKIPPED. They never replace real packages.
const realSecurity = installed('helmet') && installed('express-rate-limit');
if (!realSecurity) {
  const passThrough = () => (req, res, next) => next();
  const stand = { helmet: passThrough, 'express-rate-limit': { rateLimit: passThrough } };
  const load = Module._load;
  Module._load = function patched(request, ...rest) {
    if (stand[request] && !installed(request)) return stand[request];
    return load.call(this, request, ...rest);
  };
}

const fake = require('./fakeDb');
fake.install();
const app = require('../../server');
const { signToken } = require('../../utils/token');

const startServer = async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const call = async (method, urlPath, { token, body, headers } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: res.status, body: json, text, headers: res.headers };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
  return { call, close };
};

const tokenFor = (user) => signToken(user._id);

// ISO date string (YYYY-MM-DD) for today + n days, from LOCAL calendar components.
const dateStr = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

module.exports = { ...fake, startServer, tokenFor, realSecurity, dateStr, app };
