# Dokumentasi API Backend untuk Frontend

## Konfigurasi

Base URL lokal:

```text
http://localhost:3000/api/v1
```

Swagger:

```text
http://localhost:3000/api/docs
```

Endpoint yang diberi label `Publik` tidak membutuhkan token. Endpoint lain menggunakan header:

```http
Authorization: Bearer ACCESS_TOKEN
```

Response API dikembalikan sebagai JSON langsung, bukan envelope `{ "data": ... }`.

## Autentikasi

### Register

```http
POST /auth/register
Content-Type: application/json
```

```json
{
  "email": "mahasiswa@example.com",
  "password": "Password123",
  "namaLengkap": "Nama Mahasiswa",
  "nim": "20210001001",
  "fakultasId": "UUID_FAKULTAS",
  "programId": "UUID_PROGRAM_STUDI"
}
```

Role registrasi otomatis `MAHASISWA`.

### Login

```http
POST /auth/login
Content-Type: application/json
```

```json
{
  "email": "mahasiswa@example.com",
  "password": "Password123"
}
```

Response login/register memiliki bentuk:

```json
{
  "accessToken": "JWT_ACCESS_TOKEN",
  "refreshToken": "JWT_REFRESH_TOKEN",
  "user": {
    "id": "UUID_USER",
    "namaLengkap": "Nama Mahasiswa",
    "email": "mahasiswa@example.com",
    "role": "MAHASISWA",
    "nim": "20210001001",
    "fakultasId": "UUID_FAKULTAS",
    "programId": "UUID_PROGRAM_STUDI",
    "isActive": true,
    "createdAt": "2026-11-03T10:00:00.000Z"
  }
}
```

Endpoint lain:

```http
POST /auth/refresh
POST /auth/logout
GET /users/me
```

`/auth/refresh` menggunakan refresh token sebagai Bearer token (berstatus `@Public()` sehingga tidak tertahan global `JwtAuthGuard`, menerapkan rotasi refresh token dengan pre-hash SHA-256). `/auth/logout` dan `/users/me` menggunakan access token.

> **Sesi idle 10 menit & polling otomatis (`x-background-poll: true`):**
> - Backend menerapkan *sliding idle session timeout* default **10 menit** (`SESSION_IDLE_MINUTES`) berbasis `users.lastActivityAt`.
> - Request interaksi pengguna memperbarui timer idle, sedangkan polling otomatis di latar belakang **wajib** menyertakan header `x-background-poll: true` agar polling tidak memperpanjang sesi idle.
> - Setelah `POST /auth/logout` atau idle > 10 menit, baik `accessToken` maupun `refreshToken` langsung mengembalikan HTTP `401`.
> - Endpoint `POST /auth/login`, `POST /auth/register`, dan `POST /auth/refresh` dilindungi rate limiting server-side (`AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS`, default 10 req/60 detik per IP). Saat terlampaui, backend mengembalikan HTTP `429 Too Many Requests` beserta header `Retry-After` (detik).

## Master data

### Fakultas

```http
GET /faculties
```

Response:

```json
[
  {
    "id": "UUID_FAKULTAS",
    "nama": "Fakultas Fiksi"
  }
]
```

### Program studi berdasarkan fakultas

```http
GET /faculties/{fakultasId}/programs
```

Response:

```json
[
  {
    "id": "UUID_PROGRAM_STUDI",
    "nama": "Informatika",
    "fakultasId": "UUID_FAKULTAS"
  }
]
```

### Ruang dan laboratorium

```http
GET /rooms
GET /labs
```

Ruang memiliki `kode`, `lantai`, `nomor`, dan `isActive`. Kode ruang seed menggunakan format `6.1` sampai `6.14` dan `7.1` sampai `7.14`.

Laboratorium memiliki `kode`, `nama`, `pengelola`, dan `isActive`.

## Barang dan stok

### Daftar stok

```http
GET /items
GET /items/{id}
GET /items/availability?date=YYYY-MM-DD
```

Contoh response daftar stok:

```json
[
  {
    "id": "UUID_ITEM",
    "kode": "BRG-PRO-001",
    "nama": "Proyektor",
    "kategori": "Elektronik",
    "totalStok": 8,
    "jumlahDipinjam": 2,
    "isActive": true,
    "stokTersedia": 6
  }
]
```

