const test = require('node:test');
const assert = require('node:assert/strict');
const router = require('../api/admin/router');

function createMockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

test('admin router returns 404 for unknown routes', async () => {
  const res = createMockRes();
  await router({ method: 'GET', url: '/api/admin/unknown', query: { route: 'unknown' }, headers: {} }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.error, 'Endpoint admin tidak ditemukan.');
});

test('admin router enforces auth on all consolidated routes', async () => {
  const routes = [
    ['activity', 'GET'],
    ['announcement', 'PATCH'],
    ['applicant-cv', 'PUT'],
    ['applicant-cv', 'DELETE'],
    ['applicant-cv', 'POST'],
    ['export-xlsx', 'GET'],
    ['interview-info', 'PUT'],
    ['interviews', 'GET'],
    ['registration-settings', 'GET'],
    ['registration-settings', 'PATCH'],
    ['scores', 'GET'],
    ['selection', 'PATCH'],
    ['stats', 'GET'],
    ['users', 'GET']
  ];

  for (const [route, method] of routes) {
    const res = createMockRes();
    await router({ method, url: `/api/admin/${route}`, query: { route }, headers: {} }, res);
    assert.equal(res.statusCode, 401, `Expected 401 for unauthenticated ${method} ${route}`);
  }
});

test('registration-settings rejects non-super_admin roles', async () => {
  process.env.SESSION_SECRET = 'test-session-secret-minimum-32-bytes-long';
  const { signSession } = require('../lib/security');
  const token = signSession({
    sub: '00000000-0000-0000-0000-000000000001',
    email: 'panitia@example.com',
    role: 'panitia_seleksi',
    exp: Math.floor(Date.now() / 1000) + 3600
  });
  const res = createMockRes();
  await router({
    method: 'PATCH',
    url: '/api/admin/registration-settings',
    query: { route: 'registration-settings' },
    headers: { cookie: `himadigta_admin_session=${encodeURIComponent(token)}` },
    body: { isOpen: false }
  }, res);
  assert.equal(res.statusCode, 401);
});

test('registration-settings rejects reopening after official deadline', async () => {
  process.env.SESSION_SECRET = 'test-session-secret-minimum-32-bytes-long';
  const { signSession } = require('../lib/security');
  const { validateRegistrationPeriod } = require('../lib/validation');
  const token = signSession({
    sub: '00000000-0000-0000-0000-000000000001',
    email: 'admin@example.com',
    role: 'super_admin',
    exp: Math.floor(Date.now() / 1000) + 3600
  });
  if (validateRegistrationPeriod()) {
    const res = createMockRes();
    await router({
      method: 'PATCH',
      url: '/api/admin/registration-settings',
      query: { route: 'registration-settings' },
      headers: { cookie: `himadigta_admin_session=${encodeURIComponent(token)}` },
      body: { isOpen: true }
    }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /17–21 Desember 2026/);
  }
});
