const crypto = require('crypto');
const { getPool, sendJson, requireMethod, consumeRateLimit } = require('../../lib/db');
const {
  SESSION_DURATION_SECONDS, constantTimeEqual, signSession,
  setSessionCookie, clearSessionCookie, requireRole
} = require('../../lib/security');

function verifyPassword(password, encodedHash) {
  const [algorithm, salt, hash] = String(encodedHash || '').split('$');
  if (algorithm !== 'scrypt' || !salt || !hash) return false;
  const actual = crypto.scryptSync(password, salt, 64).toString('hex');
  return constantTimeEqual(actual, hash);
}

module.exports = async function login(req, res) {
  if (req.method === 'GET') {
    const user = requireRole(req, res, ['super_admin', 'ketua', 'panitia_seleksi', 'pewawancara']);
    if (user) return sendJson(res, 200, { email: user.email, role: user.role });
    return;
  }
  if (req.method === 'DELETE') {
    clearSessionCookie(res);
    return sendJson(res, 200, { message: 'Sesi admin ditutup.' });
  }
  if (!requireMethod(req, res, 'POST')) return;

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 1 || password.length > 256) {
    return sendJson(res, 400, { error: 'Email atau kata sandi tidak valid.' });
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    if (!await consumeRateLimit(client, req, 'admin-login', 5, 15)) {
      await client.query('ROLLBACK');
      return sendJson(res, 429, { error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.' });
    }
    const result = await client.query(
      'SELECT id, email, role, password_hash, active FROM admin_users WHERE email = $1',
      [email]
    );
    const user = result.rows[0];
    if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
      await client.query('COMMIT');
      return sendJson(res, 401, { error: 'Email atau kata sandi salah.' });
    }
    const token = signSession({
      sub: user.id,
      email: user.email,
      role: user.role,
      exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS
    });
    await client.query(
      'INSERT INTO admin_activity_log (admin_id, action, entity_type) VALUES ($1, $2, $3)',
      [user.id, 'LOGIN', 'session']
    );
    await client.query('COMMIT');

    setSessionCookie(res, token);
    return sendJson(res, 200, { email: user.email, role: user.role });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback login admin gagal:', rollbackError);
      }
    }
    console.error('Login admin gagal:', error);
    return sendJson(res, 500, { error: 'Login belum dapat diproses.' });
  } finally {
    if (client) client.release();
  }
};
