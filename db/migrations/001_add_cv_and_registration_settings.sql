-- Migrasi aditif 001: Menambahkan tabel applicant_cvs dan registration_settings.
-- Aman dijalankan ulang (idempoten) pada database Neon/PostgreSQL yang sudah berisi data pendaftar.
-- Tidak mengandung DROP, TRUNCATE, DELETE, maupun perubahan pada tabel lama.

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
