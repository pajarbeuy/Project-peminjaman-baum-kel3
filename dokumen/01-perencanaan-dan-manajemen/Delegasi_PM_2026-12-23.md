# Paket Delegasi Project Manager — Sistem BAUM UKRI

- **Tanggal:** 23 Desember 2026
- **Penyusun:** Project Manager (Pajar) — mengacu pada `.agents/rules/project-manager.md`
- **Branch aktif acuan:** `fitur_ketersediaan_dan_pengajuan_barang` (commit acuan `ca903c1`)
- **Keputusan jadwal resmi:** Tetap menggunakan skema **5 Sprint × 2 Minggu** (tercatat pada `dokumen/01-perencanaan-dan-manajemen/Gantt_Chart_Peminjaman_Sarpras_UKRI_v1_1(2).xlsx`).
- **Catatan sumber eksternal (konfirmasi PM):** Dokumen *Project Plan* dan *sign-off* BAUM (termasuk template surat PDF `22a`) disimpan di lokasi manajemen terpisah; diagram desain sistem UML/ERD (`29c` / `PB-42`) menyatu di dalam dokumen SRS; UAT 37 skenario (`27a–27d`) belum dilaksanakan dan menunggu penyelesaian paket delegasi P0 & P1 ini.

---

## 1. Delegasi P0 — Sona Mardiana (Frontend Engineer)

**Aturan role wajib dibaca:** `.agents/rules/frontend-engineer.md`, `.agents/rules/frontend_rules.md`, `.agents/rules/business_rules.md`, `.agents/rules/git_rules.md`.

### 1.1 Objective and Context
Menutup seluruh celah integrasi kritis Frontend–Backend pasca-merge dan bug QA (`QA-2026-01`, `QA-2026-02`) agar seluruh alur end-to-end di browser benar-benar berjalan terhadap API backend asli (bukan fallback `localStorage`) sebelum sesi UAT 37 skenario.

### 1.2 Relevant Requirements & Acceptance Criteria
1. **Penutupan `QA-2026-01` & Luruskan Endpoint Keputusan Akhir (`BR-04`, `BR-10`, `PB-21`, `PB-22`):**
   - Pada `frontend/src/utils/loanApproval.ts` dan `frontend/src/components/LoanApprovalPanel.tsx`, hapus aksi `approve` untuk role `BAUM_STAFF` pada status `DIPROSES_BAUM` (`BAUM_STAFF` hanya boleh menolak dengan alasan wajib melalui `POST /api/v1/loan-requests/:id/reject` dengan body `{ alasan }`).
   - Untuk role `KABAG_UMUM` pada status `DIPROSES_BAUM`, arahkan tombol **Setujui** dan **Tolak** akhir ke `POST /api/v1/loan-requests/:id/baum-decision` dengan payload `{ keputusan: "SETUJU" }` atau `{ keputusan: "TOLAK", alasan: "..." }` agar pembuatan `surat-pdf` otomatis dan notifikasi `KABIRO` selalu terpicu.
   - Perbarui unit test pada `frontend/test/loan-approval.test.mjs`.
2. **Penutupan `QA-2026-02` & Header Polling Latar Belakang (`frontend/src/services/api.ts`):**
   - Tambahkan mekanisme refresh token otomatis ketika request terautentikasi menerima HTTP `401` (jika `baum.refreshToken` tersedia di `sessionStorage`, panggil `POST /api/v1/auth/refresh` dengan header `Authorization: Bearer <refreshToken>`, simpan `accessToken` & `refreshToken` baru hasil rotasi, lalu ulangi request asli 1 kali; jika refresh juga gagal `401`, bersihkan sesi dan arahkan pengguna kembali ke halaman login dengan pesan yang jelas).
   - Kirim header `x-background-poll: true` pada seluruh request polling latar belakang (notifikasi dan dashboard) agar tidak me-reset timer *sliding idle session timeout* 10 menit di backend.
3. **Integrasi Manajemen Akun TU ke Backend (`23c`, `PB-33`):**
   - Di `frontend/src/utils/tuAccounts.ts` dan `frontend/src/components/TuAccountsPanel.tsx`, ganti path sementara (`/users?role=TU`, `/users/:id`, `/deactivate`, `/activate`) ke kontrak resmi backend:
     - `GET /api/v1/users/tu` (opsional `?fakultasId=...&isActive=true|false`)
     - `POST /api/v1/users/tu` (`{ email, password, namaLengkap, fakultasId }`)
     - `PATCH /api/v1/users/tu/:id` (`{ namaLengkap?, email?, password?, fakultasId? }`)
     - `PATCH /api/v1/users/tu/:id/status` (`{ isActive: boolean }`)
   - Pastikan tidak mengklaim integrasi penuh bila masih menggunakan fallback `localStorage`; tampilkan error API yang jujur saat backend menolak request.
