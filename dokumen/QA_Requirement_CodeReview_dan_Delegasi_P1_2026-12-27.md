# Requirement dan Skenario QA — Perbaikan Code Review (CR-01..09) & Delegasi P1

**Tanggal:** 27 Desember 2026  
**Branch Acuan:** `fitur_ketersediaan_dan_pengajuan_barang` (commit `2810750`)  
**Target API:** `http://localhost:3000/api/v1`

## Prasyarat Lingkungan Uji

- Jalankan migrasi database terbaru (`npm run migration:run`) dan seed akun staf/fakultas bila menggunakan database baru.
- Siapkan akun uji aktif untuk `MAHASISWA`, `TU`, `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO`.
- Variabel konfigurasi opsional di `backend/.env`:
  - `LOAN_WAIT_SLA_HOURS=24`
  - `SESSION_IDLE_MINUTES=10`
  - `PRIVATE_DOCUMENTS_DIR=storage/private/documents`
  - `AUTH_RATE_LIMIT_MAX=10`, `AUTH_RATE_LIMIT_WINDOW_MS=60000`
- *Catatan cakupan:* Bagian backend `CR-04` (`ItemsService.create()` error mapping) sengaja ditunda sebelum deployment sesuai arahan pengguna. Item sisi frontend (`CR-01` UI di `loanApproval.ts` dan `CR-07` header `x-background-poll: true` di `DashboardPanel.tsx` / `SprintTwo.tsx`) diuji terpisah oleh tim Frontend/QA.

## Daftar Requirement QA

