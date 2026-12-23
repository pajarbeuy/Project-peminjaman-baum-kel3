# Laporan Hasil Kerja Frontend untuk Project Manager

- **Proyek:** Sistem Informasi Peminjaman Sarana & Prasarana UKRI (Sistem BAUM)
- **Periode:** 19–20 Desember 2026
- **Peran:** Frontend Engineer
- **Branch Git:** `fitur_ketersediaan_dan_pengajuan_barang`
- **Commit akhir di remote (`origin`):** `6ca8904` (termasuk merge remote backend `405cccf` → `997db76`, **bebas konflik**)
- **Status branch `main`:** Tidak disentuh

---

## 1. Ringkasan Eksekutif

Seluruh deliverable antarmuka frontend yang diminta pada **19–20 Desember 2026** telah selesai diimplementasikan, lulus pemeriksaan otomatis (`build`, `lint`, dan **`75/75` unit test**), serta sudah di-push ke `origin/fitur_ketersediaan_dan_pengajuan_barang`.

Selain itu, merge dengan pembaruan remote (`405cccf`) membawa masuk implementasi backend terbaru (`audit`, `dashboard`, `notifications`, `users/tu`, dan `surat-pdf`). Beberapa titik **penyelarasan kontrak FE–BE** dan satu **blocker CI** telah teridentifikasi secara jelas untuk ditindaklanjuti sebelum merge ke `develop`/`main` dan pengujian UAT di staging.

---

## 2. Daftar Deliverable yang Diselesaikan (19–20 Desember 2026)

| No | Deliverable / Fitur | Cakupan Role | File Utama | Status Frontend |
|---|---|---|---|---|
| 1 | **Penolakan cepat dengan alasan wajib** | `TU`, `BAUM_STAFF`, `KABAG_UMUM` | `LoanApprovalPanel.tsx`, `loanApproval.ts` | Selesai & Ter-push |
| 2 | **Halaman serah terima sarana** (checklist PDF, identitas/KTM, barang) | `BAUM_STAFF` | `HandoverPanel.tsx`, `handover.ts` | Selesai & Ter-push |
| 3 | **Halaman ubah pengajuan & pesan terkunci pasca-verifikasi TU** | `MAHASISWA` | `StudentEditLoanPage.tsx`, `studentLoanHistory.ts` | Selesai & Ter-push |
| 4 | **Dashboard ringkas** (ruang, lab, barang dipakai, stok, grafik) — *dihapus dari `MAHASISWA` sesuai arahan* | `TU`, `BAUM_STAFF`, `KABAG_UMUM`, `KABIRO` | `DashboardPanel.tsx`, `dashboard.ts` | Selesai & Ter-push |
| 5 | **Halaman unduh surat persetujuan, kontrak `surat-pdf`, pemetaan SA & target `NFR-02a` (< 10 dtk)** | `MAHASISWA` & staf | `StudentApprovalLetterPage.tsx`, `approvalLetterService.ts`, `LoanApprovalPanel.tsx` | Selesai & Ter-push |
| 6 | **Halaman pengembalian lewat API** (`POST .../return` → `SELESAI`, delta `stokTersedia`, & tabel `GET /items/movements`) | `BAUM_STAFF` | `ReturnPanel.tsx`, `returnInspection.ts` | Selesai & Ter-push |
| 7 | **Hardening keamanan frontend** (CORS `fetch`, handler `429 Retry-After` + cooldown, sanitasi/validasi input, upload 5 lapis + magic bytes, header keamanan & CSP Vite) | Semua | `security.ts`, `api.ts`, `index.html`, `vite.config.ts`, `App.tsx`, `SprintTwo.tsx` | Selesai & Ter-push |
| 8 | **Sistem notifikasi** (ikon lonceng top bar, dropdown, halaman tabel notifikasi, toast live, pemicu status berubah & aksi instan) | Semua role | `NotificationBell.tsx`, `NotificationCenter.tsx`, `NotificationToast.tsx`, `notifications.ts` | Selesai & Ter-push |
| 9 | **Prototipe real-time & Keputusan Sprint 4 (`S3-7` / `NFR-02` < 5 dtk)** → **Adaptive Polling 4 detik** | Role staf (Dashboard) | `RealtimeDashboardPrototype.tsx`, `realtimeSpike.ts` | Selesai & Ter-push |
| 10 | **Halaman manajemen akun TU per fakultas** (cakupan per fakultas, buat akun, ubah fakultas, aktif/nonaktif) | `BAUM_STAFF` | `TuAccountsPanel.tsx`, `tuAccounts.ts` | Selesai & Ter-push *(perlu penyelarasan path `/users/tu`)* |
| 11 | **Halaman daftar temuan harian terurut** (`P0→P3`, inline edit prioritas/PIC/status, filter, ekspor CSV aman) | Role staf | `DailyFindingsPanel.tsx`, `dailyFindings.ts` | Selesai & Ter-push |
| 12 | **Perbaikan kritis/tinggi & kesiapan staging frontend** (fix role check `MasterData`, security headers + CSP + `/healthz` + `gzip` di `nginx.conf`, `HEALTHCHECK` di `Dockerfile`, `ErrorBoundary`, *code splitting* `React.lazy`) | Semua | `SprintTwo.tsx`, `nginx.conf`, `Dockerfile`, `ErrorBoundary.tsx`, `main.tsx`, `index.css` | Selesai & Ter-push |
| 13 | **Ikon mata independen pada konfirmasi kata sandi** (`eye`/`eyeOff`, `aria-pressed`) | Publik (Daftar) | `App.tsx` | Selesai & Ter-push (`6ca8904`) |

