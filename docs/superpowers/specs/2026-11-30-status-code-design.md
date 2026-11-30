# Desain Standarisasi Kode Status & Error (`app_booking`)

Tanggal: 2026-11-30
Status: Disetujui
Target pengguna: Karyawan kantor (pengguna tablet kiosk & CMS), resepsionis (pendukung lapangan & booking atas nama), IT support, developer, dan AI coding agents.

---

## 1. Latar Belakang & Tujuan (*Intent & Why*)

Tablet kiosk ruang meeting dipakai langsung oleh karyawan kantor sehari-hari (buka pintu, check-in, perpanjang meeting, booking cepat/terjadwal, selesai awal), dengan resepsionis sebagai titik bantu utama saat karyawan mengalami kendala di depan ruang meeting.

Saat ini:
- Respons error memakai `{ error, code, details? }` lewat `HttpError` (`server/lib/http-error.js`) dan dipetakan di CMS lewat `client/domain/api-error.js`, tetapi beberapa kondisi bisnis berbeda masih memakai kode umum yang sama (mis. `FORBIDDEN` untuk "ruang kosong hanya kartu master" sekaligus "meeting khusus undangan").
- Respons sukses belum punya kode terstandar (bervariasi antara `{ message }`, `{ status }`, objek domain, atau array).
- Belum ada kode referensi singkat yang mudah disebut karyawan kepada resepsionis atau IT saat terjadi kendala di layar tablet.
- Belum ada aturan tertulis di `AGENTS.md`, sehingga perubahan baru berisiko menambah kode ad-hoc yang tidak konsisten atau tidak terpetakan di UI/dokumentasi.

Tujuan desain ini adalah membangun **satu sistem kode status & error terpusat** yang ramah untuk karyawan/resepsionis, konsisten untuk developer & agent, dan **100% aman (backward-compatible)** terhadap APK kiosk `1.5.9` yang sudah terpasang.

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
1. **Satu sumber kebenaran (*single source of truth*):** Semua kode sukses dan error terdaftar di satu katalog pusat di server (`server/lib/result-codes.js`).
2. **Dua lapisan kode yang saling terkait:**
   - `code` (`SCREAMING_SNAKE_CASE`) untuk logika program, i18n CMS/kiosk, dan test.
   - `refCode` (`<DOMAIN>-<HTTP>-<NO>`) yang pendek dan mudah dibacakan karyawan ke resepsionis/IT.
3. **Membedakan kasus bisnis penting di kiosk:** Setiap alasan penolakan yang membutuhkan tindakan berbeda di lapangan punya `code` dan `refCode` sendiri (mis. ruang kosong vs meeting khusus undangan).
4. **Backward-compatible dengan APK `1.5.9` dan CMS saat ini:** Penambahan field bersifat additive; bentuk payload lama (termasuk array dan status HTTP) tidak diubah secara memecah kontrak.
5. **Panduan operasional & konvensi agent:** Tersedia lembar contekan ringkas untuk resepsionis (`docs/receptionist-code-guide.md`) dan aturan wajib di `AGENTS.md` agar semua AI agent dan developer mematuhi katalog ini.

### Non-Goals
- Mengubah seluruh endpoint menjadi envelope seragam `{ ok, code, data }` (breaking change terhadap APK `1.5.9` dan RTK Query CMS).
- Membangun ulang APK `kioskapp` dalam lingkup pekerjaan server/CMS ini (kontrak & panduan UI kiosk ditetapkan di sini agar rilis APK berikutnya tinggal mengadopsinya).
- Mengubah alur bisnis otorisasi pintu, lantai, atau check-in yang sudah berlaku.

### Anti-Goals
- Menampilkan kode teknis panjang atau stack trace ke karyawan di layar tablet.
- Menumpuk kode sukses besar-besar di layar karyawan sehingga pesan ramah terasa seperti terminal teknis.
- Memecah kode lama yang masih dicek oleh klien terpasang tanpa pemetaan/kompatibilitas yang jelas.

---

## 3. Batasan (*Constraints*)

