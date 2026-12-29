# Verifikasi Audit Log — FR-37 dan UAT 35

| Item | Keterangan |
|---|---|
| Penyusun | Anggraeni Ghea Saputri (System Analyst) |
| Tanggal | 28 Desember 2026 |
| Review & Verifikasi PM | Project Manager (Pajar) — 28 Desember 2026 (koreksi bukti kode `F-03`, `F-04`, dan keputusan PM atas `F-05`) |
| Referensi delegasi | Delegasi P1 Tugas 1; Gantt 21b (PB-31) |
| Sumber SRS | SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx: FR-29, FR-30, FR-31, FR-37, NFR-07, Lampiran D (UAT 35) |
| Sumber aturan | business_rules.md (BR-06, BR-09, BR-11); Catatan_Teknis_K01_K02_Stok_dan_Status.md (bagian 2) |
| Kode yang diperiksa | Backend pada commit 8b92aee (PR #21, di-merge 27 Desember 2026) |
| Bukti uji | Laporan_Uji_UAT36_dan_Kecepatan_Dashboard.md (19 Desember 2026) |

## 1. Ruang Lingkup

Dokumen ini memeriksa apakah setiap transisi status pengajuan dan setiap pergerakan stok tercatat di `loan_request_status_history` dan `stock_movements`, dan apakah field yang diminta FR-37 tersedia. Pemeriksaan dilakukan dengan membaca kode sumber backend secara langsung, dibandingkan dengan BR-09 dan Catatan Teknis K-01/K-02.

## 2. Legenda Status

- **Terverifikasi (kode dan uji)**: kode pencatatan ada dan alur yang mencakupnya lulus pada laporan uji.
- **Terverifikasi (kode)**: kode pencatatan sudah dibaca, belum ada laporan uji yang mencakupnya.
- **Sebagian**: kode sudah ada, tetapi isi baris riwayat belum dibuktikan dengan query.
- **Temuan**: kesenjangan yang perlu keputusan atau perbaikan.

## 3. Matriks Transisi Status

Nomor baris mengacu pada berkas backend di commit 8b92aee. `recordStatus` adalah fungsi di `loan-requests.service.ts` yang menulis satu baris ke `loan_request_status_history` di dalam transaksi yang sama dengan perubahan status.

| No | Transisi | Endpoint | Role (kode) | Lokasi kode | Isi riwayat | Efek stok | Status verifikasi |
|---|---|---|---|---|---|---|---|
| T-0 | (awal) → DRAFT | `POST /api/v1/loan-requests` | MAHASISWA | `loan-requests.service.ts` L100 | null → DRAFT | Tidak ada | Terverifikasi (kode dan uji): alur UAT 36 |
| T-1 | DRAFT → DIAJUKAN | `POST /:id/submit` | MAHASISWA | L604 | DRAFT → DIAJUKAN | Tidak ada | Terverifikasi (kode dan uji): alur UAT 36 |
| T-2 | DIAJUKAN → DIVERIFIKASI_TU | `POST /:id/tu-decision` (SETUJU) atau `POST /:id/verify-tu` | TU | `transition()` L721, `recordStatus` L770 | DIAJUKAN → DIVERIFIKASI_TU | Tidak ada | Terverifikasi (kode dan uji): alur UAT 36 |
| T-3 | DIAJUKAN → DITOLAK | `POST /:id/tu-decision` (TOLAK) atau `POST /:id/reject` | TU | L770; alasan wajib (L748) | Ada `reason` | Tidak ada | Terverifikasi (kode) |
| T-4 | DIVERIFIKASI_TU → DIPROSES_BAUM | `POST /:id/process-baum` | BAUM_STAFF | L770 | DIVERIFIKASI_TU → DIPROSES_BAUM | Tidak ada | Terverifikasi (kode dan uji): alur UAT 36 |
| T-5 | DIPROSES_BAUM → DISETUJUI | `POST /:id/baum-decision` (SETUJU); legacy `POST /:id/approve` | KABAG_UMUM | `decideByBaum()` L639, cek ketersediaan L677, `recordStatus` L687; `transition()` L763 untuk approve | DIPROSES_BAUM → DISETUJUI | Tidak ada (kode); lihat catatan S-3 | Terverifikasi (kode dan uji): UAT 29 lulus, stok tetap 8 dan dipinjam 0 setelah approval |
| T-6 | DIPROSES_BAUM → DITOLAK | `POST /:id/baum-decision` (TOLAK) atau `POST /:id/reject` | KABAG_UMUM; BAUM_STAFF (dari DIVERIFIKASI_TU atau DIPROSES_BAUM) | L687; L770 | Ada `reason` | Tidak ada | Terverifikasi (kode) |
| T-7 | DISETUJUI → DIKELUARKAN | `POST /:id/handover` | BAUM_STAFF | `moveStock()` L809, `recordStatus` L835 | DISETUJUI → DIKELUARKAN; `actorRole` = BAUM_STAFF | `stock_movements` KELUAR; `jumlahDipinjam` bertambah | Terverifikasi (kode dan uji): alur UAT 36 |
| T-8 | DIKELUARKAN → SELESAI | `POST /:id/return` | BAUM_STAFF | `moveStock()` L809, `recordStatus` L835 | DIKELUARKAN → SELESAI | `stock_movements` KEMBALI; `jumlahDipinjam` berkurang | Terverifikasi (kode dan uji): alur UAT 36 |
| T-E | Edit isi pengajuan (DIAJUKAN → DIAJUKAN) | `PATCH /:id` | MAHASISWA | `update()` L273; alasan L280 | Status sama; `reason` berisi daftar field yang diubah | Tidak ada | Terverifikasi (kode) |
| T-U | Unggah dokumen (status tetap) | `POST /:id/documents` | MAHASISWA | `addDocument()` L541–548 | Status sama; `reason` = "Unggah dokumen <jenis>" | Tidak ada | Terverifikasi (kode) |
| T-K | Acknowledge keputusan oleh Kabiro (status tetap) | `PATCH /api/v1/notifications/:id/acknowledge` | KABIRO | `notifications.service.ts` L369–378 | Status sama (`decisionStatus → decisionStatus`); `actorRole` = KABIRO; `reason` = "Keputusan akhir diketahui oleh Kabiro Umum" | Tidak ada | Terverifikasi (kode) |

Catatan urutan: transisi DIPROSES_BAUM → DITOLAK oleh BAUM_STAFF diizinkan oleh `transition()` (daftar status untuk BAUM_STAFF mencakup DIVERIFIKASI_TU dan DIPROSES_BAUM). Ini sesuai dengan Catatan Teknis K-02 dan dicatat sebagai kondisi yang sah.

## 4. Pemetaan Field Riwayat Status

Entity: `backend/src/loan-requests/entities/loan-request-status-history.entity.ts`.

| Field yang diminta delegasi | Kolom di kode | Hasil verifikasi |
|---|---|---|
| `fromStatus` | `fromStatus` (enum, nullable) | Ada. Bernilai null hanya pada pencatatan awal (T-0). |
| `toStatus` | `toStatus` (enum) | Ada dan wajib. |
| `actorId` | `actorId` (varchar 36) | Ada. Diisi dari JWT. |
| `actorRole` | `actorRole` (enum Role) | Ada. Nilai role yang sah: MAHASISWA, TU, BAUM_STAFF, KABAG_UMUM, KABIRO. |
| `actorName` | Tidak disimpan. Diisi saat dibaca melalui `getStatusHistoryWithActorNames()` (`loan-requests.service.ts` sekitar L940–946) dan `audit.service.ts` | Sebagian. Tersedia di respons API, tetapi tidak menjadi snapshot. Keputusan PM (28 Des 2026): dibaca saat query sudah mencukupi untuk rilis UAT saat ini. Lihat F-01. |
| `reason` | `reason` (varchar 1000, nullable) | Ada. Wajib pada penolakan (T-3, T-6). Pada T-E, T-U, dan T-K berisi ringkasan perubahan/acknowledge. |
| `createdAt` | `createdAt` (CreateDateColumn, datetime) | Ada, diisi oleh database. Zona waktu tidak diatur di entity dan mengikuti konfigurasi database. Perlu dipastikan WIB (Bagian 6.2 SRS). Lihat F-06. |

## 5. Riwayat Stok (`stock_movements`)

Entity: `backend/src/stock/entities/stock-movement.entity.ts`. Kolom: `itemId`, `loanRequestId`, `jenis` (KELUAR atau KEMBALI), `jumlah` (unsigned int), `actorId`, `kondisi` (nullable), `createdAt`.

| No | Pemeriksaan | Hasil | Bukti |
|---|---|---|---|
| S-1 | KELUAR hanya saat serah terima | Terverifikasi. `moveStock(KELUAR)` hanya dipanggil dari `handover()` (L802). | Kode dan uji (UAT 36: setelah `handover`, `pengajuanDikeluarkan` 1, `jumlahDipinjam` 2) |
| S-2 | KEMBALI hanya saat pengembalian | Terverifikasi. `moveStock(KEMBALI)` hanya dipanggil dari `returnItems()` (L806). | Kode dan uji (UAT 36: setelah `return`, `jumlahDipinjam` 0 dan `stokTersedia` 8) |
| S-3 | Approval tidak menulis `stock_movements` | Terverifikasi. Jalur `decideByBaum()` (L639–716) dan `transition()` approve (L763) tidak memanggil `moveStock`. | Kode dan uji (UAT 36: setelah `baum-decision`, `jumlahDipinjam` tetap 0 dan `stokTersedia` tetap 8) |
| S-4 | `jumlahDipinjam` sama dengan total KELUAR dikurangi KEMBALI per barang | Sebagian. Perubahan `jumlahDipinjam` ada di `moveStock` (L809–835) dan sesuai dengan uji UAT 36. Query konsistensi di database belum dijalankan. | Lihat langkah verifikasi di bagian 7 |
| S-5 | Setiap baris memuat barang, jumlah, jenis, pengajuan, pelaku, dan waktu | Terverifikasi, dengan catatan F-02 (`kondisi` selalu null). | Kode |

Akses: riwayat stok dapat dibaca melalui `GET /api/v1/items/movements` (BAUM). Halaman audit log (`GET /api/v1/audit-logs`) hanya membaca `loan_request_status_history`, sehingga pergerakan stok tidak tampil di audit log.

## 6. Temuan

| ID | Temuan | Dampak | Rekomendasi & Keputusan PM (28 Des 2026) | Prioritas | Status |
|---|---|---|---|---|---|
| T-01 | Perubahan isi pengajuan oleh peminjam (FR-17) tidak tercatat. | Jejak FR-37 tidak lengkap. | Sudah ditangani di kode: `update()` menulis baris riwayat dengan status sama dan `reason` berisi field yang diubah (L273–280). | Tinggi | Selesai di kode. Belum ada laporan uji khusus. |
| F-01 | `actorName` tidak disimpan. Nama diambil saat dibaca. | Jika nama pelaku berubah atau akun dinonaktifkan, nama pada riwayat lama ikut berubah. | **Keputusan PM:** tetap dibaca saat query untuk rilis UAT saat ini (tidak perlu migrasi kolom snapshot menjelang UAT). | Rendah | Ditutup untuk UAT v1.0. |
| F-02 | Kolom `kondisi` pada `stock_movements` selalu null, dan pengembalian belum parsial. | Kondisi barang rusak atau hilang tidak tercatat di sistem. | Tambahkan input kondisi pada `return` di iterasi berikutnya atau tetapkan bahwa kondisi ditindaklanjuti di luar sistem (UC-06 alur alternatif). | Sedang | Keputusan BAUM. |
| F-03 | Pembuatan PDF awal setelah approval berjalan di luar transaksi (`decideByBaum()` L716; `transition()` L796) tanpa `try/catch`. | **Hasil verifikasi kode PM:** pengajuan `DISETUJUI` **tidak** terkunci tanpa surat PDF karena `getApprovalLetterPdf()` (`loan-requests.service.ts` L483–499) **sudah memiliki mekanisme *lazy regeneration*** dari baris riwayat `DISETUJUI` bila file PDF belum ada di disk. Risiko tersisa hanya kemungkinan respons HTTP `500` sesaat apabila penulisan disk gagal tepat setelah commit DB. | **Keputusan PM:** bukan blocker UAT 29/33; **jangan** memindahkan I/O pembuatan PDF ke dalam transaksi `pessimistic_write` (berisiko menahan lock DB). Azis cukup menambahkan hardening ringan `try/catch` + `Logger.warn` di L716 & L796 (masuk tiket `Tiket_Backend_Sinkronisasi_Reservasi_K01_2026-12-28.md`). | Rendah (Hardening) | Bukan blocker UAT; ditugaskan ke Azis. |
| F-04 | Notifikasi "diketahui" untuk Kabiro dibuat (`notifyKabiroDecision`), sebelumnya diduga belum tercatat di riwayat status. | **Hasil verifikasi kode PM:** pada `backend/src/notifications/notifications.service.ts` L369–L378 (`acknowledge()`), saat `KABIRO` memanggil `PATCH /api/v1/notifications/:id/acknowledge`, sistem **sudah mencatat baris** ke `loan_request_status_history` (`fromStatus = toStatus = decisionStatus`, `actorRole = KABIRO`, `reason = 'Keputusan akhir diketahui oleh Kabiro Umum'`). | Sudah sesuai kebutuhan pengawasan Kabiro di audit log. Tinggal diverifikasi saat eksekusi UAT 35. | — | **Selesai di kode.** |
| F-05 | Status PERLU_LENGKAPI dan PERLU_RESCHEDULE muncul di SRS Lampiran E, tetapi tidak ada di enum `LoanRequestStatus` (`common/enums/loan-request-status.enum.ts`, 8 nilai). | Alur pengembalian berkas atau penjadwalan ulang ditangani melalui penolakan ber-alasan (`DITOLAK`) atau edit saat `DIAJUKAN`. | **Keputusan PM (28 Des 2026):** ditunda di luar cakupan rilis v1.0 / UAT saat ini agar tidak mengubah state machine 8 status yang sudah stabil di backend dan frontend. | — | **Ditunda (Out-of-scope v1.0).** |
| F-06 | Zona waktu `createdAt` tidak diatur secara eksplisit di entity. | Riwayat bisa tercatat dalam zona waktu server, bukan WIB. | Verifikasi zona waktu database (`TZ=Asia/Jakarta`) pada deployment staging/produksi (terkait CR-08). | Sedang | Azis (saat deploy staging/produksi). |

## 7. Langkah Verifikasi Tambahan

Langkah berikut belum dijalankan. Dilakukan pada database uji MySQL 8 setelah migrasi terbaru:

1. Jalankan alur T-0 sampai T-8, termasuk jalur penolakan T-3 dan T-6, T-E, T-U, serta T-K (`PATCH /api/v1/notifications/:id/acknowledge` oleh `KABIRO`).
2. Untuk setiap pengajuan uji, jalankan `SELECT fromStatus, toStatus, actorId, actorRole, reason, createdAt FROM loan_request_status_history WHERE loanRequestId = ? ORDER BY createdAt;`. Jumlah baris harus sesuai dengan urutan transisi di atas.
3. Setelah `baum-decision` SETUJU, jalankan `SELECT COUNT(*) FROM stock_movements WHERE loanRequestId = ?`. Hasilnya harus 0 (S-3).
4. Untuk setiap barang, bandingkan `items.jumlahDipinjam` dengan `SUM(CASE WHEN jenis='KELUAR' THEN jumlah ELSE -jumlah END)` dari `stock_movements` (S-4).
5. Uji akses: TU fakultas lain dan MAHASISWA lain harus mendapat 403 saat membaca riwayat (UAT 6 dan 7). Pastikan `TU` memakai `GET /api/v1/loan-requests/:id/status-history`, sedangkan `BAUM_STAFF` / `KABAG_UMUM` / `KABIRO` memakai `GET /api/v1/loan-requests/baum/:id/status-history` dan `GET /api/v1/audit-logs`.

## 8. Kriteria Lulus UAT 35

- [ ] Setiap transisi T-0 sampai T-8 (serta T-K saat Kabiro melakukan acknowledge) memiliki baris riwayat dengan status lama, status baru, aktor, dan waktu.
- [ ] Penolakan (T-3, T-6) memiliki `reason` yang tidak kosong.
- [ ] Riwayat dapat dibaca melalui `GET /api/v1/loan-requests/:id/status-history` (TU), `GET /api/v1/loan-requests/baum/:id/status-history` (BAUM/Kabag/Kabiro), dan `GET /api/v1/audit-logs`.
- [ ] Approval tidak menulis `stock_movements` (S-3).
- [ ] Setiap pergerakan stok memiliki pasangan baris di `stock_movements` dan `loan_request_status_history`.
- [x] Keputusan PM atas F-03 (bukan blocker; *lazy regeneration* PDF sudah ada, hardening ringan `try/catch` ke Azis), F-04 (sudah ada di `notifications.service.ts`), dan F-05 (status `PERLU_*` ditunda di luar v1.0) sudah ditetapkan.

## 9. Kesimpulan

Pencatatan riwayat sudah diimplementasikan di seluruh transisi utama, termasuk perubahan isi pengajuan (T-01), unggah dokumen (T-U), dan acknowledge Kabiro (F-04/T-K). Alur T-0 sampai T-8 pernah dijalankan pada uji 19 Desember 2026, tetapi laporan uji tidak menampilkan isi baris riwayat, sehingga status UAT 35 **belum dapat dinyatakan lulus** hingga langkah verifikasi query/API pada Bagian 7 dijalankan oleh QA pada sesi UAT.
