const crypto = require('crypto');
const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

const ROLES = ['super_admin', 'ketua', 'panitia_seleksi', 'pewawancara'];

module.exports = async function users(req, res) {
  const user = requireRole(req, res, ['super_admin', 'panitia_seleksi']);
  if (!user) return;

  if (req.method === 'GET') {
    try {
      const result = await getPool().query(
        'SELECT id, email, role, active, created_at FROM admin_users ORDER BY email'
      );
      return sendJson(res, 200, { users: result.rows });
    } catch (error) {
      console.error('Daftar pengguna admin gagal dimuat:', error);
      return sendJson(res, 500, { error: 'Daftar pengguna belum dapat dimuat.' });
    }
  }
  if (!requireMethod(req, res, 'POST')) return;
  if (user.role !== 'super_admin') {
    return sendJson(res, 403, { error: 'Hanya super admin yang dapat membuat akun admin.' });
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role = req.body?.role;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 16 || password.length > 256 || !ROLES.includes(role)) {
    return sendJson(res, 400, { error: 'Email, peran, atau kata sandi tidak valid (kata sandi minimal 16 karakter).' });
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const result = await client.query(
      `INSERT INTO admin_users (email, password_hash, role)
       VALUES ($1,$2,$3) RETURNING id, email, role, active, created_at`,
      [email, `scrypt$${salt}$${hash}`, role]
    );
    await client.query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id)
       VALUES ($1,'ADMIN_USER_CREATED','admin_user',$2)`,
      [user.sub, result.rows[0].id]
    );
    await client.query('COMMIT');
    return sendJson(res, 201, { user: result.rows[0] });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback pembuatan akun admin gagal:', rollbackError);
      }
    }
    if (error.code === '23505') return sendJson(res, 409, { error: 'Email admin sudah digunakan.' });
    console.error('Pembuatan pengguna admin gagal:', error);
    return sendJson(res, 500, { error: 'Pengguna admin belum dapat dibuat.' });
  } finally {
    if (client) client.release();
  }
};
