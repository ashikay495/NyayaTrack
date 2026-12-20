const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

// Runs a list of express-validator chains and forwards a 400 with field-level details if any fail.
// `message` is the first problem so existing frontend toasts (err.response.data.message) stay meaningful.
const validate = (chains) => [
  ...chains,
  (req, res, next) => {
    const result = validationResult(req);
    if (result.isEmpty()) return next();
    const errors = result.array({ onlyFirstError: true }).map((e) => ({ field: e.path, message: e.msg }));
    next(new AppError(errors[0].message, 400, errors));
  }
];

module.exports = validate;
