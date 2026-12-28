# Paket Persiapan UAT — 39 Skenario Lampiran D

| Item | Keterangan |
|---|---|
| Penyusun | Anggraeni Ghea Saputri (System Analyst) |
| Tanggal | 28 Desember 2026 |
| Review & Pengesahan PM | Project Manager (Pajar) — 28 Desember 2026 (pengesahan 39 skenario, perbaikan status awal `SEED-C`/`SEED-F`, penambahan `SEED-G` & ruang/lab seed, serta koreksi endpoint UAT 35 untuk `KABAG_UMUM`) |
| Referensi delegasi | Delegasi P1 Tugas 3; Gantt 27a (PB-38) |
| Sumber skenario | SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx, Lampiran D.1 sampai D.6 |
| Pemeriksaan sumber | 39 skenario di SRS v2.0 identik dengan 39 skenario di SRS v1.1 (endpoint, skenario, hasil, acuan) |
| Bukti backend | Laporan_Uji_UAT29_UAT33_Surat_PDF.md dan Laporan_Uji_UAT36_dan_Kecepatan_Dashboard.md (19 Desember 2026); Laporan_Review_Backend_P1_2026-12-27.md (27 Desember 2026) |

## 1. Jumlah Skenario

Delegasi P1 dan Gantt awal menyebut **37 skenario** (UAT 1–37), sedangkan SRS v2.0 Lampiran D memuat **39 skenario** (1–39). Laporan backend dan QA menggunakan penomoran yang sama dengan SRS, termasuk UAT 29, 33, dan 36.

**Keputusan PM (28 Desember 2026):** Sesi UAT resmi menjalankan **39 skenario** sesuai Lampiran D SRS v2.0, dan baris Gantt `27c` diperluas menjadi **UAT 21–39** (serta WBS `6.4` dan `PB-38` diselaraskan ke 39 skenario).

## 2. Akun Uji per Peran

Akun uji dibuat oleh BAUM sebelum sesi. Kredensial tidak dicantumkan di dokumen ini dan disimpan di password manager tim. Peran yang dipakai sesuai enum backend.

| ID akun | Role (enum backend) | Prasyarat | Dipakai untuk |
|---|---|---|---|
| AKUN-01 | MAHASISWA | Biodata lengkap; KTM terunggah | Pemilik pengajuan utama (SEED-A, SEED-B, SEED-D) |
| AKUN-02 | MAHASISWA | Biodata lengkap | Uji isolasi lintas pengguna (UAT 6, 34) dan pemilik SEED-F, SEED-G |
| AKUN-03 | MAHASISWA | Biodata organisasi; surat izin Bidang 3 | Uji pengajuan atas nama Ormawa (SEED-C, SEED-E) |
| AKUN-04 | TU | Ditetapkan BAUM untuk FTI | Verifikasi pengajuan FTI |
| AKUN-05 | TU | Ditetapkan BAUM untuk FIKSI | Uji lintas fakultas (UAT 7, 28) |
| AKUN-06 | BAUM_STAFF | NIP dan unit kerja terisi | Pengelolaan stok, serah terima, pengembalian, dan data master |
| AKUN-07 | KABAG_UMUM | Jabatan Kabag Umum | Approver akhir (UAT 3, 29–32, 35) |
| AKUN-08 | KABIRO | Jabatan Kabiro Umum dan Kepegawaian | Penerima notifikasi diketahui (UAT 29, 31, 35) |

**Konfirmasi PM tentang Ormawa (28 Des 2026):** Enum role backend tetap memuat `MAHASISWA`, `TU`, `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO` sesuai `BR-11`. Pengajuan atas nama Ormawa secara resmi diuji melalui role `MAHASISWA` dengan mengisi kolom `unitKerja` dan `penanggungJawab` organisasi.

## 3. Data Seed Pengajuan

