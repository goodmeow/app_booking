# Panduan Cepat Kode Tablet Kiosk (Resepsionis & IT)

Lembar contekan satu halaman untuk membaca kode referensi (`refCode`) yang tampil di bagian bawah pesan tablet ruang meeting atau CMS.

**Cara baca kode:** `<DOMAIN>-<HTTP>-<NO>`
- `DR` = Pintu (*Door*) · `CI` = Check-in & Selesai · `BK` = Booking, Jadwal & Perpanjangan · `SY` = Sistem, Jaringan & Perangkat
- `400` / `403` / `409` = Aturan ruangan atau kartu (umumnya bisa dibantu resepsionis).
- `429` / `500` / `HW` / `NET` = Gangguan sistem, jaringan, atau perangkat (eskalasi ke IT).

---

## 1. Pintu (`DR`)

| Kode | Situasi di Layar Tablet | Penjelasan untuk Karyawan | Langkah Cepat Resepsionis / IT |
|---|---|---|---|
| `DR-400-1` | Kartu tidak dikenali saat tap buka pintu, check-in, atau booking | Kartu belum terdaftar, salah baca, atau status kartu/karyawan sedang nonaktif (termasuk kartu yang ditandai hilang). | Cek data karyawan & status kartu di CMS (**Pengguna**). Daftarkan kartu atau aktifkan kembali bila perlu. |
| `DR-403-1` | Ruangan sedang kosong (*available*), karyawan tap kartu untuk buka pintu | Saat ruangan tidak ada meeting aktif, pintu hanya bisa dibuka dengan kartu master. | Minta karyawan melakukan **Instant Booking** di tablet terlebih dahulu, atau buka pintu dengan kartu master bila hanya perlu akses singkat. |
| `DR-403-2` | Meeting sedang berlangsung, kartu karyawan ditolak saat buka pintu | Meeting ini disetel **khusus undangan** (*invited only*), sehingga hanya penyelenggara, peserta terdaftar, atau kartu master yang bisa membuka pintu. | Konfirmasi ke penyelenggara meeting. Bila memang diundang, tambahkan email karyawan ke daftar peserta di CMS atau bantu buka dengan kartu master atas izin penyelenggara. |

---

## 2. Check-in & Selesai (`CI`)

| Kode | Situasi di Layar Tablet | Penjelasan untuk Karyawan | Langkah Cepat Resepsionis / IT |
|---|---|---|---|
| `CI-400-1` | Permintaan check-in ditolak karena data tidak lengkap | Permintaan check-in dari tablet tidak valid. | Minta karyawan coba tap ulang. Jika berulang, catat ruang & jam lalu lapor ke IT. |
| `CI-403-1` | Kartu ditolak saat mencoba **Check-in** meeting | Hanya penyelenggara, peserta meeting yang terdaftar, atau kartu master yang berhak melakukan check-in. | Pastikan karyawan menggunakan kartu yang benar dan terdaftar di meeting tersebut. Jika perlu, tambahkan sebagai peserta di CMS atau bantu check-in dengan kartu master. |
| `CI-403-2` | Kartu ditolak saat menekan **Selesai Lebih Awal** (*Early Finish*) | Hanya penyelenggara, peserta meeting, atau kartu master yang boleh mengakhiri meeting lebih awal. | Verifikasi bahwa meeting memang sudah selesai. Minta penyelenggara/peserta melakukan tap, atau bantu dengan kartu master. |
| `CI-409-1` | Tombol/aksi **Check-in** gagal karena di luar jam check-in | Waktu check-in belum dibuka atau batas waktu check-in sudah lewat. | Cek jam mulai meeting di layar tablet/CMS. Jika jadwal sudah terlewat dan otomatis batal, buat booking baru (Instant Booking atau lewat CMS). |
| `CI-409-2` | Tap **Check-in** padahal meeting sudah berjalan | Meeting ini sudah tercatat check-in sebelumnya, tidak perlu check-in ulang. | Sampaikan kepada karyawan bahwa ruangan sudah aktif dan langsung bisa digunakan. |
| `CI-409-3` | Gagal menekan **Selesai Lebih Awal** | Meeting belum memenuhi syarat untuk diselesaikan lebih awal (belum dimulai atau sudah berakhir). | Cek status meeting di tablet/CMS; tidak perlu tindakan lanjutan bila meeting memang sudah selesai. |

---

## 3. Booking, Jadwal & Perpanjangan (`BK`)

