const DIVISIONS = ['Sekretaris', 'Bendahara', 'SOSMAG', 'EKOBIS', 'HUMAS', 'KOMINFO'];
const DIVISION_QUESTIONS = {
  Sekretaris: ['sekretaris_q1', 'sekretaris_q2', 'sekretaris_q3'],
  Bendahara: ['bendahara_q1', 'bendahara_q2', 'bendahara_q3'],
  SOSMAG: ['sosmag_q1', 'sosmag_q2', 'sosmag_q3'],
  EKOBIS: ['ekobis_q1', 'ekobis_q2', 'ekobis_q3'],
  HUMAS: ['humas_q1', 'humas_q2', 'humas_q3'],
  KOMINFO: ['kominfo_q1', 'kominfo_q2', 'kominfo_q3']
};
const MAX_LENGTHS = {
  namaLengkap: 160, namaPanggilan: 80, nim: 24, email: 254,
  angkatanSemester: 100, whatsapp: 30, instagram: 120, domisili: 120,
  pilihanBidang1: 20, pilihanBidang2: 20, alasanBidang: 5000,
  motivasi: 5000, peranHimadigta: 5000, kesediaanWaktu: 80,
  kesibukanLain: 5000, kelebihanPengembangan: 5000,
  jadwalWawancara: 1000, catatanTambahan: 3000
};
const REQUIRED_FIELDS = [
  'namaLengkap', 'namaPanggilan', 'nim', 'angkatanSemester', 'whatsapp', 'email',
  'domisili', 'alasanBidang', 'motivasi', 'peranHimadigta', 'kesibukanLain',
  'kelebihanPengembangan', 'jadwalWawancara'
];
const COMMITMENT_OPTIONS = [
  'Ya, siap berkomitmen penuh',
  'Ya, dengan penyesuaian jadwal kuliah',
  'Masih menimbang komitmen'
];
const DOMICILE_OPTIONS = [
  'Cilacap (Kos / Kontrakan / Rumah)',
  'Luar Cilacap (Sekitar Banyumas Raya)',
  'Luar Kota Lainnya'
];

function validateApplication(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Data formulir tidak valid.';
  for (const field of REQUIRED_FIELDS) {
    if (typeof body[field] !== 'string' || !body[field].trim()) return `Kolom ${field} wajib diisi.`;
  }
  for (const [field, maxLength] of Object.entries(MAX_LENGTHS)) {
    if (typeof body[field] === 'string' && body[field].length > maxLength) {
      return `Kolom ${field} melebihi batas panjang.`;
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return 'Format email tidak valid.';
  if (!/^\+?[0-9\s().-]{9,20}$/.test(body.whatsapp) ||
      body.whatsapp.replace(/\D/g, '').length < 9 || body.whatsapp.replace(/\D/g, '').length > 15) {
    return 'Format WhatsApp tidak valid.';
  }
  if (!/^[0-9A-Za-z-]{5,24}$/.test(body.nim)) return 'Format NIM tidak valid.';
  if (!DIVISIONS.includes(body.pilihanBidang1)) return 'Pilihan bidang utama tidak valid.';
  if (!DOMICILE_OPTIONS.includes(body.domisili)) return 'Pilihan domisili tidak valid.';
  if (body.pilihanBidang2 && (!DIVISIONS.includes(body.pilihanBidang2) ||
      body.pilihanBidang2 === body.pilihanBidang1)) {
    return 'Pilihan bidang kedua tidak valid.';
  }
  if (!COMMITMENT_OPTIONS.includes(body.kesediaanWaktu)) return 'Pilihan komitmen tidak valid.';
  if (body.pernyataanBenar !== true || body.persetujuanPrivasi !== true) {
    return 'Pernyataan kebenaran data dan persetujuan privasi wajib disetujui.';
  }
  const expectedAnswers = DIVISION_QUESTIONS[body.pilihanBidang1];
  if (!body.dynamicAnswers || typeof body.dynamicAnswers !== 'object' || Array.isArray(body.dynamicAnswers) ||
      Object.keys(body.dynamicAnswers).length !== expectedAnswers.length ||
      expectedAnswers.some((key) => typeof body.dynamicAnswers[key] !== 'string' ||
        !body.dynamicAnswers[key].trim() || body.dynamicAnswers[key].length > 5000)) {
    return 'Jawaban pertanyaan bidang wajib diisi dan tidak boleh melebihi 5000 karakter.';
  }
  return null;
}

const REGISTRATION_START_ISO = '2026-12-17T00:00:00+07:00';
const REGISTRATION_END_ISO = '2026-12-22T00:00:00+07:00';

function validateRegistrationPeriod(now = new Date()) {
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const start = new Date(REGISTRATION_START_ISO).getTime();
  const end = new Date(REGISTRATION_END_ISO).getTime();
  if (!Number.isFinite(timestamp)) return 'Waktu pendaftaran tidak valid.';
  if (timestamp < start) return 'Pendaftaran OPREC HIMADIGTA dibuka mulai 17 Desember 2026.';
  if (timestamp >= end) return 'Pendaftaran OPREC HIMADIGTA telah ditutup pada 21 Desember 2026 pukul 23.59 WIB.';
  return null;
}

module.exports = {
  DIVISIONS,
  DIVISION_QUESTIONS,
  REGISTRATION_START_ISO,
  REGISTRATION_END_ISO,
  validateRegistrationPeriod,
  validateApplication
};
