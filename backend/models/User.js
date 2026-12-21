const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { EMAIL_REGEX } = require('../config/constants');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [EMAIL_REGEX, 'Please provide a valid email address']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [8, 'Password must be at least 8 characters'],
    // bcrypt ignores everything after 72 bytes
    maxlength: [72, 'Password cannot exceed 72 characters'],
    select: false
  },
  role: {
    type: String,
    enum: { values: ['lawyer', 'client', 'admin'], message: 'Invalid role' },
    default: 'lawyer'
  },
  phone: { type: String, trim: true, maxlength: [20, 'Phone cannot exceed 20 characters'] },
  barCouncilId: { type: String, trim: true, maxlength: [50, 'Bar Council ID cannot exceed 50 characters'] },
  designation: { type: String, trim: true, maxlength: [150, 'Designation cannot exceed 150 characters'] },
  avatar: String,
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform: (doc, ret) => {
      delete ret.password;
      delete ret.__v;
      return ret;
    }
  }
});

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password (the document must have been loaded with .select('+password'))
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
