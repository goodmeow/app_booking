# Agent notes (app_booking)

## Human-readable code (wajib)

Semua kode di repo ini harus bisa dibaca manusia:

- Nama variabel/fungsi jelas; hindari singkatan yang tidak perlu.
- SQL ditulis multi-baris dan rapi, tidak menempel satu baris panjang.
- Satu baris satu pernyataan; hindari ekspresi bersarang yang sulit dibaca.
- Komentar hanya untuk alasan/keputusan yang tidak terlihat dari kode.
- Ikuti gaya file sekitarnya (import, urutan, penamaan, format).
- Tidak ada kode termampatkan atau trik pintar; utamakan kejelasan.

## Revamp Ant Design 5

- Rencana, cleanup inventory, dan log ada di `docs/revamp-antd5.md`.
- Sebelum mulai, baca status dan log terakhir di dokumen itu.
- Setiap perubahan wajib menambah baris di bagian **Log perubahan**.
- Catat minimal: tanggal, fase, perubahan, file utama, dan verifikasi.
- Jangan hapus baris log lama; tambahkan baris baru.

Pelengkap `docs/CMS.md` (peta halaman web admin).

## Konvensi kode status & error (wajib)

Semua kode status sukses dan error API mengikuti katalog pusat di `server/lib/result-codes.js`:

- **Daftarkan dulu di katalog pusat:** Setiap kode baru wajib didaftarkan di `server/lib/result-codes.js` dengan `code` (`SCREAMING_SNAKE_CASE`) dan `refCode` unik (`<DOMAIN>-<HTTP>-<NO>`). Dilarang membuat string kode ad-hoc langsung di service atau controller.
- **Jangan pakai ulang `refCode` lama:** Nomor `refCode` yang pernah dirilis bersifat permanen; kode baru selalu memakai nomor urut berikutnya.
- **Bedakan alasan bisnis yang berbeda:** Jangan menumpuk kasus penolakan dengan tindakan lapangan berbeda ke dalam satu kode generik `FORBIDDEN` atau `INVALID_REQUEST`.
- **Jaga kompatibilitas klien:** Respons error tetap memakai `{ error, code, refCode, details? }`; respons sukses berbentuk array tidak boleh dibungkus ulang menjadi objek (gunakan header `X-Result-Code` dan `X-Ref-Code`).
- **Sinkronkan UI & dokumentasi:** Setiap penambahan atau perubahan kode wajib memperbarui `client/domain/api-error.js` + `client/locales/{id,en}/common.json`, `docs/api-reference.md`, dan (bila berdampak ke kiosk/karyawan) `docs/receptionist-code-guide.md`.
