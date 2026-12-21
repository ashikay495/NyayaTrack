const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { loginLimiter, registerLimiter } = require('../middleware/security');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../utils/token');
const { pick } = require('../utils/pick');
const { SELF_REGISTER_ROLES } = require('../config/constants');
const { registerRules, loginRules, updateProfileRules } = require('../validators/auth');

// Compared against when the email is unknown so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 12);

// Register
router.post('/register', registerLimiter, validate(registerRules), asyncHandler(async (req, res) => {
  const { role = 'lawyer' } = req.body;
  // Privilege escalation guard: admins are never created through the public endpoint.
  if (!SELF_REGISTER_ROLES.includes(role)) {
    throw new AppError('Admin accounts cannot be created through registration', 403);
  }

  const data = pick(req.body, { name: true, email: true, password: true, phone: true, barCouncilId: true, designation: true });
  if (await User.exists({ email: data.email })) throw new AppError('Email already registered', 409);

  const user = await User.create({ ...data, role });
  res.status(201).json({ success: true, token: signToken(user._id), user });
}));

// Login
router.post('/login', loginLimiter, validate(loginRules), asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');

  const valid = user
    ? await user.comparePassword(password)
    : (await bcrypt.compare(password, DUMMY_HASH), false);
  if (!valid) throw new AppError('Invalid email or password', 401);
  if (!user.isActive) throw new AppError('Account is deactivated', 403);

  res.json({ success: true, token: signToken(user._id), user });
}));

// Get current user
router.get('/me', protect, (req, res) => {
  res.json({ success: true, user: req.user });
});

// Update profile (role, email, password and isActive can never be changed here)
router.put('/me', protect, validate(updateProfileRules), asyncHandler(async (req, res) => {
  const updates = pick(req.body, { name: true, phone: true, designation: true, barCouncilId: true });
  const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true });
  res.json({ success: true, user });
}));

module.exports = router;
