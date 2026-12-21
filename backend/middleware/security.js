const helmet = require('helmet');
const expressRateLimit = require('express-rate-limit');
const AppError = require('../utils/AppError');

const { rateLimit } = expressRateLimit;
// express-rate-limit v8 asks custom key generators to run the IP through this (it groups IPv6 addresses
// by /56 so one client can't dodge the limit by rotating addresses). Older versions don't export it.
const { ipKeyGenerator } = expressRateLimit;

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

// Standard API security headers: nosniff, frame protection, HSTS, a locked-down CSP, no x-powered-by...
const securityHeaders = helmet();

const clientIp = (req) => (typeof ipKeyGenerator === 'function' ? ipKeyGenerator(req.ip) : req.ip);
const emailOf = (req) => String(req.body && req.body.email !== undefined ? req.body.email : '').trim().toLowerCase().slice(0, 254);

// 10 FAILED attempts per 15 minutes per IP + e-mail. Successful requests are not counted
// (skipSuccessfulRequests), so legitimate use never trips it. The 429 uses the app's normal error shape.
const failedAttemptLimiter = () => rateLimit({
  windowMs: WINDOW_MS,
  limit: MAX_FAILED_ATTEMPTS,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${clientIp(req)}|${emailOf(req)}`,
  handler: (req, res, next) => next(new AppError('Too many failed attempts. Please try again in 15 minutes.', 429))
});

// Separate counters so failed logins don't eat into the register allowance and vice versa.
module.exports = {
  securityHeaders,
  loginLimiter: failedAttemptLimiter(),
  registerLimiter: failedAttemptLimiter(),
  MAX_FAILED_ATTEMPTS,
  WINDOW_MS
};
