const { body } = require('express-validator');
const { INVITE_TOKEN_REGEX } = require('../utils/inviteToken');

const acceptInviteRules = [
  body('token')
    .exists().withMessage('Invite token is required').bail()
    .isString().withMessage('Invite token must be text').bail()
    .trim()
    .matches(INVITE_TOKEN_REGEX).withMessage('This invite link is invalid')
];

module.exports = { acceptInviteRules };
