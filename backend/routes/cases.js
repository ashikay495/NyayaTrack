const express = require('express');
const router = express.Router();
const Case = require('../models/Case');
const CaseInvite = require('../models/CaseInvite');
const Hearing = require('../models/Hearing');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const escapeRegex = require('../utils/escapeRegex');
const { caseScope } = require('../utils/access');
const { serializeCase } = require('../utils/caseView');
const { buildCaseListPipeline } = require('../utils/caseList');
const { generateInviteToken, hashInviteToken } = require('../utils/inviteToken');
const { syncCaseHearingDates, effectiveNextHearingDate, interpretFormNextDate } = require('../utils/hearingSync');
const { WRITE_ROLES, INVITE_TTL_DAYS } = require('../config/constants');
const { pick, flatten } = require('../utils/pick');
const {
  CASE_WRITABLE_FIELDS, caseIdParam, createCaseRules, updateCaseRules, listCasesRules, noteRules
} = require('../validators/case');

// Every route below requires a valid token.
router.use(protect);

// Create / edit / archive / delete, notes and client invites are limited to lawyers and admins;
// clients are read-only. Runs before validation so a client gets 403 rather than field errors.
const canWrite = authorize(...WRITE_ROLES);

const caseNotFound = () => new AppError('Case not found', 404);

// Get all cases visible to the logged-in user (admin: all, lawyer: own, client: cases linked to them)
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

  // Soonest next hearing first, cases without one last, then newest created (see utils/caseList.js).
  const [total, cases] = await Promise.all([
    Case.countDocuments(filter),
    Case.aggregate(buildCaseListPipeline(filter, page, limit))
  ]);

  res.json({ success: true, cases: cases.map((c) => serializeCase(c, req.user)), total, page, pages: Math.ceil(total / limit) });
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
    // These contain whole cases, so they go through serializeCase too (clients must never get private notes here).
    todayHearings: todayHearings.map((c) => serializeCase(c, req.user)),
    upcomingHearings: upcomingHearings.map((c) => serializeCase(c, req.user)),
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
    .select('title caseNumber petitioner respondent court priority status caseType nextHearingDate nextHearingSource manualNextHearingDate')
    .sort('nextHearingDate');
  res.json({
    success: true,
    cases: cases.map((c) => serializeCase(c, req.user)).filter((c) => c.nextHearingDate) // drop expired fallbacks
  });
}));

// Get single case
router.get('/:id', validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findVisible(req.params.id, req.user);
  if (!c) throw caseNotFound();
  const hearings = await Hearing.forCase(c._id);
  res.json({ success: true, case: serializeCase(c, req.user), hearings });
}));

// Create case (lawyer / admin). The case is always assigned to the creator.
// The form's `nextHearingDate` is stored as the MANUAL date; the returned nextHearingDate is derived from it.
router.post('/', canWrite, validate(createCaseRules), asyncHandler(async (req, res) => {
  const { nextHearingDate, ...data } = pick(req.body, CASE_WRITABLE_FIELDS);
  const doc = { ...data, assignedLawyer: req.user._id };
  if (nextHearingDate) doc.manualNextHearingDate = nextHearingDate;

  const newCase = await Case.create(doc);
  const derived = await syncCaseHearingDates(newCase._id);
  if (derived) newCase.set(derived);
  res.status(201).json({ success: true, case: serializeCase(newCase, req.user) });
}));

// Update case (lawyer who owns it, or admin). Only whitelisted fields are applied.
router.put('/:id', canWrite, validate(updateCaseRules), asyncHandler(async (req, res) => {
  const picked = pick(req.body, CASE_WRITABLE_FIELDS);
  const sentNextDate = Object.prototype.hasOwnProperty.call(picked, 'nextHearingDate');
  const { nextHearingDate: formNextDate, ...rest } = picked;
  const updates = flatten(rest);
  if (!Object.keys(updates).length && !sentNextDate) throw new AppError('No valid fields provided to update', 400);

  const c = await Case.findVisible(req.params.id, req.user);
  if (!c) throw caseNotFound();

  Object.entries(updates).forEach(([path, value]) => c.set(path, value));

  let manualChanged = false;
  if (sentNextDate) {
    const change = interpretFormNextDate(formNextDate, effectiveNextHearingDate(c.toObject()));
    if (change.changed) {
      c.set('manualNextHearingDate', change.value);
      manualChanged = true;
    }
  }
  await c.save();

  if (manualChanged) {
    const derived = await syncCaseHearingDates(c._id);
    if (derived) c.set(derived);
  }
  res.json({ success: true, case: serializeCase(c, req.user) });
}));

// Add note to case. Notes are private unless `visibleToClient: true` is sent.
router.post('/:id/notes', canWrite, validate([caseIdParam, ...noteRules]), asyncHandler(async (req, res) => {
  const c = await Case.findOneAndUpdate(
    { _id: req.params.id, ...caseScope(req.user) },
    { $push: { notes: { content: req.body.content, visibleToClient: req.body.visibleToClient === true, addedBy: req.user._id } } },
    { new: true, runValidators: true }
  );
  if (!c) throw caseNotFound();
  res.json({ success: true, case: serializeCase(c, req.user) });
}));

// Create a single-use, expiring invite link for this case's client (lawyer / admin).
// Only a hash of the token is stored; the token itself is returned once, here. Creating a new invite
// cancels any earlier unused one for the same case.
router.post('/:id/invite', canWrite, validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findVisible(req.params.id, req.user);
  if (!c) throw caseNotFound();

  const token = generateInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  await CaseInvite.deleteMany({ case: c._id, usedAt: null });
  await CaseInvite.create({ case: c._id, tokenHash: hashInviteToken(token), createdBy: req.user._id, expiresAt });

  res.status(201).json({ success: true, invite: { token, expiresAt, path: `/accept-invite/${token}` } });
}));

// Remove the client's access to this case (and cancel any unused invite).
router.delete('/:id/client-link', canWrite, validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findOneAndUpdate(
    { _id: req.params.id, ...caseScope(req.user) },
    { $unset: { clientUser: 1 } },
    { new: true }
  );
  if (!c) throw caseNotFound();
  await CaseInvite.deleteMany({ case: c._id, usedAt: null });
  res.json({ success: true, message: 'Client access removed', case: serializeCase(c, req.user) });
}));

// Archive case
router.put('/:id/archive', canWrite, validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findOneAndUpdate(
    { _id: req.params.id, ...caseScope(req.user) },
    { isArchived: true },
    { new: true }
  );
  if (!c) throw caseNotFound();
  res.json({ success: true, message: 'Case archived', case: serializeCase(c, req.user) });
}));

// Delete case
router.delete('/:id', canWrite, validate([caseIdParam]), asyncHandler(async (req, res) => {
  const c = await Case.findOneAndDelete({ _id: req.params.id, ...caseScope(req.user) });
  if (!c) throw caseNotFound();
  await Hearing.deleteMany({ case: c._id });
  await CaseInvite.deleteMany({ case: c._id });
  res.json({ success: true, message: 'Case deleted' });
}));

module.exports = router;