1. **Kompatibilitas APK Kiosk `1.5.9 (36)`:**
   - Hasil verifikasi langsung pada bundle `assets/index.android.bundle` di `public/apk/kiosk-release.apk`: APK **tidak** mengecek string `FORBIDDEN` (hanya `INVALID_CARD` yang dirujuk langsung sebagai kode error API). Karena itu, `INVALID_CARD` wajib dipertahankan, sementara pemecahan `FORBIDDEN` pada endpoint kiosk menjadi `DOOR_MASTER_ONLY`, `DOOR_INVITED_ONLY`, `CHECK_IN_NOT_ALLOWED`, `EARLY_FINISH_NOT_ALLOWED`, dan `EXTEND_NOT_ALLOWED` dengan HTTP status `403` tetap **100% aman** bagi APK `1.5.9 (36)`.
   - Penambahan `refCode` pada error dan `code`/`refCode` pada respons sukses objek aman karena klien JSON mengabaikan field tak dikenal.
   - Respons sukses berbentuk array (seperti `GET /api/events` atau `GET /api/kiosk/schedule`) **tetap berupa array**; metadata kode dikirim lewat HTTP header `X-Result-Code` dan `X-Ref-Code`.
2. **Kompatibilitas CMS & Test:**
   - `client/domain/api-error.js` harus memetakan semua kode baru ke terjemahan `id` dan `en`.
   - Unit test yang sebelumnya mengecek `FORBIDDEN` pada kasus yang dipecah (`DOOR_MASTER_ONLY`, `DOOR_INVITED_ONLY`, dll.) diperbarui bersamaan dengan implementasi.
3. **Standar kode `AGENTS.md`:**
   - Kode harus mudah dibaca manusia, satu pernyataan per baris, penamaan jelas, tanpa trik rumit.

---

## 4. Pendekatan yang Dipertimbangkan (*Approaches*)

| Pendekatan | Ringkasan | Trade-off | Keputusan |
|---|---|---|---|
| **A. Kode Semantik + Kode Referensi Singkat (Additive)** | Mempertahankan kontrak JSON lama, memecah kode bisnis yang terlalu umum menjadi `code` spesifik, menambah `refCode` singkat (`DR-403-1`) dari satu katalog pusat, plus panduan resepsionis & aturan `AGENTS.md`. | Perlu menjaga 1 katalog pusat (`code` + `refCode`), tetapi memberi pesan UI spesifik, pelacakan cepat untuk resepsionis/IT, dan aman untuk APK `1.5.9`. | **Dipilih** |
| **B. Kode Semantik Saja** | Memperluas `SCREAMING_SNAKE_CASE` tanpa `refCode` di layar. | Lebih sederhana dan layar sangat bersih, tetapi menyulitkan resepsionis/IT saat karyawan melapor error dari depan ruangan. | Ditolak |
| **C. Envelope Seragam Penuh (`{ ok, code, message, data }`)** | Membungkus semua respons sukses dan error ke format baru. | Breaking change besar terhadap APK `1.5.9`, seluruh RTK Query CMS, dan ratusan test. | Ditolak |

---

## 5. Desain Rinci (Pendekatan A)

### 5.1 Skema Penamaan Kode

1. **`code` (Semantik, untuk aplikasi & i18n):**
   - Format: `SCREAMING_SNAKE_CASE` (ASCII huruf besar, angka, underscore).
   - Error memakai bentuk singkat dan deskriptif (`DOOR_MASTER_ONLY`, `ROOM_CONFLICT`, `INVALID_CARD`).
   - Sukses memakai bentuk past-participle / hasil aksi (`DOOR_OPENED`, `CHECKED_IN`, `INSTANT_BOOKED`, `MEETING_EXTENDED`).

