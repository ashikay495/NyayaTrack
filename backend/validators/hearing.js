const { body, param } = require('express-validator');
const { HEARING_PURPOSES, HEARING_STATUSES } = require('../config/constants');
const { text, enumField, requiredDate, clearableDate } = require('./helpers');

// Fields a client may write on a hearing. `case` is only accepted on create; attendedBy is set server-side.
const HEARING_WRITABLE_FIELDS = {
  hearingDate: true, hearingTime: true, purpose: true, judge: true, courtRoom: true,
  status: true, outcome: true, nextDate: true, remarks: true, adjournmentReason: true
};

const hearingIdParam = param('id').isMongoId().withMessage('Invalid hearing ID');
const caseIdParam = param('caseId').isMongoId().withMessage('Invalid case ID');

const hearingBodyRules = (partial) => [
  requiredDate('hearingDate', 'Hearing date', { partial }),
  body('hearingTime')
    .optional()
    .isString().withMessage('Hearing time must be text').bail()
    .trim()
    .if((v) => v !== '')
    .matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('Hearing time must be in HH:MM format'),
  enumField('purpose', 'Purpose', HEARING_PURPOSES, { partial }),
  text('judge', 'Judge', { max: 100, partial }),
  text('courtRoom', 'Court room', { max: 100, partial }),
  enumField('status', 'Status', HEARING_STATUSES, { partial }),
  text('outcome', 'Outcome', { max: 2000, partial }),
  clearableDate('nextDate', 'Next date'),
  text('remarks', 'Remarks', { max: 2000, partial }),
  text('adjournmentReason', 'Adjournment reason', { max: 1000, partial })
];

module.exports = {
  HEARING_WRITABLE_FIELDS,
  hearingIdParam,
  caseIdParam,
  createHearingRules: [
    body('case')
      .exists().withMessage('Case is required').bail()
      .isString().withMessage('Invalid case ID').bail()
      .isMongoId().withMessage('Invalid case ID'),
    ...hearingBodyRules(false)
  ],
  updateHearingRules: [hearingIdParam, ...hearingBodyRules(true)]
};
