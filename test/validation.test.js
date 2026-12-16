const test = require('node:test');
const assert = require('node:assert/strict');
const { DIVISIONS, DIVISION_QUESTIONS, validateRegistrationPeriod, validateApplication } = require('../lib/validation');

function validApplication(division) {
  return {
    namaLengkap: 'Nama Penguji',
    namaPanggilan: 'Penguji',
    nim: '1030250018',
    email: 'uji@example.ac.id',
    angkatanSemester: 'Angkatan 2025 / Semester 3',
    whatsapp: '081234567890',
    instagram: '',
    domisili: 'Cilacap (Kos / Kontrakan / Rumah)',
    pilihanBidang1: division,
    pilihanBidang2: '',
    alasanBidang: 'Alasan memilih bidang yang cukup jelas.',
    motivasi: 'Motivasi pendaftar untuk berorganisasi.',
    peranHimadigta: 'Peran organisasi bagi mahasiswa.',
    kesediaanWaktu: 'Ya, siap berkomitmen penuh',
    kesibukanLain: 'Kuliah',
    kelebihanPengembangan: 'Teliti dan ingin terus belajar.',
    jadwalWawancara: 'Rabu sore',
    catatanTambahan: '',
    pernyataanBenar: true,
    persetujuanPrivasi: true,
    dynamicAnswers: Object.fromEntries(DIVISION_QUESTIONS[division].map((key) => [key, 'Jawaban yang relevan.']))
  };
}

test('accepts a complete application for each division', () => {
  for (const division of DIVISIONS) assert.equal(validateApplication(validApplication(division)), null);
});

test('rejects invalid email, WhatsApp, and duplicate division preference', () => {
  const invalidEmail = validApplication('Sekretaris');
  invalidEmail.email = 'bukan-email';
  assert.match(validateApplication(invalidEmail), /email/i);

  const invalidWhatsapp = validApplication('Sekretaris');
  invalidWhatsapp.whatsapp = '---------';
  assert.match(validateApplication(invalidWhatsapp), /WhatsApp/i);

  const duplicateChoice = validApplication('Sekretaris');
  duplicateChoice.pilihanBidang2 = 'Sekretaris';
  assert.match(validateApplication(duplicateChoice), /bidang kedua/i);
});

test('requires privacy consent and exactly the selected division answers', () => {
  const noConsent = validApplication('KOMINFO');
  noConsent.persetujuanPrivasi = false;
  assert.match(validateApplication(noConsent), /persetujuan privasi/i);

  const missingAnswer = validApplication('KOMINFO');
  delete missingAnswer.dynamicAnswers.kominfo_q3;
  assert.match(validateApplication(missingAnswer), /jawaban pertanyaan bidang/i);

  const injectedAnswer = validApplication('KOMINFO');
  injectedAnswer.dynamicAnswers.other_q1 = 'Tidak diharapkan';
  assert.match(validateApplication(injectedAnswer), /jawaban pertanyaan bidang/i);
});

test('rejects oversized fields and a missing required identity field', () => {
  const oversized = validApplication('HUMAS');
  oversized.namaLengkap = 'A'.repeat(161);
  assert.match(validateApplication(oversized), /batas panjang/i);

  const missing = validApplication('HUMAS');
  missing.nim = ' ';
  assert.match(validateApplication(missing), /nim wajib/i);
});

test('enforces registration period between 17 and 21 December 2026 WIB', () => {
  assert.match(validateRegistrationPeriod(new Date('2026-12-16T23:59:59+07:00')), /17 Desember 2026/i);
  assert.equal(validateRegistrationPeriod(new Date('2026-12-17T00:00:00+07:00')), null);
  assert.equal(validateRegistrationPeriod(new Date('2026-12-21T23:59:59+07:00')), null);
  assert.match(validateRegistrationPeriod(new Date('2026-12-22T00:00:00+07:00')), /21 Desember 2026/i);
});
