# Audit Project Existing — OPREC HIMADIGTA 2.0

Dokumen ini mencatat hasil audit teknis menyeluruh terhadap repository `E:\oprec himadigta` pada branch `feat/oprec-2.0-foundation` (berbasis commit `4991347`).

## 1. Struktur Project & Konfigurasi

| Lokasi | Peran | Catatan |
| --- | --- | --- |
| `index.html` | Single-page frontend (3.271 baris) | Memuat Tailwind CSS CDN, Google Fonts (`Inter`), UI pendaftar, cek status, arsip lokal, dan dashboard admin |
| `api/` | 6 Vercel Serverless Functions | Mematuhi batas <= 12 fungsi Vercel Hobby Plan |
| `lib/` | Modul backend bersama & handler admin | `db.js`, `security.js`, `validation.js`, `xlsx.js`, `local-archive.js`, dan `lib/admin-handlers/*` |
| `db/schema.sql` | Skema PostgreSQL aditif | 9 tabel relasional + indeks + constraint |
| `scripts/` | Utilitas CLI & check | `check-html.js`, `check-functions.js`, `create-admin.js` |
| `test/` | Unit test (`node --test`) | 5 file test (`local-archive`, `router`, `security`, `validation`, `xlsx`) |
| `vercel.json` | Konfigurasi Vercel | `outputDirectory: "."`, rewrite `/api/admin/:route` ke `/api/admin/router`, security headers |
| `package.json` | Manifest Node.js | Dependency tunggal `pg` (`^8.16.3`); script `check`, `build`, `test`, `create-admin` |
| `.env.example` | Daftar nama env vars | `POSTGRES_URL`, `SESSION_SECRET`, `RATE_LIMIT_SECRET` |

## 2. Identifikasi 8 Aspek Sistem Existing

### 2.1 Struktur Frontend (`index.html`)
- **Teknologi:** HTML5 + Tailwind CSS CDN (konfigurasi warna `brand` indigo `#4f46e5` dan `accent` teal `#0d9488`, font `Inter`) + Vanilla JavaScript inline (4 tag `<script>`).
- **Tampilan utama:**
  1. **Header sticky** dengan identitas HIMADIGTA UNAIC dan tombol navigasi mode (`Formulir Pendaftaran` & `Panel Panitia / Admin`).
  2. **Hero & Alur 5 Langkah Pendaftaran**.
  3. **Kartu Informasi Tahap Wawancara** (`#interviewEventInfo`) yang mengambil data dari `GET /api/interview-info`.
  4. **Cek Status Pendaftaran Privat** (`#statusLookupSection`) menggunakan `registrationCode` + `statusToken`.
  5. **Formulir Pendaftaran 4 Bagian** (`#viewPendaftar`) dengan progress bar, draf `localStorage` (`himadigta_oprec_draft_v1`), pertanyaan dinamis 6 bidang, dan kartu bukti pendaftaran (`#submittedSummaryCard`) dengan ekspor TXT/JSON/Print.
  6. **Dashboard Panel Panitia / Admin** (`#viewPanitia`) dengan login server-side, statistik, tabel pendaftar, pencarian/filter, detail pendaftar, penjadwalan & penilaian wawancara, pengumuman hasil akhir, riwayat aktivitas, arsip `localStorage` lama, dan ekspor JSON/CSV/XLSX.

### 2.2 Struktur Backend API
Saat ini terdapat **6 Serverless Functions** di `api/` (plus 9 handler di `lib/admin-handlers/` yang dirutekan melalui `api/admin/router.js` via `vercel.json`):

| Endpoint | File | Method | Akses |
| --- | --- | --- | --- |
| `/api/applications` | `api/applications.js` | `POST` | Publik (rate-limited) |
| `/api/interview-info` | `api/interview-info.js` | `GET` | Publik |
| `/api/status` | `api/status.js` | `POST` | Publik (kode + token, rate-limited) |
| `/api/admin/login` | `api/admin/login.js` | `GET`, `POST`, `DELETE` | Publik (`POST` rate-limited) / Session |
| `/api/admin/applicants` | `api/admin/applicants.js` | `GET` | `super_admin`, `panitia_seleksi`, `pewawancara` (`ketua` diblokir `403`) |
| `/api/admin/router` | `api/admin/router.js` | Semua | Gateway ke 9 handler di `lib/admin-handlers/` |

**Handler di `lib/admin-handlers/` (via `/api/admin/:route`):**
- `stats` (`GET`): Statistik total, per bidang (pilihan 1), per angkatan, per status.
- `selection` (`PATCH`): Ubah status seleksi & catat `selection_history`.
- `interviews` (`GET`, `PATCH`, `PUT`): Kelola jadwal wawancara, status kehadiran, dan `internal_notes`.
- `interview-info` (`PUT`): Perbarui informasi jadwal wawancara umum (`interview_event_info`).
- `scores` (`GET`, `PUT`): Penilaian wawancara skala 1–5 (6 aspek + catatan).
- `announcement` (`PATCH`): Jadwalkan hasil akhir (`Diterima`/`Ditolak` + waktu tayang).
- `export-xlsx` (`GET`): Ekspor Excel `.xlsx` murni tanpa library eksternal (maks. 5.000 baris).
- `activity` (`GET`): Log aktivitas admin (`admin_activity_log`).
- `users` (`GET`, `POST`): Daftar pengguna admin & pembuatan akun baru (`POST` khusus `super_admin`).