4. **Integrasi Notifikasi Dalam Aplikasi ke DB Backend (`14b`, `PB-25`, `BR-04`):**
   - Di `frontend/src/utils/notifications.ts`, `NotificationBell.tsx`, dan `NotificationCenter.tsx`, sambungkan ke:
     - `GET /api/v1/notifications/unread-count` (dengan header `x-background-poll: true` untuk badge)
     - `GET /api/v1/notifications` (`?unread=true|false&acknowledged=true|false`)
     - `PATCH /api/v1/notifications/:id/read` dan `PATCH /api/v1/notifications/read-all`
     - `PATCH /api/v1/notifications/:id/acknowledge` (tombol **Tandai Diketahui** khusus role `KABIRO`).
5. **Integrasi Dashboard `ETag` + Penanda SLA Menunggu Lama (`20c`, `23d`, `PB-29`, `PB-35`) & Halaman Audit Log (`21c`, `PB-31`):**
   - Sambungkan `DashboardPanel.tsx` ke `GET /api/v1/dashboard` menggunakan header `If-None-Match` (tangani `304 Not Modified` tanpa menimpa state terakhir, kirim `x-background-poll: true` saat polling otomatis) dan tampilkan `pengajuanMelewatiBatasWaktu` (`jumlahMelewatiBatasWaktu`, `batasWaktuTungguJam`) serta `ruangSedangDipakai` / `labSedangDipakai`.
   - Tambahkan tampilan read-only **Audit Log** yang memanggil `GET /api/v1/audit-logs` (filter status, role/pelaku, rentang tanggal `dateFrom`–`dateTo`, dan pagination `page`/`limit`) untuk role staf (`TU`, `BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`).

### 1.3 Allowed Files / Subsystem
- Hanya `frontend/src/**` dan `frontend/test/**`.

### 1.4 Dependencies & API Contracts
- Seluruh endpoint backend di atas sudah aktif pada branch `fitur_ketersediaan_dan_pengajuan_barang` (referensi: Swagger `http://localhost:3000/api/docs` dan controller `loan-requests`, `auth`, `users`, `notifications`, `dashboard`, `audit`).

### 1.5 Explicit Non-Goals
- **Dilarang** mengubah file di `backend/`, migration database, `.github/workflows/`, atau dokumen sumber SRS.
- Tidak perlu menambah library UI/state-management eksternal baru.

### 1.6 Expected Deliverables & Evidence (Required Return Format)
Kembalikan laporan singkat berisi:
1. Ringkasan layar/alur yang diperbarui.
2. Daftar file yang diubah atau ditambah.
3. Daftar endpoint backend yang sudah tersambung (serta catatan bila masih ada asumsi).
4. Perintah dan hasil aktual:
   - `npm run lint` (di `frontend/`)
   - `npx tsc --noEmit -p tsconfig.app.json` (di `frontend/`)
   - `npm test` (di `frontend/`)
   - `npm run build` (di `frontend/`)
5. Risiko, blocker, atau tindak lanjut yang tersisa.

---

## 2. Delegasi P1 — Anggraeni Ghea Saputri (System Analyst)

**Aturan role wajib dibaca:** `.agents/rules/business_rules.md`, `.agents/documentation_rules.md`, `.agents/testing_rules.md`.

### 2.1 Objective and Context
Menutup gap analisis, verifikasi audit, dan dokumen kesiapan UAT serta manual pengguna sebelum pelaksanaan UAT 37 skenario bersama BAUM dan QA (Naufal). Project Plan utama, sign-off BAUM (termasuk template surat PDF `22a`), dan diagram desain UML/ERD di dalam SRS sudah dikonfirmasi selesai oleh PM.

