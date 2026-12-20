const express = require('express');
const router = express.Router();
const Case = require('../models/Case');
const Hearing = require('../models/Hearing');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const escapeRegex = require('../utils/escapeRegex');
const { caseScope } = require('../utils/access');
const { WRITE_ROLES } = require('../config/constants');
const { pick, flatten } = require('../utils/pick');
const {
  CASE_WRITABLE_FIELDS, caseIdParam, createCaseRules, updateCaseRules, listCasesRules, noteRules
} = require('../validators/case');

// Every route below requires a valid token.
router.use(protect);

// Create / edit / archive / delete and notes are limited to lawyers and admins; clients are read-only.
// Runs before validation so a client gets 403 rather than field errors.
const canWrite = authorize(...WRITE_ROLES);

const caseNotFound = () => new AppError('Case not found', 404);

// Get all cases visible to the logged-in user (admin: all, lawyer: own, client: shared with their email)
router.get('/', validate(listCasesRules), asyncHandler(async (req, res) => {
  const { status, caseType, search, priority } = req.query;
  const page = req.query.page || 1;
  const limit = req.query.limit || 10;
  const filter = { ...caseScope(req.user), isArchived: false };

  if (status) filter.status = status;
  if (caseType) filter.caseType = caseType;
  if (priority) filter.priority = priority;
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: 'i' };
    filter.$or = [
      { title: pattern },
      { caseNumber: pattern },
      { cnrNumber: pattern },
      { 'petitioner.name': pattern },
      { 'respondent.name': pattern }
    ];
  }

  const [total, cases] = await Promise.all([
    Case.countDocuments(filter),
    Case.find(filter)
      .sort({ nextHearingDate: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
  ]);

  res.json({ success: true, cases, total, page, pages: Math.ceil(total / limit) });
}));

// Get dashboard stats
router.get('/stats', asyncHandler(async (req, res) => {
  const owned = { ...caseScope(req.user), isArchived: false };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextWeek = new Date(today);
  nextWeek.setDate(nextWeek.getDate() + 7);

  const [[summary], todayHearings, upcomingHearings] = await Promise.all([
    Case.aggregate([
      { $match: owned },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          highPriority: [{ $match: { priority: 'High' } }, { $count: 'count' }],
          byType: [{ $group: { _id: '$caseType', count: { $sum: 1 } } }]
        }
      }
    ]),
    Case.find({ ...owned, nextHearingDate: { $gte: today, $lt: tomorrow } }),
    Case.find({ ...owned, nextHearingDate: { $gte: today, $lte: nextWeek } }).sort('nextHearingDate').limit(5)
  ]);

  const statusCount = (name) => summary.byStatus.find((s) => s._id === name)?.count || 0;

  res.json({
    success: true,
    total: summary.byStatus.reduce((sum, s) => sum + s.count, 0),
    active: statusCount('Active'),
    pending: statusCount('Pending'),
    disposed: statusCount('Disposed'),
    highPriority: summary.highPriority[0]?.count || 0,
    todayHearings,
    upcomingHearings,
    byType: summary.byType
  });
}));

// Get all cases with an upcoming next-hearing date, for the calendar view.
// This intentionally uses Case.nextHearingDate (same field Dashboard/Cases list use)
// rather than the Hearing collection, so the calendar always matches what's
// shown as "Next Hearing" everywhere else in the app.
router.get('/calendar', asyncHandler(async (req, res) => {
  const cases = await Case.find({
    ...caseScope(req.user),
    isArchived: false,
    nextHearingDate: { $ne: null }
  })
    .select('title caseNumber petitioner respondent court priority status caseType nextHearingDate')
    .sort('nextHearingDate');
  res.json({ success: true, cases });
}));

// Get single case
router.get('/:id', validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findVisible(req.params.id, req.user);
  if (!c) throw caseNotFound();
  const hearings = await Hearing.forCase(c._id);
  res.json({ success: true, case: c, hearings });
}));

// Create case (lawyer / admin). The case is always assigned to the creator.
router.post('/', canWrite, validate(createCaseRules), asyncHandler(async (req, res) => {
  const data = pick(req.body, CASE_WRITABLE_FIELDS);
  const newCase = await Case.create({ ...data, assignedLawyer: req.user._id });
  res.status(201).json({ success: true, case: newCase });
}));

// Update case (lawyer who owns it, or admin). Only whitelisted fields are applied.
router.put('/:id', canWrite, validate(updateCaseRules), asyncHandler(async (req, res) => {
  const updates = flatten(pick(req.body, CASE_WRITABLE_FIELDS));
  if (!Object.keys(updates).length) throw new AppError('No valid fields provided to update', 400);

  const c = await Case.findVisible(req.params.id, req.user);
  if (!c) throw caseNotFound();

  Object.entries(updates).forEach(([path, value]) => c.set(path, value));
  await c.save();
  res.json({ success: true, case: c });
}));

// Add note to case
router.post('/:id/notes', canWrite, validate([caseIdParam, ...noteRules]), asyncHandler(async (req, res) => {
  const c = await Case.findOneAndUpdate(
    { _id: req.params.id, ...caseScope(req.user) },
    { $push: { notes: { content: req.body.content, addedBy: req.user._id } } },
    { new: true, runValidators: true }
  );
  if (!c) throw caseNotFound();
  res.json({ success: true, case: c });
}));

// Archive case
router.put('/:id/archive', canWrite, validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findOneAndUpdate(
    { _id: req.params.id, ...caseScope(req.user) },
    { isArchived: true },
    { new: true }
  );
  if (!c) throw caseNotFound();
  res.json({ success: true, message: 'Case archived', case: c });
}));

// Delete case
router.delete('/:id', canWrite, validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findOneAndDelete({ _id: req.params.id, ...caseScope(req.user) });
  if (!c) throw caseNotFound();
  await Hearing.deleteMany({ case: c._id });
  res.json({ success: true, message: 'Case deleted' });
}));

module.exports = router;
