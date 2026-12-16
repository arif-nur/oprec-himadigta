const { getPool, sendJson, requireMethod } = require('../db');
const { requireRole } = require('../security');
const { createWorkbook } = require('../xlsx');

const HEADERS = [
  'Kode Registrasi', 'Waktu Daftar', 'Nama Lengkap', 'Nama Panggilan', 'NIM', 'Email',
  'Angkatan/Semester', 'No WhatsApp', 'IG/Medsos', 'Domisili',
  'Pilihan Bidang 1', 'Pilihan Bidang 2', 'Alasan Bidang', 'Motivasi',
  'Peran HIMADIGTA', 'Kesediaan Waktu', 'Kesibukan Lain',
  'Kelebihan & Pengembangan', 'Jadwal Preferensi', 'Catatan Tambahan',
  'Status Seleksi', 'Jawaban Khusus Bidang', 'Jadwal Wawancara'
];
const MAX_EXPORT_ROWS = 5000;

module.exports = async function exportXlsx(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  const user = requireRole(req, res, ['super_admin', 'panitia_seleksi']);
  if (!user) return;

  const applicantId = typeof req.query?.applicantId === 'string' ? req.query.applicantId.trim() : '';
  if (applicantId && !/^[0-9a-f-]{36}$/i.test(applicantId)) {
    return sendJson(res, 400, { error: 'ID pendaftar tidak valid.' });
  }

  try {
    const result = await getPool().query(
      `SELECT a.registration_code, a.created_at, a.nama_lengkap, a.nama_panggilan,
              a.nim, a.email, a.angkatan_semester, a.whatsapp, a.instagram,
              a.domisili, a.alasan_bidang, a.motivasi, a.peran_himadigta,
              a.kesediaan_waktu, a.kesibukan_lain, a.kelebihan_pengembangan,
              a.jadwal_preferensi, a.catatan_tambahan, a.status,
              COALESCE((
                SELECT jsonb_agg(d.name ORDER BY ad.preference_order)
                FROM applicant_divisions ad JOIN divisions d ON d.id = ad.division_id
                WHERE ad.applicant_id = a.id
              ), '[]'::jsonb) AS divisions,
              COALESCE((
                SELECT jsonb_object_agg(ans.question_key, ans.answer)
                FROM application_answers ans WHERE ans.applicant_id = a.id
              ), '{}'::jsonb) AS answers,
              (SELECT jsonb_build_object(
                'startsAt', i.starts_at, 'endsAt', i.ends_at, 'location', i.location,
                'attendance', i.attendance
              ) FROM interviews i WHERE i.applicant_id = a.id) AS interview
       FROM applicants a
       WHERE ($2 = '' OR a.id = $2::uuid)
       ORDER BY a.created_at DESC LIMIT $1`,
      [MAX_EXPORT_ROWS + 1, applicantId]
    );
    if (applicantId && !result.rows.length) {
      return sendJson(res, 404, { error: 'Data pendaftar tidak ditemukan.' });
    }
    if (result.rows.length > MAX_EXPORT_ROWS) {
      return sendJson(res, 413, { error: `Ekspor dibatasi ${MAX_EXPORT_ROWS} pendaftar per berkas.` });
    }

    const rows = result.rows.map((item) => [
      item.registration_code, new Date(item.created_at).toISOString(),
      item.nama_lengkap, item.nama_panggilan, item.nim, item.email,
      item.angkatan_semester, item.whatsapp, item.instagram, item.domisili,
      item.divisions[0] || '', item.divisions[1] || '', item.alasan_bidang,
      item.motivasi, item.peran_himadigta, item.kesediaan_waktu,
      item.kesibukan_lain, item.kelebihan_pengembangan, item.jadwal_preferensi,
      item.catatan_tambahan, item.status, JSON.stringify(item.answers),
      item.interview ? JSON.stringify(item.interview) : ''
    ]);
    const workbook = createWorkbook([HEADERS, ...rows]);
    await getPool().query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, details)
       VALUES ($1,'APPLICANTS_EXPORTED','applicant',$2)`,
      [user.sub, JSON.stringify({ format: 'xlsx', count: result.rows.length, applicantId: applicantId || null })]
    );

    const filename = applicantId
      ? `pendaftar-${result.rows[0].registration_code.toLowerCase()}.xlsx`
      : 'rekap-pendaftar-himadigta-unaic.xlsx';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', workbook.length);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(workbook);
  } catch (error) {
    console.error('Ekspor Excel pendaftar gagal:', error);
    return sendJson(res, 500, { error: 'Ekspor Excel belum dapat dibuat.' });
  }
};
