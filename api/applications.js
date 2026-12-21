const crypto = require('crypto');
const { getPool, sendJson, requireMethod, consumeRateLimit } = require('../lib/db');
const { validateApplication, validateRegistrationPeriod } = require('../lib/validation');

function clean(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

module.exports = async function applications(req, res) {
  if (!requireMethod(req, res, 'POST')) return;

  const periodError = validateRegistrationPeriod();
  if (periodError) return sendJson(res, 403, { error: periodError });

  const invalid = validateApplication(req.body);
  if (invalid) return sendJson(res, 400, { error: invalid });

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');
    const regTableCheck = await client.query(
      "SELECT to_regclass('public.registration_settings') IS NOT NULL AS has_settings_table"
    );
    if (regTableCheck.rows[0]?.has_settings_table) {
      const regSetting = await client.query(
        'SELECT is_open FROM registration_settings WHERE id = 1'
      );
      if (regSetting.rowCount && regSetting.rows[0].is_open === false) {
        await client.query('ROLLBACK');
        return sendJson(res, 403, { error: 'Pendaftaran OPREC HIMADIGTA saat ini sedang ditutup oleh panitia.' });
      }
    }
    if (!await consumeRateLimit(client, req, 'application', 20, 60)) {
      await client.query('ROLLBACK');
      return sendJson(res, 429, { error: 'Batas pendaftaran tercapai. Silakan coba kembali nanti.' });
    }

    const data = req.body;
    const registrationCode = `HMD-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    const statusToken = crypto.randomBytes(32).toString('base64url');
    const applicant = await client.query(
      `INSERT INTO applicants (
        registration_code, status_token_hash, nama_lengkap, nama_panggilan, nim,
        angkatan_semester, whatsapp, email, instagram, domisili, alasan_bidang,
        motivasi, peran_himadigta, kesediaan_waktu, kesibukan_lain,
        kelebihan_pengembangan, jadwal_preferensi, catatan_tambahan,
        persetujuan_privasi, privacy_consent_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,true,now()
      ) RETURNING id, created_at`,
      [
        registrationCode,
        require('../lib/security').hashStatusToken(statusToken),
        clean(data.namaLengkap, 160), clean(data.namaPanggilan, 80), clean(data.nim, 24).toUpperCase(),
        clean(data.angkatanSemester, 100), clean(data.whatsapp, 30), clean(data.email, 254).toLowerCase(),
        clean(data.instagram, 120), clean(data.domisili, 120), clean(data.alasanBidang, 5000),
        clean(data.motivasi, 5000), clean(data.peranHimadigta, 5000),
        clean(data.kesediaanWaktu, 80), clean(data.kesibukanLain, 5000),
        clean(data.kelebihanPengembangan, 5000), clean(data.jadwalWawancara, 1000),
        clean(data.catatanTambahan, 3000)
      ]
    );

    await client.query(
      `INSERT INTO applicant_divisions (applicant_id, division_id, preference_order)
       SELECT $1, id, pref FROM divisions
       CROSS JOIN (VALUES ($2::smallint), ($3::smallint)) AS choices(pref)
       WHERE name = CASE choices.pref WHEN 1 THEN $4 ELSE $5 END
         AND (choices.pref = 1 OR $5 <> '')`,
      [applicant.rows[0].id, 1, 2, data.pilihanBidang1, data.pilihanBidang2 || '']
    );

    for (const [questionKey, answer] of Object.entries(data.dynamicAnswers)) {
      if (!/^[a-z0-9_]{2,80}$/.test(questionKey)) {
        throw new Error('Kunci jawaban tidak valid.');
      }
      await client.query(
        'INSERT INTO application_answers (applicant_id, question_key, answer) VALUES ($1,$2,$3)',
        [applicant.rows[0].id, questionKey, clean(answer, 5000)]
      );
    }

    await client.query(
      `INSERT INTO selection_history (applicant_id, changed_by, old_status, new_status, note)
       VALUES ($1, NULL, NULL, 'Menunggu', 'Pendaftaran diterima')`,
      [applicant.rows[0].id]
    );
    await client.query('COMMIT');

    return sendJson(res, 201, {
      registrationCode,
      statusToken,
      submittedAt: applicant.rows[0].created_at
    });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback pendaftaran gagal:', rollbackError);
      }
    }
    if (error.code === '23505' && error.constraint === 'applicants_nim_key') {
      return sendJson(res, 409, { error: 'NIM ini sudah terdaftar.' });
    }
    if (error.code === '23505' && error.constraint === 'applicants_registration_code_key') {
      return sendJson(res, 503, { error: 'Terjadi konflik kode registrasi. Silakan kirim ulang.' });
    }
    console.error('Pendaftaran gagal disimpan:', error);
    return sendJson(res, 500, { error: 'Pendaftaran belum dapat disimpan. Silakan coba kembali.' });
  } finally {
    if (client) client.release();
  }
};
