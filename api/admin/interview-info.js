const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isText(value, maxLength, allowEmpty) {
  return typeof value === 'string' && value.length <= maxLength &&
    (allowEmpty || Boolean(value.trim()));
}

module.exports = async function interviewInfoAdmin(req, res) {
  if (!requireMethod(req, res, 'PUT')) return;
  const user = requireRole(req, res, ['super_admin', 'panitia_seleksi']);
  if (!user) return;

  const {
    interviewDate, method, location, attendanceRequirement,
    startTime, room, equipment, instructions
  } = req.body || {};
  if (!isValidDate(interviewDate) ||
      !isText(method, 100, false) ||
      !isText(location, 300, false) ||
      !isText(attendanceRequirement, 500, false) ||
      !isText(startTime, 20, true) ||
      (startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)) ||
      !isText(room, 200, true) ||
      !isText(equipment, 2000, true) ||
      !isText(instructions, 3000, true)) {
    return sendJson(res, 400, { error: 'Informasi wawancara tidak valid.' });
  }

  try {
    const result = await getPool().query(
      `UPDATE interview_event_info
       SET interview_date = $1, method = $2, location = $3,
           attendance_requirement = $4, start_time = $5, room = $6,
           equipment = $7, instructions = $8, updated_at = now()
       WHERE id = 1
       RETURNING interview_date, method, location, attendance_requirement,
                 start_time, room, equipment, instructions, updated_at`,
      [
        interviewDate, method.trim(), location.trim(), attendanceRequirement.trim(),
        startTime.trim(), room.trim(), equipment.trim(), instructions.trim()
      ]
    );
    if (!result.rowCount) {
      return sendJson(res, 503, { error: 'Informasi wawancara belum dikonfigurasi di database.' });
    }
    await getPool().query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, details)
       VALUES ($1,'INTERVIEW_EVENT_INFO_UPDATED','interview_event',$2)`,
      [user.sub, JSON.stringify({ interviewDate, method: method.trim(), location: location.trim() })]
    );
    return sendJson(res, 200, { interviewInfo: result.rows[0] });
  } catch (error) {
    console.error('Perubahan informasi wawancara gagal:', error);
    return sendJson(res, 500, { error: 'Informasi wawancara belum dapat disimpan.' });
  }
};
