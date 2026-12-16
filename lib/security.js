const crypto = require('crypto');

const SESSION_COOKIE = 'himadigta_admin_session';
const SESSION_DURATION_SECONDS = 8 * 60 * 60;

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('SESSION_SECRET harus berisi minimal 32 byte.');
  }
  return secret;
}

function signSession(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret()).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function verifySession(token) {
  if (!token || typeof token !== 'string') return null;
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra) return null;

  let expected;
  try {
    expected = crypto.createHmac('sha256', sessionSecret()).update(body).digest('base64url');
  } catch {
    return null;
  }
  if (!constantTimeEqual(signature, expected)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function readCookie(req, name) {
  const cookies = (req.headers.cookie || '').split(';');
  const entry = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!entry) return '';
  try {
    return decodeURIComponent(entry.slice(name.length + 1));
  } catch {
    return '';
  }
}

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=${SESSION_DURATION_SECONDS}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie',
    `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=0`);
}

function requireRole(req, res, roles) {
  const payload = verifySession(readCookie(req, SESSION_COOKIE));
  if (!payload || !roles.includes(payload.role)) {
    res.status(401).json({ error: 'Sesi tidak valid atau akses tidak diizinkan.' });
    return null;
  }
  return payload;
}

function hashStatusToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = {
  SESSION_DURATION_SECONDS, constantTimeEqual, signSession, verifySession,
  setSessionCookie, clearSessionCookie, requireRole, hashStatusToken
};
