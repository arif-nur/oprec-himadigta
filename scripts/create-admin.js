const crypto = require('crypto');
const { Pool } = require('pg');

async function main() {
  const email = process.env.ADMIN_INITIAL_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_INITIAL_PASSWORD;
  if (!email || !password ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 16) {
    throw new Error('Set ADMIN_INITIAL_EMAIL dan ADMIN_INITIAL_PASSWORD (minimal 16 karakter).');
  }
  if (!process.env.POSTGRES_URL) throw new Error('POSTGRES_URL belum dikonfigurasi.');

  const pool = new Pool({
    connectionString: process.env.POSTGRES_URL,
    ssl: process.env.POSTGRES_SSL === 'disable' ? false : { rejectUnauthorized: true }
  });
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [723041, 1]);
      const existing = await client.query(
        'SELECT 1 FROM admin_users WHERE role = $1 LIMIT 1',
        ['super_admin']
      );
      if (existing.rowCount) {
        throw new Error('Super Admin sudah tersedia. Bootstrap awal hanya dapat dijalankan sekali.');
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(password, salt, 64).toString('hex');
      await client.query(
        `INSERT INTO admin_users (email, password_hash, role)
         VALUES ($1,$2,'super_admin')`,
        [email, `scrypt$${salt}$${hash}`]
      );
      await client.query('COMMIT');
      console.log(`Akun Super Admin ${email} berhasil dibuat.`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    delete process.env.ADMIN_INITIAL_PASSWORD;
    delete process.env.ADMIN_INITIAL_EMAIL;
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
