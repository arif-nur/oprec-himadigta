# Implementation Plan — OPREC HIMADIGTA 2.0

Rencana pengembangan bertahap di atas fondasi backend PostgreSQL dan 6 Serverless Functions yang sudah berjalan pada branch `feat/oprec-2.0-foundation`.

## Prinsip Pelaksanaan
1. Tidak membangun ulang backend atau mengubah skema tabel produksi secara destruktif.
2. Seluruh endpoint publik dan admin tetap kompatibel dengan `vercel.json` dan batas <= 12 Serverless Functions Vercel Hobby Plan.
3. Tidak menghapus pertanyaan formulir existing atau 6 bidang (`Sekretaris`, `Bendahara`, `SOSMAG`, `EKOBIS`, `HUMAS`, `KOMINFO`).
4. Tidak membocorkan secret, password, maupun connection string.

## Urutan Tahap Pengembangan

### Tahap 1 — Project Preparation & Design Foundation (Saat Ini)
- [x] Audit repository existing (`index.html`, `api/`, `lib/`, `db/schema.sql`, `test/`, `vercel.json`, `DEPLOYMENT.md`, `.env.example`).
- [x] Proteksi Git: membuat branch `feat/oprec-2.0-foundation` tanpa menyentuh `main` maupun database produksi.
- [x] Menyusun dokumentasi: `docs/PROJECT_AUDIT.md`, `docs/DESIGN_SYSTEM.md`, `docs/IMPLEMENTATION_PLAN.md`.
- [x] Memastikan `npm test` dan `npm run check` lulus 100%.

### Tahap 2 — Redesign UI/UX Publik & Pengalaman Pendaftar
- Memperbarui tata letak halaman publik di `index.html` mengikuti token pada `docs/DESIGN_SYSTEM.md` (Hero, Alur 5 Langkah, Informasi Wawancara 22 Desember 2026 Offline di Kampus UNAIC, Cek Status Privat, dan Formulir Pendaftaran 4 Bagian).
- Mempertahankan seluruh ID DOM dan payload API `POST /api/applications` serta `POST /api/status` agar tidak mematahkan validasi `lib/validation.js`.
- Meningkatkan keterbacaan bukti pendaftaran (`#submittedSummaryCard`) dan responsivitas mobile.

### Tahap 3 — Penyempurnaan Dashboard Super Admin & Pembatasan Akun Operasional
- **Rencana Pembatasan Akun (Single Super Admin):**
  - Secara operasional, hanya **1 akun `super_admin`** yang aktif digunakan untuk mengelola seluruh pendaftar, status seleksi, jadwal & catatan hasil wawancara, serta ekspor data.
  - Tetap mempertahankan mekanisme `requireRole` di `lib/security.js`, hash `scrypt`, cookie `HttpOnly; Secure; SameSite=Strict`, dan rate limiting di database.
  - Menyederhanakan UI admin agar fokus pada alur kerja `super_admin` (statistik, pencarian & filter, detail pendaftar, status seleksi, jadwal & catatan wawancara, serta ekspor CSV/XLSX), sambil menjaga endpoint `api/admin/users` tetap aman hanya untuk `super_admin` (atau dinonaktifkan di UI bila tidak diperlukan).
- Memperbaiki konsistensi badge status menggunakan token dari `docs/DESIGN_SYSTEM.md`.

### Tahap 4 — Koneksi Production, Verifikasi & Pengujian Menyeluruh
- Memastikan database Neon/PostgreSQL terhubung di Vercel (`POSTGRES_URL`, `SESSION_SECRET`, `RATE_LIMIT_SECRET`), `db/schema.sql` dijalankan sekali setelah backup, dan Super Admin pertama di-bootstrap via `npm run create-admin`.
- Menjalankan uji integrasi end-to-end di production (pendaftaran lintas perangkat, login Super Admin, detail & ubah status, jadwal wawancara 22 Desember 2026, proteksi non-admin `401`, ekspor data, serta persistensi setelah logout/login).
