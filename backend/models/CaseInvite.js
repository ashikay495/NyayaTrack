const mongoose = require('mongoose');

// One row per invite link. Only the SHA-256 hash of the token is stored, so a database leak
// cannot be turned into working invite links. Single use: usedAt is set atomically on accept.
const inviteSchema = new mongoose.Schema({
  case: { type: mongoose.Schema.Types.ObjectId, ref: 'Case', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true },
  usedAt: Date,
  usedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

// MongoDB removes the row shortly after expiresAt; expiry is also checked in the accept query itself.
inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('CaseInvite', inviteSchema);
