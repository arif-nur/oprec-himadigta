const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

module.exports = async function activity(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  const user = requireRole(req, res, ['super_admin', 'ketua']);
  if (!user) return;

  try {
    const result = await getPool().query(
      `SELECT l.action, l.entity_type, l.entity_id, l.details, l.created_at, u.email AS actor
       FROM admin_activity_log l
       LEFT JOIN admin_users u ON u.id = l.admin_id
       ORDER BY l.created_at DESC LIMIT 200`
    );
    return sendJson(res, 200, { activity: result.rows });
  } catch (error) {
    console.error('Riwayat aktivitas gagal dimuat:', error);
    return sendJson(res, 500, { error: 'Riwayat aktivitas belum dapat dimuat.' });
  }
};
