const mongoose = require('mongoose');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyToken } = require('../utils/token');

const getBearerToken = (req) => {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token, ...rest] = header.trim().split(/\s+/);
  if (!/^Bearer$/i.test(scheme) || !token || rest.length) return null;
  return token;
};

const protect = asyncHandler(async (req, res, next) => {
  const token = getBearerToken(req);
  if (!token) throw new AppError('Not authorized, no token', 401);

  // Expired / malformed / tampered tokens throw here and become a 401 in the error handler.
  const decoded = verifyToken(token);
  if (!decoded.id || !mongoose.isValidObjectId(decoded.id)) throw new AppError('Token invalid', 401);

  const user = await User.findById(decoded.id);
  if (!user) throw new AppError('User not found', 401);
  if (!user.isActive) throw new AppError('Account is deactivated', 401);

  req.user = user;
  next();
});

// Role check; must run after `protect`.
// e.g. authorize('lawyer', 'admin') lets only those roles through.
const authorize = (...roles) => (req, res, next) => {
  if (req.user && roles.includes(req.user.role)) return next();
  next(new AppError(`Access denied: role '${req.user ? req.user.role : 'unknown'}' cannot perform this action`, 403));
};

const adminOnly = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next();
  next(new AppError('Admin access required', 403));
};

module.exports = { protect, authorize, adminOnly };