Tujuh pengajuan dibuat sebelum sesi agar setiap status dapat diuji tanpa bentrok transisi (`409 Conflict`). Gunakan barang "Proyektor" (total 8 unit, sesuai dataset UAT 36) dan "Kabel HDMI" (total 10 unit). Seluruh seed wajib memiliki **Ruang atau Lab** karena validasi backend `LoanRequestsService.create()` mewajibkan tepat satu ruang/lab serta minimal satu barang.

| ID seed | Status awal | Pemilik | Ruang / Lab | Barang dan jumlah | Dipakai pada skenario |
|---|---|---|---|---|---|
| SEED-A | DIAJUKAN | AKUN-01 | Ruang 5.1 | Proyektor 2 | 6, 7, 24, 26, 28 |
| SEED-B | DIVERIFIKASI_TU | AKUN-01 | Ruang 5.2 | Proyektor 1 | 25, 27 (catatan: untuk UAT 27 gunakan pengajuan DIAJUKAN baru atau buat salinan SEED-A sebelum UAT 26) |
| SEED-C | **DIPROSES_BAUM** | AKUN-03 | Ruang 6.1 | Kabel HDMI 3 | 15, 32, 29 → 33 → 39 → 38 → 36 |
| SEED-D | DIKELUARKAN | AKUN-01 | Ruang 6.2 | Kabel HDMI 2 | 37 |
| SEED-E | SELESAI | AKUN-03 | Ruang 7.1 | Proyektor 1 | 34, 35 |
| SEED-F | DITOLAK | AKUN-02 | Ruang 7.2 | Kabel HDMI 1 | 34 (cek tampilan status DITOLAK & isolasi akun) |
| SEED-G | **DIPROSES_BAUM** | AKUN-02 | Ruang 6.3 | Kabel HDMI 1 | 30, 31 (penolakan Kabag Umum tanpa alasan → 400, lalu dengan alasan → DITOLAK) |

**Urutan eksekusi wajib untuk `SEED-C` dan `SEED-G` (menghindari `409 Conflict`):**
1. **`SEED-C` (awal `DIPROSES_BAUM`, Ruang 6.1):** Jalankan **UAT 15** (cek Ruang 6.1 terpakai) dan **UAT 32** (uji `403` approve oleh Mahasiswa/TU) terlebih dahulu → jalankan **UAT 29** (`POST /:id/baum-decision` `SETUJU` oleh `AKUN-07`, status menjadi `DISETUJUI`) → jalankan **UAT 33** (unduh `surat-pdf`) → jalankan **UAT 39** (uji `403` `handover` oleh Mahasiswa/TU) → jalankan **UAT 38** (`POST /:id/handover` oleh `AKUN-06`, status menjadi `DIKELUARKAN`) → jalankan **UAT 36** (cek dashboard).
2. **`SEED-G` (awal `DIPROSES_BAUM`, Ruang 6.3):** Jalankan **UAT 30** (tolak tanpa alasan → `400`, status tetap `DIPROSES_BAUM`) → lalu jalankan **UAT 31** (tolak dengan alasan → status menjadi `DITOLAK`).
3. **UAT 27 (TU menolak):** Gunakan pengajuan berstatus `DIAJUKAN` (misal buat 1 draft+submit dari `AKUN-01` sebelum UAT 26, atau jalankan UAT 27 pada pengajuan baru agar `SEED-A` tetap utuh untuk UAT 26).

## 4. Prasyarat Data Master

- 7 fakultas UKRI (FTI, FIKSI, FTSP, FASOS, FEB, MIPA, FAPERTA) sesuai Tabel 2.3 SRS.
- 16 program studi dengan jenjang S1 atau S2 dan relasi ke fakultas.
- Ruang kelas lantai 5, 6, dan 7 dengan nomor 1 sampai 10.
- Laboratorium uji dengan nama dan pengelola.
- Barang uji: Proyektor (total 8) dan Kabel HDMI (total 10).
- Berkas uji: surat izin Bidang 3 dalam format PDF, JPEG, dan PNG, serta satu berkas yang sengaja tidak sesuai format untuk skenario 23.