### 2.3 Struktur Database (`db/schema.sql`)
Menggunakan PostgreSQL (`pg` Pool di `lib/db.js` dengan `POSTGRES_URL` dan SSL `rejectUnauthorized: true`).
Tabel existing:
1. `divisions` — 6 bidang (`Sekretaris`, `Bendahara`, `SOSMAG`, `EKOBIS`, `HUMAS`, `KOMINFO`).
2. `admin_users` — akun admin (`role`: `super_admin`, `ketua`, `panitia_seleksi`, `pewawancara`).
3. `applicants` — data pendaftar, `registration_code`, `status_token_hash`, `status`, `announcement_result`, `announcement_at`.
4. `applicant_divisions` — pilihan bidang 1 & 2 (`preference_order` 1 dan 2).
5. `application_answers` — jawaban pertanyaan khusus bidang (`question_key`, `answer`).
6. `interviews` — jadwal wawancara per pendaftar, `interviewer_id`, `interview_status`, `attendance`, `internal_notes`.
7. `interview_event_info` — konfigurasi jadwal wawancara umum (`id = 1`, default `2026-12-22`, `Offline / tatap muka`, `Kampus Universitas Al-Irsyad Cilacap (UNAIC)`).
8. `selection_history` — jejak audit perubahan status seleksi.
9. `interview_scores` — skor wawancara 6 kriteria per penilai.
10. `admin_activity_log` — log aktivitas admin.
11. `api_rate_limits` — rate limiting berbasis HMAC (`RATE_LIMIT_SECRET`).

### 2.4 Sistem Autentikasi Admin
- Password di-hash dengan `crypto.scryptSync` + salt acak 16 byte (`scrypt$<salt>$<hash>`).
- Session cookie `himadigta_admin_session` ditandatangani HMAC-SHA256 (`SESSION_SECRET`, minimal 32 byte) dengan atribut `HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=28800` (8 jam).
- Seluruh endpoint admin memverifikasi role melalui `requireRole(req, res, allowedRoles)` di server.
- Bootstrap akun pertama dilakukan melalui `scripts/create-admin.js` (menggunakan `pg_advisory_xact_lock`, menolak jika `super_admin` sudah ada).

### 2.5 Alur Pendaftaran & Bidang Existing
- Validasi server-side di `lib/validation.js` memeriksa 13 kolom wajib, format email, WhatsApp, NIM, domisili, komitmen waktu, pilihan bidang 1 & 2 (tidak boleh sama), persetujuan kebenaran data & privasi, serta tepat 3 jawaban dinamis sesuai bidang pilihan 1.
- Enam bidang yang dipertahankan: **Sekretaris**, **Bendahara**, **SOSMAG**, **EKOBIS**, **HUMAS**, **KOMINFO**.
- Setelah submit (`POST /api/applications`), server mengembalikan `registrationCode` (`HMD-...`) dan `statusToken` (disimpan ter-hash SHA-256 di database).

### 2.6 Sistem Pengelolaan Seleksi & Ekspor
- Status yang didukung: `Menunggu`, `Menunggu wawancara`, `Sudah dijadwalkan`, `Sudah diwawancarai`, `Lolos Administrasi`, `Tidak Lolos Administrasi`, `Menunggu Wawancara`, `Lolos Wawancara`, `Tidak Lolos Wawancara`, `Lolos`, `Tidak lolos`, `Diterima`, `Ditolak`.
- Ekspor tersedia dalam format JSON, CSV (client-side dari data admin terautentikasi), dan `.xlsx` (server-side `lib/xlsx.js` tanpa dependency tambahan).

### 2.7 Komponen UI yang Dapat Digunakan Kembali
- Toast notification (`showToast`), card container (`rounded-2xl border border-slate-200 bg-white`), form input/select/textarea standar, tombol primer (`bg-brand-600`) & sekunder, badge status, kartu detail pendaftar, serta modul arsip `localStorage` (`lib/local-archive.js`).

## 3. Risiko & Temuan Teknis
1. **Ukuran & Pemeliharaan `index.html`:** Seluruh HTML, CSS kustom, dan 2.000+ baris JavaScript berada dalam satu file `index.html` (3.271 baris). Redesign Tahap 2 perlu dilakukan dengan modulasi terstruktur atau pemisahan bagian agar tidak memicu regresi event listener/DOM ID.
2. **Ketergantungan Environment Production:** Pada audit endpoint live sebelumnya, `GET /api/interview-info` mengembalikan `500` karena database Neon/PostgreSQL production belum dihubungkan atau `db/schema.sql` belum dijalankan di database target.
3. **Batas 12 Serverless Functions Vercel Hobby:** Saat ini berada di `6/12` fungsi; pengembangan fitur baru di Tahap 2+ harus tetap melalui `api/admin/router.js` atau menjaga total file di `api/` <= 12.
4. **Rencana Penyederhanaan ke Satu Super Admin:** Saat ini backend memiliki 4 role (`super_admin`, `ketua`, `panitia_seleksi`, `pewawancara`) dan UI memiliki panel pembuatan user (`api/admin/users`). Pada tahap operasional berikutnya, operasional utama cukup menggunakan **satu akun Super Admin** tanpa menghapus mekanisme `requireRole` maupun kompatibilitas skema database.
5. **Ketiadaan Test E2E Browser:** Unit test saat ini menguji logic terisolasi (`local-archive`, `router`, `security`, `validation`, `xlsx`), belum mencakup alur DOM/end-to-end.
