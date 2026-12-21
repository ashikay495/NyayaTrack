const { body } = require('express-validator');
const { text, optionalPhone } = require('./helpers');

const emailField = body('email')
  .exists().withMessage('Email and password required').bail()
  .isString().withMessage('Email must be text').bail()
  .trim()
  .toLowerCase()
  .notEmpty().withMessage('Email and password required');

const registerRules = [
  text('name', 'Name', { max: 100, required: true }),
  emailField
    .isLength({ max: 254 }).withMessage('Email is too long').bail()
    .isEmail().withMessage('Please provide a valid email address'),
  body('password')
    .exists().withMessage('Password is required').bail()
    .isString().withMessage('Password must be text').bail()
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters').bail()
    .isLength({ max: 72 }).withMessage('Password cannot exceed 72 characters'),
  body('role')
    .optional()
    .isString().withMessage('Role must be text').bail()
    .isIn(['lawyer', 'client', 'admin']).withMessage('Role must be lawyer or client'),
  optionalPhone(),
  text('barCouncilId', 'Bar Council ID', { max: 50 }),
  text('designation', 'Designation', { max: 150 })
];

// Login only checks shape (strings, present) so legacy accounts are never rejected by format rules.
const loginRules = [
  body('email')
    .exists().withMessage('Email and password required').bail()
    .isString().withMessage('Email and password required').bail()
    .trim()
    .toLowerCase()
    .notEmpty().withMessage('Email and password required'),
  body('password')
    .exists().withMessage('Email and password required').bail()
    .isString().withMessage('Email and password required').bail()
    .notEmpty().withMessage('Email and password required')
];

const updateProfileRules = [
  text('name', 'Name', { max: 100, required: true, partial: true }),
  optionalPhone(),
  text('designation', 'Designation', { max: 150, partial: true }),
  text('barCouncilId', 'Bar Council ID', { max: 50, partial: true })
];

module.exports = { registerRules, loginRules, updateProfileRules };
