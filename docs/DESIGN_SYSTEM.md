# Design System — OPREC HIMADIGTA 2.0

Fondasi sistem desain untuk pembaruan antarmuka OPREC HIMADIGTA 2.0 agar tampil modern, minimalis, elegan, dan profesional tanpa menghilangkan identitas HIMADIGTA UNAIC.

## 1. Prinsip Desain
- **Identitas HIMADIGTA:** Mempertahankan warna utama indigo (`brand`) dan aksen teal (`accent`) serta penamaan resmi *Himpunan Mahasiswa Digital Talent (HIMADIGTA) — Bisnis Digital UNAIC*. Tidak membuat logo atau identitas fiktif baru.
- **Mobile-First & Aksesibilitas:** Ukuran input minimal `16px` pada layar `< 640px` (mencegah auto-zoom iOS), area sentuh tombol minimal `44px`, rasio kontras teks >= 4.5:1 (WCAG AA), dan dukungan `safe-area-inset-*`.
- **Gerak Halus:** Transisi mikro `150ms–250ms` (`ease-out`) untuk hover, focus ring, dan kemunculan kartu/modal (`fadeSlideIn`), tanpa animasi berat yang mengganggu pengisian formulir.

## 2. Color Palette

| Token | Hex | Penggunaan |
| --- | --- | --- |
| `brand-50` | `#eef2ff` | Latar badge, highlight info wawancara |
| `brand-100` | `#e0e7ff` | Border halus komponen brand |
| `brand-200` | `#c7d2fe` | Border kartu highlight |
| `brand-500` | `#6366f1` | Aksen fokus & ikon |
| `brand-600` | `#4f46e5` | Tombol utama (Primary CTA), ring fokus |
| `brand-700` | `#4338ca` | Hover primary CTA, teks link aktif |
| `brand-800` | `#3730a3` | Teks penekanan di atas latar `brand-50` |
| `brand-900` | `#312e81` | Hero gradient / judul kontras tinggi |
| `accent-50` | `#f0fdfa` | Latar badge bidang |
| `accent-500` | `#14b8a6` | Indikator aktif/progres sekunder |
| `accent-600` | `#0d9488` | Aksen sekunder |
| `accent-700` | `#0f766e` | Teks badge bidang |
| `slate-50` | `#f8fafc` | Latar halaman utama |
| `slate-200` | `#e2e8f0` | Border kartu & pemisah |
| `slate-600` | `#475569` | Teks sekunder |
| `slate-800` | `#1e293b` | Teks utama |
| `slate-900` | `#0f172a` | Heading utama |
| Semantik Sukses | `emerald-50 / emerald-700 / emerald-200` | Status lolos / diterima / tersimpan |
| Semantik Peringatan | `amber-50 / amber-800 / amber-200` | Kode verifikasi / menunggu |
| Semantik Error | `rose-50 / rose-700 / rose-200` | Validasi gagal / ditolak |

## 3. Typography
- **Font Family:** `'Inter', system-ui, -apple-system, sans-serif` (mempertahankan beban `400`, `500`, `600`, `700`, `800`).
- **Skala Tipografi:**
  - Hero Title: `text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight`
  - Section Heading: `text-lg sm:text-xl font-bold text-slate-900`
  - Card Title: `text-base font-bold text-slate-900`
  - Body / Form Label: `text-sm font-semibold text-slate-700` / `text-sm text-slate-600`
  - Helper / Caption / Badge: `text-xs font-medium` (`12px`)

## 4. Spacing, Radius & Shadow
- **Container Max-Width:** `max-w-6xl mx-auto px-4 sm:px-6 lg:px-8`
- **Vertical Rhythm:** Jarak antar section `mb-6` atau `space-y-6` (`24px`); padding kartu `p-5 sm:p-6` (`20px–24px`); grid gap `gap-3` / `gap-4` (`12px–16px`).
- **Border Radius:**
  - Kartu utama & section: `rounded-2xl` (`16px`)
  - Input, tombol, sub-kartu: `rounded-xl` (`12px`)
  - Tombol kecil tabel / tag: `rounded-lg` (`8px`)
  - Status badge: `rounded-full`
- **Shadow:**
  - Kartu standar: `shadow-xs` / `shadow-2xs` dengan `border border-slate-200/80`
  - Header sticky: `bg-white/95 backdrop-blur-md border-b border-slate-200/80`
  - Modal / Toast: `shadow-lg`

## 5. Spesifikasi Komponen UI

### 5.1 Button
- **Primary:** `rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold px-4 py-2.5 text-sm transition shadow-xs disabled:opacity-60`
- **Secondary:** `rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold px-4 py-2 text-sm transition`
- **Danger / Destructive:** `rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold px-3.5 py-2 text-xs sm:text-sm transition`

### 5.2 Input Form
- `w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20 outline-none transition`
- State error: border `border-rose-500` + pesan `.error-msg text-xs text-rose-600 mt-1`.

### 5.3 Navigation
- Topbar sticky (`h-16`) berisi identitas organisasi di kiri dan switcher mode (`Formulir Pendaftaran` / `Panel Admin`) di kanan.
- Pada viewport mobile, tombol navigasi ringkas dan tidak meluap horizontal.

### 5.4 Card & Modal
- **Card:** `rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs`.
- **Modal / Detail Panel:** Menggunakan overlay atau panel fokus dengan tombol tutup yang jelas (`aria-label` + keyboard focusable) serta batas tinggi yang nyaman digulir pada layar kecil.

### 5.5 Status Badge
- **Menunggu / Belum dijadwalkan:** `bg-slate-100 text-slate-700`
- **Menunggu wawancara / Sudah dijadwalkan:** `bg-brand-50 text-brand-700 border border-brand-200`
- **Sudah diwawancarai / Dikonfirmasi:** `bg-amber-50 text-amber-800 border border-amber-200`
- **Lolos / Lolos Administrasi / Lolos Wawancara / Diterima:** `bg-emerald-50 text-emerald-700 border border-emerald-200`
- **Tidak lolos / Tidak Lolos Administrasi / Tidak Lolos Wawancara / Ditolak:** `bg-rose-50 text-rose-700 border border-rose-200`