2. **`refCode` (Referensi singkat, untuk manusia):**
   - Format server: `<DOMAIN>-<HTTP>-<SEQ>`
     - `<DOMAIN>` (2 huruf):
       - `DR` — Door / Pintu
       - `CI` — Check-in & Finish / Complete
       - `BK` — Booking, Jadwal, & Extend
       - `AU` — Auth, Login, Password, & Kartu
       - `RM` — Ruangan (*Rooms*)
       - `US` — Pengguna & Impor CSV (*Users*)
       - `ST` — Pengaturan, Kartu Master, & Setup (*Settings*)
       - `SY` — Sistem, Kiosk Device, Rate Limit, CORS, Internal (*System*)
     - `<HTTP>`: kode status HTTP 3 digit (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `429`, `500`).
     - `<SEQ>`: nomor urut integer mulai dari `1` per kombinasi `<DOMAIN>-<HTTP>`, **tidak pernah dipakai ulang** bila sebuah kode dipensiunkan.
   - Format lokal tablet (tidak berasal dari HTTP server): `SY-HW-<SEQ>` (perangkat keras, mis. USB relay) dan `SY-NET-<SEQ>` (jaringan/offline).

### 5.2 Kontrak Respons API

#### Error (`4xx` / `5xx`)
Handler error pusat di `server/server.js` meresolve `refCode` otomatis dari `server/lib/result-codes.js` berdasarkan `errorCode` (fallback: `SY-500-1` untuk 500, `SY-400-1` untuk kode tak terdaftar):

```json
{
  "error": "Door is reserved for master cards when the room is available",
  "code": "DOOR_MASTER_ONLY",
  "refCode": "DR-403-1"
}
```
- Field `details` tetap muncul opsional seperti sebelumnya bila `err.details !== undefined`.
- Log terstruktur (`server/observability/logger.js`) mencatat `error_code` dan `ref_code`.
- Header respons error opsional juga dapat menyertakan `X-Result-Code` dan `X-Ref-Code` untuk memudahkan inspeksi proxy/nginx.

#### Sukses (`200` / `201`)
- **Cakupan Fase 1 *(keputusan desain)*:** Field `code` dan `refCode` diterapkan terlebih dulu pada **13 aksi utama di Tabel 5.3.A** (seluruh aksi kiosk, mutasi events, auth signin/signout/signup, dan `PUT /api/settings`). Mutasi CRUD CMS lainnya (users, rooms, kartu master, setup, perangkat kiosk, peserta) menyusul bertahap memakai helper yang sama bila dibutuhkan.
- **Respons aksi berbentuk objek** (kiosk actions, auth, settings, modern event create): menambahkan `code` dan `refCode` di level atas objek respons via helper `withResultCode(code, payload)` (tanpa menghapus/mengganti nama field lama seperti `message`, `status`, `id`, dll.):
  ```json
  {
    "message": "Door opened",
    "code": "DOOR_OPENED",
    "refCode": "DR-200-1"
  }
  ```
- **Respons berbentuk array atau daftar mentah** (`GET /api/events`, `GET /api/kiosk/schedule`, `PUT /api/events`, dll.): body array **tidak diubah**; server mengirim header `X-Result-Code` dan `X-Ref-Code`.

### 5.3 Katalog Awal Kode

#### A. Sukses Aksi Utama (`2xx`)
| `refCode` | `code` | Status | Endpoint / Konteks |
|---|---|---|---|
| `DR-200-1` | `DOOR_OPENED` | 200 | `POST /api/kiosk/door-open`, `POST /api/door-open` |
| `CI-200-1` | `CHECKED_IN` | 200 | `PUT /api/kiosk/events/check-in`, `PUT /api/events/check-in` |
| `CI-200-2` | `MEETING_COMPLETED` | 200 | `POST /api/kiosk/events/complete`, `PUT /api/kiosk/events/early-finish`, `PUT /api/events/early-finish` |
| `BK-200-1` | `INSTANT_BOOKED` | 200 | `POST /api/kiosk/events/instant` |
| `BK-200-2` | `SCHEDULED_BOOKED` | 200 | `POST /api/kiosk/events/book` |
| `BK-200-3` | `MEETING_EXTENDED` | 200 | `POST /api/kiosk/events/extend` |
| `BK-200-4` | `EVENT_CREATED` | 200 | `POST /api/events` (modern object response) |
| `BK-200-5` | `EVENT_UPDATED` | 200 | `PUT /api/events`, `PATCH /api/events/:eventId` (header `X-Result-Code` untuk array) |
| `BK-200-6` | `EVENT_CANCELLED` | 200 | `PUT /api/events/delete`, `DELETE /api/events/:eventId` |
| `AU-200-1` | `SIGNED_IN` | 200 | `POST /api/auth/signin` |
| `AU-200-2` | `SIGNED_OUT` | 200 | `GET /api/auth/signout` |
| `AU-201-1` | `SIGNED_UP` | 201 | `POST /api/auth/signup` |
| `ST-200-1` | `SETTINGS_UPDATED` | 200 | `PUT /api/settings` |

