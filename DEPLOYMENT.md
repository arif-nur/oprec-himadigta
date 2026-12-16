# Panduan konfigurasi dan deployment Vercel

Website memakai Vercel Functions dan PostgreSQL privat. **Jangan buka pendaftaran produksi** sebelum database, environment, autentikasi, backup, dan deployment melewati uji di bagian akhir dokumen ini.

## 1. Siapkan PostgreSQL Neon melalui Vercel

Vercel Postgres lama tidak tersedia untuk proyek baru. Untuk instalasi baru, gunakan integrasi PostgreSQL/Neon yang tersedia di Vercel Marketplace:

1. Pastikan Anda memiliki akses Owner atau Developer ke proyek Vercel dan organisasi Neon yang disetujui.
2. Dari proyek Vercel yang sudah ada, tambahkan integrasi Neon/PostgreSQL Marketplace dan pilih atau buat database. Jangan membuat proyek aplikasi baru.
3. Tempatkan database sedekat mungkin dengan region Vercel Functions.
4. Aktifkan backup/PITR dari provider jika paket yang digunakan mendukungnya.
5. Setelah menghubungkan integrasi, pastikan connection string database tersedia sebagai environment variable server-side bernama `POSTGRES_URL`. Jika integrasi memasang nama variabel lain, salin/mapping connection string privat ke `POSTGRES_URL` lewat pengaturan environment Vercel.
6. Pilih connection string yang sesuai untuk serverless/pooling. Jangan menaruh URL tersebut di HTML, JavaScript browser, repository, tiket, atau chat.

Sebelum menjalankan schema pada database yang sudah berisi data, periksa tabel dan ambil backup. Skema proyek bersifat aditif dan menggunakan `CREATE TABLE IF NOT EXISTS`, tetapi itu **tidak** mengubah tabel lama yang strukturnya berbeda. Jangan menganggap database lama kompatibel hanya karena skrip selesai.

Jalankan [`db/schema.sql`](./db/schema.sql) sekali pada database yang dipilih, misalnya melalui Neon SQL Editor. Pastikan seluruh perintah selesai, lalu verifikasi tabel, indeks, constraint unik NIM, keenam bidang, dan relasi melalui SQL Editor. Jangan jalankan pada database produksi yang berisi data sebelum inspeksi dan backup.

## 2. Environment variables

Konfigurasikan melalui **Vercel Project → Settings → Environment Variables**. Buat nilai untuk Preview dan Production secara terpisah, lalu lakukan redeploy. Jangan mengisi secret di variabel `NEXT_PUBLIC_*`.

| Variable | Wajib | Fungsi |
| --- | --- | --- |
| `POSTGRES_URL` | Ya | Connection string privat PostgreSQL/Neon untuk server-side API |
| `SESSION_SECRET` | Ya | HMAC key sesi admin; minimal 32 byte acak |
| `RATE_LIMIT_SECRET` | Ya | HMAC key terpisah untuk identifier rate limit; minimal 32 byte acak |
| `POSTGRES_SSL` | Tidak | Hanya untuk pengembangan lokal tepercaya; `disable` mematikan TLS, jangan set di Vercel |

`SESSION_SECRET` dan `RATE_LIMIT_SECRET` harus berbeda, acak secara kriptografis, disimpan pada password manager, dan tidak pernah ditulis di source control. `.env.example` hanya berisi nama variabel. Untuk lokal, gunakan `.env.local` yang diabaikan Git dan jangan pernah mengunggah isinya.

Environment Vercel hanya dibaca server-side. Fungsi API akan mengembalikan error konfigurasi jika variabel wajib belum tersedia; aplikasi tidak menggunakan database dummy atau fallback `localStorage` untuk pendaftaran baru.

## 3. Bootstrap Super Admin pertama

Jalankan setelah schema tersedia dan environment `POSTGRES_URL` menunjuk ke database yang benar. Skrip ini:

- hanya membuat role `super_admin`;
- memakai hash password scrypt;
- menolak berjalan jika Super Admin sudah ada;
- tidak menimpa akun dengan email yang sama;
- memakai advisory lock database untuk mencegah dua bootstrap berjalan bersamaan.

