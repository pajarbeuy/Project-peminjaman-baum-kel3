# Laporan Code Review & Matriks Tindak Lanjut PM — Sistem BAUM UKRI

- **Tanggal Review:** 23 Desember 2026
- **Peran Reviewer:** Code Reviewer & Project Manager (mengacu `.agents/rules/code-reviewer.md` dan `.agents/rules/project-manager.md`)
- **Branch & Commit Acuan:** `fitur_ketersediaan_dan_pengajuan_barang` (`ca903c1`)
- **Dimensi Evaluasi:** Functional, Secure, Efficient, Scalable, Maintainable, dan Readable
- **Status Rekomendasi:** **Request changes** *(untuk temuan Critical/High `CR-01` s.d. `CR-04` serta Medium operasional `CR-06` dan `CR-07` sebelum merge akhir ke `main`/produksi)*

---

## 1. Review Scope & Files Inspected

- **Backend (`backend/src/`):**
  - `main.ts`, `app.module.ts`
  - `auth/auth.service.ts`, `auth/auth.controller.ts`, `auth/strategies/jwt.strategy.ts`, `auth/utils/session-idle.util.ts`
  - `loan-requests/loan-requests.controller.ts`, `loan-requests/loan-requests.service.ts`, `loan-requests/approval-letter-pdf.service.ts`
  - `items/items.service.ts`, `rooms/rooms.service.ts`, `labs/labs.controller.ts`
  - `dashboard/dashboard.controller.ts`, `dashboard/dashboard.service.ts`
  - `notifications/notifications.controller.ts`, `notifications/notifications.service.ts`
  - `audit/audit.controller.ts`, `audit/audit.service.ts`
  - `users/users.controller.ts`, `users/users.service.ts`, `users/entities/user.entity.ts`
  - `database/migrations/*`, `Dockerfile`
- **Frontend (`frontend/src/`):**
  - `App.tsx`, `SprintTwo.tsx`, `services/api.ts`
  - `utils/loanApproval.ts`, `utils/security.ts`, `utils/tuAccounts.ts`, `utils/notifications.ts`, `utils/dashboard.ts`
  - `components/*`, `nginx.conf`, `Dockerfile`
- **CI/CD:** `.github/workflows/ci.yml`, `.github/workflows/cd.yml`
- **Baseline Verifikasi Otomatis saat Review:**
  - Backend: `oxlint` 0 error, `tsc` (`tsconfig.build.json` & `tsconfig.test.json`) 0 error, `jest` **18/18 suite lulus (161/161 test)**, `nest build` lulus.
  - Frontend: `eslint` 0 error, `tsc -p tsconfig.app.json` 0 error, `npm test` **75/75 unit test lulus**.

---

## 2. Findings (Diurutkan dari Severity Tertinggi)

### CR-01 — Bypass Validasi Bentrok Jadwal & Stok pada `/approve` + Tombol Setujui `BAUM_STAFF` di UI
- **Severity:** **Critical** *(Functional & Secure)*
- **Location:**
  - `backend/src/loan-requests/loan-requests.service.ts` baris 698–699 (`transition(..., 'approve')`) vs baris 619 (`decideByBaum`)
  - `frontend/src/utils/loanApproval.ts` baris 288–300 (`getAvailableActions`)
- **Problem:**
  1. Backend memiliki dua endpoint persetujuan akhir untuk `KABAG_UMUM`: `POST /api/v1/loan-requests/:id/baum-decision` (`decideByBaum`) dan `POST /api/v1/loan-requests/:id/approve` (`transition`). `decideByBaum` memanggil `assertAvailabilityForDecision(manager, request)` untuk mengunci ruang/lab & item serta memverifikasi ulang bentrok jadwal dan stok. Namun pada `transition(..., 'approve')`, pemeriksaan tersebut **tidak dipanggil** — status langsung diubah menjadi `DISETUJUI`.
  2. Frontend (`loanApproval.ts` baris 288) memanggil `/loan-requests/:id/approve` (jalur tanpa cek ketersediaan ulang) **dan** masih menampilkan tombol **"Setujui pengajuan"** untuk `BAUM_STAFF` (`role === 'BAUM_STAFF' || role === 'KABAG_UMUM'`, temuan `QA-2026-01`).
