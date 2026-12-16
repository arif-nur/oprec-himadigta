const { getPool, sendJson, requireMethod } = require('../lib/db');

module.exports = async function interviewInfo(req, res) {
  if (!requireMethod(req, res, 'GET')) return;

  try {
    const result = await getPool().query(
      `SELECT interview_date, method, location, attendance_requirement,
              start_time, room, equipment, instructions, updated_at
       FROM interview_event_info WHERE id = 1`
    );
    if (!result.rowCount) {
      return sendJson(res, 503, { error: 'Informasi wawancara belum dikonfigurasi.' });
    }
    return sendJson(res, 200, { interviewInfo: result.rows[0] });
  } catch (error) {
    console.error('Informasi wawancara gagal dimuat:', error);
    if (error.message && error.message.includes('POSTGRES_URL')) {
      return sendJson(res, 503, { error: 'Koneksi database server belum dikonfigurasi.' });
    }
    if (error.code === '42P01') {
      return sendJson(res, 503, { error: 'Tabel informasi wawancara belum tersedia di database.' });
    }
    return sendJson(res, 500, { error: 'Informasi wawancara belum dapat dimuat.' });
  }
};
