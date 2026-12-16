const { getPool, sendJson, requireMethod, consumeRateLimit } = require('../lib/db');
const { hashStatusToken } = require('../lib/security');

module.exports = async function status(req, res) {
  if (!requireMethod(req, res, 'POST')) return;
  const code = typeof req.body?.registrationCode === 'string' ? req.body.registrationCode.trim() : '';
  const token = typeof req.body?.statusToken === 'string' ? req.body.statusToken : '';
  if (!/^HMD-[A-F0-9]{16}$/.test(code) || token.length < 32 || token.length > 128) {
    return sendJson(res, 400, { error: 'Nomor registrasi atau kode verifikasi tidak valid.' });
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    if (!await consumeRateLimit(client, req, 'status', 10, 15)) {
      await client.query('ROLLBACK');
      return sendJson(res, 429, { error: 'Terlalu banyak percobaan. Silakan coba kembali nanti.' });
    }
    const result = await client.query(
      `SELECT a.registration_code, a.status, a.announcement_result,
              a.announcement_at, i.starts_at, i.ends_at, i.location, i.room,
              i.interview_status
       FROM applicants a
       LEFT JOIN interviews i ON i.applicant_id = a.id
       WHERE a.registration_code = $1 AND a.status_token_hash = $2`,
      [code, hashStatusToken(token)]
    );
    await client.query('COMMIT');
    if (!result.rowCount) return sendJson(res, 404, { error: 'Data pendaftaran atau verifikasi tidak ditemukan.' });

    const record = result.rows[0];
    return sendJson(res, 200, {
      registrationCode: record.registration_code,
      status: record.status,
      announcementResult: record.announcement_at && new Date(record.announcement_at).getTime() <= Date.now()
        ? record.announcement_result : null,
      announcementAt: record.announcement_at,
      interview: record.starts_at && record.interview_status !== 'Belum dijadwalkan' ? {
        startsAt: record.starts_at,
        endsAt: record.ends_at,
        location: record.location,
        room: record.room,
        status: record.interview_status
      } : null
    });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback pemeriksaan status gagal:', rollbackError);
      }
    }
    console.error('Pemeriksaan status gagal:', error);
    return sendJson(res, 500, { error: 'Status belum dapat diperiksa. Silakan coba kembali.' });
  } finally {
    if (client) client.release();
  }
};