## 5. Pemetaan 39 Skenario

Kolom "Skenario", "Hasil yang diharapkan", dan "Acuan" diambil persis dari SRS v2.0. Kolom "Endpoint implementasi" memetakan endpoint usulan SRS ke endpoint di kode commit 8b92aee (prefix `/api/v1`). Kolom "Bukti backend" hanya memuat bukti yang tercantum di laporan uji. Kolom "Status" dikosongkan untuk diisi saat sesi.

Catatan pemetaan endpoint:
- Pengembalian tidak memiliki endpoint `/items/{id}/returns`. Implementasinya `POST /api/v1/loan-requests/:id/return`.
- Serah terima tidak memiliki `/bookings/{id}/serah-terima`. Implementasinya `POST /api/v1/loan-requests/:id/handover`.
- Riwayat status memiliki dua route terpisah berdasarkan peran:
  - **`TU`:** `GET /api/v1/loan-requests/:id/status-history` (dibatasi `@Roles(Role.TU)`).
  - **`BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`:** `GET /api/v1/loan-requests/baum/:id/status-history` dan `GET /api/v1/audit-logs`.
- Tidak ada endpoint detail pengajuan untuk MAHASISWA. Hanya daftar (`GET /api/v1/loan-requests/mine`). Skenario 6 diuji dengan cara itu.
- Daftar prodi hanya tersedia per fakultas (`GET /api/v1/faculties/:fakultasId/programs`).

### D.1 Autentikasi dan Hak Akses (skenario 1–7)

| No | Method dan endpoint SRS | Endpoint implementasi | Skenario (SRS) | Hasil yang diharapkan (SRS) | Acuan | Akun uji | Langkah uji | Bukti backend | Status (Lulus/Gagal) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | POST /api/auth/login | POST /api/v1/auth/login | Login User dengan kredensial valid | Token dikembalikan, peran User | FR-01, FR-02 | AKUN-01 (MAHASISWA) | Login dengan email dan kata sandi akun MAHASISWA valid. | — | |
| 2 | POST /api/auth/login | POST /api/v1/auth/login | Login TU dengan kredensial valid | Token dikembalikan, peran TU | FR-01, FR-02 | AKUN-04 (TU FTI) | Login dengan akun TU valid. | — | |
| 3 | POST /api/auth/login | POST /api/v1/auth/login | Login BAUM (Kabag) dengan kredensial valid | Token dikembalikan, peran BAUM | FR-01, FR-02 | AKUN-07 (KABAG_UMUM) | Login dengan akun Kabag Umum valid; catat peran yang diterima. | — | |
| 4 | POST /api/auth/login | POST /api/v1/auth/login | Login dengan kata sandi salah | Ditolak dengan pesan kesalahan | FR-01 | AKUN-01 (MAHASISWA) | Kirim kata sandi salah. Jalankan sebelum uji lain yang mengirim banyak login (agar tidak memicu 429). | — | |
| 5 | GET /api/bookings | GET /api/v1/loan-requests/mine | Akses tanpa token | Ditolak, 401 (asumsi) | FR-01 | Tanpa akun | Panggil tanpa header Authorization. | — | |
| 6 | GET /api/bookings/{id} | GET /api/v1/loan-requests/mine (cek isolasi) | User membuka pengajuan milik User lain | Ditolak, 403 (asumsi) | FR-04 | AKUN-02 (MAHASISWA lain) | Login sebagai AKUN-02 dan pastikan SEED-A milik AKUN-01 tidak tampil. Catatan: tidak ada endpoint detail untuk MAHASISWA, sehingga uji ini memakai daftar milik sendiri. | — | |
| 7 | GET /api/bookings/{id} | GET /api/v1/loan-requests/tu/faculty/:id | TU membuka pengajuan dari fakultas lain | Ditolak, 403 (asumsi) | FR-04, BR-03 | AKUN-05 (TU FIKSI) | Buka detail SEED-A (fakultas FTI) dari akun TU FIKSI. | — | |