Response availability tanggal menambahkan:

```json
{
  "jumlahTerpakai": 1,
  "stokTersedia": 5
}
```

> **Perbedaan dua angka `stokTersedia` (Keputusan PM K-01 Opsi A):**
> - `GET /items`: `stokTersedia = totalStok - jumlahDipinjam` (**stok fisik saat ini**, belum mengurangi reservasi tanggal mendatang). Cocok untuk label *"Stok Fisik Saat Ini"* pada daftar inventaris.
> - `GET /items/availability?date=YYYY-MM-DD`: `stokTersedia = max(0, totalStok - jumlahDipinjam - jumlahTerpakai)` (**sisa kuota tersedia pada tanggal dipilih**), dengan `jumlahTerpakai` menjumlahkan pengajuan aktif berstatus `DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, dan `DISETUJUI` (tidak termasuk `DIKELUARKAN` karena sudah tercatat pada `jumlahDipinjam`). Cocok untuk label *"Stok Tersedia pada Tanggal Dipilih"*. Validasi penolakan `create`, `update`, `submit`, dan keputusan akhir BAUM (`decideByBaum` / `/approve`) menggunakan rumus Opsi A yang sama.

### Pengelolaan barang oleh BAUM Staff

```http
POST /items
PATCH /items/{id}
PATCH /items/{id}/deactivate
GET /items/movements
```

Contoh body tambah barang:

```json
{
  "kode": "BRG-MIC-002",
  "nama": "Mikrofon Wireless",
  "kategori": "Elektronik",
  "totalStok": 5
}
```

Hanya role `BAUM_STAFF` yang boleh mengelola barang dan melihat riwayat pergerakan stok.

## Pengajuan peminjaman

### Membuat draft pengajuan

```http
POST /loan-requests
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json
```

```json
{
  "tanggalMulai": "2026-12-01",
  "durasiHari": 2,
  "keperluan": "Kegiatan akademik",
  "unitKerja": "Fakultas Fiksi",
  "penanggungJawab": "Budi Santoso",
  "kontakPeminjam": "081234567890",
  "roomId": "UUID_RUANG",
  "items": [
    {
      "itemId": "UUID_ITEM",
      "jumlah": 1
    }
  ]
}
```

Pilih tepat satu resource: `roomId` atau `labId`.

Response dibuat dengan status `DRAFT`. Pada tahap ini stok fisik belum berkurang.

### Mengubah pengajuan selama berstatus `DIAJUKAN` (UAT 24–25)

```http
PATCH /loan-requests/{id}
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json
```

Hanya `MAHASISWA` pemilik pengajuan dan **hanya** selama status masih `DIAJUKAN`. Setelah diverifikasi TU (`DIVERIFIKASI_TU`) atau status sesudahnya, perubahan ditolak (`409`) dan peminjam wajib membuat pengajuan baru (`FR-18`).

Semua field bersifat opsional (minimal satu field harus dikirim): `tanggalMulai`, `durasiHari`, `keperluan`, `unitKerja`, `penanggungJawab`, `kontakPeminjam`, `roomId`, `labId`, dan `items`. Pengunggahan dokumen tambahan lewat `POST /loan-requests/{id}/documents` juga ditolak (`409`) setelah status melewati `DIAJUKAN`.

Kode HTTP:
- `200`: perubahan tersimpan dan dicatat pada riwayat status.
- `400`: body kosong/tidak valid, properti asing, H-7 tidak terpenuhi, memilih `roomId` & `labId` bersamaan, atau barang duplikat/kosong.
- `401`: belum terautentikasi.
- `403`: role bukan `MAHASISWA` atau bukan pemilik pengajuan.
- `404`: pengajuan, ruang, laboratorium, atau barang tidak ditemukan/tidak aktif.
- `409`: status bukan `DIAJUKAN` (termasuk sudah `DIVERIFIKASI_TU`), jadwal bentrok, atau stok barang tidak mencukupi.

### Melihat pengajuan milik sendiri

```http
GET /loan-requests/mine
Authorization: Bearer ACCESS_TOKEN
```

### Upload dokumen

```http
POST /loan-requests/{loanRequestId}/documents
Authorization: Bearer ACCESS_TOKEN
Content-Type: multipart/form-data
```

Form-data:

```text
file: file PDF/JPG/PNG
jenis: SURAT_BIDANG_3 | KTM | BIODATA_ORMAWA
```

Dokumen disimpan privat. KTM wajib untuk mahasiswa. Batas ukuran memakai environment `UPLOAD_MAX_BYTES`, default sementara 10 MB.

### Submit draft

```http
POST /loan-requests/{loanRequestId}/submit
Authorization: Bearer ACCESS_TOKEN
```

Submit hanya berhasil jika dokumen berikut lengkap:

- `SURAT_BIDANG_3`
- `BIODATA_ORMAWA`
- `KTM` untuk role mahasiswa

Jika berhasil, status berubah menjadi `DIAJUKAN`.

## Transisi pengajuan berdasarkan role

| Endpoint | Role | Transisi |
|---|---|---|
| `POST /loan-requests/{id}/tu-decision` | `TU` | `DIAJUKAN → DIVERIFIKASI_TU` (`SETUJU`) atau `DITOLAK` (`TOLAK`) |
| `POST /loan-requests/{id}/verify-tu` | `TU` | `DIAJUKAN → DIVERIFIKASI_TU` |
| `POST /loan-requests/{id}/process-baum` | `BAUM_STAFF` | `DIVERIFIKASI_TU → DIPROSES_BAUM` |
| `POST /loan-requests/{id}/baum-decision` | `KABAG_UMUM` | `DIPROSES_BAUM → DISETUJUI` (`SETUJU`) atau `DITOLAK` (`TOLAK`) + notifikasi ke `KABIRO` |
| `POST /loan-requests/{id}/approve` | `BAUM_STAFF`, `KABAG_UMUM` | `DIPROSES_BAUM → DISETUJUI` |
| `POST /loan-requests/{id}/reject` | `TU`, `BAUM_STAFF`, `KABAG_UMUM` | status aktif → `DITOLAK` |

### Verifikasi tahap pertama oleh TU

```http
GET /loan-requests/tu/faculty
GET /loan-requests/tu/faculty/{id}
Authorization: Bearer ACCESS_TOKEN
```

Hanya `TU`. Respons daftar berisi pengajuan mahasiswa (selain draft) dari fakultas yang tercatat pada profil TU, lengkap dengan ringkasan identitas peminjam (termasuk `namaFakultas` dan `namaProgram`), detail `ruang` atau `laboratorium`, `kelengkapanBerkas`, metadata `dokumen` (tanpa path penyimpanan), dan rincian `barang` (termasuk `kategori`). Endpoint detail `GET /loan-requests/tu/faculty/{id}` menambahkan `riwayatStatus` (beserta `actorName`) untuk membaca laporan lengkap sebelum verifikasi. Pengajuan yang dapat diputuskan TU tetap dibatasi ke status `DIAJUKAN`. Fakultas diambil dari akun TU di database; klien tidak dapat meminta fakultas lain.

```http
GET /loan-requests/{id}/documents/{documentId}
GET /loan-requests/{id}/status-history
Authorization: Bearer ACCESS_TOKEN
```

Kedua endpoint hanya tersedia untuk `TU` dan memeriksa fakultas peminjam. Endpoint dokumen mengirimkan berkas privat sebagai unduhan. Riwayat status mengembalikan perubahan status, aktor, role aktor, alasan, dan waktu.

### Endpoint tunggal keputusan TU (`tu-decision`)

```http
POST /loan-requests/{id}/tu-decision
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json
```

Hanya `TU` (cakupan fakultas asal sesuai `BR-03`). Body untuk menyetujui:

```json
{
  "keputusan": "SETUJU"
}
```

Body untuk menolak (`alasan` wajib, maksimal 1000 karakter):

```json
{
  "keputusan": "TOLAK",
  "alasan": "Dokumen KTM belum terbaca jelas."
}
```

Kode HTTP:
- `201`: keputusan tersimpan (`DIVERIFIKASI_TU` atau `DITOLAK`) dan dicatat pada riwayat status.
- `400`: `keputusan` tidak valid, properti tidak dikenal, `alasan` kosong/bukan string saat `TOLAK`, atau data identitas/3 berkas wajib belum lengkap saat `SETUJU`.
- `401`: belum terautentikasi.
- `403`: role bukan `TU` atau pengajuan berasal dari fakultas lain (`BR-03`).
- `404`: pengajuan tidak ditemukan.
- `409`: status pengajuan bukan `DIAJUKAN`.

Endpoint `POST /loan-requests/{id}/verify-tu` dan `POST /loan-requests/{id}/reject` tetap dipertahankan agar kompatibel dengan integrasi sebelumnya.

`POST /loan-requests/{id}/verify-tu` menyetujui verifikasi tahap pertama. Backend memastikan pengajuan berasal dari fakultas TU, berstatus `DIAJUKAN`, data peminjam mahasiswa memiliki nama/NIM/fakultas, serta berkas surat Bidang 3, biodata, dan KTM tersedia. Jika lolos, status berubah menjadi `DIVERIFIKASI_TU` agar otomatis masuk ke antrean BAUM. TU hanya dapat menolak pengajuan `DIAJUKAN` dari fakultasnya sendiri; body penolakan wajib berisi `alasan`. Akses pengajuan lintas fakultas menghasilkan HTTP `403`.

### Antrean dan pemeriksaan laporan oleh BAUM

```http
GET /loan-requests/baum
GET /loan-requests/baum?status=DIVERIFIKASI_TU
GET /loan-requests/baum/{id}
GET /loan-requests/baum/{id}/status-history
GET /loan-requests/baum/{id}/documents/{documentId}
Authorization: Bearer ACCESS_TOKEN
```

Tersedia untuk `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO`. Daftar hanya menampilkan pengajuan yang telah melewati verifikasi TU (`DIVERIFIKASI_TU`, `DIPROSES_BAUM`, `DISETUJUI`, `DIKELUARKAN`, `SELESAI`, serta `DITOLAK` yang pernah diverifikasi TU atau ditolak oleh BAUM/Kabag Umum). Pengajuan `DRAFT`, `DIAJUKAN`, atau yang ditolak pada tahap TU tidak ditampilkan (`403` pada akses detail/riwayat/dokumen, `400` jika query `status` memakai nilai tidak valid).

Struktur respons `GET /loan-requests/baum` dan `GET /loan-requests/baum/{id}` sama seperti endpoint TU (`peminjam`, `ruang`/`laboratorium`, `kelengkapanBerkas`, `dokumen`, `barang`, serta `riwayatStatus` dan ringkasan `notifikasiKabiro` pada endpoint detail).

### Endpoint tunggal keputusan akhir (`baum-decision`)

```http
POST /loan-requests/{id}/baum-decision
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json
```

Hanya `KABAG_UMUM` (`BR-04`) pada pengajuan berstatus `DIPROSES_BAUM`. Body untuk menyetujui:

```json
{
  "keputusan": "SETUJU"
}
```

Body untuk menolak (`alasan` wajib, maksimal 1000 karakter):

```json
{
  "keputusan": "TOLAK",
  "alasan": "Jadwal ruang berbenturan dengan kegiatan akademik."
}
```

Saat `SETUJU`, backend memeriksa ulang keaktifan dan bentrok jadwal ruang/laboratorium serta kecukupan stok tersedia (tanpa mengurangi stok fisik; perubahan stok fisik tetap terjadi saat serah-terima/`handover`, sesuai `BR-06`/`FR-31`). Setelah keputusan akhir tersimpan, backend secara otomatis menerbitkan notifikasi dalam aplikasi bertipe `KEPUTUSAN_AKHIR_DIKETAHUI` ke seluruh akun `KABIRO` aktif dalam transaksi yang sama.

Kode HTTP:
- `201`: keputusan akhir tersimpan (`DISETUJUI` atau `DITOLAK`), riwayat status tercatat, dan notifikasi dikirim ke `KABIRO`.
- `400`: `keputusan` tidak valid, properti asing, atau `alasan` kosong/bukan string saat `TOLAK`.
- `401`: belum terautentikasi.
- `403`: role bukan `KABAG_UMUM` (`BR-04`).
- `404`: pengajuan, ruang, atau laboratorium tidak ditemukan/tidak aktif.
- `409`: status bukan `DIPROSES_BAUM`, jadwal bentrok, atau stok barang tidak mencukupi.

Endpoint `POST /loan-requests/{id}/approve` dan `POST /loan-requests/{id}/reject` tetap dipertahankan agar kompatibel dengan integrasi sebelumnya (jalur `approve` dan penolakan oleh `KABAG_UMUM` juga menerbitkan notifikasi ke `KABIRO`).

### Surat persetujuan PDF (UAT 29 & 33)

```http
GET /loan-requests/{id}/surat-pdf
Authorization: Bearer ACCESS_TOKEN
```

Saat keputusan akhir disetujui (`DISETUJUI`), backend otomatis men-generate surat persetujuan PDF privat (`storage/private/approval-letters/{id}.pdf`).
- Hanya tersedia pada status `DISETUJUI`, `DIKELUARKAN`, atau `SELESAI` (`409` jika belum disetujui).
- Dapat diunduh oleh `MAHASISWA` (khusus pengajuan miliknya), `TU` (khusus fakultas asalnya), `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO` (`403` jika tidak berwenang, `404` jika pengajuan tidak ditemukan).
- Respons: `200 OK` dengan `Content-Type: application/pdf` dan `Content-Disposition: attachment; filename="surat-persetujuan-{id}.pdf"`.

### Notifikasi dalam aplikasi (semua role & diketahui Kabiro Umum)

```http
GET /notifications
GET /notifications?unread=true
GET /notifications?acknowledged=false
GET /notifications/unread-count
PATCH /notifications/{id}/read
PATCH /notifications/read-all
PATCH /notifications/{id}/acknowledge
Authorization: Bearer ACCESS_TOKEN
```

- **Tersedia untuk semua role terautentikasi (`MAHASISWA`, `TU`, `BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`):**
  - Setiap perubahan status (`DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, `DISETUJUI`, `DITOLAK`, `DIKELUARKAN`, `SELESAI`) otomatis membuat notifikasi bertipe `PERUBAHAN_STATUS` ke peminjam dan peran tahap berikutnya (termasuk `TU` fakultas asal bila ditolak BAUM/Kabag Umum).
  - `GET /notifications` mengembalikan notifikasi milik akun yang sedang login (urut terbaru) beserta `actorName` dan ringkasan `pengajuan`, dengan header `Cache-Control: private, no-cache`. Filter opsional `unread` dan `acknowledged` menerima `true` atau `false` (`400` jika tidak valid).
  - `GET /notifications/unread-count` mengembalikan `{ unreadCount, checkedAt }` (`isRead = false`) dengan header `Cache-Control: private, no-cache` untuk polling ringan ikon/badge notifikasi.
  - `PATCH /notifications/{id}/read` menandai satu notifikasi sebagai dibaca (`403` jika milik pengguna lain, `404` jika tidak ditemukan).
  - `PATCH /notifications/read-all` menandai seluruh notifikasi belum dibaca milik pengguna sebagai dibaca (`{ updatedCount }`).
