// Creates backend/.env from .env.example with a freshly generated JWT_SECRET (only if .env doesn't exist yet).
//   npm run init-env
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const target = path.join(root, '.env');
const example = path.join(root, '.env.example');

if (fs.existsSync(target)) {
  console.log('ℹ️  backend/.env already exists, leaving it untouched');
  process.exit(0);
}
const secret = crypto.randomBytes(48).toString('hex');
const contents = fs.readFileSync(example, 'utf8').replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`);
fs.writeFileSync(target, contents, { mode: 0o600 });
console.log('✅ Created backend/.env with a new random JWT_SECRET. Review MONGO_URI before starting.');
