# Laporan Menyeluruh Perbaikan Bug QA — 22 Desember 2026

**Tanggal:** 22 Desember 2026  
**Basis Temuan:** [Laporan_Bug_QA_2026-12-22.md](Laporan_Bug_QA_2026-12-22.md)  
**Cakupan:** Backend API (`backend/`) pada database lokal MySQL (`peminjaman_ukri`).

## 1. Ringkasan Eksekutif

| ID Temuan | Ringkasan Perbaikan Backend | Status Backend | Catatan Frontend |
|---|---|---|---|
| **QA-2026-01** | Pembatasan persetujuan akhir (`POST /api/v1/loan-requests/:id/approve`) khusus untuk role `KABAG_UMUM`; `BAUM_STAFF` dan role lain ditolak | **Selesai & Teruji** | Penyembunyian tombol setujui untuk `BAUM_STAFF` di `frontend/src/utils/loanApproval.ts` berada di luar cakupan backend |
| **QA-2026-02** | Sliding idle session timeout **10 menit** berbasis `lastActivityAt`, pembatalan `accessToken` saat logout/idle, perbaikan `@Public()` pada `POST /auth/refresh`, serta pre-hash SHA-256 pada rotasi refresh token | **Selesai & Teruji** | Frontend disarankan mengirim header `x-background-poll: true` pada polling otomatis agar polling tidak memperpanjang timer idle |
| **QA-2026-03** | Keterangan teks checklist PDF serah-terima | **Di luar cakupan backend** | Berada di `frontend/src/components/HandoverPanel.tsx` |

## 2. Rincian Perbaikan Teknis

### A. QA-2026-01 — Pembatasan Persetujuan Akhir Khusus `KABAG_UMUM`
- **Akar Masalah:** Dekorator `@Roles` pada endpoint `POST /api/v1/loan-requests/:id/approve` di `backend/src/loan-requests/loan-requests.controller.ts` dan kondisi transisi `'approve'` di `backend/src/loan-requests/loan-requests.service.ts` masih menyertakan `Role.BAUM_STAFF`.
- **Perbaikan:**
  - `backend/src/loan-requests/loan-requests.controller.ts`: mengubah `@Roles(Role.BAUM_STAFF, Role.KABAG_UMUM)` menjadi `@Roles(Role.KABAG_UMUM)` pada `@Post(':id/approve')` sehingga `RolesGuard` langsung menolak `BAUM_STAFF` dan role lain dengan HTTP `403`.
  - `backend/src/loan-requests/loan-requests.service.ts`: memperketat cabang `action === 'approve'` di `transition()` menjadi `role === Role.KABAG_UMUM && request.status === LoanRequestStatus.DIPROSES_BAUM`.
  - `backend/src/loan-requests/loan-requests.service.spec.ts` & `backend/src/loan-requests/loan-requests.controller.spec.ts`: memperbarui unit test service dan menambahkan uji kontrak HTTP endpoint `/approve`.

### B. QA-2026-02 — Sliding Idle Session 10 Menit & Perbaikan `POST /auth/refresh`
- **Akar Masalah:**
  1. `accessToken` sebelumnya menggunakan masa berlaku tetap `10m`, sehingga pengguna yang aktif tetap terkena `401` setelah 10 menit sejak login.
  2. `POST /api/v1/auth/refresh` di `backend/src/auth/auth.controller.ts` belum memiliki `@Public()`, sehingga tertahan oleh `JwtAuthGuard` global sebelum `JwtRefreshGuard`.
  3. `bcrypt.hash(refreshToken, 12)` hanya memproses 72 byte pertama JWT, berisiko tidak membedakan token lama dan baru saat rotasi.
- **Perbaikan:**
  - `backend/src/users/entities/user.entity.ts` & `backend/src/database/migrations/1729607900000-AddLastActivityAtToUsersTable.ts`: menambahkan kolom `lastActivityAt` (`datetime`, nullable, `select: false`) pada tabel `users`.
  - `backend/src/users/users.service.ts`: memperbarui `findByIdWithRefreshToken` untuk memuat `lastActivityAt`, memperbarui `updateRefreshToken` agar mengisi/menghapus `lastActivityAt`, serta menambahkan `touchLastActivity`.
  - `backend/src/auth/utils/session-idle.util.ts`: menambahkan helper `getSessionIdleTimeoutMs` (default 10 menit, dapat diatur lewat env `SESSION_IDLE_MINUTES`) dan `isSessionIdleExpired`.
  - `backend/src/auth/strategies/jwt.strategy.ts`: memvalidasi keberadaan sesi aktif (`hashedRefreshToken` tidak null & `isActive`), otomatis membersihkan sesi dan melempar `401` jika idle > 10 menit, serta memperbarui `lastActivityAt` (interval minimum 15 detik; dilewati bila header `x-background-poll: true` dikirim).
  - `backend/src/auth/auth.service.ts` & `backend/src/auth/auth.controller.ts`: menambahkan `@Public()` pada `@Post('refresh')`, menerapkan pre-hash SHA-256 (`digestRefreshToken`), memeriksa `isSessionIdleExpired` saat refresh, dan menyetel masa berlaku `accessToken` ke `7d` dengan kontrol idle 10 menit di server.
  - `backend/src/auth/auth.session.spec.ts`: menambahkan pengujian lengkap untuk sesi aktif 9 menit, auto-logout setelah 11 menit idle, `x-background-poll: true`, rotasi `/auth/refresh`, dan pembatalan `accessToken` setelah `logout`.

## 3. Hasil Pengujian & Migrasi

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| Migrasi Database | `npm run migration:run` | Lulus — `AddLastActivityAtToUsersTable1729607900000` berhasil diterapkan ke MySQL lokal |
| Build | `npm run build` | Lulus (exit code 0) |
| Lint | `npm run lint` (`oxlint src/ test/`) | Lulus — `0 warnings and 0 errors` (90 file) |
| Unit & Contract Regression | `npm run test` | Lulus — **6/6 test suites passed, 36/36 tests passed** |
| E2E Regression | `npm run test:e2e` | Lulus — **1/1 suite passed, 1/1 test passed** (`GET /api/v1/health` → `200`) |
| Live HTTP Smoke Test | Uji live server (port `3199`) terhadap MySQL lokal | Lulus — **13/13 skenario lulus** (`health`, `faculties`, `programs`, `rooms`, `labs`, `items`, `register`, `users/me`, `approve` 403 untuk non-`KABAG_UMUM`, `refresh` 200, reuse token lama 401, `logout` 200, `users/me` pasca-logout 401) |