### D.2 Data Master (skenario 8–14)

| No | Method dan endpoint SRS | Endpoint implementasi | Skenario (SRS) | Hasil yang diharapkan (SRS) | Acuan | Akun uji | Langkah uji | Bukti backend | Status (Lulus/Gagal) |
|---|---|---|---|---|---|---|---|---|---|
| 8 | GET /api/fakultas | GET /api/v1/faculties | Mengambil daftar fakultas | 7 fakultas UKRI tampil | FR-06a | AKUN-01 (MAHASISWA) | Panggil daftar fakultas. | — | |
| 9 | GET /api/prodi | GET /api/v1/faculties/:fakultasId/programs | Mengambil daftar prodi | 16 prodi beserta jenjang & fakultas tampil | FR-06b | AKUN-01 (MAHASISWA) | Panggil daftar prodi per fakultas dan jumlahkan seluruh prodi (16). Catatan: tidak ada endpoint daftar prodi tanpa fakultasId. | — | |
| 10 | GET /api/rooms | GET /api/v1/rooms | Mengambil daftar ruang | Lantai 5, 6, 7 dengan ruang 1-10 | FR-06c | AKUN-01 (MAHASISWA) | Panggil daftar ruang. | — | |
| 11 | GET /api/labs | GET /api/v1/labs | Mengambil daftar laboratorium | Nama dan pengelola tiap lab tampil | FR-07 | AKUN-01 (MAHASISWA) | Panggil daftar laboratorium. | — | |
| 12 | GET /api/items | GET /api/v1/items | Mengambil daftar barang BAUM | Kode, nama, total, dipinjam, tersedia tampil | FR-08, FR-30 | AKUN-01 (MAHASISWA) | Panggil daftar barang dan periksa field kode, nama, total, dipinjam, dan stok tersedia. | — | |
| 13 | POST /api/items | POST /api/v1/items | BAUM menambah barang | Barang baru tersimpan dan muncul di daftar | FR-09 | AKUN-06 (BAUM_STAFF) | Tambahkan barang uji baru, lalu cek daftar. | — | |
| 14 | POST /api/items | POST /api/v1/items | User/TU mencoba menambah barang | Ditolak, 403 (asumsi) | FR-02, FR-09 | AKUN-01, AKUN-04 | Coba tambah barang dari akun MAHASISWA dan TU. | — | |

### D.3 Ketersediaan dan Stok (skenario 15–16)

| No | Method dan endpoint SRS | Endpoint implementasi | Skenario (SRS) | Hasil yang diharapkan (SRS) | Acuan | Akun uji | Langkah uji | Bukti backend | Status (Lulus/Gagal) |
|---|---|---|---|---|---|---|---|---|---|
| 15 | GET /api/rooms/availability?date= | GET /api/v1/rooms/availability?date= | Cek ketersediaan ruang sebelum mengajukan | Ruang yang sudah dipakai pada tanggal itu terlihat | FR-32, Kriteria 5 | AKUN-01 (MAHASISWA) | Cek ruang pada tanggal yang sudah dipakai SEED-C (Ruang 6.1). | — | |
| 16 | GET /api/items | GET /api/v1/items/availability?date= | Cek stok sebelum mengajukan | Jumlah tersedia tampil sebelum formulir dikirim | FR-16, Kriteria 5 | AKUN-01 (MAHASISWA) | Cek stok per tanggal sebelum mengirim. Angka harus mengikuti rumus K-01. | Smoke CR-02 dan unit test K-01 (27 Des) | |

### D.4 Pengajuan dan Validasi H-7 (skenario 17–25)