### 2.2 Relevant Requirements & Acceptance Criteria
1. **Verifikasi Kelengkapan Audit Log terhadap `FR-37` & `UAT 35` (Gantt `21b`, `PB-31`):**
   - Verifikasi cakupan pencatatan riwayat perubahan status (`loan_request_status_history`) pada seluruh transisi status (`DRAFT → DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, `DISETUJUI`, `DIKELUARKAN`, `SELESAI`, `DITOLAK`) dan riwayat stok (`stock_movements`: `KELUAR`/`KEMBALI`).
   - Pastikan kelengkapan field `fromStatus`, `toStatus`, `actorId`/`actorName`/`actorRole`, `reason`, dan `createdAt` memenuhi `FR-37` & `UAT 35`.
   - Output: `dokumen/Verifikasi_Audit_Log_FR37_UAT35.md` (matriks verifikasi + daftar temuan bila ada).
2. **Keputusan Tertulis Aturan Kalkulasi Stok Ketersediaan per Tanggal (`K-01` / `BR-06`):**
   - Menindaklanjuti temuan teknis pada `dokumen/03-arsitektur-dan-api/Catatan_Teknis_K01_K02_Stok_dan_Status.md` bagian 1 mengenai potensi *double-counting* barang berstatus `DIKELUARKAN` pada `GET /api/v1/items/availability?date=YYYY-MM-DD`.
   - Tetapkan secara eksplisit rumus resmi stok tersedia per tanggal (apakah status `DIKELUARKAN` dikecualikan dari `jumlahTerpakai` karena sudah masuk `items.jumlahDipinjam`, atau dipisah antara `reserved` dan `borrowed/out`) sebagai dasar perbaikan Backend oleh Azis.
3. **Paket Persiapan UAT 37 Skenario (Gantt `27a`, `PB-38`):**
   - Susun `dokumen/Paket_Persiapan_UAT_37_Skenario.md` berisi pemetaan skenario UAT 1–37 (Lampiran D SRS) ke akun peran uji (tanpa kredensial/PII nyata), prasyarat data master, langkah uji, hasil yang diharapkan, kolom status Lulus/Gagal, dan format Berita Acara UAT untuk sesi bersama BAUM & Naufal (QA).
4. **Manual Pengguna 3 Kelompok Peran (Gantt `29a`, `PB-40`, WBS `8.1`):**
   - Susun `dokumen/Manual_Pengguna_Sistem_BAUM_UKRI.md` (atau `.docx`) berbahasa Indonesia untuk: (a) Peminjam (`MAHASISWA`), (b) `TU` Fakultas, dan (c) Pihak BAUM (`BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`), selaras dengan alur final sistem.
5. **Pembersihan Placeholder Kosong:**
   - Konfirmasi apakah file `dokumen/01-perencanaan-dan-manajemen/Project_Plan.docx` (saat ini berukuran 0 byte) dapat dihapus dari repo atau diganti catatan penunjuk lokasi dokumen Project Plan yang terpisah.

### 2.3 Allowed Files / Subsystem
- Hanya file dokumen di `dokumen/**`.

### 2.4 Dependencies & Reference Contracts
- Mengacu pada `SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx`, `dokumen/03-arsitektur-dan-api/Catatan_Teknis_K01_K02_Stok_dan_Status.md`, dan `dokumen/03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md`.

### 2.5 Explicit Non-Goals
- **Dilarang** mengubah kode di `backend/` atau `frontend/`.
- Tidak perlu menyusun ulang diagram UML/ERD terpisah (sudah di dalam SRS) atau menimpa SRS secara diam-diam.

### 2.6 Expected Deliverables & Evidence (Required Return Format)
Kembalikan laporan singkat berisi:
1. Daftar dokumen yang dibuat/diperbarui di `dokumen/`.
2. Ringkasan hasil verifikasi `FR-37` / `UAT 35` dan keputusan rumus stok `K-01` untuk Azis.
3. Daftar keputusan stakeholder yang masih terbuka (`TBD`), risiko, atau pertanyaan untuk PM.

---

## 3. Delegasi P1 — Muhamad Abdul Azis (Backend Engineer)

**Aturan role wajib dibaca:** `.agents/rules/backend-engineer.md`, `.agents/rules/backend_rules.md`, `.agents/security.md`, `.agents/database_rules.md`, `.agents/rules/git_rules.md`.

### 3.1 Objective and Context
Menutup gap infrastruktur Docker Compose untuk dev/staging (`PB-01`, `PB-19`), memperbaiki potensi *double-counting* stok pada endpoint ketersediaan barang per tanggal, melengkapi hardening HTTP server-side (`PB-37`), dan menyinkronkan dokumentasi kontrak API (`TH-04`, `PB-41`) sebelum deployment staging & UAT.

### 3.2 Relevant Requirements & Acceptance Criteria
1. **Penyediaan `docker-compose.yml` untuk Dev/Staging (Gantt `2b`, `11a`, `PB-01`, `PB-19`):**
   - Buat `docker-compose.yml` di root repository yang menjalankan layanan `mysql` (`mysql:8.0` dengan healthcheck + volume persisten), `backend` (berbasis `backend/Dockerfile`), dan `frontend` (berbasis `frontend/Dockerfile`), selaras dengan `.github/workflows/cd.yml`.
   - Tidak boleh ada password/secret nyata di dalam file (gunakan variabel environment dan contoh aman pada `.env.docker.example` bila diperlukan).
   - Tambahkan panduan singkat cara menjalankan satu perintah `docker compose up` dan migrasi database pada `README.md`.
2. **Perbaikan Potensi Double-Counting Stok pada `ItemsService.findAvailability(date)` (`PB-13`, `BR-06`, `FR-31`):**
   - Di `backend/src/items/items.service.ts` (berkoordinasi dengan keputusan rumus `K-01` dari Ghea), pastikan barang pada pengajuan berstatus `DIKELUARKAN` tidak terhitung ganda antara `items.jumlahDipinjam` dan agregasi `jumlahTerpakai`.
   - Tambahkan unit test di `backend/src/items/items.service.spec.ts` yang memverifikasi skenario `DIAJUKAN`, `DISETUJUI`, `DIKELUARKAN`, `SELESAI`, dan `DITOLAK`.
3. **Hardening Keamanan HTTP Backend (Gantt `25b`, `PB-37`, `.agents/security.md`):**
   - Tambahkan HTTP security headers (misalnya `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`) dengan tetap menjaga Swagger `/api/docs` (non-production) dan CORS `exposedHeaders: ['ETag']` tetap berfungsi.
   - Tambahkan *rate limiting* server-side pada endpoint sensitif (`/api/v1/auth/login`, `/api/v1/auth/register`, `/api/v1/auth/refresh`) dengan respons HTTP `429` dan header `Retry-After` yang kompatibel dengan handler `429` di frontend (`api.ts`), tanpa mengganggu E2E test.
   - *Catatan aturan:* Jika memerlukan dependency baru (`helmet` / `@nestjs/throttler`), catat alasan teknis, ukuran, dan dampaknya terlebih dahulu sesuai `.agents/implementation.md`, atau gunakan middleware/guard ringan tanpa dependency baru.
4. **Sinkronisasi Dokumentasi Kontrak API (`TH-04`, Gantt `29b`, `PB-41`):**
   - Perbarui `dokumen/03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md` agar 100% selaras dengan anotasi Swagger terbaru: `/api/v1/users/tu*`, `/api/v1/notifications*`, `/api/v1/dashboard` (`ETag`, `304`, SLA), `/api/v1/audit-logs`, `/api/v1/labs/availability`, `/api/v1/loan-requests/:id/baum-decision`, `/api/v1/loan-requests/:id/surat-pdf`, dan `/api/v1/auth/refresh` + header `x-background-poll: true`.

### 3.3 Allowed Files / Subsystem
- `docker-compose.yml` (dan `.env.docker.example` jika perlu), `README.md`, `backend/**`, dan `dokumen/03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md`.

### 3.4 Dependencies & Schema Contracts
- Koordinasi singkat dengan Ghea terkait rumusan final `K-01` untuk `ItemsService.findAvailability(date)`.
- Tidak mengubah nama endpoint atau kontrak response yang sudah digunakan Frontend (`P0 Sona`).

### 3.5 Explicit Non-Goals
- **Dilarang** mengubah file di `frontend/`.
- **Dilarang** melakukan migrasi destruktif atau menghapus data/trigger audit yang sudah ada.
- **Dilarang** mengeksekusi deploy produksi (`30a`/`30b`) sebelum UAT selesai dan disetujui PM.

### 3.6 Expected Deliverables & Evidence (Required Return Format)
Kembalikan laporan singkat berisi:
1. Ringkasan implementasi & requirement ID terkait.
2. Daftar file yang dibuat/diubah (serta catatan apakah ada dependency/migration baru).
3. Perintah dan hasil aktual:
   - `npm run lint` (di `backend/`)
   - `npx tsc --noEmit -p tsconfig.build.json` & `npx tsc --noEmit -p tsconfig.test.json`
   - `npm test -- --passWithNoTests --forceExit`
   - `npm run build`
   - `docker compose config` (bila Docker tersedia di mesin)
4. Pertimbangan keamanan, risiko, dan catatan integrasi bagi Frontend/QA.
