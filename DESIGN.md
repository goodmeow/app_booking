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

Dua mode memakai dua palet brand, sesuai keputusan pemilik produk:

- **Mode gelap: Prasada** (Booklet 2024).
- **Mode terang: RMH** (buletin Kaba Raya, PT Raya Megah Hartama Group).

| Peran | Warna | Mode | Pemakaian |
|---|---|---|---|
| Prasada base | Gunmetal `#2A3439` | gelap | permukaan, header |
| Prasada accent | Harvest Gold `#E6A817` | gelap | aksen tunggal: menu aktif, CTA, detail logo |
| RMH primary | Biru `#005C96` | terang | header, tombol utama, link, menu aktif |
| RMH navy | `#082A76` | terang | teks judul atau permukaan gelap |
| RMH light blue | `#409FD2` | terang | dekorasi dan hover, bukan teks |
| RMH orange | `#D49015` | terang | aksen dekoratif kecil, bukan teks |
| Netral terang | `#F3F6F9` / `#FFFFFF` | terang | latar, kartu |
| Status tersedia | `#0B6B3A` / `#3DDC84` | keduanya | hanya status ruang |
| Status akan datang | `#FFB800` | keduanya | hanya status ruang |
| Status terpakai | `#B3261E` / `#FF8A80` | keduanya | hanya status ruang |
| Status offline | slate `#2A323C` | keduanya | hanya status ruang |

Aturan:

- Gold hanya di mode gelap; biru RMH hanya di mode terang. Jangan mencampur
  keduanya di satu layar.
- Gold dan biru tidak dipakai untuk status ruang; hijau, merah, dan amber tidak
  dipakai sebagai warna brand.
- Maksimal satu aksen brand per layar. Kalau semuanya disorot, tidak ada yang
  disorot.
- Biru muda dan oranye RMH hanya dekoratif; teks memakai biru `#005C96`, navy,
  atau netral.
- Kontras teks minimal WCAG AA (4.5:1). Pasangan yang dipakai sudah diukur:
  putih di biru 7,07:1, biru di putih 7,07:1, gunmetal di gold 6,05:1, putih
  di gold tidak dipakai (2,1:1).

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

## Keputusan pemilik

- Mode gelap tetap Prasada: gunmetal dan gold.
- Mode terang memakai palet RMH: biru `#005C96` sebagai primary, netral terang,
  dan aksen dekoratif biru muda atau oranye.
- Hijau `#2FB46A` tidak lagi menjadi warna brand; hijau hanya status ruang.

Implementasi ada di `client/theme.js` dan `client/core/Menu.js` pada branch
`experiment/antd-prasada-branding`.
