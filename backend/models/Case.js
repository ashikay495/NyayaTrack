const mongoose = require('mongoose');

const { caseScope } = require('../utils/access');
const { CASE_TYPES, CASE_STATUSES, COURT_TYPES, PRIORITIES, EMAIL_REGEX, NEXT_HEARING_SOURCES } = require('../config/constants');

const trimmed = (max, label) => ({ type: String, trim: true, maxlength: [max, `${label} cannot exceed ${max} characters`] });

const caseSchema = new mongoose.Schema({
  caseNumber: {
    ...trimmed(100, 'Case number'),
    required: [true, 'Case number is required']
  },
  cnrNumber: trimmed(50, 'CNR number'),
  title: {
    ...trimmed(300, 'Case title'),
    required: [true, 'Case title is required']
  },
  description: trimmed(5000, 'Description'),
  caseType: {
    type: String,
    enum: { values: CASE_TYPES, message: 'Invalid case type' },
    required: [true, 'Case type is required']
  },
  status: {
    type: String,
    enum: { values: CASE_STATUSES, message: 'Invalid status' },
    default: 'Active'
  },
  court: {
    name: { ...trimmed(200, 'Court name'), required: [true, 'Court name is required'] },
    type: {
      type: String,
      enum: { values: COURT_TYPES, message: 'Invalid court type' }
    },
    state: trimmed(100, 'Court state'),
    district: trimmed(100, 'Court district'),
    bench: trimmed(100, 'Bench')
  },
  petitioner: {
    name: { ...trimmed(200, 'Petitioner name'), required: [true, 'Petitioner name is required'] },
    address: trimmed(500, 'Petitioner address'),
    contact: trimmed(50, 'Petitioner contact')
  },
  respondent: {
    name: { ...trimmed(200, 'Respondent name'), required: [true, 'Respondent name is required'] },
    address: trimmed(500, 'Respondent address'),
    contact: trimmed(50, 'Respondent contact')
  },
  filingDate: {
    type: Date,
    required: [true, 'Filing date is required']
  },
  // nextHearingDate is DERIVED (hearings -> court-set nextDate -> manualNextHearingDate); see utils/hearingSync.js.
  // What a person types into the case form is kept separately in manualNextHearingDate so it is never overwritten.
  nextHearingDate: Date,
  // null = no next hearing. Mongoose enums reject null unless it is listed, so it is listed explicitly.
  nextHearingSource: { type: String, enum: { values: [...NEXT_HEARING_SOURCES, null], message: 'Invalid next hearing source' } },
  manualNextHearingDate: Date,
  lastHearingDate: Date,
  assignedLawyer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  // The client's user account, set only when they accept an invite (models/CaseInvite.js).
  // This link, not the e-mail below, is what gives a client access to the case.
  clientUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  client: {
    name: trimmed(200, 'Client name'),
    contact: trimmed(50, 'Client contact'),
    email: {
      type: String,
      trim: true,
      lowercase: true,
      validate: {
        validator: (v) => !v || EMAIL_REGEX.test(v),
        message: 'Please provide a valid client email'
      }
    }
  },
  priority: {
    type: String,
    enum: { values: PRIORITIES, message: 'Invalid priority' },
    default: 'Medium'
  },
  tags: [trimmed(50, 'Tag')],
  documents: [{
    name: trimmed(200, 'Document name'),
    url: trimmed(2000, 'Document URL'),
    uploadedAt: { type: Date, default: Date.now }
  }],
  notes: [{
    content: { ...trimmed(5000, 'Note'), required: [true, 'Note content is required'] },
    // Notes are private to the legal team unless the author ticks "visible to client".
    visibleToClient: { type: Boolean, default: false },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    addedAt: { type: Date, default: Date.now }
  }],
  isArchived: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true,
  toJSON: {
    transform: (doc, ret) => {
      delete ret.__v;
      return ret;
    }
  }
});

// A case number only has to be unique per lawyer. A global unique index let one user probe
// (via duplicate-key errors) which case numbers other users had registered.
caseSchema.index({ assignedLawyer: 1, caseNumber: 1 }, { unique: true });
caseSchema.index({ assignedLawyer: 1, isArchived: 1, nextHearingDate: 1 });

// Every single-case lookup in the API goes through this so a user can only ever load cases
// their role allows (admin: all, lawyer: assigned to them, client: cases linked to their account).
caseSchema.statics.findVisible = function (caseId, user) {
  return this.findOne({ _id: caseId, ...caseScope(user) });
};

module.exports = mongoose.model('Case', caseSchema);