| No | Method dan endpoint SRS | Endpoint implementasi | Skenario (SRS) | Hasil yang diharapkan (SRS) | Acuan | Akun uji | Langkah uji | Bukti backend | Status (Lulus/Gagal) |
|---|---|---|---|---|---|---|---|---|---|
| 17 | POST /api/bookings | POST /api/v1/loan-requests, lalu POST /:id/documents (3 berkas), lalu POST /:id/submit | Pengajuan ruang lengkap dengan surat Bidang 3 dan biodata, waktu ≥ H-7 | Pengajuan tersimpan dengan status DIAJUKAN | FR-11, FR-12, BR-07 | AKUN-01 (MAHASISWA) | Buat pengajuan ruang (beserta minimal satu barang sesuai validasi backend) dengan tanggal minimal H-7, unggah tiga berkas wajib, lalu kirim. Status akhir DIAJUKAN. | UAT 36: create, unggah, dan submit lulus (19 Des) | |
| 18 | POST /api/bookings | POST /api/v1/loan-requests/:id/submit | Pengajuan tanpa surat izin Bidang 3 | Ditolak, sistem meminta kelengkapan | FR-14, BR-01, BR-08, Kriteria 2 | AKUN-01 (MAHASISWA) | Kirim tanpa berkas surat izin Bidang 3. Sistem harus menolak dengan pesan kelengkapan. | — | |
| 19 | POST /api/bookings | POST /api/v1/loan-requests/:id/submit | Pengajuan mahasiswa tanpa KTM | Ditolak, sistem meminta KTM | FR-14, BR-02, Kriteria 2 | AKUN-01 (MAHASISWA) | Kirim tanpa KTM. Sistem harus menolak. | — | |
| 20 | POST /api/bookings | POST /api/v1/loan-requests | Pengajuan dengan waktu kurang dari H-7 | Ditolak otomatis, pesan H-7 | BR-07, Kriteria 7 | AKUN-01 (MAHASISWA) | Buat pengajuan dengan tanggal kurang dari 7 hari dari hari ini (zona WIB). Sistem harus menolak dengan pesan H-7. | Smoke CR-08 (27 Des) | |
| 21 | POST /api/bookings | POST /api/v1/loan-requests | Pengajuan barang melebihi stok tersedia | Ditolak, stok tidak berubah | FR-16, BR-05 | AKUN-01 (MAHASISWA) | Ajukan jumlah di atas stok tersedia pada tanggal tersebut. Sistem harus menolak dan stok tidak berubah (lihat sinkronisasi K-01 pada tiket Azis). | Smoke CR-02 (27 Des), belum dipetakan per skenario | |
| 22 | POST /api/bookings | POST /api/v1/loan-requests | Pengajuan barang dengan beberapa item sekaligus | Satu pengajuan memuat lebih dari satu barang | FR-15 | AKUN-01 (MAHASISWA) | Ajukan dua barang dalam satu pengajuan. Pengajuan harus memuat keduanya. | — | |
| 23 | POST /api/bookings/{id}/files | POST /api/v1/loan-requests/:id/documents | Unggah surat dengan format/ukuran tidak sesuai | Ditolak, berkas tidak tersimpan | FR-13 | AKUN-01 (MAHASISWA) | Unggah berkas dengan isi yang tidak sesuai jenisnya (MIME dipalsukan). Sistem harus menolak dan tidak menyimpan berkas. | Smoke CR-03 (27 Des) | |
| 24 | PATCH /api/bookings/{id} | PATCH /api/v1/loan-requests/:id | User mengubah daftar barang saat DIAJUKAN | Perubahan tersimpan dan tercatat | FR-17 | AKUN-01 (MAHASISWA) | Ubah daftar barang pada SEED-A saat DIAJUKAN. Perubahan tersimpan dan tercatat di riwayat. | Kode: riwayat edit (T-E) pada commit 8b92aee | |
| 25 | PATCH /api/bookings/{id} | PATCH /api/v1/loan-requests/:id | User mengubah pengajuan yang sudah DIVERIFIKASI_TU | Ditolak, pengajuan baru harus dibuat | FR-18 | AKUN-01 (MAHASISWA) | Ubah SEED-B saat DIVERIFIKASI_TU. Sistem harus menolak. | — | |

### D.5 Verifikasi TU dan Persetujuan BAUM (skenario 26–32)

