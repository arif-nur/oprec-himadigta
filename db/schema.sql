CREATE TABLE IF NOT EXISTS divisions (
  id smallserial PRIMARY KEY,
  name text NOT NULL UNIQUE
);

INSERT INTO divisions (name) VALUES
  ('Sekretaris'), ('Bendahara'), ('SOSMAG'), ('EKOBIS'), ('HUMAS'), ('KOMINFO')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('super_admin','ketua','panitia_seleksi','pewawancara')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS applicants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_code text NOT NULL UNIQUE,
  status_token_hash text NOT NULL,
  nama_lengkap text NOT NULL,
  nama_panggilan text NOT NULL,
  nim text NOT NULL UNIQUE,
  angkatan_semester text NOT NULL,
  whatsapp text NOT NULL,
  email text NOT NULL,
  instagram text,
  domisili text NOT NULL,
  alasan_bidang text NOT NULL,
  motivasi text NOT NULL,
  peran_himadigta text NOT NULL,
  kesediaan_waktu text NOT NULL,
  kesibukan_lain text NOT NULL,
  kelebihan_pengembangan text NOT NULL,
  jadwal_preferensi text NOT NULL,
  catatan_tambahan text,
  persetujuan_privasi boolean NOT NULL,
  privacy_consent_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'Menunggu' CHECK (status IN (
    'Menunggu','Lolos Administrasi','Tidak Lolos Administrasi',
    'Menunggu Wawancara','Menunggu wawancara','Sudah dijadwalkan',
    'Sudah diwawancarai','Lolos Wawancara','Tidak Lolos Wawancara',
    'Lolos','Tidak lolos','Diterima','Ditolak'
  )),
  announcement_result text CHECK (announcement_result IS NULL OR announcement_result IN ('Diterima','Ditolak')),
  announcement_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS applicant_divisions (
  applicant_id uuid NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  division_id smallint NOT NULL REFERENCES divisions(id),
  preference_order smallint NOT NULL CHECK (preference_order IN (1,2)),
  PRIMARY KEY (applicant_id, preference_order),
  UNIQUE (applicant_id, division_id)
);

CREATE TABLE IF NOT EXISTS application_answers (
  applicant_id uuid NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  question_key text NOT NULL,
  answer text NOT NULL,
  PRIMARY KEY (applicant_id, question_key)
);

