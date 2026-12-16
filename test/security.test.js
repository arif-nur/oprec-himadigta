const test = require('node:test');
const assert = require('node:assert/strict');
const { signSession, verifySession, hashStatusToken } = require('../lib/security');

test('signed admin sessions accept valid payloads and reject tampering or expiry', () => {
  process.env.SESSION_SECRET = 'test-secret-with-more-than-32-bytes';
  const valid = signSession({ sub: 'admin-id', role: 'panitia_seleksi', exp: Math.floor(Date.now() / 1000) + 60 });
  assert.equal(verifySession(valid).role, 'panitia_seleksi');
  assert.equal(verifySession(`${valid}x`), null);

  const expired = signSession({ sub: 'admin-id', role: 'super_admin', exp: 1 });
  assert.equal(verifySession(expired), null);
});

test('status verification tokens are stored as non-reversible digests', () => {
  const token = 'private-registration-verification-secret';
  const digest = hashStatusToken(token);
  assert.notEqual(digest, token);
  assert.equal(digest, hashStatusToken(token));
});
