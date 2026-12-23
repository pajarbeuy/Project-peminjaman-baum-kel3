# Requirement dan Skenario QA — Perbaikan QA-2026-01 & QA-2026-02

**Tanggal:** 22 Desember 2026  
**Target API:** `http://localhost:3000/api/v1`

## Prasyarat Lingkungan QA

- Jalankan migrasi database terbaru: `npm run migration:run` di `backend/` (memastikan kolom `users.lastActivityAt` sudah tersedia).
- Siapkan akun uji aktif untuk role `MAHASISWA`, `TU`, `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO`.
- Untuk menguji batas waktu idle lebih cepat di lingkungan QA tanpa menunggu 10 menit penuh, variabel environment `SESSION_IDLE_MINUTES` dapat disetel (misalnya `SESSION_IDLE_MINUTES=1`), lalu kembalikan ke `10` (default) untuk verifikasi akhir.

## Daftar Requirement QA

| ID | Referensi Bug | Requirement yang Dapat Diuji |
|---|---|---|
| **QA-REQ-01** | QA-2026-01 | Hanya `KABAG_UMUM` yang dapat menyetujui pengajuan akhir melalui `POST /api/v1/loan-requests/:id/approve` saat status `DIPROSES_BAUM`. |
| **QA-REQ-02** | QA-2026-01 | Role `BAUM_STAFF`, `TU`, `KABIRO`, dan `MAHASISWA` ditolak dengan HTTP `403 Forbidden` saat memanggil `POST /api/v1/loan-requests/:id/approve`, dan status pengajuan tidak berubah. |
| **QA-REQ-03** | QA-2026-02 | Pengguna yang login dan terus melakukan aktivitas API (jeda antar aktivitas ≤ 10 menit) **tidak** otomatis logout dan tetap mendapat HTTP `200` melewati menit ke-10 sejak login. |
| **QA-REQ-04** | QA-2026-02 | Pengguna yang tidak melakukan aktivitas API selama **> 10 menit** otomatis keluar: request berikutnya ditolak dengan HTTP `401`, sesi (`hashedRefreshToken` dan `lastActivityAt`) dihapus dari database, dan token lama tidak dapat dipakai lagi. |
| **QA-REQ-05** | QA-2026-02 | Request polling otomatis yang menyertakan header `x-background-poll: true` tetap berfungsi selama sesi aktif, namun **tidak** memperpanjang timer idle 10 menit. |
| **QA-REQ-06** | QA-2026-02 | `POST /api/v1/auth/refresh` dengan `Authorization: Bearer <refreshToken>` yang valid saat sesi aktif mengembalikan HTTP `200` dan pasangan token baru; penggunaan ulang `<refreshToken>` lama ditolak dengan HTTP `401`. |
| **QA-REQ-07** | QA-2026-02 | Setelah `POST /api/v1/auth/logout`, baik `accessToken` maupun `refreshToken` sebelumnya langsung ditolak dengan HTTP `401`. |

## Skenario Uji QA

### Skenario 1 — Otorisasi Persetujuan Akhir (`QA-REQ-01`, `QA-REQ-02`)
1. Siapkan satu pengajuan berstatus `DIPROSES_BAUM`.
2. Kirim `POST /api/v1/loan-requests/{id}/approve` menggunakan token `BAUM_STAFF` → pastikan menerima HTTP **`403`** dan status pengajuan tetap `DIPROSES_BAUM`.
3. Ulangi dengan token `TU`, `KABIRO`, dan `MAHASISWA` → masing-masing menerima HTTP **`403`**.
4. Kirim `POST /api/v1/loan-requests/{id}/approve` menggunakan token `KABAG_UMUM` → pastikan menerima HTTP **`200`/`201`** dan status pengajuan berubah menjadi `DISETUJUI`.

### Skenario 2 — Sesi Tetap Aktif Saat Ada Aktivitas (`QA-REQ-03`)
1. Login melalui `POST /api/v1/auth/login` pada `t = 0`, simpan `accessToken`.
2. Pada `t = 6 menit` (atau > 50% `SESSION_IDLE_MINUTES`), panggil `GET /api/v1/users/me` dengan `accessToken` → pastikan menerima HTTP **`200`**.
3. Pada `t = 12 menit` (melewati 10 menit sejak login, tetapi hanya 6 menit sejak aktivitas terakhir), panggil lagi `GET /api/v1/users/me` dengan `accessToken` yang sama → pastikan tetap menerima HTTP **`200`** (tidak logout sendiri).

### Skenario 3 — Auto-Logout Setelah 10 Menit Tanpa Aktivitas (`QA-REQ-04`, `QA-REQ-05`)
1. Login dan catat waktu aktivitas terakhir.
2. Diamkan sesi tanpa aktivitas user selama **> 10 menit** (jika mengirim polling, pastikan memakai header `x-background-poll: true`).
3. Panggil `GET /api/v1/users/me` atau `POST /api/v1/auth/refresh` setelah melewati 10 menit → pastikan menerima HTTP **`401`**.
4. Pastikan panggilan ulang dengan `accessToken` maupun `refreshToken` yang sama tetap ditolak **`401`** sampai user login ulang.

### Skenario 4 — Refresh Token & Logout (`QA-REQ-06`, `QA-REQ-07`)
1. Login, simpan `accessToken1` dan `refreshToken1`.
2. Dalam kondisi sesi aktif (≤ 10 menit idle), panggil `POST /api/v1/auth/refresh` dengan `Authorization: Bearer <refreshToken1>` → pastikan HTTP **`200`** dan menerima `accessToken2` + `refreshToken2`.
3. Panggil ulang `POST /api/v1/auth/refresh` dengan `refreshToken1` → pastikan HTTP **`401`**.
4. Panggil `POST /api/v1/auth/logout` dengan `accessToken2` → pastikan HTTP **`200`**.
5. Panggil `GET /api/v1/users/me` dengan `accessToken2` → pastikan HTTP **`401`**.
