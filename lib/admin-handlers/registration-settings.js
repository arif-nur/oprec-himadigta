const { getPool, sendJson } = require('../db');
const { requireRole } = require('../security');
const {
  REGISTRATION_START_ISO,
  REGISTRATION_END_ISO,
  validateRegistrationPeriod
} = require('../validation');

module.exports = async function registrationSettings(req, res) {
  if (!['GET', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, PATCH');
    return sendJson(res, 405, { error: 'Metode tidak diizinkan.' });
  }

  const user = requireRole(req, res, ['super_admin']);
  if (!user) return;

  if (req.method === 'GET') {
    try {
      const tableCheck = await getPool().query(
        "SELECT to_regclass('public.registration_settings') IS NOT NULL AS has_settings_table"
      );
      const hasSettingsTable = Boolean(tableCheck.rows[0]?.has_settings_table);
      const [settingRes, countRes] = await Promise.all([
        hasSettingsTable
          ? getPool().query(
              `SELECT rs.is_open, rs.updated_at, u.email AS updated_by
               FROM registration_settings rs
               LEFT JOIN admin_users u ON u.id = rs.updated_by
               WHERE rs.id = 1`
            )
          : Promise.resolve({ rows: [{ is_open: true, updated_at: null, updated_by: null }] }),
        getPool().query('SELECT count(*)::int AS total FROM applicants')
      ]);

      const row = settingRes.rows[0] || { is_open: true, updated_at: null, updated_by: null };
      const periodError = validateRegistrationPeriod();
      return sendJson(res, 200, {
        settings: {
          isOpen: Boolean(row.is_open),
          withinOfficialPeriod: !periodError,
          periodMessage: periodError || '',
          officialPeriod: {
            start: REGISTRATION_START_ISO,
            end: REGISTRATION_END_ISO,
            label: '17–21 Desember 2026, hingga pukul 23.59 WIB'
          },
          totalApplicants: countRes.rows[0]?.total || 0,
          updatedAt: row.updated_at,
          updatedBy: row.updated_by || null
        }
      });
    } catch (error) {
      console.error('Pengaturan pendaftaran gagal dimuat:', error);
      return sendJson(res, 500, { error: 'Pengaturan pendaftaran belum dapat dimuat.' });
    }
  }

  const isOpen = req.body?.isOpen;
  if (typeof isOpen !== 'boolean') {
    return sendJson(res, 400, { error: 'Status pendaftaran tidak valid.' });
  }

  if (isOpen === true) {
    const periodError = validateRegistrationPeriod();
    if (periodError) {
      return sendJson(res, 400, {
        error: `Pendaftaran tidak dapat dibuka di luar periode resmi (17–21 Desember 2026 hingga pukul 23.59 WIB): ${periodError}`
      });
    }
  }

  let client;
  try {
    client = await getPool().connect();
    await client.query('BEGIN');

    const updated = await client.query(
      `INSERT INTO registration_settings (id, is_open, updated_at, updated_by)
       VALUES (1, $1, now(), $2)
       ON CONFLICT (id) DO UPDATE SET
         is_open = EXCLUDED.is_open,
         updated_at = now(),
         updated_by = EXCLUDED.updated_by
       RETURNING is_open, updated_at`,
      [isOpen, user.sub]
    );

    const countRes = await client.query('SELECT count(*)::int AS total FROM applicants');

    await client.query(
      `INSERT INTO admin_activity_log (admin_id, action, entity_type, details)
       VALUES ($1, $2, 'registration_settings', $3)`,
      [
        user.sub,
        isOpen ? 'REGISTRATION_OPENED' : 'REGISTRATION_CLOSED',
        JSON.stringify({ isOpen, totalApplicants: countRes.rows[0]?.total || 0 })
      ]
    );

    await client.query('COMMIT');
    return sendJson(res, 200, {
      message: isOpen ? 'Pendaftaran berhasil dibuka.' : 'Pendaftaran berhasil ditutup.',
      settings: {
        isOpen: Boolean(updated.rows[0].is_open),
        withinOfficialPeriod: !validateRegistrationPeriod(),
        officialPeriod: {
          start: REGISTRATION_START_ISO,
          end: REGISTRATION_END_ISO,
          label: '17–21 Desember 2026, hingga pukul 23.59 WIB'
        },
        totalApplicants: countRes.rows[0]?.total || 0,
        updatedAt: updated.rows[0].updated_at,
        updatedBy: user.email
      }
    });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Rollback pengaturan pendaftaran gagal:', rollbackError);
      }
    }
    console.error('Perubahan status pendaftaran gagal:', error);
    return sendJson(res, 500, { error: 'Status pendaftaran belum dapat diperbarui.' });
  } finally {
    if (client) client.release();
  }
};
