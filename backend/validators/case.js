const { body, param, query } = require('express-validator');
const { CASE_TYPES, CASE_STATUSES, COURT_TYPES, PRIORITIES } = require('../config/constants');
const { text, enumField, requiredDate, clearableDate, optionalEmail, queryEnum } = require('./helpers');

const caseIdParam = param('id').isMongoId().withMessage('Invalid case ID');

// Fields a client may write. Everything else (assignedLawyer, isArchived, notes, ...) is ignored.
const CASE_WRITABLE_FIELDS = {
  caseNumber: true, cnrNumber: true, title: true, description: true,
  caseType: true, status: true, priority: true,
  filingDate: true, nextHearingDate: true, lastHearingDate: true,
  court: { name: true, type: true, state: true, district: true, bench: true },
  petitioner: { name: true, address: true, contact: true },
  respondent: { name: true, address: true, contact: true },
  client: { name: true, contact: true, email: true },
  tags: true,
  documents: true
};

// `partial` = PUT (only provided fields are validated); otherwise POST (required fields enforced).
const caseBodyRules = (partial) => {
  const opt = { partial };
  return [
    text('caseNumber', 'Case number', { max: 100, required: true, ...opt }),
    text('cnrNumber', 'CNR number', { max: 50, ...opt }),
    text('title', 'Case title', { max: 300, required: true, ...opt }),
    text('description', 'Description', { max: 5000, ...opt }),
    enumField('caseType', 'Case type', CASE_TYPES, { required: true, ...opt }),
    enumField('status', 'Status', CASE_STATUSES, opt),
    enumField('priority', 'Priority', PRIORITIES, opt),
    requiredDate('filingDate', 'Filing date', opt),
    clearableDate('nextHearingDate', 'Next hearing date'),
    clearableDate('lastHearingDate', 'Last hearing date'),

    text('court.name', 'Court name', { max: 200, required: true, ...opt }),
    enumField('court.type', 'Court type', COURT_TYPES, opt),
    text('court.state', 'Court state', { max: 100, ...opt }),
    text('court.district', 'Court district', { max: 100, ...opt }),
    text('court.bench', 'Bench', { max: 100, ...opt }),

    text('petitioner.name', 'Petitioner name', { max: 200, required: true, ...opt }),
    text('petitioner.address', 'Petitioner address', { max: 500, ...opt }),
    text('petitioner.contact', 'Petitioner contact', { max: 50, ...opt }),

    text('respondent.name', 'Respondent name', { max: 200, required: true, ...opt }),
    text('respondent.address', 'Respondent address', { max: 500, ...opt }),
    text('respondent.contact', 'Respondent contact', { max: 50, ...opt }),

    text('client.name', 'Client name', { max: 200, ...opt }),
    text('client.contact', 'Client contact', { max: 50, ...opt }),
    optionalEmail('client.email', 'Client email'),

    body('tags').optional().isArray({ max: 20 }).withMessage('Tags must be a list of at most 20 items'),
    body('tags.*').isString().withMessage('Each tag must be text').bail().trim().isLength({ min: 1, max: 50 }).withMessage('Each tag must be 1-50 characters'),

    body('documents').optional().isArray({ max: 50 }).withMessage('Documents must be a list of at most 50 items'),
    body('documents.*.name').optional().isString().withMessage('Document name must be text').bail().trim().isLength({ max: 200 }).withMessage('Document name cannot exceed 200 characters'),
    body('documents.*.url').optional().isString().bail().trim().isURL({ protocols: ['http', 'https'], require_protocol: true }).withMessage('Document URL must be a valid http(s) URL')
  ];
};

const listCasesRules = [
  query('page').optional({ values: 'falsy' }).isString().bail().isInt({ min: 1 }).withMessage('page must be a positive integer').toInt(),
  query('limit').optional({ values: 'falsy' }).isString().bail().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100').toInt(),
  queryEnum('status', CASE_STATUSES),
  queryEnum('caseType', CASE_TYPES),
  queryEnum('priority', PRIORITIES),
  query('search').optional().isString().withMessage('search must be text').bail().trim().isLength({ max: 100 }).withMessage('search cannot exceed 100 characters')
];

const noteRules = [
  body('content')
    .exists().withMessage('Note content is required').bail()
    .isString().withMessage('Note content must be text').bail()
    .trim()
    .notEmpty().withMessage('Note content is required').bail()
    .isLength({ max: 5000 }).withMessage('Note cannot exceed 5000 characters'),
  body('visibleToClient')
    .optional()
    .custom((value) => typeof value === 'boolean').withMessage('visibleToClient must be true or false')
];

module.exports = {
  CASE_WRITABLE_FIELDS,
  caseIdParam,
  createCaseRules: [...caseBodyRules(false)],
  updateCaseRules: [caseIdParam, ...caseBodyRules(true)],
  listCasesRules,
  noteRules
};