- **Impact:**
  - Dua pengajuan yang jadwal ruang/lab-nya bentrok atau stoknya sudah berkurang di tengah jalan dapat sama-sama disetujui menjadi `DISETUJUI` bila disetujui dari UI (`backend_rules.md` Bagian 5).
  - `BAUM_STAFF` melihat tombol persetujuan yang bukan haknya (`BR-04`) dan menerima error `403 Forbidden` saat menekan tombol tersebut.
- **Recommendation:**
  - **Backend (Azis):** Panggil `await this.assertAvailabilityForDecision(manager, request)` di cabang `action === 'approve'` pada `transition()`, atau delegasikan `approve()` ke `decideByBaum(..., { keputusan: BaumDecision.SETUJU })` agar hanya ada satu sumber logika persetujuan akhir.
  - **Frontend (Sona):** Hapus `BAUM_STAFF` dari aksi `approve` di `loanApproval.ts` baris 288 dan arahkan keputusan akhir `KABAG_UMUM` ke `POST /api/v1/loan-requests/:id/baum-decision`.
- **Evidence:** `loan-requests.service.ts` baris 619 memanggil `assertAvailabilityForDecision`, sedangkan baris 698–699 langsung menjalankan `request.status = LoanRequestStatus.DISETUJUI;`.

---

### CR-02 — *Double-Counting* Stok `DIKELUARKAN` pada Ketersediaan per Tanggal & Kode HTTP `409` untuk Input Invalid
- **Severity:** **High** *(Functional)*
- **Location:**
  - `backend/src/items/items.service.ts` baris 21–25 (`findAvailability`)
  - `backend/src/rooms/rooms.service.ts` baris 29–31 (`findAvailability`)
- **Problem:**
  1. `ItemsService.findAvailability(date)` menghitung `jumlahTerpakai` dari pengajuan berstatus `'DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI','DIKELUARKAN'`, lalu mengurangi `stokTersedia = row.totalStok - Number(row.jumlahDipinjam) - Number(row.jumlahTerpakai)`. Padahal saat `handover` (`DISETUJUI → DIKELUARKAN`), `moveStock()` (`loan-requests.service.ts` baris 755) sudah menambahkan `item.jumlahDipinjam += detail.jumlah`.
  2. Validasi format parameter `date` (`YYYY-MM-DD`) melempar `ConflictException` (`409`) alih-alih `BadRequestException` (`400`), bertentangan dengan `.agents/api_rules.md`.
- **Impact:** Barang yang sedang berstatus `DIKELUARKAN` dikurangkan **dua kali** sehingga `stokTersedia` yang tampil salah atau bahkan negatif (contoh: total 10, sedang keluar 6 → `10 - 6 - 6 = -2`).
- **Recommendation:** Kecualikan `'DIKELUARKAN'` dari agregasi reservasi `jumlahTerpakai` (atau pisahkan perhitungan sesuai keputusan SA `K-01`), lindungi batas bawah `Math.max(0, ...)`, dan ganti pengecekan format tanggal menjadi `BadRequestException` (`400`).
- **Evidence:** `items.service.ts` baris 23–24 dan `loan-requests.service.ts` baris 755.

---

### CR-03 — Validasi Upload Dokumen Backend Belum Memeriksa *Magic Bytes*, Risiko *Disk/RAM Exhaustion*, & Kebocoran `storagePath`
- **Severity:** **High** *(Secure & Scalable)*
- **Location:**
  - `backend/src/loan-requests/loan-requests.service.ts` baris 502–545 (`addDocument`)
  - `backend/src/loan-requests/loan-requests.controller.ts` baris 561–568 (`uploadDocument`)
