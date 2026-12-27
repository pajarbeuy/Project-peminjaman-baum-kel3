# Laporan Verifikasi PM & Code Review — Pekerjaan Backend P1 (27 Desember 2026)

- **Tanggal Review:** 27 Desember 2026
- **Peran Reviewer:** Project Manager & Code Reviewer (mengacu `../../.agents/rules/project-manager.md` dan `../../.agents/rules/code-reviewer.md`)
- **Rentang Commit yang Direview:** `ca903c1..2810750` (16 file, `+1011 / -102` baris, sudah tergabung di `main` PR #19 & PR #20)
- **PIC Backend:** Muhamad Abdul Azis
- **Keputusan Code Review:** **Approved (dengan catatan pra-produksi minor `CR-27-03`)** *(kedua temuan High `CR-27-01` dan `CR-27-02` telah diselesaikan & diverifikasi pada 28 Desember 2026; total 20/20 suite, 173/173 test lulus, `oxlint` 0 warning/0 error)*

---

## 1. Review Scope & Verifikasi Bukti Otomatis

Seluruh pemeriksaan berikut dijalankan ulang secara independen di lingkungan lokal pada commit `2810750` / `3d19e4e`:

| Pemeriksaan | Perintah | Hasil Terverifikasi |
|---|---|---|
| Static Lint | `npm run lint` (`oxlint src/ test/`) | **Lulus** — `0 warnings, 0 errors` (131 file) |
| Typecheck Build | `npx tsc --noEmit -p tsconfig.build.json` | **Lulus** (exit code 0) |
| Typecheck Test | `npx tsc --noEmit -p tsconfig.test.json` | **Lulus** (exit code 0) |
| Unit & Contract Tests | `npm test -- --passWithNoTests --forceExit` | **Lulus** — **20/20 suites, 171/171 tests passed** |
| Dependency Baru | Inspeksi `backend/package.json` | **0 dependency baru** (terkonfirmasi) |

### Verifikasi Klaim Laporan Backend (`CR-01` s.d. `CR-09` & Delegasi P1)

| Item | Klaim Laporan | Hasil Verifikasi Kode | Status PM |
|---|---|---|---|
| `CR-01` (BE) | `/approve` khusus `KABAG_UMUM` & cek ketersediaan ulang | Terbukti: `loan-requests.service.ts#L761` memanggil `assertAvailabilityForDecision(manager, request)` di dalam transaksi | **Terverifikasi Selesai (BE)** *(FE masih di P0 Sona)* |
| `CR-02` & P1 Tugas 2 | Perbaiki double-count `DIKELUARKAN` + `400` + unit test | Terbukti: `items.service.ts` mengecualikan `DIKELUARKAN`, `Math.max(0, ...)`, `BadRequestException` `400`, dan `items.service.spec.ts` lulus | **Terverifikasi Selesai** |
| `CR-03` | Magic bytes PDF/JPEG/PNG, replace/unlink, sembunyikan `storagePath` | Terbukti: `hasValidDocumentSignature`, `unlink` saat gagal/replace, dan return `Omit<LoanDocument, 'storagePath'>` | **Terverifikasi Selesai** |
| `CR-04` & P1 Tugas 3 | Security headers + rate limit `429` (`ItemsService.create` ditunda) | Terbukti: `http-security.middleware.ts` + `http-security.middleware.spec.ts` lulus; `ItemsService.create` dicatat sebagai pending pra-produksi | **Selesai Sebagian (Sesuai Arahan)** |
| `CR-05` | Pagination `/mine`, `/tu/faculty`, `/baum` + hidrasi 1x + grouping `O(n)` | Hidrasi 1x di `DashboardService`, grouping `.push()` `O(n)`, serta fix DTO pagination `/baum` (`CR-27-01`) + uji HTTP `ValidationPipe` telah lulus | **Terverifikasi Selesai** |
| `CR-06` & P1 Tugas 1 | `PRIVATE_DOCUMENTS_DIR` + `docker-compose.yml` + `.env.docker.example` + `README.md` | `docker-compose.yml`, named volumes, `.env.docker.example`, serta `src/database/data-source.ts` terkompilasi + `migration:run:prod` (`CR-27-02`) telah terverifikasi via `node` | **Terverifikasi Selesai** |
| `CR-07` (BE) | `JwtStrategy` menghormati `x-background-poll: true` & invalidasi logout/idle | Terbukti pada `jwt.strategy.ts` & `auth.session.spec.ts` | **Siap di Backend** *(FE di P0 Sona)* |
| `CR-08` | Validasi `H-7` WIB (`Asia/Jakarta`) | Terbukti: `assertMinimumAdvanceDaysWib()` memakai `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' })` + `Date.UTC` | **Terverifikasi Selesai** |
| `CR-09` & P1 Tugas 4 | NestJS `Logger('Bootstrap')` & sinkronisasi `API_Backend_Untuk_Frontend.md` | Terbukti di `main.ts` dan `../03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md` | **Terverifikasi Selesai** |

---

## 2. Temuan Baru Hasil Code Review (`ca903c1..2810750`)

### [HIGH · SELESAI 28 DES 2026] CR-27-01 — Regresi HTTP `400 Bad Request` pada `GET /api/v1/loan-requests/baum?page=1&limit=20`
- **Severity:** **High** *(Functional Regression)*
- **Location:**
  - `backend/src/loan-requests/loan-requests.controller.ts` baris 224–228 (`findBaumRequests`)
  - `backend/src/loan-requests/dto/list-baum-loan-requests-query.dto.ts` baris 14–23 (`ListBaumLoanRequestsQueryDto`)
  - `backend/src/main.ts` baris 27–31 (`ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`)
- **Problem:** `findBaumRequests` mendeklarasikan `@Query() query: ListBaumLoanRequestsQueryDto` bersama `@Query('page')` dan `@Query('limit')`. Karena `ValidationPipe` global mengaktifkan `forbidNonWhitelisted: true`, seluruh objek query HTTP divalidasi terhadap `ListBaumLoanRequestsQueryDto` yang hanya mendeklarasikan `status`. Akibatnya setiap permintaan HTTP `GET /api/v1/loan-requests/baum?page=1&limit=20` akan ditolak dengan **`400 Bad Request`** (`property page should not exist`, `property limit should not exist`).
- **Impact:** Fitur pagination `CR-05` pada endpoint antrean BAUM tidak dapat digunakan lewat HTTP sama sekali (unit test `loan-requests.controller.spec.ts` tidak menangkapnya karena memanggil method controller secara langsung tanpa HTTP `ValidationPipe`).
- **Recommendation:** Tambahkan properti opsional `page` dan `limit` (dengan dekorator `@IsOptional()`) ke `ListBaumLoanRequestsQueryDto`, lalu hapus parameter `@Query('page')` dan `@Query('limit')` terpisah. Tambahkan 1 test E2E / Supertest untuk `GET /api/v1/loan-requests/baum?page=1&limit=10`.
- **Evidence:** `list-baum-loan-requests-query.dto.ts` hanya memiliki field `status`, sementara `main.ts` mengaktifkan `forbidNonWhitelisted: true`.

---

### [HIGH · SELESAI 28 DES 2026] CR-27-02 — Perintah Migrasi Docker di `README.md` (dan `cd.yml`) Gagal di Dalam Image Produksi `backend/Dockerfile`
- **Severity:** **High** *(Deployment / Infrastructure)*
- **Location:**
  - `README.md` baris 86
  - `backend/Dockerfile` baris 12–20 (Stage `production`)
  - `.github/workflows/cd.yml` baris 153
- **Problem:** Stage 2 (`production`) di `backend/Dockerfile` menjalankan `npm ci --omit=dev` (sehingga `tsx` yang ada di `devDependencies` tidak terpasang di container) dan hanya menyalin `./dist` (tidak menyalin `data-source.ts` maupun `src/database/migrations/*.ts`). Padahal `README.md` baris 86 menginstruksikan `docker compose --env-file .env.docker exec backend node_modules/.bin/tsx node_modules/typeorm/cli.js migration:run -d data-source.ts`, dan `cd.yml` memanggil `npm run migration:run`.
- **Impact:** Deployment staging/produksi berbasis `docker-compose.yml` atau `cd.yml` akan gagal pada tahap migrasi database (`tsx: not found` / `data-source.ts` tidak ditemukan).
- **Recommendation:** Kompilasi `data-source.ts` dan `src/database/migrations/*.ts` ke dalam `dist/` (atau tambahkan skrip `migration:run:prod` memakai `node node_modules/typeorm/cli.js migration:run -d dist/data-source.js`) dan selaraskan perintah di `README.md` serta `cd.yml`.
- **Evidence:** `backend/Dockerfile#L16-L19` hanya berisi `RUN npm ci --omit=dev` dan `COPY --from=builder /app/dist ./dist`.

---

### [MEDIUM] CR-27-03 — Rate Limiter Auth di Belakang Reverse Proxy (`trust proxy`), `.gitignore` `.env.docker.example`, & Sisa Pra-Produksi
- **Severity:** **Medium** *(Operational Security & Maintainability)*
- **Location:**
  - `backend/src/common/middleware/http-security.middleware.ts` baris 63
  - `backend/src/main.ts` baris 12
  - `.gitignore` baris 6–8
  - `backend/src/items/items.service.ts` baris 41 & 44
- **Problem:**
  1. `createAuthRateLimitMiddleware` mengidentifikasi klien memakai `req.ip || req.socket?.remoteAddress`. Jika backend berjalan di belakang Nginx reverse proxy (`docker-compose.yml` / staging) tanpa konfigurasi `trust proxy` (`TRUST_PROXY=1`), semua pengguna kampus berbagi 1 alamat IP proxy sehingga 10 percobaan login lintas pengguna dalam 1 menit akan memblokir seluruh kampus dengan `429`.
  2. `.gitignore` memiliki pola `.env.*` dan `!.env.example`, tetapi belum menambahkan `!.env.*.example` untuk `.env.docker.example`.
  3. Sesuai catatan transparan pada laporan Azis, error mapping spesifik `ER_DUP_ENTRY` pada `ItemsService.create()` (`CR-04`) dan pagination pada `ItemsService.movementsList()` masih ditunda untuk diselesaikan sebelum rilis produksi.
- **Recommendation:** Tambahkan dukungan opsional `if (process.env.TRUST_PROXY === '1') app.getHttpAdapter().getInstance().set('trust proxy', 1);` di `main.ts`, tambahkan `!.env.*.example` di `.gitignore`, dan selesaikan `ItemsService.create()` sebelum go-live.

---

## 3. Dampak ke Gantt Chart (Diperbarui per 28 Desember 2026)

Berdasarkan bukti terverifikasi di atas (termasuk penutupan `CR-27-01` & `CR-27-02`), file `../01-perencanaan-dan-manajemen/Gantt_Chart_Peminjaman_Sarpras_UKRI_v1_1(2).xlsx` telah diperbarui:
- **Gantt Sub-task naik:** `2b` (`50% → 100%`), `7b` (`90% → 100%`), `11a` (`50% → 85%`), `25a` (`50% → 85%`), `25b` (`75% → 90%`), `28b` (`75% → 90%`), `29b` (`90% → 100%`).
- **Sprint Backlog selesai (+3 item):** `PB-01` (`Berjalan → Selesai`), `PB-13` (`Berjalan → Selesai`), dan `PB-41` (`Berjalan → Selesai`).
- **Total terbaru:** Progres Gantt **`80%`**; Sprint Backlog **`26/45 item selesai` (`92/155 SP` — `59%`)**.

---

## 4. Next Action PM
1. **Sona (Frontend — P0 Berjalan):** Lanjutkan eksekusi `../01-perencanaan-dan-manajemen/Delegasi_PM_2026-12-23.md` bagian 1 (terutama `CR-01` tombol approve & `CR-07` `x-background-poll: true`).
2. **Ghea (SA — P1 Berjalan):** Lanjutkan verifikasi audit `21b`, persiapan UAT 37 skenario `27a`, dan Manual Pengguna `29a`.
3. **Azis (Backend — Pra-Rilis Minor):** Tutup catatan minor `CR-27-03` (`TRUST_PROXY`, `!.env.*.example`, dan `ER_DUP_ENTRY` pada `ItemsService.create()`) sebelum deploy produksi.