- **Khusus `KABIRO`:** `PATCH /notifications/{id}/acknowledge` menandai notifikasi `KEPUTUSAN_AKHIR_DIKETAHUI` sebagai diketahui (`isAcknowledged: true`, `isRead: true`, idempotent, dan tercatat di audit log). Role selain `KABIRO` ditolak `403`.

Validasi penolakan (`POST /loan-requests/{id}/reject`) juga dibatasi per tahap:
- `TU`: hanya `DIAJUKAN` (dalam fakultas sendiri).
- `BAUM_STAFF`: hanya `DIVERIFIKASI_TU` atau `DIPROSES_BAUM`.
- `KABAG_UMUM`: hanya `DIPROSES_BAUM`.

Semua penolakan wajib menyertakan `alasan`.

Hanya role `MAHASISWA` yang boleh membuat draft (`POST /loan-requests`), mengunggah dokumen (`POST /loan-requests/{id}/documents`), dan mengirim pengajuan (`POST /loan-requests/{id}/submit`). Role `TU`, `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO` mendapat HTTP `403` pada tindakan tersebut. Staff tetap menggunakan endpoint verifikasi/persetujuan sesuai role.

Riwayat yang dapat ditampilkan mencakup perubahan status sejak migration riwayat dijalankan. Pengajuan lama tidak memiliki jejak historis sebelum migration karena data sebelumnya hanya menyimpan status terkini.

