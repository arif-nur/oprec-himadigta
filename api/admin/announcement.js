const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

module.exports = async function announcement(req, res) {
  if (!requireMethod(req, res, 'PATCH')) return;
  const user = requireRole(req, res, ['super_admin']);
  if (!user) return;

  const { applicantId, result, announceAt } = req.body || {};
  const date = new Date(announceAt);
  if (typeof applicantId !== 'string' || !/^[0-9a-f-]{36}$/i.test(applicantId) ||
      !['Diterima', 'Ditolak'].includes(result) || !Number.isFinite(date.getTime())) {
    return sendJson(res, 400, { error: 'Hasil atau tanggal pengumuman tidak valid.' });
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE applicants SET announcement_result = $1, announcement_at = $2, updated_at = now()
       WHERE id = $3 RETURNING registration_code`,
      [result, date.toISOString(), applicantId]
    );
    if (!updated.rowCount) {
      await client.query('ROLLBACK');
      return sendJson(res, 404, { error: 'Pendaftar tidak ditemukan.' });
    }
    await client.query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id, details)
       VALUES ($1,'FINAL_RESULT_SCHEDULED','applicant',$2,$3)`,
      [user.sub, applicantId, JSON.stringify({ result, announceAt: date.toISOString() })]
    );
    await client.query('COMMIT');
    return sendJson(res, 200, { message: 'Hasil akhir dijadwalkan.' });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback pengumuman gagal:', rollbackError);
      }
    }
    console.error('Penjadwalan hasil seleksi gagal:', error);
    return sendJson(res, 500, { error: 'Hasil seleksi belum dapat dijadwalkan.' });
  } finally {
    if (client) client.release();
  }
};
