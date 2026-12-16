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
    ['export-xlsx', 'GET'],
    ['interview-info', 'PUT'],
    ['interviews', 'GET'],
    ['scores', 'GET'],
    ['selection', 'PATCH'],
    ['stats', 'GET'],
    ['users', 'GET']
  ];

  for (const [route, method] of routes) {
    const res = createMockRes();
    await router({ method, url: `/api/admin/${route}`, query: { route }, headers: {} }, res);
    assert.equal(res.statusCode, 401, `Expected 401 for unauthenticated ${route}`);
  }
});
