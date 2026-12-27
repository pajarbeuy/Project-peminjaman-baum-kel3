# Requirement dan Skenario QA — Manajemen Akun TU, SLA Batas Waktu Tunggu, Status Lab, dan Perbaikan BUG-01/BUG-02

**Tanggal:** 19 Desember 2026  
**Cakupan:** Backend API (`http://localhost:3000/api/v1`) pada cabang `fitur_ketersediaan_dan_pengajuan_barang`.

## Tujuan

Memastikan seluruh fitur backend dan perbaikan bug terbaru dapat diuji oleh QA secara terukur, mencakup:
1. Manajemen akun TU per fakultas oleh BAUM.
2. Penanda pengajuan yang melewati batas waktu tunggu (SLA).
3. Status ketersediaan laboratorium yang sedang dipakai dan ringkasan ruang/lab di dashboard.
4. Perbaikan **BUG-01** (pengecekan jadwal tumpang tindih lintas tanggal/timezone dan transaksi konkuren).
5. Perbaikan **BUG-02** (`POST /auth/refresh` dengan token valid dan rotasi refresh token).

## Lingkungan dan Data Uji

- Jalankan migration terbaru (`npm run migration:run`) dan seed fakultas serta akun staf (`npm run seed:staff`).
- Siapkan akun uji `BAUM_STAFF`, `KABAG_UMUM`, `TU`, `KABIRO`, dan `MAHASISWA` aktif beserta data master fakultas, ruang, lab, dan barang.
- Konfigurasi opsional SLA batas waktu tunggu di `.env`: `LOAN_WAIT_SLA_HOURS=24` (default `24` jam jika tidak disetel).
- Gunakan data sintetik; jangan menyimpan kredensial atau token nyata di laporan QA.

## Daftar Requirement

| ID | Kategori | Requirement |
|---|---|---|
| QA-TU-01 | Manajemen Akun TU | `BAUM_STAFF` dan `KABAG_UMUM` dapat melihat daftar (`GET /users/tu`) dan detail (`GET /users/tu/:id`) akun `TU` beserta info fakultasnya, dengan filter opsional `fakultasId` dan `isActive`. |
| QA-TU-02 | Manajemen Akun TU | `BAUM_STAFF` dan `KABAG_UMUM` dapat membuat akun `TU` baru (`POST /users/tu`) dengan `email`, `password` (minimal 8 karakter huruf & angka), `namaLengkap`, dan `fakultasId` valid; role dipaksa `TU` dan password tidak dikembalikan di response. |
| QA-TU-03 | Manajemen Akun TU | `BAUM_STAFF` dan `KABAG_UMUM` dapat memindahkan `fakultasId` / mengubah data akun `TU` (`PATCH /users/tu/:id`) serta mengaktifkan/menonaktifkan akun (`PATCH /users/tu/:id/status`). Akun `TU` yang dinonaktifkan tidak dapat login/refresh. |
| QA-TU-04 | RBAC Akun TU | Role `MAHASISWA`, `TU`, dan `KABIRO` ditolak dengan HTTP `403` saat mengakses seluruh endpoint `/users/tu*`. Email duplikat ditolak `409`, `fakultasId` tidak terdaftar ditolak `400`, dan ID TU tidak ditemukan ditolak `404`. |
| QA-SLA-01 | Batas Waktu Tunggu | Setiap pengajuan berstatus menunggu (`DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`) pada endpoint `loan-requests` dan `dashboard` menyertakan field `melewatiBatasWaktuTunggu`, `durasiMenungguJam`, dan `batasWaktuTungguJam`. |
| QA-SLA-02 | Batas Waktu Tunggu | Pengajuan dengan status menunggu yang melebihi `LOAN_WAIT_SLA_HOURS` (default `24` jam) bernilai `melewatiBatasWaktuTunggu: true` dan muncul pada `pengajuanMelewatiBatasWaktu` serta `jumlahMelewatiBatasWaktu` di `GET /dashboard` (BAUM & TU). Status `DISETUJUI`/`DIKELUARKAN`/`SELESAI`/`DITOLAK` selalu `melewatiBatasWaktuTunggu: false`. |
| QA-LAB-01 | Ruang & Lab Dipakai | `GET /labs?date=YYYY-MM-DD` dan `GET /labs/availability?date=YYYY-MM-DD` menandai lab aktif yang memiliki peminjaman aktif pada tanggal tersebut sebagai `'Sedang Digunakan'` dan selainnya `'Tersedia'`. Format tanggal salah mengembalikan HTTP `409`. |
| QA-LAB-02 | Ruang & Lab Dipakai | `GET /dashboard` untuk role BAUM (`BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`) mengembalikan `saranaSedangDipakai`, `ruangSedangDipakai`, dan `labSedangDipakai` berdasarkan pengajuan berstatus `DISETUJUI` dan `DIKELUARKAN`. |
| QA-BUG01-01 | Jadwal Tumpang Tindih | Pengajuan untuk ruang/lab yang sama pada interval tanggal yang beririsan (termasuk lintas tahun seperti `2026-12-30` durasi 2 hari vs `2026-12-31` durasi 2 hari pada timezone `Asia/Jakarta`) ditolak dengan HTTP `409`. |
| QA-BUG01-02 | Jadwal Bersebelahan | Pengajuan baru yang dimulai tepat pada hari berakhirnya interval sebelumnya (mis. `2026-12-30` durasi 2 hari berakhir sebelum `2027-01-01`, lalu pengajuan baru mulai `2027-01-01`) diperbolehkan karena interval bersifat setengah terbuka (`[tanggalMulai, tanggalMulai + durasiHari)`). |
| QA-BUG02-01 | Refresh Token | `POST /auth/refresh` dengan `Authorization: Bearer <refreshToken>` yang valid dari login/refresh terakhir mengembalikan HTTP `200` dan pasangan `accessToken` + `refreshToken` baru. |
| QA-BUG02-02 | Rotasi Refresh Token | Setelah `POST /auth/refresh` berhasil, `refreshToken` lama ditolak dengan HTTP `401`, sedangkan `refreshToken` baru diterima (`200`). User nonaktif atau token kedaluwarsa ditolak `401`. |

