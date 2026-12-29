# Indeks Dokumentasi — Sistem BAUM UKRI

Folder `dokumen/` diorganisasi ke dalam **5 kategori bernomor** agar mudah ditelusuri oleh PM, System Analyst, Backend, Frontend, dan QA.

---

## `01-perencanaan-dan-manajemen/` — Jadwal, Delegasi PM, & Tracking
| File | Keterangan |
|---|---|
| [Gantt_Chart_Peminjaman_Sarpras_UKRI_v1_1(2).xlsx](./01-perencanaan-dan-manajemen/Gantt_Chart_Peminjaman_Sarpras_UKRI_v1_1(2).xlsx) | Jadwal proyek 5 Sprint × 2 minggu, WBS, Beban Kerja, Milestone, dan Sprint Backlog (terakhir diperbarui 29 Des 2026 pasca-review Delegasi P0 Frontend Sona & disinkronkan dengan Google Sheets). |
| [Dokumen_Perencanaan_Proyek.docx](./01-perencanaan-dan-manajemen/Dokumen_Perencanaan_Proyek.docx) | Dokumen perencanaan proyek awal. |
| [Delegasi_PM_2026-12-23.md](./01-perencanaan-dan-manajemen/Delegasi_PM_2026-12-23.md) | Paket delegasi resmi PM untuk Sona (P0 FE), Ghea (P1 SA), dan Azis (P1 BE). |
| [Tiket_Backend_Sinkronisasi_Reservasi_K01_2026-12-28.md](./01-perencanaan-dan-manajemen/Tiket_Backend_Sinkronisasi_Reservasi_K01_2026-12-28.md) | Tiket tindak lanjut Backend (Azis) untuk sinkronisasi validasi reservasi K-01 (`PM-CR-29-01`), penyatuan jalur `decideByBaum`/`transition` (`PM-CR-29-02`), & hardening ringan PDF (`F-03`). |
| [Daftar_Temuan_Harian.md](./01-perencanaan-dan-manajemen/Daftar_Temuan_Harian.md) | Daftar temuan harian backend/integrasi & backlog teknis pasca-UAT v1.1 (`PM-CR-29-03`, `04`, `05`). |

> **Catatan dokumen eksternal:** File placeholder `Project_Plan.docx` (0 byte) telah dihapus sesuai keputusan PM (28 Des 2026). Dokumen *Project Plan* resmi dan *sign-off* BAUM (termasuk template surat PDF `22a`) disimpan pada folder manajemen proyek terpisah di luar repository ini.

## `02-kebutuhan-dan-analisis/` — Dokumen Sumber (SA)
| File | Keterangan |
|---|---|
| [SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx](./02-kebutuhan-dan-analisis/SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx) | Software Requirements Specification (termasuk diagram desain UML & ERD di Lampiran E). |
| [KAK_Sistem_Peminjaman_UKRI (1).docx](./02-kebutuhan-dan-analisis/KAK_Sistem_Peminjaman_UKRI%20(1).docx) | Kerangka Acuan Kerja (KAK) Sistem Peminjaman UKRI. |
| [USTEK KELOMPOK 3-peminjaman sarana dan prasarana dikampus.docx](./02-kebutuhan-dan-analisis/USTEK%20KELOMPOK%203-peminjaman%20sarana%20dan%20prasarana%20dikampus.docx) | Usulan Teknis (USTEK) Kelompok 3. |
| [Manual_Pengguna_Sistem_BAUM_UKRI.md](./02-kebutuhan-dan-analisis/Manual_Pengguna_Sistem_BAUM_UKRI.md) | Manual Pengguna v0.1 (draf siap UAT) untuk 3 kelompok peran: Peminjam (`MAHASISWA`), `TU` Fakultas, dan Pihak BAUM (`29a`, `PB-40`). |

## `03-arsitektur-dan-api/` — Kontrak API & Keputusan Teknis
| File | Keterangan |
|---|---|
| [API_Backend_Untuk_Frontend.md](./03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md) | Kontrak REST API backend terbaru untuk integrasi frontend. |
| [Catatan_Teknis_K01_K02_Stok_dan_Status.md](./03-arsitektur-dan-api/Catatan_Teknis_K01_K02_Stok_dan_Status.md) | Penerapan keputusan K-01 (perubahan stok) dan K-02 (state machine status peminjaman). |
| [Keputusan_Rumus_Stok_K01.md](./03-arsitektur-dan-api/Keputusan_Rumus_Stok_K01.md) | Keputusan resmi rumus stok tersedia per tanggal K-01 Opsi A (`BR-06`, disahkan PM 28 Des 2026) beserta skenario uji `U-1` s.d. `U-9`. |
| [Catatan_Perbandingan_WebSocket_vs_Polling.md](./03-arsitektur-dan-api/Catatan_Perbandingan_WebSocket_vs_Polling.md) | Kajian spike teknis WebSocket vs REST Polling. |
| [Keputusan_Sprint_4_Polling.md](./03-arsitektur-dan-api/Keputusan_Sprint_4_Polling.md) | Keputusan resmi Sprint 4 menetapkan REST Polling adaptif + `ETag`. |