| Kode | Situasi di Layar Tablet | Penjelasan untuk Karyawan | Langkah Cepat Resepsionis / IT |
|---|---|---|---|
| `BK-400-3` | Gagal membuat booking terjadwal di tablet | Jam mulai atau selesai tidak valid (misalnya melewati tengah malam atau di luar format hari ini). | Bantu karyawan memilih ulang rentang jam di hari yang sama (maksimal 5–240 menit) atau buatkan jadwal lewat CMS. |
| `BK-400-4` | Gagal booking karena jam mulai sudah lewat | Jam mulai yang dipilih sudah berlalu. | Pilih jam mulai yang lebih baru atau gunakan **Instant Booking**. |
| `BK-400-5` | Gagal booking karena durasi terlalu lama | Durasi pemesanan melebihi batas maksimal ruangan. | Kurangi durasi booking sesuai batas yang berlaku, atau koordinasikan lewat CMS bila butuh jadwal khusus. |
| `BK-403-1` | Gagal booking ruangan di lantai tertentu | Akun/kartu karyawan tidak memiliki izin memesan ruangan di lantai tersebut. | Arahkan karyawan ke ruangan di lantainya, atau bantu buatkan booking atas nama lewat CMS (bila ruangan berada di lantai wewenang resepsionis) / eskalasi ke Admin untuk penyesuaian akses lantai. |
| `BK-403-2` | Gagal booking karena akun belum punya lantai | Akun karyawan belum memiliki penetapan lantai di sistem. | Minta Admin mengatur kolom **Lantai** pada akun karyawan di menu **Pengguna** CMS. |
| `BK-403-3` | Kartu ditolak saat menekan **Perpanjang** (*Extend*) | Hanya penyelenggara, peserta meeting, atau kartu master yang boleh memperpanjang meeting. | Minta penyelenggara/peserta melakukan tap kartu, atau bantu perpanjang dengan kartu master atas persetujuan penyelenggara. |
| `BK-409-1` | Gagal booking atau perpanjang karena bentrok jadwal | Ruangan sudah dipesan untuk meeting lain pada jam tersebut. | Tawarkan ruangan kosong lain di CMS atau perpendek durasi agar tidak bertabrakan dengan jadwal berikutnya. |
| `BK-409-2` | **Instant Booking** gagal karena tidak ada slot kosong | Tidak ada sisa waktu kosong yang cukup sebelum meeting berikutnya dimulai. | Arahkan karyawan ke ruangan lain yang sedang *available*. |
| `BK-409-3` | Gagal **Perpanjang** (*Extend*) meeting | Meeting belum di-check-in sehingga belum bisa diperpanjang. | Minta karyawan melakukan **Check-in** terlebih dahulu, lalu tekan **Perpanjang** kembali. |
| `BK-409-4` | Gagal **Perpanjang** karena di luar jendela waktu | Perpanjangan hanya bisa dilakukan saat meeting sedang berjalan pada jendela waktu yang diizinkan. | Cek sisa waktu meeting di layar; jika meeting sudah berakhir, lakukan booking baru bila ruangan masih kosong. |

---

## 4. Sistem, Jaringan & Perangkat (`SY`)

| Kode | Situasi di Layar Tablet | Penjelasan untuk Karyawan | Langkah Cepat Resepsionis / IT |
|---|---|---|---|
| `SY-400-1` | Pesan error permintaan tidak valid tanpa kode spesifik | Permintaan dari tablet/CMS tidak dapat diproses oleh server. | Minta karyawan coba ulang sekali. Jika tetap muncul, foto layar dan laporkan ke IT beserta nama ruangan & jam kejadian. |
| `SY-429-1` | Tablet menolak tap/aksi sementara | Terlalu banyak percobaan dalam waktu singkat (*rate limit*). | Tunggu beberapa menit sebelum mencoba lagi. Jika terjadi tanpa penggunaan wajar, laporkan ke IT. |
| `SY-500-1` | Aksi gagal karena gangguan server | Terjadi gangguan internal pada server RoomBooking. | Bantu buka pintu dengan kartu master bila darurat, lalu segera laporkan kode `SY-500-1`, nama ruangan, dan waktu kejadian ke IT. |
| `SY-HW-1` *(lokal tablet)* | Pintu tidak terbuka meski tap valid / status relay putus | Modul USB relay kunci pintu tidak terhubung ke tablet. | **IT:** Periksa kabel USB/OTG antara tablet dan modul relay, pastikan daya relay normal, lalu uji buka pintu kembali. |
| `SY-NET-1` *(lokal tablet)* | Tablet offline / gagal menghubungi server | Tablet kehilangan koneksi jaringan (Wi-Fi/LAN) ke server RoomBooking. | **IT:** Periksa koneksi Wi-Fi/LAN tablet dan status server RoomBooking; gunakan kartu master sementara bila perlu akses pintu. |
