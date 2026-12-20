const { body, param } = require('express-validator');

const updateRoleRules = [
  param('id').isMongoId().withMessage('Invalid user ID'),
  body('role')
    .exists().withMessage('Role is required').bail()
    .isString().withMessage('Role must be text').bail()
    .isIn(['lawyer', 'client', 'admin']).withMessage('Invalid role')
];

module.exports = { updateRoleRules };
