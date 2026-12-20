const express = require('express');
const router = express.Router();
const Hearing = require('../models/Hearing');
const Case = require('../models/Case');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { pick } = require('../utils/pick');
const { caseScope } = require('../utils/access');
const { syncCaseHearingDates } = require('../utils/hearingSync');
const { WRITE_ROLES } = require('../config/constants');
const {
  HEARING_WRITABLE_FIELDS, hearingIdParam, caseIdParam, createHearingRules, updateHearingRules
} = require('../validators/hearing');

router.use(protect);

// Clients can read hearings on their cases but never create, edit or delete them.
const canWrite = authorize(...WRITE_ROLES);

// Case.nextHearingDate / lastHearingDate are re-derived from ALL of the case's hearings after every
// create, update and delete (see utils/hearingSync.js), so a completed, cancelled, adjourned,
// rescheduled or deleted hearing can never leave a stale date on the case.

// Loads a hearing only if its parent case is visible to the logged-in user
// (admin: any, lawyer: own cases, client: cases shared with their email).
// Missing and not-yours are indistinguishable (both 404) so ids can't be probed.
const findVisibleHearing = async (hearingId, user) => {
  const hearing = await Hearing.findById(hearingId);
  if (!hearing || !(await Case.findVisible(hearing.case, user))) {
    throw new AppError('Hearing not found', 404);
  }
  return hearing;
};

// Get all hearings for a case
router.get('/case/:caseId', validate([caseIdParam]), asyncHandler(async (req, res) => {
  if (!(await Case.findVisible(req.params.caseId, req.user))) throw new AppError('Case not found', 404);
  const hearings = await Hearing.forCase(req.params.caseId);
  res.json({ success: true, hearings });
}));

// Get upcoming hearings for the lawyer
router.get('/upcoming', asyncHandler(async (req, res) => {
  const myCases = await Case.find({ ...caseScope(req.user), isArchived: false }).select('_id');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const hearings = await Hearing.find({
    case: { $in: myCases.map((c) => c._id) },
    hearingDate: { $gte: today },
    status: 'Scheduled'
  }).populate('case', 'title caseNumber court').sort({ hearingDate: 1 }).limit(20);
  res.json({ success: true, hearings });
}));

// Add hearing
router.post('/', canWrite, validate(createHearingRules), asyncHandler(async (req, res) => {
  const targetCase = await Case.findVisible(req.body.case, req.user);
  if (!targetCase) throw new AppError('Case not found', 404);

  const data = pick(req.body, HEARING_WRITABLE_FIELDS);
  const hearing = await Hearing.create({ ...data, case: targetCase._id, attendedBy: req.user._id });
  await syncCaseHearingDates(targetCase._id, [hearing.hearingDate]);
  res.status(201).json({ success: true, hearing });
}));

// Update hearing (the parent case can never be changed)
router.put('/:id', canWrite, validate(updateHearingRules), asyncHandler(async (req, res) => {
  const hearing = await findVisibleHearing(req.params.id, req.user);
  const previousDate = hearing.hearingDate; // keep it: a reschedule must not leave the old date behind
  Object.entries(pick(req.body, HEARING_WRITABLE_FIELDS)).forEach(([path, value]) => hearing.set(path, value));
  await hearing.save();
  await syncCaseHearingDates(hearing.case, [previousDate, hearing.hearingDate]);
  res.json({ success: true, hearing });
}));

// Delete hearing
router.delete('/:id', canWrite, validate([hearingIdParam]), asyncHandler(async (req, res) => {
  const hearing = await findVisibleHearing(req.params.id, req.user);
  await hearing.deleteOne();

  await syncCaseHearingDates(hearing.case, [hearing.hearingDate]);
  res.json({ success: true, message: 'Hearing deleted' });
}));

module.exports = router;
