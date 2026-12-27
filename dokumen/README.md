# Indeks Dokumentasi — Sistem BAUM UKRI

Folder `dokumen/` diorganisasi ke dalam **5 kategori bernomor** agar mudah ditelusuri oleh PM, System Analyst, Backend, Frontend, dan QA.

---

## `01-perencanaan-dan-manajemen/` — Jadwal, Delegasi PM, & Tracking
| File | Keterangan |
|---|---|
| [Gantt_Chart_Peminjaman_Sarpras_UKRI_v1_1(2).xlsx](./01-perencanaan-dan-manajemen/Gantt_Chart_Peminjaman_Sarpras_UKRI_v1_1(2).xlsx) | Jadwal proyek 5 Sprint × 2 minggu, WBS, Beban Kerja, Milestone, dan Sprint Backlog (terakhir diperbarui 27 Des 2026). |
| [Dokumen_Perencanaan_Proyek.docx](./01-perencanaan-dan-manajemen/Dokumen_Perencanaan_Proyek.docx) | Dokumen perencanaan proyek awal. |
| [Project_Plan.docx](./01-perencanaan-dan-manajemen/Project_Plan.docx) | Placeholder kosong (0 byte); dokumen Project Plan utama & sign-off disimpan pada folder manajemen terpisah sesuai konfirmasi PM. |
| [Delegasi_PM_2026-12-23.md](./01-perencanaan-dan-manajemen/Delegasi_PM_2026-12-23.md) | Paket delegasi resmi PM untuk Sona (P0 FE), Ghea (P1 SA), dan Azis (P1 BE). |
| [Daftar_Temuan_Harian.md](./01-perencanaan-dan-manajemen/Daftar_Temuan_Harian.md) | Daftar temuan harian backend & integrasi terurut prioritas. |

## `02-kebutuhan-dan-analisis/` — Dokumen Sumber (SA)
| File | Keterangan |
|---|---|
| [SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx](./02-kebutuhan-dan-analisis/SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx) | Software Requirements Specification (termasuk diagram desain UML & ERD di Lampiran E). |
| [KAK_Sistem_Peminjaman_UKRI (1).docx](./02-kebutuhan-dan-analisis/KAK_Sistem_Peminjaman_UKRI%20(1).docx) | Kerangka Acuan Kerja (KAK) Sistem Peminjaman UKRI. |
| [USTEK KELOMPOK 3-peminjaman sarana dan prasarana dikampus.docx](./02-kebutuhan-dan-analisis/USTEK%20KELOMPOK%203-peminjaman%20sarana%20dan%20prasarana%20dikampus.docx) | Usulan Teknis (USTEK) Kelompok 3. |

## `03-arsitektur-dan-api/` — Kontrak API & Keputusan Teknis
| File | Keterangan |
|---|---|
| [API_Backend_Untuk_Frontend.md](./03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md) | Kontrak REST API backend terbaru untuk integrasi frontend. |
| [Catatan_Teknis_K01_K02_Stok_dan_Status.md](./03-arsitektur-dan-api/Catatan_Teknis_K01_K02_Stok_dan_Status.md) | Penerapan keputusan K-01 (perubahan stok) dan K-02 (state machine status peminjaman). |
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

## `05-code-review-dan-progres/` — Laporan Progres & Code Review
| File | Keterangan |
|---|---|
| [Laporan_Review_Backend_P1_2026-12-27.md](./05-code-review-dan-progres/Laporan_Review_Backend_P1_2026-12-27.md) | Verifikasi PM & Code Review atas pekerjaan Backend P1 + CR-01..CR-09 (27 Des 2026). |
| [Laporan_Code_Review_PM_2026-12-23.md](./05-code-review-dan-progres/Laporan_Code_Review_PM_2026-12-23.md) | Laporan Code Review awal menyeluruh (`CR-01` s.d. `CR-09`, 23 Des 2026). |
| [Laporan_PM_Frontend_2026-12-20.md](./05-code-review-dan-progres/Laporan_PM_Frontend_2026-12-20.md) | Laporan hasil kerja Frontend untuk PM (20 Des 2026). |
| [Laporan_Pekerjaan_Backend_BAUM_UKRI.docx](./05-code-review-dan-progres/Laporan_Pekerjaan_Backend_BAUM_UKRI.docx) | Laporan pekerjaan Backend dalam format Word. |
| [Progress_Backend_Auth_Fakultas_Prodi.md](./05-code-review-dan-progres/Progress_Backend_Auth_Fakultas_Prodi.md) | Catatan progres awal backend (auth, fakultas, prodi). |