CREATE TABLE IF NOT EXISTS interviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id uuid NOT NULL UNIQUE REFERENCES applicants(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  location text NOT NULL,
  interviewer_id uuid NOT NULL REFERENCES admin_users(id),
  attendance text NOT NULL DEFAULT 'Menunggu' CHECK (attendance IN ('Menunggu','Hadir','Tidak Hadir')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (interviewer_id, starts_at)
);

ALTER TABLE interviews ADD COLUMN IF NOT EXISTS room text NOT NULL DEFAULT '';
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS internal_notes text NOT NULL DEFAULT '';
ALTER TABLE interviews ADD COLUMN IF NOT EXISTS interview_status text;
UPDATE interviews SET interview_status = CASE attendance
  WHEN 'Hadir' THEN 'Hadir'
  WHEN 'Tidak Hadir' THEN 'Tidak hadir'
  ELSE 'Sudah dijadwalkan'
END
WHERE interview_status IS NULL;
ALTER TABLE interviews ALTER COLUMN interview_status SET DEFAULT 'Sudah dijadwalkan';
ALTER TABLE interviews ALTER COLUMN interview_status SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'interviews_interview_status_check'
      AND conrelid = 'interviews'::regclass
  ) THEN
    ALTER TABLE interviews ADD CONSTRAINT interviews_interview_status_check
      CHECK (interview_status IN (
        'Belum dijadwalkan', 'Sudah dijadwalkan', 'Dikonfirmasi',
        'Hadir', 'Tidak hadir', 'Selesai diwawancarai'
      ));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS interview_event_info (
  id smallint PRIMARY KEY CHECK (id = 1),
  interview_date date NOT NULL,
  method text NOT NULL,
  location text NOT NULL,
  attendance_requirement text NOT NULL,
  start_time text NOT NULL DEFAULT '',
  room text NOT NULL DEFAULT '',
  equipment text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO interview_event_info (
  id, interview_date, method, location, attendance_requirement
) VALUES (
  1, DATE '2026-12-22', 'Offline / tatap muka',
  'Kampus Universitas Al-Irsyad Cilacap (UNAIC)',
  'Peserta wajib hadir secara langsung di kampus.'
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS selection_history (
  id bigserial PRIMARY KEY,
  applicant_id uuid NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  changed_by uuid REFERENCES admin_users(id),
  old_status text,
  new_status text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS interview_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id uuid NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  assessor_id uuid NOT NULL REFERENCES admin_users(id),
  motivasi smallint NOT NULL CHECK (motivasi BETWEEN 1 AND 5),
  komitmen smallint NOT NULL CHECK (komitmen BETWEEN 1 AND 5),
  komunikasi smallint NOT NULL CHECK (komunikasi BETWEEN 1 AND 5),
  tanggung_jawab smallint NOT NULL CHECK (tanggung_jawab BETWEEN 1 AND 5),
  kemampuan_berpikir smallint NOT NULL CHECK (kemampuan_berpikir BETWEEN 1 AND 5),
  kesesuaian_bidang smallint NOT NULL CHECK (kesesuaian_bidang BETWEEN 1 AND 5),
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (applicant_id, assessor_id)
);

CREATE TABLE IF NOT EXISTS admin_activity_log (
  id bigserial PRIMARY KEY,
  admin_id uuid REFERENCES admin_users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_rate_limits (
  key_hash text NOT NULL,
  scope text NOT NULL,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (key_hash, scope)
);

CREATE INDEX IF NOT EXISTS applicants_created_at_idx ON applicants (created_at DESC);
CREATE INDEX IF NOT EXISTS applicants_status_idx ON applicants (status);
CREATE INDEX IF NOT EXISTS applicant_divisions_division_idx ON applicant_divisions (division_id);
CREATE INDEX IF NOT EXISTS selection_history_applicant_idx ON selection_history (applicant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_activity_created_idx ON admin_activity_log (created_at DESC);
CREATE INDEX IF NOT EXISTS api_rate_limits_window_idx ON api_rate_limits (window_started_at);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'applicants_status_check'
      AND conrelid = 'applicants'::regclass
  ) THEN
    ALTER TABLE applicants DROP CONSTRAINT applicants_status_check;
  END IF;
  ALTER TABLE applicants ADD CONSTRAINT applicants_status_check
    CHECK (status IN (
      'Menunggu','Lolos Administrasi','Tidak Lolos Administrasi',
      'Menunggu Wawancara','Menunggu wawancara','Sudah dijadwalkan',
      'Sudah diwawancarai','Lolos Wawancara','Tidak Lolos Wawancara',
      'Lolos','Tidak lolos','Diterima','Ditolak'
    ));
END $$;

CREATE TABLE IF NOT EXISTS applicant_cvs (
  applicant_id uuid PRIMARY KEY REFERENCES applicants(id) ON DELETE CASCADE,
  nama_lengkap text,
  nama_panggilan text,
  nim text,
  angkatan_semester text,
  email text,
  whatsapp text,
  instagram text,
  domisili text,
  pendidikan text NOT NULL DEFAULT '',
  pengalaman_organisasi text NOT NULL DEFAULT '',
  pengalaman_kerja_kepanitiaan text NOT NULL DEFAULT '',
  keterampilan text NOT NULL DEFAULT '',
  deskripsi_diri text NOT NULL DEFAULT '',
  informasi_lain text NOT NULL DEFAULT '',
  is_deleted boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  deleted_by uuid REFERENCES admin_users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES admin_users(id)
);

CREATE INDEX IF NOT EXISTS applicant_cvs_is_deleted_idx ON applicant_cvs (is_deleted);

CREATE TABLE IF NOT EXISTS registration_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  is_open boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES admin_users(id)
);

INSERT INTO registration_settings (id, is_open)
VALUES (1, true)
ON CONFLICT (id) DO NOTHING;