| No | Method dan endpoint SRS | Endpoint implementasi | Skenario (SRS) | Hasil yang diharapkan (SRS) | Acuan | Akun uji | Langkah uji | Bukti backend | Status (Lulus/Gagal) |
|---|---|---|---|---|---|---|---|---|---|
| 26 | POST /api/bookings/{id}/tu-decision | POST /api/v1/loan-requests/:id/tu-decision (SETUJU) | TU fakultas menyetujui pengajuan | Status DIVERIFIKASI_TU, diteruskan ke BAUM | FR-20a, FR-21a, BR-03 | AKUN-04 (TU FTI) | Setujui SEED-A dari akun TU FTI. Status DIVERIFIKASI_TU dan pengajuan masuk antrean BAUM. | UAT 36: tu-decision SETUJU lulus (19 Des) | |
| 27 | POST /api/bookings/{id}/tu-decision | POST /api/v1/loan-requests/:id/tu-decision (TOLAK) | TU fakultas menolak tanpa alasan | Ditolak oleh sistem, alasan wajib | FR-22a | AKUN-04 (TU FTI) | Pada pengajuan berstatus DIAJUKAN (hasil UAT 17), tolak tanpa alasan (harus ditolak 400), lalu tolak dengan alasan (status DITOLAK, alasan tampil). | — | |
| 28 | POST /api/bookings/{id}/tu-decision | POST /api/v1/loan-requests/:id/tu-decision | TU fakultas lain mencoba verifikasi | Ditolak, 403 (asumsi) | FR-04, BR-03 | AKUN-05 (TU FIKSI) | Verifikasi SEED-A (FTI) dari akun TU FIKSI. Sistem harus menolak (403). | — | |
| 29 | POST /api/bookings/{id}/baum-decision | POST /api/v1/loan-requests/:id/baum-decision (SETUJU) | Kabag Umum menyetujui pengajuan | Status DISETUJUI, surat PDF tergenerate, stok belum berubah, Kabiro menerima notif 'diketahui' | FR-20b, FR-24, FR-29a, BR-04, BR-10, Kriteria 8 | AKUN-07 (KABAG_UMUM) | Setujui SEED-C (status awal `DIPROSES_BAUM`). Status menjadi DISETUJUI, surat PDF dibuat, stok tidak berubah, dan Kabiro menerima notifikasi. | UAT 29 lulus (19 Des); CR-01 (27 Des) | |
| 30 | POST /api/bookings/{id}/baum-decision | POST /api/v1/loan-requests/:id/baum-decision (TOLAK) | Kabag Umum menolak tanpa alasan | Ditolak oleh sistem, alasan wajib | FR-22b | AKUN-07 (KABAG_UMUM) | Tolak SEED-G (status awal `DIPROSES_BAUM`) tanpa alasan. Sistem harus menolak (400) dan status tetap `DIPROSES_BAUM`. | — | |
| 31 | POST /api/bookings/{id}/baum-decision | POST /api/v1/loan-requests/:id/baum-decision (TOLAK) | Kabag Umum menolak dengan alasan | Status DITOLAK, alasan tampil bagi User & TU, Kabiro menerima notif 'diketahui' | FR-22b, FR-25, BR-04 | AKUN-07 (KABAG_UMUM) | Tolak SEED-G (status `DIPROSES_BAUM`) dengan alasan. Status menjadi DITOLAK, alasan tampil bagi peminjam dan TU, dan Kabiro menerima notifikasi. | — | |
| 32 | POST /api/bookings/{id}/baum-decision | POST /api/v1/loan-requests/:id/baum-decision | User/TU mencoba approve | Ditolak, 403 (asumsi) | FR-20b, BR-04 | AKUN-01, AKUN-04 | Jalankan sebelum UAT 29: coba setujui SEED-C dari akun MAHASISWA dan TU. Sistem harus menolak (403). | CR-01: hanya KABAG_UMUM (27 Des) | |