Body penolakan:

```json
{
  "alasan": "Dokumen belum sesuai."
}
```

## Serah-terima dan pengembalian

```http
POST /loan-requests/{id}/handover
Authorization: Bearer ACCESS_TOKEN
```

Hanya `BAUM_STAFF`; status harus `DISETUJUI`. Status berubah menjadi `DIKELUARKAN` dan jumlah dipinjam bertambah secara transaksional.

```http
POST /loan-requests/{id}/return
Authorization: Bearer ACCESS_TOKEN
```

Hanya `BAUM_STAFF`; status harus `DIKELUARKAN`. Status berubah menjadi `SELESAI` dan jumlah dipinjam berkurang.

## Dashboard sesuai role (UAT 36)

```http
GET /dashboard
Authorization: Bearer ACCESS_TOKEN
```

Mengembalikan ringkasan dashboard sesuai role dan cakupan akses pengguna pada token JWT:
- **`BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`:**
  - `ringkasanStatus`: jumlah pengajuan pasca-verifikasi TU per status.
  - `pengajuanDikeluarkan`: daftar pengajuan `DIKELUARKAN` lengkap dengan `peminjam`, `ruang`/`laboratorium`, dan `barang`.
  - `saranaSedangDipakai`: ruang/laboratorium pada pengajuan `DISETUJUI` dan `DIKELUARKAN`.
  - `ruangSedangDipakai`: subset `saranaSedangDipakai` khusus peminjaman ruang (`ruang !== null`).
  - `labSedangDipakai`: subset `saranaSedangDipakai` khusus peminjaman laboratorium (`laboratorium !== null`).
  - `pengajuanMelewatiBatasWaktu` dan `jumlahMelewatiBatasWaktu`: pengajuan berstatus menunggu (`DIVERIFIKASI_TU`, `DIPROSES_BAUM`) yang melewati batas waktu tunggu `LOAN_WAIT_SLA_HOURS` (default `24` jam).
  - `barangSedangDipinjam`: agregasi total unit yang sedang dipinjam per barang dari seluruh pengajuan `DIKELUARKAN`.
  - `ringkasanStok`: total jenis barang, total unit stok/dipinjam/tersedia, jumlah barang stok habis, dan `stokTerbaru`.
  - Khusus `KABIRO`, menyertakan `notifikasiBelumDiketahui`.
