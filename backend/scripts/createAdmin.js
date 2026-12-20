// Admins can no longer register through the API. Create or promote one from the command line:
//   npm run create-admin -- <email> [password] [name]     (alias: npm run make-admin -- <email>)
// If the user already exists they are promoted to admin (password/name ignored).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');

const [email, password, name = 'Administrator'] = process.argv.slice(2);

(async () => {
  if (!email || !process.env.MONGO_URI) {
    console.error('Usage: node scripts/createAdmin.js <email> [password] [name]   (MONGO_URI must be set in .env)');
    process.exit(1);
  }
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      existing.role = 'admin';
      await existing.save();
      console.log(`✅ ${existing.email} is now an admin`);
    } else {
      if (!password) throw new Error('Password is required when creating a new admin');
      const user = await User.create({ name, email, password, role: 'admin' });
      console.log(`✅ Admin created: ${user.email}`);
    }
  } catch (err) {
    console.error('❌', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