### D.6 Surat PDF, Dashboard, dan Pengembalian (skenario 33–39)

| No | Method dan endpoint SRS | Endpoint implementasi | Skenario (SRS) | Hasil yang diharapkan (SRS) | Acuan | Akun uji | Langkah uji | Bukti backend | Status (Lulus/Gagal) |
|---|---|---|---|---|---|---|---|---|---|
| 33 | /api/bookings/{id}/surat-pdf | GET /api/v1/loan-requests/:id/surat-pdf | File PDF terdownload, berisi detail persetujuan | File PDF terdownload, berisi detail persetujuan | FR-29a, BR-10, Kriteria 8 | AKUN-03 (MAHASISWA, uji Ormawa) | Jalankan setelah UAT 29: unduh surat untuk SEED-C sebagai pemilik. File PDF terunduh dan isinya memuat detail persetujuan. | UAT 33 lulus (19 Des): HTTP 200, PDF 3.114 byte, isi terverifikasi | |
| 34 | /api/bookings | GET /api/v1/loan-requests/mine | Status DIAJUKAN/DIVERIFIKASI_TU/DIPROSES_BAUM/DISETUJUI/DITOLAK/SELESAI tampil | Status DIAJUKAN/DIVERIFIKASI_TU/DIPROSES_BAUM/DISETUJUI/DITOLAK/SELESAI tampil | FR-25, FR-26, FR-36 | AKUN-02, AKUN-03 | Cek status SEED-E (SELESAI) dari AKUN-03 dan SEED-F (DITOLAK) dari AKUN-02. Akun lain tidak melihat pengajuan ini. | Parsial: alur UAT 36 (19 Des); isolasi belum diuji | |
| 35 | /api/bookings/{id}/history | **GET /api/v1/loan-requests/baum/:id/status-history** dan **GET /api/v1/audit-logs** *(catatan: route `GET /api/v1/loan-requests/:id/status-history` khusus untuk role TU)* | Status lama, status baru, pelaku, waktu tercatat | Status lama, status baru, pelaku, waktu tercatat | FR-29, FR-37, NFR-07 | AKUN-07 (KABAG_UMUM) | Buka riwayat SEED-E melalui `/baum/:id/status-history` dan `/audit-logs`. Setiap baris memuat status lama, status baru, pelaku, dan waktu (termasuk baris acknowledge Kabiro setelah UAT 29/31). | Belum ada hasil uji isi riwayat. Lihat dokumen Verifikasi_Audit_Log | |
| 36 | /api/dashboard | GET /api/v1/dashboard | Ruang dan barang yang sedang dipakai serta stok terbaru | Ruang dan barang yang sedang dipakai serta stok terbaru | FR-33, FR-35, Kriteria 4 | AKUN-06 (BAUM_STAFF) | Setelah SEED-C disetujui (UAT 29) dan diserahkan (UAT 38), cek dashboard. Data pemakaian dan stok diperbarui. | UAT 36 lulus (19 Des): ETag berubah, respons 16 ms | |
| 37 | /api/items/{id}/returns | POST /api/v1/loan-requests/:id/return | Jumlah tersedia bertambah, status SELESAI | Jumlah tersedia bertambah, status SELESAI | FR-34, UC-06 | AKUN-06 (BAUM_STAFF) | Catat pengembalian SEED-D. Stok tersedia bertambah, status SELESAI, dan riwayat stok KEMBALI tercatat. | UAT 36: return lulus (19 Des) | |
| 38 | /api/bookings/{id}/serah-terima | POST /api/v1/loan-requests/:id/handover | Status DIKELUARKAN, stok dipinjam bertambah, stok tersedia berkurang | Status DIKELUARKAN, stok dipinjam bertambah, stok tersedia berkurang | FR-31, UC-05, BR-09 | AKUN-06 (BAUM_STAFF) | Jalankan setelah UAT 33 & 39: catat serah terima SEED-C. Status DIKELUARKAN, jumlah dipinjam bertambah, dan riwayat stok KELUAR tercatat. | UAT 36: handover lulus (19 Des) | |
| 39 | /api/bookings/{id}/serah-terima | POST /api/v1/loan-requests/:id/handover | Ditolak, 403 (asumsi) | Ditolak, 403 (asumsi) | FR-02, FR-04 | AKUN-01, AKUN-04 | Jalankan setelah UAT 29 (sebelum UAT 38): coba catat serah terima SEED-C dari akun MAHASISWA dan TU. Sistem harus menolak (403). | Kode: @Roles(BAUM_STAFF) (controller L551) | |

