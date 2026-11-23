# Arsitektur RoomBooking (app_booking)

Dokumen ini menjelaskan komponen, alur request, dan batas kepercayaan **master
branch** per 2026-11-23.

- CMS/API: `3.15.17` (Ver 3 Rev 33)
- APK kiosk: `1.5.2 (29)` — repo terpisah `kioskapp`, lihat
  [`kioskapp/docs/ARCHITECTURE.md`](../../kioskapp/docs/ARCHITECTURE.md)
- Face unlock: ada di branch/repo terpisah (`app_faceunlock-service`), **tidak**
  termasuk deployment master ini.

## 1. Komponen

| Komponen | Teknologi | Lokasi | Port |
|---|---|---|---|
| CMS | React 17, Ant Design 5, Redux Toolkit, React Router 5, FullCalendar | `client/` | Vite `:8081` (dev), nginx `:8082` (UAT) |
| API + realtime | Express 4, Socket.io 4, `pg` Pool | `server/` | `:9091` |
| Database | PostgreSQL 16 | `database/migrations/`, `database/seeds/` | internal container |
| Kiosk tablet | React Native + modul native (NFC, relay, LED, updater) | repo `kioskapp` | klien keluar |
| Reverse proxy | nginx: statik CMS + proxy `/api/` + `/socket.io/` | `deploy/docker/nginx.conf` | `:8082` → container `:80` |
| Deploy alternatif | systemd + nginx host | `deploy/systemd/`, `deploy/nginx/` | `:9091` lokal |

## 2. Diagram kontainer

```mermaid
flowchart LR
  subgraph Klien
    CMS["Browser CMS<br/>React 17 + AntD 5"]
    KIOSK["Tablet kiosk<br/>APK RN 1.5.2"]
  end

  subgraph Host["Host aplikasi (Docker atau systemd)"]
    NGINX["nginx :8082<br/>statik + proxy"]
    API["Express + Socket.io :9091"]
    DB[("PostgreSQL 16")]
  end

  HW["NFC reader<br/>relay CH340<br/>LED sysfs"]

  CMS -->|"HTTP /api + WS /socket.io"| NGINX
  KIOSK -->|"HTTP /api/kiosk (poll 20 s)"| NGINX
  NGINX -->|"proxy_pass"| API
  API -->|"SQL via pg Pool"| DB
  KIOSK -->|"USB serial / NFC / sysfs"| HW
```

Tablet **tidak** memakai Socket.io. Semua data kiosk diambil lewat HTTP polling;
Socket.io hanya untuk CMS.

## 3. Modul server

```
server/
  server.js              bootstrap, HTTP + Socket.io, timer background
  express.js             middleware global: JSON limit, helmet/CSP, CORS, telemetry
  routes/index.js        mount semua feature router di /api
  features/
    auth/                signin/signup/signout, JWT, token_version
    accounts/            proyeksi akun, kredensial, kartu
    users/               CRUD user, impor CSV, kartu, lantai
    rooms/               ruangan, status, usage report
    events/              booking, recurrence, konflik, check-in, auto-release
    kiosk/               login perangkat, konteks, aksi, refresh token, pairing
    settings/            pengaturan global, branding, backup
    access/              matriks menu per role
    audit/               log audit + retensi
    setup/               bootstrap super admin pertama
  security/              auth.middleware, kiosk-auth.middleware, rate-limit
  db/pool.js             pg Pool + withTransaction
  socket/                autentikasi Socket.io + room scoping
```

Alur request CMS: `browser → nginx → /api/* → express → feature router →
security middleware → service → repository → PostgreSQL`.

## 4. Autentikasi dan batas kepercayaan

| Aktor | Bukti | Cakupan |
|---|---|---|
| CMS admin/resepsionis/karyawan | JWT HS256 (`aud=360-scheduler-web`), umur `JWT_EXPIRY_TOKEN` | `/api/*` sesuai role + matriks menu |
| Tablet kiosk | JWT HS256 (`aud=360-scheduler-kiosk`), umur 15 menit + refresh token 30 hari | hanya `/api/kiosk/*`, terikat `device_id` + `room_id` |
| Setup | tanpa token, hanya saat belum ada admin | `GET /api/setup/status`, `POST /api/setup` |

- `algorithms: ["HS256"]`, `issuer` dan `audience` diperiksa; `token_version`
  di database membatalkan token lama saat sandi berubah/akun di-revoke.
- Menu CMS adalah lapisan kedua: super admin selalu penuh, role lain mengikuti
  `tbl_role_menu_access`; cache 30 detik dibersihkan saat matriks disimpan.
- Rate limit disimpan di **PostgreSQL** (`tbl_rate_limit_buckets`, migrasi 028)
  supaya beberapa proses berbagi satu anggaran. Store yang gagal = fail-open
  dengan satu warning per window, bukan menjatuhkan API.
- Helmet CSP + CORS allowlist (`CORS_ORIGINS`); cookie tidak dipakai, token di
  header `Authorization`.