#### B. Error Pintu (`DR`)
| `refCode` | `code` | Status | Kondisi |
|---|---|---|---|
| `DR-400-1` | `INVALID_CARD` | 400 | Nomor kartu kosong, tidak terdaftar, atau kartu/karyawan tidak aktif |
| `DR-403-1` | `DOOR_MASTER_ONLY` | 403 | Ruang sedang available; hanya kartu master yang boleh membuka pintu |
| `DR-403-2` | `DOOR_INVITED_ONLY` | 403 | Meeting aktif berstatus `door_access='invited'` dan kartu bukan peserta/organizer/master |

#### C. Error Check-in & Selesai (`CI`)
| `refCode` | `code` | Status | Kondisi |
|---|---|---|---|
| `CI-400-1` | `INVALID_CHECK_IN` | 400 | Payload check-in tidak valid |
| `CI-403-1` | `CHECK_IN_NOT_ALLOWED` | 403 | Kartu bukan organizer, peserta meeting, atau kartu master saat check-in |
| `CI-403-2` | `EARLY_FINISH_NOT_ALLOWED` | 403 | Kartu bukan organizer, peserta meeting, atau kartu master saat `complete` / `early-finish` *(keputusan desain: dipisah dari `CI-403-1` agar tidak salah label sebagai error check-in)* |
| `CI-409-1` | `CHECK_IN_WINDOW` | 409 | Di luar jendela waktu check-in |
| `CI-409-2` | `ALREADY_CHECKED_IN` | 409 | Meeting sudah pernah check-in |
| `CI-409-3` | `EARLY_FINISH_WINDOW` | 409 | Meeting belum/tidak bisa diselesaikan lebih awal |

#### D. Error Booking & Jadwal (`BK`)
| `refCode` | `code` | Status | Kondisi |
|---|---|---|---|
| `BK-400-1` | `INVALID_EVENT` | 400 | Data event wajib tidak lengkap/valid |
| `BK-400-2` | `INVALID_RANGE` | 400 | Rentang tanggal/jam tidak valid atau terlalu besar |
| `BK-400-3` | `INVALID_TIME` | 400 | Format waktu/slot tidak valid (`POST /api/kiosk/events/book` tetap memakai `INVALID_TIME` pada Fase 1 demi kompatibilitas APK `1.5.9` *(keputusan desain)*; `INVALID_TIMEZONE` & `INVALID_LOCAL_TIME` didaftarkan terpisah) |
| `BK-400-4` | `START_IN_PAST` | 400 | Waktu mulai sudah lewat |
| `BK-400-5` | `BOOKING_DURATION_LIMIT` | 400 | Durasi melebihi batas |
| `BK-400-6` | `ROOM_REQUIRED` | 400 | Ruangan belum dipilih |
| `BK-400-7` | `INVALID_DOOR_ACCESS` | 400 | Nilai `door_access` bukan `any` atau `invited` |
| `BK-400-8` | `INVALID_SCOPE` | 400 | Scope edit/hapus tidak cocok dengan jenis jadwal |
| `BK-400-9` | `INVALID_RECURRENCE` | 400 | Aturan pengulangan tidak valid |
| `BK-400-10` | `RECURRENCE_LIMIT` | 400 | Jumlah kemunculan melebihi batas |
| `BK-400-11` | `INVALID_ORGANIZER` | 400 | Email organizer atas nama tidak valid |
| `BK-400-12` | `INVALID_ATTENDEE` | 400 | Peserta tidak valid (`INVALID_VISITOR`, `TOO_MANY_PARTICIPANTS`, `TOO_MANY_ROOMS`, `INVALID_BOOKING_KIND` didaftarkan berurutan) |
| `BK-403-1` | `FLOOR_RESTRICTED` | 403 | Akun/kartu tidak berhak memesan ruangan di lantai tersebut |
| `BK-403-2` | `FLOOR_REQUIRED` | 403 | Akun belum memiliki penetapan lantai |
| `BK-403-3` | `EXTEND_NOT_ALLOWED` | 403 | Kartu bukan organizer/peserta/master saat perpanjang meeting |
| `BK-409-1` | `ROOM_CONFLICT` | 409 | Ruangan sudah terpakai di rentang waktu yang diminta |
| `BK-409-2` | `NO_FREE_WINDOW` | 409 | Tidak ada slot kosong tersisa untuk booking cepat |
| `BK-409-3` | `NOT_CHECKED_IN` | 409 | Meeting belum check-in sehingga belum bisa diperpanjang |
| `BK-409-4` | `EXTEND_WINDOW` | 409 | Di luar jendela waktu perpanjangan |

