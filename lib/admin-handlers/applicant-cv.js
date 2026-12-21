const { getPool, sendJson } = require('../db');
const { requireRole } = require('../security');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function validateCvPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Data CV tidak valid.';
  }
  const requiredShort = [
    ['namaLengkap', 'Nama lengkap', 160],
    ['namaPanggilan', 'Nama panggilan', 80],
    ['nim', 'NIM', 24],
    ['angkatanSemester', 'Angkatan/semester', 100],
    ['email', 'Email', 254],
    ['whatsapp', 'Nomor WhatsApp', 30],
    ['domisili', 'Domisili', 120]
  ];
  for (const [key, label, maxLen] of requiredShort) {
    if (typeof body[key] !== 'string' || !body[key].trim()) {
      return `${label} pada CV wajib diisi.`;
    }
    if (body[key].length > maxLen) {
      return `${label} melebihi batas ${maxLen} karakter.`;
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    return 'Format email pada CV tidak valid.';
  }
  const optionalLong = [
    ['instagram', 120],
    ['pendidikan', 2000],
    ['pengalamanOrganisasi', 4000],
    ['pengalamanKerjaKepanitiaan', 4000],
    ['keterampilan', 3000],
    ['deskripsiDiri', 4000],
    ['informasiLain', 4000]
  ];
  for (const [key, maxLen] of optionalLong) {
    if (body[key] !== undefined && (typeof body[key] !== 'string' || body[key].length > maxLen)) {
      return `Kolom ${key} melebihi batas panjang yang diizinkan.`;
    }
  }
  return null;
}

