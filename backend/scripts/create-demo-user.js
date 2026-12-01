// Creates or updates a demo account without MFA, for public demo links
// where nobody can read the local mail catcher.
// Usage: node scripts/create-demo-user.js <email> <password>
require("dotenv").config();
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcrypt");
const pool = require("../src/db/pool");

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password || password.length < 12) {
    throw new Error("Usage: node scripts/create-demo-user.js <email> <password of 12+ characters>");
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO auth_users (id, email, password_hash, role, mfa_enabled)
     VALUES ($1, lower($2), $3, 'user', FALSE)
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash, mfa_enabled = FALSE, updated_at = NOW()`,
    [randomUUID(), email, hash],
  );
  console.log(`Demo account ready: ${email.toLowerCase()} (MFA off)`);
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => pool.end());
