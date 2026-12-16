const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

const SCORE_FIELDS = ['motivasi', 'komitmen', 'komunikasi', 'tanggungJawab', 'berpikir', 'kesesuaianBidang'];

module.exports = async function scores(req, res) {
  const user = requireRole(req, res, ['super_admin', 'panitia_seleksi', 'pewawancara']);
  if (!user) return;

  if (req.method === 'GET') {
    const applicantId = typeof req.query?.applicantId === 'string' ? req.query.applicantId : '';
    if (!/^[0-9a-f-]{36}$/i.test(applicantId)) {
      return sendJson(res, 400, { error: 'ID pendaftar tidak valid.' });
    }
    try {
      if (user.role === 'pewawancara') {
        const assigned = await getPool().query(
          'SELECT 1 FROM interviews WHERE applicant_id = $1 AND interviewer_id = $2',
          [applicantId, user.sub]
        );
        if (!assigned.rowCount) return sendJson(res, 403, { error: 'Anda tidak ditugaskan untuk pendaftar ini.' });
      }
      const result = await getPool().query(
        `SELECT s.motivasi, s.komitmen, s.komunikasi, s.tanggung_jawab,
                s.kemampuan_berpikir, s.kesesuaian_bidang, s.notes,
                s.updated_at, u.email AS assessor
         FROM interview_scores s JOIN admin_users u ON u.id = s.assessor_id
         WHERE s.applicant_id = $1 AND ($2::boolean = false OR s.assessor_id = $3)
         ORDER BY s.updated_at DESC`,
        [applicantId, user.role === 'pewawancara', user.sub]
      );
      const average = result.rows.length
        ? result.rows.reduce((sum, row) => sum + row.motivasi + row.komitmen + row.komunikasi +
          row.tanggung_jawab + row.kemampuan_berpikir + row.kesesuaian_bidang, 0) /
          (result.rows.length * SCORE_FIELDS.length)
        : null;
      return sendJson(res, 200, { scores: result.rows, average });
    } catch (error) {
      console.error('Rekap nilai wawancara gagal dimuat:', error);
      return sendJson(res, 500, { error: 'Rekap nilai belum dapat dimuat.' });
    }
  }
  if (!requireMethod(req, res, 'POST')) return;

  const { applicantId, scores, notes } = req.body || {};
  if (typeof applicantId !== 'string' || !/^[0-9a-f-]{36}$/i.test(applicantId) ||
      !scores || typeof scores !== 'object' || Array.isArray(scores) ||
      SCORE_FIELDS.some((field) => !Number.isInteger(scores[field]) || scores[field] < 1 || scores[field] > 5) ||
      typeof notes !== 'string' || notes.length > 3000) {
    return sendJson(res, 400, { error: 'Nilai dan catatan wawancara tidak valid.' });
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    if (user.role === 'pewawancara') {
      const assigned = await client.query(
        'SELECT 1 FROM interviews WHERE applicant_id = $1 AND interviewer_id = $2',
        [applicantId, user.sub]
      );
      if (!assigned.rowCount) {
        await client.query('ROLLBACK');
        return sendJson(res, 403, { error: 'Anda tidak ditugaskan untuk pendaftar ini.' });
      }
    }
    const result = await client.query(
      `INSERT INTO interview_scores (
         applicant_id, assessor_id, motivasi, komitmen, komunikasi,
         tanggung_jawab, kemampuan_berpikir, kesesuaian_bidang, notes
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (applicant_id, assessor_id) DO UPDATE SET
         motivasi = EXCLUDED.motivasi, komitmen = EXCLUDED.komitmen,
         komunikasi = EXCLUDED.komunikasi, tanggung_jawab = EXCLUDED.tanggung_jawab,
         kemampuan_berpikir = EXCLUDED.kemampuan_berpikir,
         kesesuaian_bidang = EXCLUDED.kesesuaian_bidang, notes = EXCLUDED.notes,
         updated_at = now()
       RETURNING id, updated_at`,
      [applicantId, user.sub, scores.motivasi, scores.komitmen, scores.komunikasi,
        scores.tanggungJawab, scores.berpikir, scores.kesesuaianBidang, notes.trim()]
    );
    await client.query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id)
       VALUES ($1,'INTERVIEW_SCORE_SAVED','applicant',$2)`,
      [user.sub, applicantId]
    );
    await client.query('COMMIT');
    return sendJson(res, 200, { scoreId: result.rows[0].id, updatedAt: result.rows[0].updated_at });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback penilaian wawancara gagal:', rollbackError);
      }
    }
    console.error('Penyimpanan penilaian wawancara gagal:', error);
    return sendJson(res, 500, { error: 'Penilaian belum dapat disimpan.' });
  } finally {
    if (client) client.release();
  }
};
