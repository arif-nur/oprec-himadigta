const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

module.exports = async function applicants(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  const user = requireRole(req, res, ['super_admin', 'ketua', 'panitia_seleksi', 'pewawancara']);
  if (!user) return;
  if (!['super_admin', 'panitia_seleksi', 'pewawancara'].includes(user.role)) {
    return sendJson(res, 403, { error: 'Role ini hanya memiliki akses laporan.' });
  }

  const query = typeof req.query?.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const division = typeof req.query?.division === 'string' ? req.query.division : '';
  const status = typeof req.query?.status === 'string' ? req.query.status : '';
  try {
    const tableCheck = await getPool().query(
      "SELECT to_regclass('public.applicant_cvs') IS NOT NULL AS has_cv_table"
    );
    const hasCvTable = Boolean(tableCheck.rows[0]?.has_cv_table);
    const cvSelect = hasCvTable
      ? `(SELECT jsonb_build_object(
                'namaLengkap', cv.nama_lengkap,
                'namaPanggilan', cv.nama_panggilan,
                'nim', cv.nim,
                'angkatanSemester', cv.angkatan_semester,
                'email', cv.email,
                'whatsapp', cv.whatsapp,
                'instagram', cv.instagram,
                'domisili', cv.domisili,
                'pendidikan', cv.pendidikan,
                'pengalamanOrganisasi', cv.pengalaman_organisasi,
                'pengalamanKerjaKepanitiaan', cv.pengalaman_kerja_kepanitiaan,
                'keterampilan', cv.keterampilan,
                'deskripsiDiri', cv.deskripsi_diri,
                'informasiLain', cv.informasi_lain,
                'isDeleted', cv.is_deleted,
                'deletedAt', cv.deleted_at,
                'updatedAt', cv.updated_at
              ) FROM applicant_cvs cv WHERE cv.applicant_id = a.id) AS cv,`
      : 'NULL::jsonb AS cv,';

    const result = await getPool().query(
      `SELECT a.id, a.registration_code AS registration_code, a.created_at AS submitted_at,
              a.nama_lengkap AS "namaLengkap", a.nama_panggilan AS "namaPanggilan",
              a.nim, a.angkatan_semester AS "angkatanSemester",
              a.whatsapp, a.email, a.instagram, a.domisili,
              a.alasan_bidang AS "alasanBidang", a.motivasi,
              a.peran_himadigta AS "peranHimadigta",
              a.kesediaan_waktu AS "kesediaanWaktu",
              a.kesibukan_lain AS "kesibukanLain",
              a.kelebihan_pengembangan AS "kelebihanPengembangan",
              a.jadwal_preferensi AS "jadwalWawancara",
              a.catatan_tambahan AS "catatanTambahan", a.status,
              a.announcement_result, a.announcement_at,
              ${cvSelect}
              (SELECT jsonb_build_object(
                'id', i.id, 'startsAt', i.starts_at, 'endsAt', i.ends_at, 'location', i.location,
                'room', i.room, 'attendance', i.attendance, 'status', i.interview_status,
                'internalNotes', CASE WHEN $7::boolean THEN i.internal_notes ELSE '' END,
                'interviewerId', i.interviewer_id
              ) FROM interviews i WHERE i.applicant_id = a.id) AS interview,
              CASE WHEN $4::boolean THEN
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'oldStatus', h.old_status, 'newStatus', h.new_status,
                  'note', h.note, 'changedAt', h.created_at,
                  'actor', u.email
                ) ORDER BY h.created_at DESC)
                FROM selection_history h LEFT JOIN admin_users u ON u.id = h.changed_by
                WHERE h.applicant_id = a.id), '[]'::jsonb)
              ELSE '[]'::jsonb END AS "selectionHistory",
              COALESCE((SELECT jsonb_object_agg(ans.question_key, ans.answer)
                        FROM application_answers ans WHERE ans.applicant_id = a.id), '{}'::jsonb) AS "dynamicAnswers",
              COALESCE(jsonb_agg(jsonb_build_object(
                'name', d.name, 'preference', ad.preference_order
              ) ORDER BY ad.preference_order) FILTER (WHERE d.id IS NOT NULL), '[]'::jsonb) AS divisions
       FROM applicants a
       LEFT JOIN applicant_divisions ad ON ad.applicant_id = a.id
       LEFT JOIN divisions d ON d.id = ad.division_id
       WHERE ($1 = '' OR a.nama_lengkap ILIKE '%' || $1 || '%' OR a.nim ILIKE '%' || $1 || '%')
         AND ($2 = '' OR EXISTS (
           SELECT 1 FROM applicant_divisions adf JOIN divisions df ON df.id = adf.division_id
           WHERE adf.applicant_id = a.id AND df.name = $2
         ))
         AND ($3 = '' OR a.status = $3)
         AND ($5::boolean = false OR EXISTS (
           SELECT 1 FROM interviews assigned
           WHERE assigned.applicant_id = a.id AND assigned.interviewer_id = $6
         ))
       GROUP BY a.id ORDER BY a.created_at DESC`,
      [query, division, status, ['super_admin', 'panitia_seleksi'].includes(user.role),
        user.role === 'pewawancara', user.sub,
        ['super_admin', 'panitia_seleksi'].includes(user.role)]
    );

    if (user.role === 'pewawancara') {
      result.rows = result.rows.map((row) => ({
        ...row,
        whatsapp: undefined,
        email: undefined
      }));
    }
    return sendJson(res, 200, { applicants: result.rows });
  } catch (error) {
    console.error('Pengambilan data admin gagal:', error);
    return sendJson(res, 500, { error: 'Data pendaftar belum dapat dimuat.' });
  }
};
