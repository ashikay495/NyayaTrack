const express = require('express');
const router = express.Router();
const Case = require('../models/Case');
const CaseInvite = require('../models/CaseInvite');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { serializeCase } = require('../utils/caseView');
const { hashInviteToken } = require('../utils/inviteToken');
const { acceptInviteRules } = require('../validators/invite');

// Accept an invite: links the case to the logged-in CLIENT account. Possessing the single-use token is
// what proves entitlement; the e-mail on the account or on the case is never consulted.
// authorize('client') runs first so a lawyer/admin opening the link cannot burn the invite.
router.post('/accept', protect, authorize('client'), validate(acceptInviteRules), asyncHandler(async (req, res) => {
  const now = new Date();
  // One atomic update: it only matches an unused, unexpired invite, so a token can be used exactly once
  // even if two requests race. Unknown, used and expired tokens all get the same answer (nothing to probe).
  const invite = await CaseInvite.findOneAndUpdate(
    { tokenHash: hashInviteToken(req.body.token), usedAt: null, expiresAt: { $gt: now } },
    { usedAt: now, usedBy: req.user._id },
    { new: true }
  );
  if (!invite) throw new AppError('This invite link is invalid, has expired or was already used', 400);

  const c = await Case.findByIdAndUpdate(invite.case, { clientUser: req.user._id }, { new: true });
  if (!c) throw new AppError('Case not found', 404);
  res.json({ success: true, case: serializeCase(c, req.user) });
}));

module.exports = router;
