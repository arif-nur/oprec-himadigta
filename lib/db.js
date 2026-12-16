let pool;

function getPool() {
  if (!process.env.POSTGRES_URL) {
    throw new Error('POSTGRES_URL belum dikonfigurasi.');
  }

  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({
      connectionString: process.env.POSTGRES_URL,
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000,
      ssl: process.env.POSTGRES_SSL === 'disable' ? false : { rejectUnauthorized: true }
    });
  }

  return pool;
}

function sendJson(res, status, body, headers) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (headers) {
    Object.keys(headers).forEach((key) => res.setHeader(key, headers[key]));
  }
  res.status(status).json(body);
}

function requireMethod(req, res, method) {
  if (req.method === method) return true;
  res.setHeader('Allow', method);
  sendJson(res, 405, { error: 'Metode tidak diizinkan.' });
  return false;
}

function getClientIp(req) {
  return req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || 'unknown';
}

async function consumeRateLimit(client, req, scope, limit, windowMinutes) {
  const secret = process.env.RATE_LIMIT_SECRET;
  if (!secret) throw new Error('RATE_LIMIT_SECRET belum dikonfigurasi.');

  const crypto = require('crypto');
  const key = crypto.createHmac('sha256', secret)
    .update(`${scope}:${getClientIp(req)}`)
    .digest('hex');
  await client.query("DELETE FROM api_rate_limits WHERE window_started_at < now() - interval '24 hours'");
  const result = await client.query(
    `INSERT INTO api_rate_limits (key_hash, scope, window_started_at, request_count)
     VALUES ($1, $2, now(), 1)
     ON CONFLICT (key_hash, scope) DO UPDATE SET
       request_count = CASE
         WHEN api_rate_limits.window_started_at < now() - ($3::integer * interval '1 minute') THEN 1
         ELSE api_rate_limits.request_count + 1
       END,
       window_started_at = CASE
         WHEN api_rate_limits.window_started_at < now() - ($3::integer * interval '1 minute') THEN now()
         ELSE api_rate_limits.window_started_at
       END
     RETURNING request_count`,
    [key, scope, windowMinutes]
  );
  return result.rows[0].request_count <= limit;
}

module.exports = { getPool, sendJson, requireMethod, consumeRateLimit };
