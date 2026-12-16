const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

module.exports = async function stats(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  const user = requireRole(req, res, ['super_admin', 'ketua', 'panitia_seleksi', 'pewawancara']);
  if (!user) return;

  try {
    const assignedOnly = user.role === 'pewawancara';
    const scope = assignedOnly
      ? 'WHERE EXISTS (SELECT 1 FROM interviews i WHERE i.applicant_id = a.id AND i.interviewer_id = $1)'
      : '';
    const params = assignedOnly ? [user.sub] : [];
    const [total, byDivision, byCohort, byStatus] = await Promise.all([
      getPool().query(`SELECT count(*)::int AS total FROM applicants a ${scope}`, params),
      getPool().query(
        `        SELECT d.name AS division, count(DISTINCT CASE WHEN a.id IS NOT NULL THEN ad.applicant_id END)::int AS total
         FROM divisions d
         LEFT JOIN applicant_divisions ad ON ad.division_id = d.id AND ad.preference_order = 1
         LEFT JOIN applicants a ON a.id = ad.applicant_id ${assignedOnly ? 'AND EXISTS (SELECT 1 FROM interviews i WHERE i.applicant_id = a.id AND i.interviewer_id = $1)' : ''}
         GROUP BY d.name ORDER BY d.name`,
        params
      ),
      getPool().query(
        `SELECT angkatan_semester AS cohort, count(*)::int AS total
         FROM applicants a ${scope} GROUP BY angkatan_semester ORDER BY angkatan_semester`,
        params
      ),
      getPool().query(
        `SELECT status, count(*)::int AS total FROM applicants a ${scope} GROUP BY status ORDER BY status`,
        params
      )
    ]);
    return sendJson(res, 200, {
      total: total.rows[0].total,
      byDivision: byDivision.rows,
      byCohort: byCohort.rows,
      byStatus: byStatus.rows
    });
  } catch (error) {
    console.error('Pembuatan statistik admin gagal:', error);
    return sendJson(res, 500, { error: 'Statistik belum dapat dimuat.' });
  }
};