---

## 3. Hasil Verifikasi Otomatis

Dijalankan pada **Node.js `v22.22.2`** tepat sebelum push terakhir (`6ca8904`):

```text
npm.cmd --prefix frontend run build  → PASS (3.38s, 46 modul, bundle utama 320.52 kB / gzip 97.05 kB, tanpa peringatan > 500 kB)
npm.cmd --prefix frontend run lint   → PASS (0 error, 0 warning)
npm.cmd --prefix frontend test       → PASS (75/75 tes lulus di 12 file test)
```

Cakupan 12 file unit test: `availability.qa`, `loan-approval`, `student-loan-history`, `handover`, `dashboard`, `return-inspection`, `security`, `notifications`, `realtime-spike`, `approval-letter-service`, `tu-accounts`, dan `daily-findings`.

> **Batasan verifikasi:** Pengujian end-to-end (E2E) browser terhadap backend + database MySQL aktif serta pengujian container Nginx staging **belum dijalankan** dalam sesi ini.

---

## 4. Ringkasan Git & Riwayat Commit

| Commit | Keterangan |
|---|---|
| `54f5b3e` | Seluruh pekerjaan fitur frontend, utilitas, CSS, konfigurasi staging, dan unit test (19–20 Des 2026) |
| `997db76` | Merge `origin/fitur_ketersediaan_dan_pengajuan_barang` (`405cccf`) ke branch lokal — **bebas konflik** |
| `6ca8904` | `feat(frontend): add confirm password visibility toggle icon` |

Push ke remote selesai: `405cccf..6ca8904 fitur_ketersediaan_dan_pengajuan_barang -> fitur_ketersediaan_dan_pengajuan_barang`.

---

## 5. Gap Integrasi, Blocker & Risiko yang Perlu Keputusan PM

| Prioritas | Item | Detail & Dampak | Pemilik yang Disarankan |
|---|---|---|---|
| **P0 (Blocker CI)** | Command typecheck frontend di `.github/workflows/ci.yml` baris `193` | Masih menjalankan `npx tsc --noEmit -p tsconfig.build.json -p tsconfig.app.json` (padahal `tsconfig.build.json` tidak ada di `frontend/`). Perlu diubah menjadi `npx tsc --noEmit -p tsconfig.app.json`. | DevOps / Maintainer Repo |
| **P1 (Integrasi)** | Penyelarasan path API **Akun TU** | Frontend (`tuAccounts.ts`) sementara menggunakan `/users?role=TU` & `/users/{id}`, sedangkan backend yang baru di-merge (`users.controller.ts`) menyediakan **`/users/tu`**. Saat ini FE jatuh ke mode pratinjau lokal bila `404`/`405`. Perlu penyambungan langsung ke `/users/tu*`. | Frontend Engineer |
| **P1 (Integrasi)** | Penyelarasan API **Notifikasi DB**, **Dashboard ETag**, & **Audit Log** | Backend terbaru sudah menyediakan `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/{id}/acknowledge` (`KABIRO`), `GET /dashboard` (dengan `ETag`/`304`), dan `GET /audit-logs`. Frontend saat ini masih memakai polling lokal/`localStorage` untuk notifikasi dan 4 endpoint terpisah untuk dashboard. | Frontend Engineer |
| **P1 (Deploy Staging)** | Belum ada deploy ke server staging | Workflow `.github/workflows/cd.yml` hanya terpicu otomatis saat push ke branch `develop` dan membutuhkan secrets registry/SSH. Hasil perbaikan baru berada di `origin/fitur_ketersediaan_dan_pengajuan_barang`. | PM / DevOps |
| **P2 (Kontrak)** | Field `kondisi` pengembalian & template resmi PDF (`BR-10`) | `POST /loan-requests/{id}/return` belum menyimpan payload `kondisi` per item; format penomoran surat, NIP, dan TTE pada `surat-pdf` masih menunggu validasi akhir stakeholder (`TBD`). | Backend Engineer & System Analyst |

---

## 6. Rekomendasi Tindak Lanjut (Prioritas Berikutnya)

1. Perbaiki baris `193` di `.github/workflows/ci.yml` agar CI frontend hijau pada PR.
2. Tugaskan penyambungan frontend ke endpoint backend yang baru masuk dari merge `405cccf`:
   - `TuAccountsPanel` → `/api/v1/users/tu*`
   - `NotificationBell` / `NotificationCenter` → `/api/v1/notifications*` (termasuk `acknowledge` untuk `KABIRO`)
   - `DashboardPanel` → `/api/v1/dashboard` dengan `ETag` / `If-None-Match` (`304 Not Modified`)
   - Halaman read-only `Audit Log` → `/api/v1/audit-logs` (bila termasuk cakupan sprint)
3. Setelah terintegrasi dan di-merge ke `develop` (staging), jalankan skenario QA sesuai dokumen `dokumen/QA_Requirement_Frontend_2026-12-20.md` sebelum menutup temuan kritis.

---

## 7. Referensi
- `dokumen/QA_Requirement_Frontend_2026-12-20.md`
- `dokumen/API_Backend_Untuk_Frontend.md`
- `dokumen/Daftar_Temuan_Harian.md`
- `.agents/rules/frontend_rules.md`, `.agents/rules/business_rules.md`, `.agents/rules/git_rules.md`