Jalankan dari terminal lokal tepercaya dengan Node.js dan dependency proyek sudah terpasang. Isi prompt password secara tersembunyi; jangan menaruh password langsung dalam command, file, atau riwayat shell.

```powershell
$secureDatabaseUrl = Read-Host "Connection string database" -AsSecureString
$databasePointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureDatabaseUrl)
$env:ADMIN_INITIAL_EMAIL = Read-Host "Email Super Admin pertama"
$securePassword = Read-Host "Password unik minimal 16 karakter" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $env:POSTGRES_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($databasePointer)
  $env:ADMIN_INITIAL_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  npm run create-admin
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($databasePointer)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  Remove-Item Env:ADMIN_INITIAL_EMAIL, Env:ADMIN_INITIAL_PASSWORD, Env:POSTGRES_URL -ErrorAction SilentlyContinue
  $secureDatabaseUrl.Dispose()
  $securePassword.Dispose()
}
```

Pastikan hasil sukses muncul sebelum menutup terminal. Jika bootstrap menolak karena Super Admin sudah ada, jangan mengubah skrip untuk meng-upsert atau menimpa akun. Gunakan prosedur pemulihan akses yang diaudit dan disetujui pemilik database.

## 4. Backup dan pemulihan

Aktifkan backup/PITR pada provider. Sebelum impor data atau perubahan schema, buat juga backup terenkripsi dengan akses terbatas. `pg_dump` harus tersedia secara lokal:

```powershell
pg_dump "$env:POSTGRES_URL" --format=custom --file="oprec-backup.dump"
```

Simpan dump di lokasi terenkripsi di luar repository. Uji restore secara berkala ke **database staging terpisah yang kosong**; perintah restore dapat menimpa objek pada database target:

```powershell
pg_restore --no-owner --dbname="$env:STAGING_POSTGRES_URL" "oprec-backup.dump"
```

Jangan gunakan opsi `--clean` atau target Production untuk uji pemulihan. Pastikan dump dan restore berhasil serta catat tanggal backup dan hasil verifikasi.

## 5. Data lama di browser

Data pada penyimpanan browser lama bukan database terpusat dan tidak otomatis digabungkan. Setiap browser lama mungkin memiliki salinan berbeda. Pertahankan profil browser tersebut sampai arsip diverifikasi. Super Admin dapat menggunakan **Arsipkan data lokal lama** untuk mengunduh JSON dari browser yang bersangkutan. Jangan mengimpor data sebelum pemilik data, asal data, dan persetujuan privasinya diverifikasi.

## 6. Check lokal dan smoke test setelah deployment

```powershell
npm ci
npm run check
npm test
npm audit
```

Setelah Preview deployment menunjuk ke database uji yang terpisah, verifikasi:

1. Schema, seluruh tabel/constraint, API, dan koneksi database.
2. Pendaftaran dari dua perangkat/browser, data tersimpan di database yang sama, serta NIM duplikat ditolak.
3. Validasi input, status privat dengan kode registrasi/token, dan tidak adanya paparan data pendaftar lain.
4. Login/logout dan pembatasan setiap role di endpoint backend (bukan hanya menyembunyikan tombol UI).
5. Perubahan status dan riwayatnya, penjadwalan serta bentrok wawancara, kehadiran, dan penilaian.
6. Pengumuman hasil privat dan hak akses pengelola hasil.
7. Statistik, ekspor CSV/JSON/Excel, dan pencatatan aktivitas ekspor.
8. Backup serta restore ke database staging terpisah.
9. Log Vercel bebas dari error runtime/database dan UI teruji pada ponsel serta desktop.

Fungsi ekspor `.xlsx` dibuat tanpa library tambahan pihak ketiga dan hanya tersedia untuk `super_admin` serta `panitia_seleksi`. Ekspor dibatasi sampai 5.000 pendaftar per berkas; ketika melampaui batas, API memberi error eksplisit dan tidak mengembalikan berkas parsial.

Website belum boleh dinyatakan siap produksi sampai pemilik proyek memberikan akses yang diperlukan, schema nyata terverifikasi, Preview/Production variables benar, dan seluruh uji integrasi di atas berhasil. Jangan mengirim credential kepada pengembang melalui chat atau source code.
