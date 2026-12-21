const test = require('node:test');
const assert = require('node:assert/strict');
const { DIVISION_QUESTIONS } = require('../lib/validation');

const dbPath = require.resolve('../lib/db');
const previousDbModule = require.cache[dbPath];
let connectCount = 0;
const client = {
  async query(sql) {
    const query = sql.trim().toUpperCase();
    if (query.startsWith('SELECT IS_OPEN FROM REGISTRATION_SETTINGS')) {
      return { rowCount: 1, rows: [{ is_open: true }] };
    }
    if (query.startsWith('INSERT INTO APPLICANTS (')) {
      return { rowCount: 1, rows: [{ id: 'test-applicant-id', created_at: '2026-12-21T16:59:59.999Z' }] };
    }
    return { rowCount: 1, rows: [] };
  },
  release() {}
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    getPool: () => ({
      async connect() {
        connectCount += 1;
        return client;
      }
    }),
    sendJson(res, status, body) {
      res.statusCode = status;
      res.body = body;
      return res;
    },
    requireMethod(req, res, method) {
      if (req.method === method) return true;
      res.statusCode = 405;
      return false;
    },
    async consumeRateLimit() {
      return true;
    }
  }
};

const applications = require('../api/applications');
const nativeDate = global.Date;

function freezeDate(iso) {
  const timestamp = nativeDate.parse(iso);
  global.Date = class extends nativeDate {
    constructor(...args) {
      super(...(args.length ? args : [timestamp]));
    }

    static now() {
      return timestamp;
    }
  };
}

function validApplication() {
  return {
    namaLengkap: 'Nama Penguji',
    namaPanggilan: 'Penguji',
    nim: '1030250018',
    email: 'uji@example.ac.id',
    angkatanSemester: 'Angkatan 2025 / Semester 3',
    whatsapp: '081234567890',
    instagram: '',
    domisili: 'Cilacap (Kos / Kontrakan / Rumah)',
    pilihanBidang1: 'Sekretaris',
    pilihanBidang2: '',
    alasanBidang: 'Sesuai minat dan kemampuan.',
    motivasi: 'Ingin belajar dan berkontribusi.',
    peranHimadigta: 'Mendukung program kerja organisasi.',
    kesediaanWaktu: 'Ya, siap berkomitmen penuh',
    kesibukanLain: 'Kuliah',
    kelebihanPengembangan: 'Teliti dan ingin terus belajar.',
    jadwalWawancara: 'Wawancara ditetapkan panitia.',
    catatanTambahan: '',
    pernyataanBenar: true,
    persetujuanPrivasi: true,
    dynamicAnswers: Object.fromEntries(
      DIVISION_QUESTIONS.Sekretaris.map((key) => [key, 'Jawaban yang relevan.'])
    )
  };
}

function createResponse() {
  return {
    statusCode: 0,
    body: null,
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('accepts a submission just before cutoff and rejects one at midnight WIB', async (t) => {
  t.after(() => {
    global.Date = nativeDate;
    if (previousDbModule) require.cache[dbPath] = previousDbModule;
    else delete require.cache[dbPath];
  });

  const request = {
    method: 'POST',
    headers: { 'x-real-ip': '127.0.0.1' },
    body: validApplication()
  };

  freezeDate('2026-12-21T23:59:59.999+07:00');
  const accepted = createResponse();
  await applications(request, accepted);
  assert.equal(accepted.statusCode, 201);
  assert.ok(accepted.body.registrationCode);

  const connectionsBeforeCutoffRequest = connectCount;
  freezeDate('2026-12-22T00:00:00+07:00');
  const rejected = createResponse();
  await applications(request, rejected);
  assert.equal(rejected.statusCode, 403);
  assert.match(rejected.body.error, /21 Desember 2026 pukul 23\.59 WIB/i);
  assert.equal(connectCount, connectionsBeforeCutoffRequest);
});