## `04-pengujian-dan-qa/` — QA Requirements, Bug Report, & Uji UAT API
| File | Keterangan |
|---|---|
| [QA_Requirement_RBAC_Peminjaman.md](./04-pengujian-dan-qa/QA_Requirement_RBAC_Peminjaman.md) | Kebutuhan pengujian RBAC & pengajuan peminjaman. |
| [QA_Requirement_Frontend_2026-12-20.md](./04-pengujian-dan-qa/QA_Requirement_Frontend_2026-12-20.md) | Kebutuhan pengujian fitur frontend (20 Des 2026). |
| [QA_Requirement_Manajemen_TU_SLA_dan_Bugfix.md](./04-pengujian-dan-qa/QA_Requirement_Manajemen_TU_SLA_dan_Bugfix.md) | Kebutuhan pengujian manajemen akun TU, SLA, & bugfix. |
| [QA_Requirement_Bugfix_2026-12-22.md](./04-pengujian-dan-qa/QA_Requirement_Bugfix_2026-12-22.md) | Kebutuhan pengujian perbaikan bug QA 22 Des 2026. |
| [Laporan_Bug_QA_2026-12-22.md](./04-pengujian-dan-qa/Laporan_Bug_QA_2026-12-22.md) | Laporan temuan bug QA lokal (`QA-2026-01`, `02`, `03`). |
| [Laporan_Perbaikan_Bug_QA_2026-12-22.md](./04-pengujian-dan-qa/Laporan_Perbaikan_Bug_QA_2026-12-22.md) | Laporan perbaikan bug QA sisi backend (`QA-2026-01` & `02`). |
| [Laporan_Uji_UAT29_UAT33_Surat_PDF.md](./04-pengujian-dan-qa/Laporan_Uji_UAT29_UAT33_Surat_PDF.md) | Hasil uji UAT 29 & UAT 33 (generasi & unduh surat persetujuan PDF). |
| [Laporan_Uji_UAT36_dan_Kecepatan_Dashboard.md](./04-pengujian-dan-qa/Laporan_Uji_UAT36_dan_Kecepatan_Dashboard.md) | Hasil uji UAT 36 & latensi polling `ETag` dashboard. |
| [Verifikasi_Audit_Log_FR37_UAT35.md](./04-pengujian-dan-qa/Verifikasi_Audit_Log_FR37_UAT35.md) | Matriks verifikasi audit log (`FR-37` & `UAT 35`, Gantt `21b` / `PB-31`) beserta pembaruan verifikasi kode PM (`F-03`, `F-04`, `F-05`). |
| [Paket_Persiapan_UAT_39_Skenario.md](./04-pengujian-dan-qa/Paket_Persiapan_UAT_39_Skenario.md) | Paket persiapan UAT resmi 39 skenario Lampiran D SRS v2.0 (Gantt `27a` / `PB-38`): akun uji, 7 data seed, pemetaan endpoint, & format BA UAT. |

## `05-code-review-dan-progres/` — Laporan Progres & Code Review
| File | Keterangan |
|---|---|
| [Laporan_Review_Backend_P1_2026-12-27.md](./05-code-review-dan-progres/Laporan_Review_Backend_P1_2026-12-27.md) | Verifikasi PM & Code Review atas pekerjaan Backend P1 + CR-01..CR-09 (27 Des 2026). |
| [Laporan_Delegasi_P1_Ghea_2026-12-28.docx](./05-code-review-dan-progres/Laporan_Delegasi_P1_Ghea_2026-12-28.docx) | Arsip laporan resmi Delegasi P1 System Analyst — Anggraeni Ghea Saputri (28 Des 2026). |
| [Laporan_PM_Delegasi_P0_dan_CR_Frontend_2026-12-28.docx](./05-code-review-dan-progres/Laporan_PM_Delegasi_P0_dan_CR_Frontend_2026-12-28.docx) | Arsip laporan resmi Delegasi P0 & perbaikan Code Review Frontend — Sona Mardiana (28 Des 2026, commit `4d2c917` / PR `#23`). |
| [Laporan_Code_Review_PM_2026-12-23.md](./05-code-review-dan-progres/Laporan_Code_Review_PM_2026-12-23.md) | Laporan Code Review awal menyeluruh (`CR-01` s.d. `CR-09`, 23 Des 2026). |
| [Laporan_PM_Frontend_2026-12-20.md](./05-code-review-dan-progres/Laporan_PM_Frontend_2026-12-20.md) | Laporan hasil kerja Frontend untuk PM (20 Des 2026). |
| [Laporan_Pekerjaan_Backend_BAUM_UKRI.docx](./05-code-review-dan-progres/Laporan_Pekerjaan_Backend_BAUM_UKRI.docx) | Laporan pekerjaan Backend dalam format Word. |
| [Progress_Backend_Auth_Fakultas_Prodi.md](./05-code-review-dan-progres/Progress_Backend_Auth_Fakultas_Prodi.md) | Catatan progres awal backend (auth, fakultas, prodi). |
