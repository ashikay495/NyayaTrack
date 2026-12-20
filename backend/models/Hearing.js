const mongoose = require('mongoose');

const { HEARING_PURPOSES: PURPOSES, HEARING_STATUSES } = require('../config/constants');

const trimmed = (max, label) => ({ type: String, trim: true, maxlength: [max, `${label} cannot exceed ${max} characters`] });

const hearingSchema = new mongoose.Schema({
  case: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Case',
    required: [true, 'Case is required']
  },
  hearingDate: {
    type: Date,
    required: [true, 'Hearing date is required']
  },
  hearingTime: {
    type: String,
    trim: true,
    match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Hearing time must be in HH:MM format']
  },
  purpose: {
    type: String,
    enum: { values: PURPOSES, message: 'Invalid hearing purpose' },
    default: 'Arguments'
  },
  judge: trimmed(100, 'Judge'),
  courtRoom: trimmed(100, 'Court room'),
  status: {
    type: String,
    enum: { values: HEARING_STATUSES, message: 'Invalid hearing status' },
    default: 'Scheduled'
  },
  outcome: trimmed(2000, 'Outcome'),
  nextDate: Date,
  remarks: trimmed(2000, 'Remarks'),
  attendedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  adjournmentReason: trimmed(1000, 'Adjournment reason')
}, {
  timestamps: true,
  toJSON: {
    transform: (doc, ret) => {
      delete ret.__v;
      return ret;
    }
  }
});

hearingSchema.index({ case: 1, hearingDate: -1 });

// Newest hearing first; shared by GET /cases/:id and GET /hearings/case/:caseId.
hearingSchema.statics.forCase = function (caseId) {
  return this.find({ case: caseId }).sort({ hearingDate: -1 });
};

module.exports = mongoose.model('Hearing', hearingSchema);