| ID | Referensi | Requirement yang Dapat Diuji |
|---|---|---|
| **QA-CR-01** | CR-01 | `POST /api/v1/loan-requests/:id/approve` hanya mengizinkan role `KABAG_UMUM` (`403` untuk `BAUM_STAFF`, `TU`, `KABIRO`, `MAHASISWA`) dan wajib memvalidasi ketersediaan ruang/lab serta stok barang (`409` bila bentrok/stok kurang) sebelum mengubah status ke `DISETUJUI`. |
| **QA-CR-02** | CR-02, Delegasi Tugas 2 | `GET /api/v1/items/availability?date=YYYY-MM-DD` tidak menghitung ulang status `DIKELUARKAN` pada `jumlahTerpakai` (hanya `DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, `DISETUJUI`), menjamin `stokTersedia >= 0`, dan mengembalikan `400 Bad Request` bila format tanggal tidak sesuai `YYYY-MM-DD`. |
| **QA-CR-03** | CR-03 | `POST /api/v1/loan-requests/:id/documents` memverifikasi magic bytes file (PDF `%PDF-`, JPEG `FF D8 FF`, PNG), menolak file bermime palsu (`400`), menghapus file baru bila transaksi DB gagal, membersihkan record & file lama saat upload ulang `jenis` yang sama, serta tidak mengembalikan `storagePath` pada response. |
| **QA-CR-04** | CR-05 | `GET /api/v1/loan-requests/mine`, `GET /api/v1/loan-requests/tu/faculty`, dan `GET /api/v1/loan-requests/baum` tetap mengembalikan array saat tanpa query pagination (kompatibel mundur), serta mendukung parameter opsional `?page=<>=1>&limit=<1-100>` (`400` jika di luar rentang). |
| **QA-CR-05** | CR-06, Delegasi Tugas 1 | Lokasi penyimpanan dokumen privat dapat dikonfigurasi lewat `PRIVATE_DOCUMENTS_DIR` untuk upload dan unduh privat tanpa mengizinkan path traversal (`403` bila lokasi di luar root privat). `docker-compose.yml` & `.env.docker.example` mendefinisikan layanan `mysql:8.0`, `backend`, dan `frontend` tanpa secret nyata. |
| **QA-CR-06** | CR-07, QA-2026-02 | Request terautentikasi pada sesi aktif memperbarui `lastActivityAt` (bila jeda ≥ 15 detik), sedangkan header `x-background-poll: true` tidak memperpanjang timer idle. Idle > `SESSION_IDLE_MINUTES` (10 menit) atau `POST /api/v1/auth/logout` langsung membatalkan `accessToken` dan `refreshToken` (`401`). |
| **QA-CR-07** | CR-08 | Validasi minimal H-7 pada `POST /api/v1/loan-requests` dan `PATCH /api/v1/loan-requests/:id` menggunakan tanggal kalender WIB (`Asia/Jakarta`), bukan waktu lokal server. |
| **QA-CR-08** | Delegasi Tugas 3 (PB-37) | Setiap respons API menyertakan header `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, dan `Referrer-Policy: strict-origin-when-cross-origin` tanpa memblokir `/api/docs` (non-production) maupun `ETag` CORS. Endpoint `POST /auth/login`, `/auth/register`, dan `/auth/refresh` mengembalikan HTTP `429` + header `Retry-After` saat melebihi `AUTH_RATE_LIMIT_MAX`. |

## Skenario Pengujian

### 1. Otorisasi & Validasi Ketersediaan pada `/approve` (`QA-CR-01`)
1. Siapkan pengajuan berstatus `DIPROSES_BAUM`.
2. Panggil `POST /api/v1/loan-requests/{id}/approve` dengan token `BAUM_STAFF`, `TU`, `KABIRO`, dan `MAHASISWA` → pastikan seluruhnya ditolak **`403`**.
3. Buat kondisi jadwal ruang bentrok atau stok barang tidak mencukupi, lalu panggil `POST /api/v1/loan-requests/{id}/approve` dengan token `KABAG_UMUM` → pastikan ditolak **`409`** dan status tetap `DIPROSES_BAUM`.
4. Uji ulang dengan jadwal & stok tersedia menggunakan token `KABAG_UMUM` → pastikan berhasil **`201`** dengan status `DISETUJUI`.

### 2. Perhitungan Stok Per Tanggal (`QA-CR-02`)
1. Panggil `GET /api/v1/items/availability?date=30-12-2026` → pastikan ditolak **`400`**.
2. Siapkan barang dengan `totalStok = 10`, memiliki 1 peminjaman `DIKELUARKAN` (4 unit, `jumlahDipinjam = 4`), dan 1 pengajuan `DIAJUKAN`/`DISETUJUI` (2 unit pada tanggal `2026-12-30`).
3. Panggil `GET /api/v1/items/availability?date=2026-12-30` → pastikan `jumlahDipinjam = 4`, `jumlahTerpakai = 2`, dan `stokTersedia = 4` (bukan `0` atau negatif). Status `SELESAI` dan `DITOLAK` tidak mengurangi `stokTersedia`.

### 3. Keamanan Upload Dokumen (`QA-CR-03`, `QA-CR-05`)
1. Unggah file teks ber-header palsu (`mimetype: application/pdf` berisi string biasa) ke `POST /api/v1/loan-requests/{id}/documents?jenis=KTM` → pastikan ditolak **`400`**.
2. Unggah file PDF valid (`%PDF-1.4...`) → pastikan berhasil **`201`** dan response JSON **tidak** mengandung field `storagePath`.
3. Unggah ulang dokumen `KTM` valid → pastikan jumlah record `KTM` untuk pengajuan tersebut tetap 1 dan file lama di disk tergantikan bersih.

### 4. Pagination Opsional & Batas H-7 WIB (`QA-CR-04`, `QA-CR-07`)
1. Panggil `GET /api/v1/loan-requests/mine?page=1&limit=5` → pastikan mengembalikan maksimal 5 item; panggil `?page=0` atau `?limit=101` → pastikan **`400`**.
2. Uji `POST /api/v1/loan-requests` dengan `tanggalMulai` = `H+6` berdasarkan kalender WIB → pastikan **`400`**; uji dengan `H+7` WIB → pastikan berhasil **`201`**.

### 5. Keamanan HTTP, Rate Limiting, & Sesi Logout/Idle (`QA-CR-06`, `QA-CR-08`)
1. Panggil `GET /api/v1/health` → periksa keberadaan header respons `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, dan `Referrer-Policy: strict-origin-when-cross-origin`.
2. Kirim `POST /api/v1/auth/login` melebihi `AUTH_RATE_LIMIT_MAX` dalam satu jendela `AUTH_RATE_LIMIT_WINDOW_MS` → pastikan request berikutnya ditolak HTTP **`429`** dengan header **`Retry-After`**.
3. Login, panggil `POST /api/v1/auth/logout`, lalu panggil `GET /api/v1/users/me` memakai `accessToken` sebelum logout → pastikan ditolak **`401`**.
