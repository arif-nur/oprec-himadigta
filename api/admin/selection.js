const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

const STATUSES = [
  'Menunggu', 'Lolos Administrasi', 'Tidak Lolos Administrasi',
  'Menunggu Wawancara', 'Menunggu wawancara', 'Sudah dijadwalkan',
  'Sudah diwawancarai', 'Lolos Wawancara', 'Tidak Lolos Wawancara',
  'Lolos', 'Tidak lolos', 'Diterima', 'Ditolak'
];

module.exports = async function selection(req, res) {
  if (!requireMethod(req, res, 'PATCH')) return;
  const user = requireRole(req, res, ['super_admin', 'panitia_seleksi']);
  if (!user) return;

  const { applicantId, status, note } = req.body || {};
  if (typeof applicantId !== 'string' || !/^[0-9a-f-]{36}$/i.test(applicantId) ||
      !STATUSES.includes(status) || typeof note !== 'string' || note.length > 2000) {
    return sendJson(res, 400, { error: 'Perubahan status tidak valid.' });
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const previous = await client.query(
      'SELECT status FROM applicants WHERE id = $1 FOR UPDATE',
      [applicantId]
    );
    if (!previous.rowCount) {
      await client.query('ROLLBACK');
      return sendJson(res, 404, { error: 'Pendaftar tidak ditemukan.' });
    }
    await client.query('UPDATE applicants SET status = $1, updated_at = now() WHERE id = $2', [status, applicantId]);
    await client.query(
      `INSERT INTO selection_history (applicant_id, changed_by, old_status, new_status, note)
       VALUES ($1,$2,$3,$4,$5)`,
      [applicantId, user.sub, previous.rows[0].status, status, note.trim()]
    );
    await client.query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id, details)
       VALUES ($1,'SELECTION_STATUS_UPDATED','applicant',$2,$3)`,
      [user.sub, applicantId, JSON.stringify({ from: previous.rows[0].status, to: status })]
    );
    await client.query('COMMIT');
    return sendJson(res, 200, { status });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback perubahan seleksi gagal:', rollbackError);
      }
    }
    console.error('Perubahan status seleksi gagal:', error);
    return sendJson(res, 500, { error: 'Status seleksi belum dapat diperbarui.' });
  } finally {
    if (client) client.release();
  }
};
