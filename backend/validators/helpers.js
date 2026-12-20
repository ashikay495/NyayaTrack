const { body, query } = require('express-validator');

const PHONE_REGEX = /^[0-9+()\-.\s]{5,20}$/;
const DATE_OPTIONS = { strict: true, strictSeparator: true };
const notEmptyString = (value) => value !== '';

// Required on create, optional on partial updates (a provided value is still checked).
const start = (chain, label, { required = false, partial = false } = {}) =>
  required && !partial
    ? chain.exists().withMessage(`${label} is required`).bail()
    : chain.optional();

const text = (path, label, { max = 255, required = false, partial = false } = {}) => {
  let chain = start(body(path), label, { required, partial })
    .isString().withMessage(`${label} must be text`).bail()
    .trim();
  if (required) chain = chain.notEmpty().withMessage(`${label} is required`).bail();
  return chain.isLength({ max }).withMessage(`${label} cannot exceed ${max} characters`);
};

const enumField = (path, label, values, { required = false, partial = false } = {}) =>
  start(body(path), label, { required, partial })
    .isString().withMessage(`${label} must be text`).bail()
    .isIn(values).withMessage(`${label} must be one of: ${values.join(', ')}`);

// Required date: must be a real ISO-8601 date (e.g. 2025-03-14 or 2025-03-14T10:00:00Z).
const requiredDate = (path, label, { partial = false } = {}) =>
  start(body(path), label, { required: true, partial })
    .isString().withMessage(`${label} must be a valid date`).bail()
    .isISO8601(DATE_OPTIONS).withMessage(`${label} must be a valid date`);

// Optional date that can also be cleared by sending '' or null (the frontend date inputs send '').
const clearableDate = (path, label) =>
  body(path)
    .optional({ values: 'null' })
    .if(notEmptyString)
    .isString().withMessage(`${label} must be a valid date`).bail()
    .isISO8601(DATE_OPTIONS).withMessage(`${label} must be a valid date`);

const optionalEmail = (path, label) =>
  body(path)
    .optional()
    .isString().withMessage(`${label} must be text`).bail()
    .trim()
    .if(notEmptyString)
    .isLength({ max: 254 }).withMessage(`${label} is too long`).bail()
    .isEmail().withMessage(`${label} must be a valid email address`);

const optionalPhone = (path = 'phone', label = 'Phone') =>
  body(path)
    .optional()
    .isString().withMessage(`${label} must be text`).bail()
    .trim()
    .if(notEmptyString)
    .matches(PHONE_REGEX).withMessage(`Please provide a valid ${label.toLowerCase()} number`);

// Query-string enum; an empty value means "no filter".
const queryEnum = (name, values) =>
  query(name)
    .optional({ values: 'falsy' })
    .isString().withMessage(`${name} must be a single value`).bail()
    .isIn(values).withMessage(`${name} must be one of: ${values.join(', ')}`);

module.exports = {
  text,
  enumField,
  requiredDate,
  clearableDate,
  optionalEmail,
  optionalPhone,
  queryEnum
};
