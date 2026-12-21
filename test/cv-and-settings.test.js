const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.SESSION_SECRET = 'test-session-secret-minimum-32-bytes-long';
process.env.RATE_LIMIT_SECRET = 'test-rate-limit-secret-minimum-32-bytes';

const { signSession } = require('../lib/security');
const { DIVISION_QUESTIONS } = require('../lib/validation');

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

function makeCookie(role, sub = '00000000-0000-0000-0000-000000000001') {
  const token = signSession({
    sub,
    email: `${role}@example.com`,
    role,
    exp: Math.floor(Date.now() / 1000) + 3600
  });
  return `himadigta_admin_session=${encodeURIComponent(token)}`;
}

function createInMemoryDb() {
  const state = {
    applicants: [
      { id: '11111111-1111-1111-1111-111111111111', registration_code: 'HMD-TEST0001', nama_lengkap: 'Peserta Asli' }
    ],
    cvs: new Map(),
    isOpen: true,
    logs: []
  };

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
        return { rowCount: 0, rows: [] };
      }
      if (normalized.startsWith('SELECT id, registration_code, nama_lengkap FROM applicants')) {
        const found = state.applicants.find((a) => a.id === params[0]);
        return { rowCount: found ? 1 : 0, rows: found ? [found] : [] };
      }
      if (normalized.startsWith('INSERT INTO applicant_cvs') && normalized.includes('is_deleted = false')) {
        if (params.length === 2) {
          const prev = state.cvs.get(params[0]) || {};
          const row = { ...prev, applicant_id: params[0], isDeleted: false, deletedAt: null };
          state.cvs.set(params[0], row);
          return { rowCount: 1, rows: [row] };
        }
        const row = {
          applicant_id: params[0],
          namaLengkap: params[1],
          namaPanggilan: params[2],
          nim: params[3],
          angkatanSemester: params[4],
          email: params[5],
          whatsapp: params[6],
          instagram: params[7],
          domisili: params[8],
          pendidikan: params[9],
          pengalamanOrganisasi: params[10],
          pengalamanKerjaKepanitiaan: params[11],
          keterampilan: params[12],
          deskripsiDiri: params[13],
          informasiLain: params[14],
          isDeleted: false
        };
        state.cvs.set(params[0], row);
        return { rowCount: 1, rows: [row] };
      }
      if (normalized.startsWith('INSERT INTO applicant_cvs') && normalized.includes('is_deleted, deleted_at')) {
        const prev = state.cvs.get(params[0]) || {};
        const row = { ...prev, applicant_id: params[0], isDeleted: true, deletedAt: '2026-12-21T08:00:00.000Z' };
        state.cvs.set(params[0], row);
        return { rowCount: 1, rows: [row] };
      }
      if (normalized.startsWith('DELETE FROM applicant_cvs')) {
        state.cvs.delete(params[0]);
        return { rowCount: 1, rows: [] };
      }
      if (normalized.startsWith('SELECT is_open FROM registration_settings')) {
        return { rowCount: 1, rows: [{ is_open: state.isOpen }] };
      }
      if (normalized.startsWith('INSERT INTO registration_settings')) {
        state.isOpen = params[0];
        return { rowCount: 1, rows: [{ is_open: state.isOpen, updated_at: '2026-12-21T08:00:00.000Z' }] };
      }
      if (normalized.startsWith('SELECT count(*)::int AS total FROM applicants')) {
        return { rowCount: 1, rows: [{ total: state.applicants.length }] };
      }
      if (normalized.startsWith('INSERT INTO admin_activity_log')) {
        const literalMatch = normalized.match(/'(APPLICANT_CV_[A-Z]+)'/);
        state.logs.push({ adminId: params[0], action: literalMatch ? literalMatch[1] : params[1] });
        return { rowCount: 1, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    },
    release() {}
  };

  const pool = {
    async connect() {
      return client;
    },
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.includes('FROM interview_event_info')) {
        return {
          rowCount: 1,
          rows: [{
            interview_date: '2026-12-22',
            method: 'Offline / tatap muka',
            location: 'Kampus Universitas Al-Irsyad Cilacap (UNAIC)',
            attendance_requirement: 'Peserta wajib hadir secara langsung di kampus.'
          }]
        };
      }
      return client.query(sql, params);
    }
  };

  return { state, pool };
}

function withMockedDb(pool, fn) {
  const dbPath = require.resolve('../lib/db');
  const realDb = require('../lib/db');
  const mockedDb = { ...realDb, getPool: () => pool };
  require.cache[dbPath].exports = mockedDb;
  try {
    return fn();
  } finally {
    require.cache[dbPath].exports = realDb;
  }
}