- **`TU` (`BR-03`):** `fakultas`, `menungguVerifikasiTu`, `pengajuanMelewatiBatasWaktu`, `jumlahMelewatiBatasWaktu`, `ringkasanStatus`, dan `pengajuanDikeluarkan` khusus fakultas asal akun TU (`403` jika akun TU tidak memiliki fakultas valid).
- **`MAHASISWA`:** `ringkasanStatus` dan `pengajuanAktif` khusus milik pengguna sendiri.
- Setiap item pengajuan terhidrasi pada `loan-requests` dan `dashboard` menyertakan field SLA: `melewatiBatasWaktuTunggu` (`boolean`), `durasiMenungguJam` (`number`), dan `batasWaktuTungguJam` (`number`).

#### Dukungan polling ringan (ETag & `304 Not Modified`)
- Respons `200` pada `GET /dashboard` menyertakan field `generatedAt` (ISO timestamp server), header `Cache-Control: private, no-cache`, dan header `ETag` (sudah diekspos lewat CORS `exposedHeaders: ['ETag']`).
- Frontend disarankan menyimpan nilai header `ETag` terakhir dan mengirimkannya kembali pada header `If-None-Match` saat polling periodik. Jika data belum berubah, backend mengembalikan HTTP **`304 Not Modified`** tanpa body.
- Rekomendasi interval polling adaptif: 30–60 detik saat tab aktif, hentikan sementara saat `document.visibilityState === 'hidden'`, dan lakukan *immediate refetch* saat kembali fokus atau setelah aksi mutasi.