## Skenario Pengujian Utama

### 1. Manajemen Akun TU (`QA-TU-01` s.d. `QA-TU-04`)
1. Login sebagai `BAUM_STAFF`, panggil `GET /api/v1/users/tu`.
2. Buat akun TU baru lewat `POST /api/v1/users/tu` dengan `fakultasId` valid → verifikasi HTTP `201`, `role: "TU"`, `fakultas` terisi, tanpa field `password`.
3. Pindahkan fakultas akun tersebut lewat `PATCH /api/v1/users/tu/{id}` dengan `fakultasId` fakultas lain → verifikasi HTTP `200` dan `fakultas` berubah.
4. Nonaktifkan akun lewat `PATCH /api/v1/users/tu/{id}/status` (`{"isActive": false}`) → coba login dengan akun TU tersebut → verifikasi ditolak (`401`).
5. Akses `GET /api/v1/users/tu` memakai token `MAHASISWA`, `TU`, dan `KABIRO` → verifikasi semuanya ditolak (`403`).

### 2. Penanda Batas Waktu Tunggu & Status Lab (`QA-SLA-01` s.d. `QA-LAB-02`)
1. Panggil `GET /api/v1/labs?date=2026-12-30` saat belum ada booking → status `'Tersedia'`; buat pengajuan aktif untuk lab tersebut pada `2026-12-30` → panggil ulang endpoint → status menjadi `'Sedang Digunakan'`.
2. Panggil `GET /api/v1/dashboard` sebagai `BAUM_STAFF` → verifikasi `ruangSedangDipakai` dan `labSedangDipakai` terpisah sesuai jenis sarana.
3. Uji dengan pengajuan berstatus `DIAJUKAN` / `DIVERIFIKASI_TU` yang berumur > 24 jam (atau set `LOAN_WAIT_SLA_HOURS=1` untuk pengujian) → verifikasi `melewatiBatasWaktuTunggu: true` pada respons list/detail dan tercatat pada `pengajuanMelewatiBatasWaktu` di dashboard.

### 3. Reproduksi & Verifikasi BUG-01 (`QA-BUG01-01` & `QA-BUG01-02`)
1. Login sebagai `MAHASISWA`.
2. Buat pengajuan pertama (`POST /api/v1/loan-requests`) dengan `tanggalMulai: "2026-12-30"`, `durasiHari: 2`, `roomId: "<room-id>"`, lalu kirim (`submit`) hingga status `DIAJUKAN`.
3. Buat pengajuan kedua untuk `<room-id>` yang sama dengan `tanggalMulai: "2026-12-31"`, `durasiHari: 2` → **harus ditolak HTTP `409`**.
4. Buat pengajuan ketiga untuk `<room-id>` yang sama dengan `tanggalMulai: "2027-01-01"`, `durasiHari: 1` → **harus berhasil HTTP `201`**.

### 4. Reproduksi & Verifikasi BUG-02 (`QA-BUG02-01` & `QA-BUG02-02`)
1. Login (`POST /api/v1/auth/login`), simpan `refreshToken` pertama.
2. Panggil `POST /api/v1/auth/refresh` dengan `Authorization: Bearer <refreshToken-1>` → **harus HTTP `200`** dan mengembalikan `refreshToken-2` yang berbeda.
3. Panggil ulang `POST /api/v1/auth/refresh` dengan `Authorization: Bearer <refreshToken-1>` → **harus ditolak HTTP `401`**.
4. Panggil `POST /api/v1/auth/refresh` dengan `Authorization: Bearer <refreshToken-2>` → **harus HTTP `200`**.