- **Problem:**
  1. Pemeriksaan *magic bytes* baru ada di Frontend (`frontend/src/utils/security.ts`). Backend `addDocument` hanya mengecek `allowed.includes(file.mimetype)` yang berasal dari header multipart klien (mudah dipalsukan lewat `curl`).
  2. `addDocument` menulis file ke disk (`writeFile`) sebelum transaksi DB tanpa `unlink` jika transaksi gagal, dan unggahan ulang untuk `jenis` dokumen yang sama tidak mengganti/menghapus file lama. Penggunaan `memoryStorage()` juga menahan hingga 10 MB di RAM per request paralel.
  3. `return savedDoc;` mengembalikan entity mentah `LoanDocument` termasuk path internal `storagePath` (`storage/private/documents/<uuid>`) ke klien, melanggar `.agents/api_rules.md` dan `.agents/architecture.md`.
- **Impact:** Penyerang dengan akun `MAHASISWA` dapat mengunggah file non-PDF/script dengan header `Content-Type: application/pdf`, memenuhi kapasitas disk melalui unggahan berulang pada satu draft, serta melihat struktur penyimpanan internal server.
- **Recommendation:**
  - Validasi *magic bytes* buffer di backend (`%PDF-` untuk PDF, `FF D8 FF` untuk JPEG, `89 50 4E 47 0D 0A 1A 0A` untuk PNG).
  - Ganti dokumen lama dengan `jenis` yang sama pada `loanRequestId` tersebut (hapus file fisik lama; lakukan `unlink` file baru pada blok `catch` bila simpan DB gagal).
  - Petakan respons `addDocument` ke DTO bersih tanpa kolom `storagePath`.
- **Evidence:** `loan-requests.service.ts` baris 514 (`if (!allowed.includes(file.mimetype))`) dan baris 543 (`return savedDoc;`).

---

### CR-04 — Belum Ada Rate Limiting & HTTP Security Headers di Server + `catch` Buta pada `ItemsService.create`
- **Severity:** **High** *(Secure & Maintainable)*
- **Location:**
  - `backend/src/main.ts` baris 7–31
  - `backend/src/items/items.service.ts` baris 26 (`create`)
- **Problem:**
  1. Rate limiting baru dipasang di browser (`createClientRateLimiter` pada `App.tsx` & `SprintTwo.tsx`), belum ada rate limiter di server pada `/api/v1/auth/login`, `/auth/register`, dan `/auth/refresh` — padahal `bcrypt` 12 rounds memakan ~250 ms CPU per request. HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) juga belum dipasang di `main.ts`.
  2. `ItemsService.create` menangkap semua exception secara buta (`catch { throw new ConflictException('Kode barang sudah digunakan.'); }`), melanggar `.agents/rules/backend_rules.md` Bagian 6 (*"Jangan menelan error database"*).
- **Impact:** Endpoint autentikasi rentan *brute-force* dan *CPU exhaustion* bila ditembak langsung; error infrastruktur MySQL pada `POST /items` tersamarkan menjadi error `409`.
- **Recommendation:** Tambahkan rate limiting per IP (`429` + `Retry-After`) pada endpoint autentikasi sensitif serta middleware HTTP security headers di `main.ts`. Pada `ItemsService.create`, periksa kode error duplikat MySQL (`ER_DUP_ENTRY`) sebelum melempar `ConflictException`, dan propagasikan error lainnya.
- **Evidence:** `main.ts` baris 7–31 dan `items.service.ts` baris 26.

---

### CR-05 — Query Daftar Tanpa Pagination (*Unbounded Lists*), Hidrasi Rangkap 3 di Dashboard, & Pola Array `O(N²)`
- **Severity:** **Medium** *(Efficient & Scalable)*
- **Location:**
  - `backend/src/items/items.service.ts` baris 29 (`movementsList`)
  - `backend/src/loan-requests/loan-requests.service.ts` baris 298–364 (`findMine`, `findTuFacultyRequests`, `findBaumRequests`) & baris 803–804 (`hydrateLoanRequests`)
  - `backend/src/dashboard/dashboard.service.ts` baris 146–150 (`getBaumDashboard`)
  - `frontend/src/SprintTwo.tsx` baris 127 (`MasterData`)
