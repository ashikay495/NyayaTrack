const crypto = require('crypto');

// 32 random bytes -> 43 URL-safe characters. Only the hash is ever stored.
const generateInviteToken = () => crypto.randomBytes(32).toString('base64url');
const hashInviteToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const INVITE_TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;

module.exports = { generateInviteToken, hashInviteToken, INVITE_TOKEN_REGEX };