## 6. Ringkasan Cakupan per Kelompok

| Kelompok | Skenario | Jumlah | Bukti backend yang ada | Kesiapan |
|---|---|---|---|---|
| D.1 Autentikasi dan hak akses | 1–7 | 7 | Smoke test: logout ke 401 (27 Des) | Sebagian |
| D.2 Data master | 8–14 | 7 | Belum ada | Belum diuji |
| D.3 Ketersediaan dan stok | 15–16 | 2 | Smoke CR-02 dan unit test K-01 (27 Des) | Sebagian |
| D.4 Pengajuan dan validasi H-7 | 17–25 | 9 | UAT 36 (create, unggah, submit); smoke CR-03 dan CR-08 | Sebagian |
| D.5 Verifikasi TU dan persetujuan BAUM | 26–32 | 7 | UAT 29 lulus; UAT 36 tu-decision; CR-01 | Sebagian |
| D.6 Surat PDF, dashboard, dan pengembalian | 33–39 | 7 | UAT 33 lulus; UAT 36 lulus (dashboard, return, handover) | Sebagian besar |
| **Total** | **1–39** | **39** | | |

Bukti backend bersifat uji API dan belum mencakup UI. Bukti ini tidak menggantikan UAT bersama BAUM dan QA.

## 7. Format Berita Acara UAT

Berita acara dibuat untuk setiap sesi UAT dan ditandatangani perwakilan BAUM, QA, dan PM.

| Bagian | Isi |
|---|---|
| Nomor BA | BA-UAT-[nomor]/[bulan]/2027 |
| Tanggal dan waktu sesi | |
| Lokasi atau tautan sesi | |
| Peserta | Perwakilan BAUM: ______ · QA (Naufal): ______ · SA (Ghea): ______ · Backend (Azis): ______ · PM (Pajar): ______ |
| Lingkungan uji | Commit aplikasi: ______ · Database: ______ · Alamat API: ______ |
| Ringkasan hasil | Lulus: ___ dari 39 · Gagal: ___ · Tidak dijalankan: ___ |
| Daftar temuan | ID temuan · No skenario · Deskripsi · Tingkat (kritis, mayor, minor) · Status perbaikan |
| Keputusan | Lulus / Lulus dengan catatan / Tidak lulus |
| Tanda tangan | Perwakilan BAUM: ______ · QA: ______ · PM: ______ |

## 8. Catatan dan Keputusan Terbuka

- **Jumlah skenario (Disahkan PM 28 Des 2026):** 39 skenario (SRS v2.0). Baris Gantt `27c` diperluas menjadi UAT 21–39.
- Kode status 401 dan 403 pada Lampiran D telah selaras dengan guard JWT & `RolesGuard` backend.
- Skenario 33 (surat PDF) sudah lulus uji API pada 19 Desember 2026. Template surat final mengikuti sign-off BAUM yang tersimpan pada lokasi manajemen terpisah.
- Skenario 35 (riwayat) belum memiliki hasil uji isi riwayat. Lihat `Verifikasi_Audit_Log_FR37_UAT35.md`.
- Catatan `F-03`: mekanisme *lazy regeneration* PDF sudah tersedia di `GET /api/v1/loan-requests/:id/surat-pdf` (`loan-requests.service.ts` L483–499), sehingga tidak lagi menjadi blocker UAT 29 dan 33 (hardening `try/catch` ringan ditangani pada tiket Azis).