- **Problem:**
  1. `movementsList()`, `findBaumRequests()`, `findTuFacultyRequests()`, dan `findMine()` memuat seluruh isi tabel tanpa `LIMIT`/pagination (berbeda dengan `AuditService` yang sudah berpaginasi).
  2. `DashboardService.getBaumDashboard` memanggil `hydrateRequests()` **3 kali paralel** untuk subset dari `activeRequests` yang saling beririsan (pengajuan `DIKELUARKAN` dihidrasi dua kali).
  3. Di `hydrateLoanRequests` (baris 803–804) pengelompokan map memakai spread array `[...(map.get(id) ?? []), item]` (`O(N²)` alokasi), dan pencarian tabel di `SprintTwo.tsx` baris 127 memanggil `JSON.stringify(entry)` pada tiap baris.
- **Impact:** Saat volume pengajuan dan histori stok tumbuh per semester, pemakaian memori, ukuran payload JSON, dan beban MySQL akan meningkat drastis dan berisiko melewati target `NFR-01` (< 3 dtk) / `NFR-02` (< 5 dtk).
- **Recommendation:** Tambahkan `limit`/pagination opsional pada endpoint daftar & histori stok; hidrasi `activeRequests` di `DashboardService` cukup 1 kali lalu saring di memori; ubah spread di loop menjadi `.push()`; dan ganti `JSON.stringify` di `MasterData` dengan pencarian field eksplisit (`nama`, `kode`, `kategori`, `pengelola`).
- **Evidence:** `dashboard.service.ts` baris 146–150, `items.service.ts` baris 29, dan `loan-requests.service.ts` baris 803–804.

---

### CR-06 — Penyimpanan Berkas Lokal Container Tanpa Konfigurasi Volume Persisten
- **Severity:** **Medium** *(Scalable & Operational)*
- **Location:**
  - `backend/src/loan-requests/loan-requests.service.ts` baris 507–509
  - `backend/src/loan-requests/approval-letter-pdf.service.ts` baris 34–39
  - `backend/Dockerfile` & `.github/workflows/cd.yml` baris 155–158
- **Problem:** Path penyimpanan berkas di-hardcode ke `process.cwd()/storage/private/...` di dalam filesystem container.
- **Impact:**
  1. Saat container backend diperbarui lewat `docker compose up -d` pada CD, seluruh berkas KTM/Surat Bidang 3 yang diunggah mahasiswa akan hilang jika tidak dipasang *persistent volume* di `docker-compose.yml`.
  2. Membatasi *horizontal scaling* (>1 replica backend) karena file hanya ada di disk container lokal.
- **Recommendation:** Gunakan variabel environment `PRIVATE_STORAGE_DIR` (default `./storage/private`), wajib mount persistent volume untuk direktori tersebut pada `docker-compose.yml`, dan pertimbangkan abstraksi `StorageService` agar siap bermigrasi ke object storage (S3/MinIO) saat dibutuhkan.
- **Evidence:** `loan-requests.service.ts` baris 507–509 dan `approval-letter-pdf.service.ts` baris 34–39.

---

### CR-07 — Polling Frontend Mereset Idle Timeout Backend & Menarik Payload Hidrasi Penuh
- **Severity:** **Medium** *(Efficient & Functional)*
- **Location:**
  - `frontend/src/SprintTwo.tsx` baris 1201–1211
  - `backend/src/auth/strategies/jwt.strategy.ts` baris 50–56