module.exports = async function applicantCv(req, res) {
  if (!['PUT', 'DELETE', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'PUT, DELETE, POST');
    return sendJson(res, 405, { error: 'Metode tidak diizinkan.' });
  }

  const user = requireRole(req, res, ['super_admin', 'panitia_seleksi']);
  if (!user) return;

  const applicantId = typeof req.body?.applicantId === 'string' ? req.body.applicantId.trim() : '';
  if (!UUID_RE.test(applicantId)) {
    return sendJson(res, 400, { error: 'ID pendaftar tidak valid.' });
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');

    const existingApplicant = await client.query(
      'SELECT id, registration_code, nama_lengkap FROM applicants WHERE id = $1 FOR UPDATE',
      [applicantId]
    );
    if (!existingApplicant.rowCount) {
      await client.query('ROLLBACK');
      return sendJson(res, 404, { error: 'Data pendaftar tidak ditemukan.' });
    }
    const target = existingApplicant.rows[0];

    if (req.method === 'PUT') {
      const invalid = validateCvPayload(req.body);
      if (invalid) {
        await client.query('ROLLBACK');
        return sendJson(res, 400, { error: invalid });
      }

      const b = req.body;
      const saved = await client.query(
        `INSERT INTO applicant_cvs (
          applicant_id, nama_lengkap, nama_panggilan, nim, angkatan_semester,
          email, whatsapp, instagram, domisili, pendidikan,
          pengalaman_organisasi, pengalaman_kerja_kepanitiaan, keterampilan,
          deskripsi_diri, informasi_lain, is_deleted, deleted_at, deleted_by,
          updated_at, updated_by
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
          $11, $12, $13, $14, $15, false, NULL, NULL, now(), $16
        )
        ON CONFLICT (applicant_id) DO UPDATE SET
          nama_lengkap = EXCLUDED.nama_lengkap,
          nama_panggilan = EXCLUDED.nama_panggilan,
          nim = EXCLUDED.nim,
          angkatan_semester = EXCLUDED.angkatan_semester,
          email = EXCLUDED.email,
          whatsapp = EXCLUDED.whatsapp,
          instagram = EXCLUDED.instagram,
          domisili = EXCLUDED.domisili,
          pendidikan = EXCLUDED.pendidikan,
          pengalaman_organisasi = EXCLUDED.pengalaman_organisasi,
          pengalaman_kerja_kepanitiaan = EXCLUDED.pengalaman_kerja_kepanitiaan,
          keterampilan = EXCLUDED.keterampilan,
          deskripsi_diri = EXCLUDED.deskripsi_diri,
          informasi_lain = EXCLUDED.informasi_lain,
          is_deleted = false,
          deleted_at = NULL,
          deleted_by = NULL,
          updated_at = now(),
          updated_by = EXCLUDED.updated_by
        RETURNING applicant_id, nama_lengkap AS "namaLengkap", nama_panggilan AS "namaPanggilan",
                  nim, angkatan_semester AS "angkatanSemester", email, whatsapp, instagram, domisili,
                  pendidikan, pengalaman_organisasi AS "pengalamanOrganisasi",
                  pengalaman_kerja_kepanitiaan AS "pengalamanKerjaKepanitiaan",
                  keterampilan, deskripsi_diri AS "deskripsiDiri",
                  informasi_lain AS "informasiLain", is_deleted AS "isDeleted",
                  deleted_at AS "deletedAt", updated_at AS "updatedAt"`,
        [
          applicantId,
          cleanText(b.namaLengkap, 160),
          cleanText(b.namaPanggilan, 80),
          cleanText(b.nim, 24).toUpperCase(),
          cleanText(b.angkatanSemester, 100),
          cleanText(b.email, 254).toLowerCase(),
          cleanText(b.whatsapp, 30),
          cleanText(b.instagram, 120),
          cleanText(b.domisili, 120),
          cleanText(b.pendidikan, 2000),
          cleanText(b.pengalamanOrganisasi, 4000),
          cleanText(b.pengalamanKerjaKepanitiaan, 4000),
          cleanText(b.keterampilan, 3000),
          cleanText(b.deskripsiDiri, 4000),
          cleanText(b.informasiLain, 4000),
          user.sub
        ]
      );

      await client.query(
        `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id, details)
         VALUES ($1, 'APPLICANT_CV_UPDATED', 'applicant_cv', $2, $3)`,
        [user.sub, applicantId, JSON.stringify({
          registrationCode: target.registration_code,
          applicantName: target.nama_lengkap
        })]
      );
      await client.query('COMMIT');
      return sendJson(res, 200, { message: 'Perubahan CV peserta berhasil disimpan.', cv: saved.rows[0] });
    }

    if (req.method === 'DELETE') {
      if (req.body?.confirm !== true) {
        await client.query('ROLLBACK');
        return sendJson(res, 400, { error: 'Konfirmasi penghapusan CV diperlukan.' });
      }

      const deleted = await client.query(
        `INSERT INTO applicant_cvs (
          applicant_id, is_deleted, deleted_at, deleted_by, updated_at, updated_by
        ) VALUES ($1, true, now(), $2, now(), $2)
        ON CONFLICT (applicant_id) DO UPDATE SET
          is_deleted = true,
          deleted_at = now(),
          deleted_by = EXCLUDED.deleted_by,
          updated_at = now(),
          updated_by = EXCLUDED.updated_by
        RETURNING applicant_id, is_deleted AS "isDeleted", deleted_at AS "deletedAt", updated_at AS "updatedAt"`,
        [applicantId, user.sub]
      );

      await client.query(
        `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id, details)
         VALUES ($1, 'APPLICANT_CV_DELETED', 'applicant_cv', $2, $3)`,
        [user.sub, applicantId, JSON.stringify({
          registrationCode: target.registration_code,
          applicantName: target.nama_lengkap
        })]
      );
      await client.query('COMMIT');
      return sendJson(res, 200, {
        message: 'Dokumen CV peserta telah dihapus tanpa menghapus data pendaftaran.',
        cv: deleted.rows[0]
      });
    }

    // POST: Generate ulang CV dari data pendaftaran asli
    const resetOverrides = req.body?.resetOverrides === true;
    if (resetOverrides) {
      await client.query('DELETE FROM applicant_cvs WHERE applicant_id = $1', [applicantId]);
    } else {
      await client.query(
        `INSERT INTO applicant_cvs (applicant_id, is_deleted, deleted_at, deleted_by, updated_at, updated_by)
         VALUES ($1, false, NULL, NULL, now(), $2)
         ON CONFLICT (applicant_id) DO UPDATE SET
           is_deleted = false,
           deleted_at = NULL,
           deleted_by = NULL,
           updated_at = now(),
           updated_by = EXCLUDED.updated_by`,
        [applicantId, user.sub]
      );
    }

    await client.query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, entity_id, details)
       VALUES ($1, 'APPLICANT_CV_REGENERATED', 'applicant_cv', $2, $3)`,
      [user.sub, applicantId, JSON.stringify({
        registrationCode: target.registration_code,
        applicantName: target.nama_lengkap,
        resetOverrides
      })]
    );
    await client.query('COMMIT');
    return sendJson(res, 200, { message: 'CV peserta berhasil dibuat ulang dari data pendaftaran.' });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback pengelolaan CV gagal:', rollbackError);
      }
    }
    console.error('Pengelolaan CV peserta gagal:', error);
    return sendJson(res, 500, { error: 'Perubahan CV peserta belum dapat diproses.' });
  } finally {
    if (client) client.release();
  }
};
