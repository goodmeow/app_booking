# DESIGN.md: arah visual RoomBooking (The Prasada)

Sumber arah: **Booklet The Prasada 2024** (Lotus Mandala, Feather, Tones) dan
`docs/branding.md`. Dokumen ini arah desain, bukan kode. Implementasi tetap di
`client/theme.js` (CMS) dan repo `kioskapp` (`src/theme/palette.ts`).

Dokumen ini dipakai bersama skill `antislop`: arah ditetapkan dulu, aset
dikonfirmasi sebelum dibuat, dan Delivery Gate dijalankan sebelum menyerahkan UI.

## Identitas

- Merek: **The Prasada**.
- Kesan: tenang, elegan, stabil, profesional. Bukan playful, bukan neon, bukan
  gradient ala startup.
- Simbol: **Lotus Mandala** (kesatuan, harmoni) dan **Feather** (perlindungan,
  arahan). Wordmark serif dengan aksen gold pada huruf terakhir.

## Palet

| Peran | Warna | Pemakaian |
|---|---|---|
| Brand base | Gunmetal `#2A3439` | permukaan gelap, header, wordmark |
| Brand accent | Harvest Gold `#E6A817` | satu-satunya aksen brand: CTA utama, penanda aktif, detail logo |
| Netral terang | `#F3F6F9` / `#FFFFFF` | latar terang, kartu |
| Status tersedia | `#0B6B3A` / `#3DDC84` | hanya status ruang |
| Status akan datang | `#FFB800` | hanya status ruang |
| Status terpakai | `#B3261E` / `#FF8A80` | hanya status ruang |
| Status offline | slate `#2A323C` | hanya status ruang |

Aturan:

- Gold tidak dipakai untuk status ruang; hijau, merah, dan amber tidak dipakai
  sebagai warna brand.
- Maksimal satu aksen gold per layar. Kalau semuanya disorot, tidak ada yang
  disorot.
- Kontras teks minimal WCAG AA (4.5:1). Token sekarang lulus (6,5:1 sampai
  16,3:1 pada pasangan teks/latar utama).

## Tipografi

- **Display: Source Serif 4** untuk wordmark, judul login, dan judul layar
  kiosk. Sudah di-bundle di `public/fonts/`.
- **UI: Public Sans** untuk body, tabel, form, dan label. Sudah di-bundle.
- Alasan: booklet memakai serif display dan sans body; keduanya sudah tersedia
  sehingga tidak menambah dependensi.
- Jangan memakai monospace besar sebagai judul atau label uppercase bertracking
  lebar.

## Motif

- Lotus Mandala hanya di login, empty state, dan watermark halus dengan opasitas
  rendah. Bukan background setiap halaman.
- Feather hanya bagian dari wordmark; jangan diulang sebagai ikon UI.
- Ikon UI mengikuti AntD dan harus relevan dengan aksinya. Tanpa sparkle, star,
  magic, atau orb.

## Dials

**ENERGY 1 / RHYTHM 2 / MOTION 1.**

- ENERGY 1: ini alat kerja dan layar publik, bukan landing page.
- RHYTHM 2: pola konsisten, dengan variasi wajar antara login, dashboard, dan
  kiosk.
- MOTION 1: hover dan transisi saja; kiosk di lorong harus tenang.

## Larangan

- Gradient ungu-biru atau neon, glassmorphism, glow, background grid atau dot,
  dan kartu seragam tanpa hierarki.
- Em dash di teks UI.
- Statistik, testimoni, atau klaim keamanan tanpa bukti.
- Tombol atau link tanpa tujuan.

## Keputusan terbuka (perlu persetujuan pemilik)

Primary CMS sekarang hijau `#2FB46A`, sedangkan aksen brand adalah gold
`#E6A817`.

- Rekomendasi: gold menjadi satu-satunya aksen brand; hijau turun menjadi status
  "tersedia".
- Alternatif: pertahankan hijau sebagai primary dan gold hanya di logo.

Sampai diputuskan, kode tidak diubah.