test('CV edit, delete, and regenerate preserve original applicant record and log activity', async () => {
  const { state, pool } = createInMemoryDb();
  delete require.cache[require.resolve('../lib/admin-handlers/applicant-cv')];
  const handler = withMockedDb(pool, () => require('../lib/admin-handlers/applicant-cv'));

  await withMockedDb(pool, async () => {
    const applicantId = state.applicants[0].id;
    const cookie = makeCookie('super_admin');

    const editRes = createMockRes();
    await handler({
      method: 'PUT',
      headers: { cookie },
      body: {
        applicantId,
        namaLengkap: 'Peserta Diedit CV',
        namaPanggilan: 'Peserta',
        nim: '1030250099',
        angkatanSemester: '2025 / 3',
        email: 'cv@example.ac.id',
        whatsapp: '081234567890',
        instagram: '@peserta',
        domisili: 'Cilacap',
        pendidikan: 'S1 Bisnis Digital UNAIC',
        pengalamanOrganisasi: 'OSIS',
        pengalamanKerjaKepanitiaan: 'Panitia Seminar',
        keterampilan: 'Desain',
        deskripsiDiri: 'Antusias',
        informasiLain: ''
      }
    }, editRes);
    assert.equal(editRes.statusCode, 200);
    assert.equal(editRes.body.cv.namaLengkap, 'Peserta Diedit CV');
    assert.equal(state.applicants[0].nama_lengkap, 'Peserta Asli');

    const delNoConfirm = createMockRes();
    await handler({ method: 'DELETE', headers: { cookie }, body: { applicantId } }, delNoConfirm);
    assert.equal(delNoConfirm.statusCode, 400);

    const delRes = createMockRes();
    await handler({ method: 'DELETE', headers: { cookie }, body: { applicantId, confirm: true } }, delRes);
    assert.equal(delRes.statusCode, 200);
    assert.equal(state.cvs.get(applicantId).isDeleted, true);
    assert.equal(state.applicants.length, 1);

    const regenRes = createMockRes();
    await handler({ method: 'POST', headers: { cookie }, body: { applicantId, resetOverrides: false } }, regenRes);
    assert.equal(regenRes.statusCode, 200);
    assert.equal(state.cvs.get(applicantId).isDeleted, false);

    assert.deepEqual(
      state.logs.map((l) => l.action),
      ['APPLICANT_CV_UPDATED', 'APPLICANT_CV_DELETED', 'APPLICANT_CV_REGENERATED']
    );
  });
});

test('closing registration blocks applications API and syncs interview-info status', async () => {
  const { state, pool } = createInMemoryDb();
  delete require.cache[require.resolve('../lib/admin-handlers/registration-settings')];
  delete require.cache[require.resolve('../api/applications')];
  delete require.cache[require.resolve('../api/interview-info')];
  const regHandler = withMockedDb(pool, () => require('../lib/admin-handlers/registration-settings'));
  const appsHandler = withMockedDb(pool, () => require('../api/applications'));
  const infoHandler = withMockedDb(pool, () => require('../api/interview-info'));

  await withMockedDb(pool, async () => {
    const closeRes = createMockRes();
    await regHandler({
      method: 'PATCH',
      headers: { cookie: makeCookie('super_admin') },
      body: { isOpen: false }
    }, closeRes);
    assert.equal(closeRes.statusCode, 200);
    assert.equal(state.isOpen, false);

    const infoRes = createMockRes();
    await infoHandler({ method: 'GET', headers: {} }, infoRes);
    assert.equal(infoRes.statusCode, 200);
    assert.equal(infoRes.body.registrationStatus.isOpen, false);
    assert.equal(infoRes.body.registrationStatus.adminOpen, false);

    const appRes = createMockRes();
    await appsHandler({
      method: 'POST',
      headers: {},
      body: {
        namaLengkap: 'Calon Baru',
        namaPanggilan: 'Calon',
        nim: '1030250088',
        email: 'calon@example.ac.id',
        angkatanSemester: 'Angkatan 2025 / Semester 3',
        whatsapp: '081234567890',
        instagram: '',
        domisili: 'Cilacap (Kos / Kontrakan / Rumah)',
        pilihanBidang1: 'Sekretaris',
        pilihanBidang2: '',
        alasanBidang: 'Alasan jelas.',
        motivasi: 'Motivasi jelas.',
        peranHimadigta: 'Peran jelas.',
        kesediaanWaktu: 'Ya, siap berkomitmen penuh',
        kesibukanLain: 'Kuliah',
        kelebihanPengembangan: 'Teliti',
        jadwalWawancara: 'Siang',
        catatanTambahan: '',
        pernyataanBenar: true,
        persetujuanPrivasi: true,
        dynamicAnswers: Object.fromEntries(DIVISION_QUESTIONS.Sekretaris.map((k) => [k, 'Jawaban']))
      }
    }, appRes);
    assert.equal(appRes.statusCode, 403);
    assert.match(appRes.body.error, /ditutup/i);
    assert.equal(state.applicants.length, 1);
  });
});

test('admin applicants endpoint falls back cleanly when applicant_cvs table does not exist', async () => {
  const pool = {
    async query(sql) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.includes("to_regclass('public.applicant_cvs')")) {
        return { rowCount: 1, rows: [{ has_cv_table: false }] };
      }
      assert.ok(!normalized.includes('FROM applicant_cvs'), 'Should not query applicant_cvs when missing');
      return {
        rowCount: 1,
        rows: [{
          id: '11111111-1111-1111-1111-111111111111',
          registration_code: 'HMD-TEST0001',
          namaLengkap: 'Peserta Lama',
          cv: null,
          divisions: [{ name: 'Sekretaris', preference: 1 }],
          dynamicAnswers: {},
          selectionHistory: []
        }]
      };
    }
  };

  delete require.cache[require.resolve('../api/admin/applicants')];
  const applicantsHandler = withMockedDb(pool, () => require('../api/admin/applicants'));
  await withMockedDb(pool, async () => {
    const res = createMockRes();
    await applicantsHandler({
      method: 'GET',
      headers: { cookie: makeCookie('super_admin') },
      query: {}
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.applicants.length, 1);
    assert.equal(res.body.applicants[0].namaLengkap, 'Peserta Lama');
    assert.equal(res.body.applicants[0].cv, null);
  });
});