- Kiosk hanya boleh keluar ke server; server tidak pernah menghubungi tablet.

## 5. Data dan migrasi

Tabel utama: `tbl_users`, `tbl_role`, `tbl_role_menu_access`, `tbl_user_cards`,
`tbl_card_masters`, `tbl_rooms` (akun `type='room'`), `tbl_events`,
`tbl_event_rooms`, `tbl_event_details`, `tbl_event_series`, `tbl_app_settings`,
`tbl_branding_settings`, `tbl_brand_assets`, `tbl_kiosk_devices`,
`tbl_audit_log`, `tbl_rate_limit_buckets`.

- Migrasi berurutan di `database/migrations/`, dicatat di `schema_migrations`.
- Entrypoint container menjalankan semua migrasi dalam **satu sesi psql** di
  bawah `pg_advisory_lock('schema_migrations')`, jadi dua container yang start
  bersamaan tidak menerapkan file yang sama dua kali.
- `027` khusus branch face unlock; master tidak membuat tabel face.
- Nomor `028` (rate limit) sudah dipakai di master.

## 6. Kontrak kiosk

| Endpoint | Fungsi |
|---|---|
| `POST /api/kiosk/auth` | login akun ruangan, terbitkan access + refresh token |
| `POST /api/kiosk/refresh` | rotasi refresh token, terbitkan access baru |
| `GET /api/kiosk/context` | ruangan, device, setting, `serverTime` |
| `GET /api/kiosk/schedule` | jadwal ringkas hari itu (tanpa subjek/deskripsi) |
| `POST /api/kiosk/events/*` | check-in, extend, complete, instant, book, early-finish |
| `POST /api/kiosk/door-open` | buka pintu |
| `GET/PATCH/DELETE /api/kiosk/devices*` | inventaris/pairing dari CMS |

Semua respons kiosk memakai proyeksi publik: tidak ada email peserta, deskripsi,
atau data pribadi lain. `device_id` dan `room_id` diambil dari token, bukan dari
body request.

## 7. Realtime (Socket.io)

- Autentikasi saat handshake (`auth.token`), menerima token CMS atau kiosk.
- Room: `user:<id>` untuk CMS, `room:<id>` dan `device:<id>` untuk kiosk.
- Invalidasi event dikirim ke audience yang terdampak saja, bukan broadcast.
- Kiosk tidak berlangganan; ia tetap polling.

## 8. Pekerjaan background

| Timer | Interval | Catatan |
|---|---|---|
| Auto-release booking yang tidak check-in | 60 detik | `FOR UPDATE SKIP LOCKED`, aman antar-proses |
| Backup scheduler | cek tiap 60 detik | advisory lock `360booking_backup`, retensi 1–365 hari |
| Retensi audit | harian | hapus per batch 5.000 baris |

Semua proses menjalankan timer yang sama; pengaman antar-proses ada di SQL
(`SKIP LOCKED` / advisory lock), bukan di asumsi satu instance.

## 9. Deployment

**Docker (UAT/produksi kecil)** — `deploy/docker/compose.alpine.yaml`:

```bash
cp deploy/docker/.env.example deploy/docker/.env   # isi secret + origin
docker compose -f deploy/docker/compose.alpine.yaml -p roombooking-alpine up -d --build
```

| Service | Publikasi | Catatan |
|---|---|---|
| `web` | `8082:80` | nginx, menyajikan CMS + `/apk` |
| `app` | `127.0.0.1:9191:9091` | API + Socket.io (debug langsung) |
| `db` | tidak dipublikasikan | named volume |

`public/apk/kiosk-release.apk` + `latest.json` ikut image web; APK besar
(WebView) dilayani dari folder host `apk-assets/` yang di-mount ke
`/apk/assets/` dan tidak disimpan di git.

**Systemd** — `deploy/01…05-*.sh`, `deploy/systemd/360booking-backup.*`,
`deploy/nginx/360booking.conf` untuk instalasi host.

UAT memakai branch `clean`, yaitu snapshot dari `master` (lihat
`docs/project-status.md`), bukan `master` langsung.

## 10. Build dan verifikasi

| Perintah | Isi |
|---|---|
| `npm run verify` | format check, build client, build server, 101 test client, 98 test unit |
| `npm run test:server:regression` | 106 test terhadap DB parity disposable |
| `npm run test:server:parity` | 8 test membandingkan bundle legacy `dist/server` dengan kode sekarang |
| `npm run lint` | ESLint |

`dist/server/server.bundle.js` adalah baseline legacy untuk parity test dan
sengaja dilacak; `dist/client/` tidak lagi dilacak.

## 11. Batasan yang diketahui

- Token kiosk berumur 15 menit; tablet harus bisa refresh (butuh koneksi).
- Rate limit fail-open: saat database mati, login tidak dibatasi.
- Backup hanya lokal ke volume/host; salinan off-host belum otomatis.
- Tanpa TLS, token dan data perjalanan lewat HTTP di LAN (gunakan nginx TLS di
  produksi).
