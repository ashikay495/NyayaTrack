const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const Case = require('./models/Case');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { securityHeaders } = require('./middleware/security');

// Fail fast with a clear message instead of crashing on the first login.
const missing = ['MONGO_URI', 'JWT_SECRET'].filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`❌ Missing required environment variable(s): ${missing.join(', ')}. Check backend/.env`);
  process.exit(1);
}
if (/^replace_with/i.test(process.env.JWT_SECRET)) {
  console.error('❌ JWT_SECRET is still the placeholder from .env.example. Run `npm run init-env` (new setups) or set your own long random value.');
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.warn('⚠️  JWT_SECRET is shorter than 32 characters. Use a long random value outside local development.');
}

const app = express();
app.disable('x-powered-by');

// Behind a reverse proxy / load balancer set TRUST_PROXY (e.g. 1) so req.ip is the real client address;
// the login rate limiter keys on it. Leave unset when the API is exposed directly.
if (process.env.TRUST_PROXY) {
  const value = process.env.TRUST_PROXY;
  app.set('trust proxy', /^\d+$/.test(value) ? Number(value) : value === 'true' ? true : value);
}

// Middleware
app.use(securityHeaders);
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:3010',
  credentials: true
}));
app.use(express.json({ limit: '100kb' }));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/cases', require('./routes/cases'));
app.use('/api/invites', require('./routes/invites'));
app.use('/api/hearings', require('./routes/hearings'));
app.use('/api/users', require('./routes/users'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'NyayaTrack API is running', time: new Date() });
});

// Unknown routes and all errors end up here (must come after the routes)
app.use(notFound);
app.use(errorHandler);

const start = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ MongoDB connected');
  } catch (err) {
    console.error('❌ MongoDB connection error:', err.message);
    process.exit(1);
  }

  // caseNumber used to be globally unique; swap that old index for the per-lawyer one.
  try {
    await Case.syncIndexes();
  } catch (err) {
    console.warn('⚠️  Could not sync Case indexes:', err.message);
  }

  const PORT = process.env.PORT || 5020;
  app.listen(PORT, () => console.log(`🚀 NyayaTrack server running on port ${PORT}`));
};

// Tests import the app without opening a DB connection or port.
if (require.main === module) start();

module.exports = app;