#### E. Error Auth, Users, Settings, & Sistem (`AU`, `US`, `ST`, `SY`)
- Semua kode eksisting di `client/domain/api-error.js` dan `server/features/*` (`INVALID_CREDENTIALS`, `AUTH_REQUIRED`, `INVALID_TOKEN`, `INACTIVE_PRINCIPAL`, `PASSWORD_CHANGE_REQUIRED`, `SIGNUP_DISABLED`, `IDENTITY_EXISTS`, `CARD_EXISTS`, `EMPLOYEE_ID_EXISTS`, `PROTECTED_ACCOUNT`, `INVALID_KIOSK_CREDENTIALS`, `INVALID_KIOSK_TOKEN`, `INVALID_KIOSK_REFRESH`, `KIOSK_AUTH_REQUIRED`, `INACTIVE_KIOSK_DEVICE`, `ROOM_ALREADY_PAIRED`, `INVALID_KIOSK_ACTION`, `INVALID_KIOSK_CAPABILITIES`, `FORBIDDEN`, `NOT_FOUND`, `CORS_ORIGIN`, `RATE_LIMITED`, `INTERNAL_ERROR`, `REQUEST_ERROR`) wajib didaftarkan lengkap ke `server/lib/result-codes.js` tanpa mengubah nama `code` lamanya.
- Kode lokal tablet (didokumentasikan di katalog & panduan resepsionis untuk adopsi `kioskapp`):
  - `SY-HW-1` (`RELAY_OFFLINE`) — USB relay pintu tidak terhubung
  - `SY-NET-1` (`NETWORK_OFFLINE`) — Tablet tidak dapat menjangkau server

### 5.4 Aturan Tampilan UI (Tablet Kiosk & CMS)

1. **Sukses (`2xx`):**
   - Tampilkan pesan singkat dan ramah dalam warna hijau (mis. *"Pintu terbuka"*, *"Check-in berhasil"*).
   - **Jangan** menonjolkan `refCode` di banner sukses tablet agar tampilan tetap bersih untuk karyawan (`code` & `refCode` tetap ada di payload API dan log).
2. **Error bisnis / aturan (`400`, `403`, `409`):**
   - Tampilkan pesan spesifik hasil pemetaan `code` (bahasa sopan kantor) + arahan singkat (mis. *"Hubungi resepsionis"*).
   - Tampilkan `Kode: <refCode>` berukuran kecil di baris bawah pesan.
3. **Error sistem / perangkat (`401` kiosk, `429`, `500`, `SY-HW-*`, `SY-NET-*`):**
   - Tampilkan pesan bahwa aksi gagal karena gangguan perangkat/sistem dan arahkan lapor ke resepsionis/IT.
   - Tampilkan `Kode: <refCode>` dengan jelas agar dapat dicatat/dilaporkan.

### 5.5 Aturan Wajib di `AGENTS.md`