- **Problem:** Polling notifikasi (30 dtk) dan dashboard (4 dtk) di Frontend belum mengirim header `x-background-poll: true` serta masih menarik seluruh daftar pengajuan terhidrasi (`/loan-requests/baum` atau `/loan-requests/tu/faculty`) alih-alih `GET /api/v1/notifications/unread-count`.
- **Impact:** `JwtStrategy` terus mengeksekusi `UPDATE users SET lastActivityAt = ...` setiap ≥15 detik selama tab terbuka sehingga *10-minute idle auto-logout* (`QA-2026-02`) tidak pernah aktif di browser, sekaligus memicu beban query MySQL yang tidak perlu.
- **Recommendation:** Terapkan pada **Delegasi P0 Sona**: kirim `x-background-poll: true` pada semua polling otomatis dan gunakan `GET /api/v1/notifications/unread-count` untuk badge notifikasi.
- **Evidence:** `jwt.strategy.ts` baris 50 memeriksa `req.headers['x-background-poll'] === 'true'`, sementara `frontend/src/services/api.ts` dan `SprintTwo.tsx` belum mengirim header tersebut.

---

### CR-08 — Ketergantungan Zona Waktu OS Server pada Validasi `H-7`
- **Severity:** **Medium** *(Functional / Edge Case)*
- **Location:** `backend/src/loan-requests/loan-requests.service.ts` baris 60–63 (`create`) dan baris 177–182 (`update`).
- **Problem:** Perhitungan `H-7` menggunakan `new Date(); today.setHours(0, 0, 0, 0)` yang bergantung pada timezone OS. Image `node:22-alpine` di Docker/CI berjalan dalam **UTC**, sedangkan operasional kampus UKRI berada di **WIB (`Asia/Jakarta`, UTC+7)**.
- **Impact:** Antara pukul `00:00–06:59 WIB`, server container UTC masih menghitung "hari ini" sebagai hari kemarin sehingga batas `H-7` meleset 1 hari dibanding browser pengguna.
- **Recommendation:** Buat helper tanggal terpusat berbasis `APP_TIMEZONE` (default `Asia/Jakarta`) dan hitung selisih hari dengan `Date.UTC` agar deterministik di lokal maupun container cloud.
- **Evidence:** `loan-requests.service.ts` baris 60–63.

---

### CR-09 — *God Files*, Duplikasi Helper, Baris Minified, & `console.log`
- **Severity:** **Low** *(Maintainable & Readable)*
- **Location:**
  - `frontend/src/SprintTwo.tsx` (1.534 baris)
  - `backend/src/loan-requests/loan-requests.service.ts` (1.077 baris, 13 dependency di constructor)
  - `backend/src/items/items.service.ts` baris 23–29 (method 1 baris >450 karakter)
  - `backend/src/main.ts` baris 56–57 (`console.log`)
- **Problem:**
  1. `SprintTwo.tsx` menggabungkan `MasterData`, `Availability`, `NewLoan`, routing 13 halaman, polling notifikasi, dan toast dalam satu file besar.
  2. `LoanRequestsService` menyatukan CRUD, penyimpanan berkas fisik, state machine approval, mutasi stok, hidrasi laporan, dan generasi PDF dalam satu service 1.077 baris, serta menduplikasi `getTuFaculty()` (juga ada di `AuditService`) dan hidrasi (juga ada di `DashboardService`).
  3. `ItemsService` menulis method dan query SQL dalam 1 baris padat sehingga sulit dibaca saat review diff; `main.ts` masih memakai `console.log` alih-alih NestJS `Logger` (`.agents/rules/backend_rules.md` Bagian 9).
- **Recommendation (Non-blocking / Bertahap pasca-UAT):** Format `ItemsService` dengan Prettier (`npm run format`) dan ganti `console.log` di `main.ts` dengan `Logger`; setelah UAT selesai, pecah `MasterData`/`Availability`/`NewLoan` dari `SprintTwo.tsx` ke `frontend/src/components/` dan ekstrak `LoanHydrationService` serta `DocumentStorageService` di backend.

---

## 3. Missing Tests & Verification Gaps
1. **Contract/Unit Test `POST /loan-requests/:id/approve`:** Belum ada pengujian penolakan approval saat jadwal bentrok atau stok tidak mencukupi (`CR-01`).
2. **Unit Test `ItemsService.findAvailability(date)`:** Belum ada `items.service.spec.ts` yang menguji kombinasi `DISETUJUI` vs `DIKELUARKAN` agar bebas *double-counting* (`CR-02`).
3. **Security Test Upload Backend:** Belum ada tes yang mengunggah payload non-PDF dengan header palsu `application/pdf` serta memastikan `storagePath` tidak muncul di respons JSON (`CR-03`).
4. **Playwright Browser E2E (`PB-36`):** Belum tersedia di repository untuk menguji integrasi penuh UI React → NestJS → MySQL.

