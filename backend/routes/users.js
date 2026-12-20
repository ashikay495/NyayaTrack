const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');
const validate = require('../middleware/validate');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { updateRoleRules } = require('../validators/user');

router.use(protect, adminOnly);

// Get all users (admin only)
router.get('/', asyncHandler(async (req, res) => {
  const users = await User.find();
  res.json({ success: true, users });
}));

// Change a user's role (admin only)
router.put('/:id/role', validate(updateRoleRules), asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (String(req.params.id) === String(req.user._id) && role !== 'admin') {
    throw new AppError('You cannot remove your own admin role', 400);
  }
  const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true, runValidators: true });
  if (!user) throw new AppError('User not found', 404);
  res.json({ success: true, user });
}));

module.exports = router;