## Audit log perubahan status

```http
GET /audit-logs?status=DISETUJUI&actorRole=KABAG_UMUM&dateFrom=2026-12-01&dateTo=2026-12-31&page=1&limit=20
Authorization: Bearer ACCESS_TOKEN
```

Endpoint bersifat **read-only** (tidak ada `POST`/`PATCH`/`PUT`/`DELETE`). Menyertakan header `Cache-Control: private, no-cache`.

Otorisasi per role:
- `BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`: dapat melihat seluruh audit log perubahan status.
- `TU` (`BR-03`): hanya dapat melihat audit log pengajuan mahasiswa dalam fakultas asalnya (tanpa entri `DRAFT`).
- `MAHASISWA`: ditolak (`403`).

Query filter opsional:
- `status`: enum `LoanRequestStatus` (filter `toStatus`).
- `actorId`: UUID v4 pelaku.
- `actorRole`: enum `Role`.
- `loanRequestId`: UUID v4 pengajuan.
- `dateFrom` / `dateTo`: `YYYY-MM-DD` (inklusif; `400` jika tanggal tidak valid atau `dateFrom > dateTo`).
- `page` (default `1`, min `1`) dan `limit` (default `20`, min `1`, max `100`).

> **Catatan bentuk respons:** berbeda dengan endpoint daftar lain yang mengembalikan array langsung, `GET /audit-logs` mengembalikan objek terpaginasi `{ items, meta }`:

```json
{
  "items": [
    {
      "id": "UUID_LOG",
      "loanRequestId": "UUID_PENGAJUAN",
      "fromStatus": "DIPROSES_BAUM",
      "toStatus": "DISETUJUI",
      "actorId": "UUID_AKTOR",
      "actorName": "Kepala Bagian Umum UKRI",
      "actorRole": "KABAG_UMUM",
      "reason": null,
      "createdAt": "2026-12-19T10:00:00.000Z",
      "pengajuan": {
        "id": "UUID_PENGAJUAN",
        "status": "DISETUJUI",
        "tanggalMulai": "2026-12-30",
        "durasiHari": 2,
        "unitKerja": "HIMA SI"
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

## Ketersediaan laboratorium

```http
GET /labs?date=2026-12-30
GET /labs/availability?date=2026-12-30
```

Mengembalikan daftar laboratorium aktif beserta field `status` (`'Tersedia'` atau `'Sedang Digunakan'` pada tanggal tersebut). Format tanggal harus `YYYY-MM-DD`.

## Manajemen akun TU oleh BAUM

Seluruh endpoint di bawah ini dilindungi `JwtAuthGuard` + `RolesGuard` khusus **`BAUM_STAFF`** dan **`KABAG_UMUM`** (`403` untuk `MAHASISWA`, `TU`, dan `KABIRO`):

```http
GET /users/tu?fakultasId=UUID_FAKULTAS&isActive=true
GET /users/tu/{id}
POST /users/tu
PATCH /users/tu/{id}
PATCH /users/tu/{id}/status
```

- `POST /users/tu`: membuat akun `Role.TU` baru (`email`, `password` minimal 8 karakter huruf & angka, `namaLengkap`, `fakultasId` valid). Mengembalikan ringkasan akun beserta objek `fakultas` tanpa `password` / `hashedRefreshToken`.
- `PATCH /users/tu/{id}`: mengubah `namaLengkap`, memindahkan/menetapkan `fakultasId`, reset `password` opsional, atau mengubah `isActive`.
- `PATCH /users/tu/{id}/status`: mengaktifkan/menonaktifkan akun TU (`{ "isActive": false }`); saat dinonaktifkan, `hashedRefreshToken` dibersihkan sehingga sesi aktif langsung berhenti.

## HTTP error yang perlu ditangani frontend

| Status | Arti umum |
|---|---|
| 400 | Body tidak valid, H-7 gagal, dokumen belum lengkap, atau format file/signature tidak didukung |
| 401 | Token tidak ada/tidak valid atau sesi idle > 10 menit / sudah logout |
| 403 | Role tidak memiliki izin |
| 404 | Data atau pengajuan tidak ditemukan |
| 409 | Email/kode duplikat, stok tidak cukup, jadwal bentrok, atau transisi status tidak valid |
| 429 | Rate limit endpoint autentikasi terlampaui (gunakan header `Retry-After`) |

Frontend sebaiknya menampilkan `message` dari response sebagai pesan error kepada pengguna.

## Catatan integrasi

- Setelah membuat draft, simpan `loanRequestId` dari response.
- Upload dokumen menggunakan `loanRequestId` tersebut.
- Panggil endpoint `submit` setelah semua dokumen wajib selesai.
- Jangan mengirim `programId` yang merupakan ID fakultas; ambil ID program dari endpoint programs.
- Jangan mengasumsikan response memiliki properti `data`; response list adalah array langsung.
- Token tidak boleh dicatat ke console atau dikirim ke pihak lain.