---

## 4. Positive Observations
- **Proteksi Konkurensi & Transaksi:** Penggunaan transaksi TypeORM dan `pessimistic_write` row-level locking pada `create`, `update`, `decideByBaum`, dan `moveStock` (`handover`/`return`) sudah kuat dalam mencegah *race condition* stok.
- **Keamanan Data Inti & Audit:** Trigger immutable MySQL pada `loan_request_status_history`, `select: false` pada kolom kredensial, pre-hash SHA-256 sebelum `bcrypt` pada rotasi refresh token, proteksi path traversal `startsWith(storageRoot + sep)`, *code splitting* `React.lazy`, dan pagination `AuditService` sudah mengikuti praktik rekayasa yang baik.

---

## 5. Overall Recommendation & Matriks Tindak Lanjut PM

- **Keputusan Code Reviewer:** **`Request changes`** — selesaikan seluruh temuan **Critical/High (`CR-01` s.d. `CR-04`)** serta **Medium operasional (`CR-06`, `CR-07`)** sebelum merge akhir ke `main`/produksi. Temuan `CR-05`, `CR-08`, dan `CR-09` dapat dijalankan bertahap.

| ID | Severity | Aspek | PIC | Prioritas PM | Keterkaitan dengan `Delegasi_PM_2026-12-23.md` |
|---|---|---|---|---|---|
| `CR-01` (FE) | Critical | Functional, Secure | **Sona (FE)** | **P0** | Sudah tercakup di Delegasi P0 Sona |
| `CR-01` (BE) | Critical | Functional, Secure | **Azis (BE)** | **P0/P1** | Tambahan wajib untuk Azis (`transition` `'approve'` → cek `assertAvailabilityForDecision`) |
| `CR-02` | High | Functional | **Azis (BE)** | **P1** | Sudah tercakup di Delegasi P1 Azis (+ ubah status error format tanggal ke `400`) |
| `CR-03` | High | Secure, Scalable | **Azis (BE)** | **P1** | Tambahan wajib untuk Azis (magic bytes, replace/unlink dokumen, sembunyikan `storagePath`) |
| `CR-04` | High | Secure, Maintainable | **Azis (BE)** | **P1** | Sudah tercakup di Delegasi P1 Azis (+ spesifikkan `ER_DUP_ENTRY` pada `ItemsService.create`) |
| `CR-06` | Medium | Scalable | **Azis (BE)** | **P1** | Selaras tugas `docker-compose.yml` di Delegasi P1 Azis (wajib persistent volume `storage/private`) |
| `CR-07` | Medium | Efficient, Functional | **Sona (FE)** | **P0** | Sudah tercakup di Delegasi P0 Sona (`x-background-poll: true` & `/notifications/unread-count`) |
| `CR-08` | Medium | Functional | **Azis (BE)** | **P1/P2** | Normalisasi timezone `Asia/Jakarta` pada validasi `H-7` |
| `CR-05`, `CR-09` | Medium / Low | Scalable, Maintainable | **Azis & Sona** | **P2** | Backlog polishing bertahap / pasca-UAT |
| Gap Tes #1–#4 | High | Verification | **Azis, Sona, Naufal (QA)** | **P1** | Unit test per perbaikan oleh BE/FE + E2E Playwright / UAT oleh QA |

---

## 6. Limitations of This Review
- Review ini dilakukan berbasis inspeksi kode sumber statis dan eksekusi unit test/lint/typecheck/build (`161/161` tes Backend, `75/75` tes Frontend); belum mencakup *load testing* konkurensi tinggi pada MySQL maupun *dynamic penetration testing* pada lingkungan staging/produksi.