Bagian baru `## Konvensi kode status & error (wajib)` akan ditambahkan ke `AGENTS.md` dengan aturan ringkas:
1. **Daftarkan dulu di katalog pusat:** Setiap kode sukses atau error baru wajib didaftarkan di `server/lib/result-codes.js` dengan `code` (`SCREAMING_SNAKE_CASE`) dan `refCode` unik (`<DOMAIN>-<HTTP>-<NO>`). Dilarang membuat string kode ad-hoc langsung di service/controller.
2. **Jangan pakai ulang `refCode` lama:** Nomor `refCode` yang pernah dirilis bersifat permanen; kode baru selalu memakai nomor urut berikutnya.
3. **Bedakan alasan bisnis yang berbeda:** Jangan menumpuk beberapa kasus penolakan dengan tindakan lapangan berbeda ke dalam satu kode generik `FORBIDDEN` atau `INVALID_REQUEST`.
4. **Jaga kompatibilitas klien:** Respons error tetap memakai `{ error, code, refCode, details? }`; respons sukses array tidak boleh dibungkus ulang menjadi objek (gunakan header `X-Result-Code` / `X-Ref-Code`).
5. **Sinkronkan UI & dokumentasi:** Setiap penambahan/perubahan kode wajib memperbarui `client/domain/api-error.js` + `client/locales/{id,en}/common.json`, `docs/api-reference.md`, dan (bila berdampak ke kiosk/karyawan) `docs/receptionist-code-guide.md`.

### 5.6 File yang Akan Dibuat / Diubah (Saat Implementasi)

1. `server/lib/result-codes.js` *(baru)* — katalog pusat `RESULT_CODES`, helper `getRefCode(code)`, `withResultCode(code, payload)`, `setResultHeaders(res, code)`.
2. `server/lib/http-error.js` — `forbidden(message, code = "FORBIDDEN")` opsional menerima kode spesifik; `HttpError` otomatis mengisi `refCode` dari katalog.
3. `server/server.js` — error handler menyertakan `refCode` di JSON & `ref_code` di log.
4. `server/features/kiosk/kiosk.service.js`, `server/features/kiosk/kiosk.controller.js`, `server/features/events/event.service.js`, `server/features/auth/auth.controller.js` — memecah `FORBIDDEN` khusus kiosk (`DOOR_MASTER_ONLY`, `DOOR_INVITED_ONLY`, `CHECK_IN_NOT_ALLOWED`, `EXTEND_NOT_ALLOWED`) dan melampirkan kode sukses pada aksi utama.
5. `client/domain/api-error.js` & `client/locales/{id,en}/common.json` — pemetaan kode baru + opsi menampilkan `refCode` di pesan error CMS bila diperlukan.
6. `server/tests/unit/result-codes.test.js` *(baru)* — test validasi keunikan `refCode`, format `<DOMAIN>-<HTTP>-<SEQ>`, dan tidak ada kode duplikat.
7. `docs/receptionist-code-guide.md` *(baru)* — lembar contekan ringkas untuk resepsionis (tabel kode → arti → langkah penanganan cepat).
8. `docs/api-reference.md` — dokumentasi envelope `refCode`, header `X-Result-Code`/`X-Ref-Code`, dan kode baru.
9. `AGENTS.md` — menambahkan bagian konvensi kode status & error.

---

## 6. Yang Diserahkan ke Implementer (*Left to the Builder*)

- Penomoran `<SEQ>` exact untuk kode-kode CMS internal yang belum tercantum di tabel ringkas 5.3.E (selama mengikuti pola `<DOMAIN>-<HTTP>-<SEQ>` dan unik).
- Struktur internal modul `server/lib/result-codes.js` (object map vs array+index) selama export helper-nya bersih dan mudah dibaca.
- Penyesuaian copywriting Bahasa Indonesia/Inggris final di `client/locales/{id,en}/common.json` dan `docs/receptionist-code-guide.md`.
- Apakah CMS juga menampilkan `(Kode: ...)` di toast error atau cukup pada error tertentu (default yang disarankan: tampilkan `refCode` kecil di akhir pesan error CMS bila `error.data.refCode` ada, agar konsisten dengan tablet saat staf melapor ke IT).
