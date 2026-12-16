const { getPool, sendJson, requireMethod } = require('../../lib/db');
const { requireRole } = require('../../lib/security');

const INTERVIEW_STATUSES = [
  'Belum dijadwalkan', 'Sudah dijadwalkan', 'Dikonfirmasi',
  'Hadir', 'Tidak hadir', 'Selesai diwawancarai'
];

module.exports = async function interviews(req, res) {
  const user = requireRole(req, res, ['super_admin', 'panitia_seleksi', 'pewawancara']);
  if (!user) return;

  if (req.method === 'GET') {
    try {
      const interviewerOnly = user.role === 'pewawancara';
      const result = await getPool().query(
        `SELECT i.id, i.applicant_id, a.registration_code, a.nama_lengkap,
                i.starts_at, i.ends_at, i.location, i.room, i.attendance,
                i.interview_status AS status, i.internal_notes, u.email AS interviewer
         FROM interviews i
         JOIN applicants a ON a.id = i.applicant_id
         JOIN admin_users u ON u.id = i.interviewer_id
         WHERE ($1::boolean = false OR i.interviewer_id = $2)
           AND ($1::boolean = false OR i.interview_status <> 'Belum dijadwalkan')
         ORDER BY i.starts_at`,
        [interviewerOnly, user.sub]
      );
      return sendJson(res, 200, { interviews: result.rows });
    } catch (error) {
      console.error('Jadwal wawancara gagal dimuat:', error);
      return sendJson(res, 500, { error: 'Jadwal wawancara belum dapat dimuat.' });
    }
  }

  if (req.method === 'PATCH') {
    const body = req.body || {};
    if (typeof body.interviewId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.interviewId) ||
        (!INTERVIEW_STATUSES.includes(body.status) &&
          !['Menunggu', 'Hadir', 'Tidak Hadir'].includes(body.attendance)) ||
        (body.internalNotes !== undefined &&
          (typeof body.internalNotes !== 'string' || body.internalNotes.length > 3000))) {
      return sendJson(res, 400, { error: 'Perubahan status wawancara tidak valid.' });
    }
    const status = INTERVIEW_STATUSES.includes(body.status)
      ? body.status
      : ({ Menunggu: 'Dikonfirmasi', Hadir: 'Hadir', 'Tidak Hadir': 'Tidak hadir' })[body.attendance];
    if (user.role === 'pewawancara' &&
        !['Dikonfirmasi', 'Hadir', 'Tidak hadir', 'Selesai diwawancarai'].includes(status)) {
      return sendJson(res, 403, { error: 'Pewawancara hanya dapat memperbarui konfirmasi dan hasil kehadiran peserta yang ditugaskan.' });
    }
    if (body.internalNotes !== undefined && !['super_admin', 'panitia_seleksi', 'pewawancara'].includes(user.role)) {
      return sendJson(res, 403, { error: 'Anda tidak dapat mengubah catatan internal wawancara.' });
    }
    let client;
    try {
      client = await getPool().connect();
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE interviews
         SET interview_status = $1,
             attendance = CASE $1
               WHEN 'Hadir' THEN 'Hadir'
               WHEN 'Tidak hadir' THEN 'Tidak Hadir'
               WHEN 'Selesai diwawancarai' THEN 'Hadir'
               ELSE 'Menunggu'
             END,
             internal_notes = CASE WHEN $2::boolean THEN $3 ELSE internal_notes END
         WHERE id = $4 AND ($5::boolean = false OR interviewer_id = $6)
         RETURNING applicant_id`,
        [status, body.internalNotes !== undefined, body.internalNotes || '',
          body.interviewId, user.role === 'pewawancara', user.sub]
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        return sendJson(res, 404, { error: 'Jadwal tidak ditemukan atau tidak ditugaskan kepada Anda.' });
      }
      await client.query(
        `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id, details)
         VALUES ($1,'INTERVIEW_STATUS_UPDATED','applicant',$2,$3)`,
        [user.sub, result.rows[0].applicant_id,
          JSON.stringify({ status, internalNotesUpdated: body.internalNotes !== undefined })]
      );
      await client.query('COMMIT');
      return sendJson(res, 200, { message: 'Kehadiran diperbarui.' });
    } catch (error) {
      if (client) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('Rollback kehadiran wawancara gagal:', rollbackError);
        }
      }
      console.error('Kehadiran wawancara gagal diperbarui:', error);
      return sendJson(res, 500, { error: 'Kehadiran belum dapat diperbarui.' });
    } finally {
      if (client) client.release();
    }
  }

  if (!requireMethod(req, res, 'PUT')) return;
  if (!['super_admin', 'panitia_seleksi'].includes(user.role)) {
    return sendJson(res, 403, { error: 'Role ini tidak dapat mengatur jadwal.' });
  }
  const {
    applicantId, startsAt, endsAt, location,
    room = '', internalNotes = '', interviewerId: rawInterviewerId
  } = req.body || {};
  const interviewerId = typeof rawInterviewerId === 'string' && rawInterviewerId.trim()
    ? rawInterviewerId.trim()
    : user.sub;
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (typeof applicantId !== 'string' || !/^[0-9a-f-]{36}$/i.test(applicantId) ||
      !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
      start.getTime() <= Date.now() || end.getTime() <= start.getTime() ||
      typeof location !== 'string' || !location.trim() || location.length > 500 ||
      typeof room !== 'string' || room.length > 200 ||
      typeof internalNotes !== 'string' || internalNotes.length > 3000 ||
      typeof interviewerId !== 'string' || !/^[0-9a-f-]{36}$/i.test(interviewerId)) {
    return sendJson(res, 400, { error: 'Data jadwal wawancara tidak valid.' });
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const eligible = await client.query(
      `SELECT 1 FROM admin_users
       WHERE id = $1 AND active = true AND role IN ('super_admin', 'panitia_seleksi', 'pewawancara')`,
      [interviewerId]
    );
    if (!eligible.rowCount) {
      await client.query('ROLLBACK');
      return sendJson(res, 400, { error: 'Akun yang dipilih bukan pewawancara aktif.' });
    }
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [interviewerId]);
    const conflict = await client.query(
      `SELECT 1 FROM interviews
       WHERE interviewer_id = $1 AND applicant_id <> $2
         AND interview_status <> 'Belum dijadwalkan'
         AND starts_at < $4 AND ends_at > $3
       FOR UPDATE`,
      [interviewerId, applicantId, start.toISOString(), end.toISOString()]
    );
    if (conflict.rowCount) {
      await client.query('ROLLBACK');
      return sendJson(res, 409, { error: 'Waktu wawancara bertabrakan dengan jadwal pewawancara.' });
    }
    await client.query(
      `INSERT INTO interviews (
         applicant_id, starts_at, ends_at, location, room, internal_notes,
         interviewer_id, interview_status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'Sudah dijadwalkan')
       ON CONFLICT (applicant_id) DO UPDATE SET
         starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at, location = EXCLUDED.location,
         room = EXCLUDED.room, internal_notes = EXCLUDED.internal_notes,
         interviewer_id = EXCLUDED.interviewer_id, interview_status = 'Sudah dijadwalkan',
         attendance = 'Menunggu'`,
      [applicantId, start.toISOString(), end.toISOString(), location.trim(), room.trim(),
        internalNotes.trim(), interviewerId]
    );
    await client.query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id)
       VALUES ($1,'INTERVIEW_SCHEDULED','applicant',$2)`,
      [user.sub, applicantId]
    );
    await client.query('COMMIT');
    return sendJson(res, 200, { message: 'Jadwal wawancara disimpan.' });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback jadwal wawancara gagal:', rollbackError);
      }
    }
    if (error.code === '23505') return sendJson(res, 409, { error: 'Jadwal bentrok.' });
    console.error('Penyimpanan jadwal wawancara gagal:', error);
    return sendJson(res, 500, { error: 'Jadwal wawancara belum dapat disimpan.' });
  } finally {
    if (client) client.release();
  }
};
