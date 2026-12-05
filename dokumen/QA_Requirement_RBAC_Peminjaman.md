# Requirement dan Skenario QA — RBAC Peminjaman

## Tujuan

Memastikan hanya Mahasiswa yang dapat mengajukan peminjaman, sementara TU dan BAUM menggunakan akses sesuai tugas verifikasi/persetujuan. Pengujian mencakup API backend dan visibilitas menu frontend.

## Lingkungan dan data uji

- Jalankan migration backend terbaru dan seed fakultas serta akun staf lokal.
- Gunakan akun uji `MAHASISWA` pada Fakultas A dan Fakultas B, akun `TU` Fakultas A, serta akun `BAUM_STAFF`.
- Siapkan satu ruang/laboratorium dan satu barang aktif dengan stok tersedia.
- Untuk pengajuan Mahasiswa, gunakan tanggal mulai minimal H-7 dan dokumen uji non-PII: Surat Bidang 3, KTM, dan Biodata Ormawa.
- Catat ID data yang dibuat oleh pengujian; gunakan data uji khusus dan hapus sesuai prosedur lingkungan QA.

## Requirement yang dapat diuji

| ID | Requirement |
|---|---|
| QA-RBAC-01 | Mahasiswa terautentikasi dapat membuat draft, mengunggah dokumen milik sendiri, dan mengirim pengajuan jika validasi bisnis serta dokumen wajib terpenuhi. |
| QA-RBAC-02 | TU, BAUM Staff, Kabag Umum, dan Kabiro tidak dapat membuat draft, mengunggah dokumen, atau mengirim pengajuan; backend mengembalikan HTTP `403`. |
| QA-RBAC-03 | TU hanya dapat melihat dan memutuskan pengajuan Mahasiswa dari fakultas yang ditetapkan pada akun TU. Pengajuan lintas fakultas menghasilkan HTTP `403`. |
| QA-RBAC-04 | TU hanya dapat memverifikasi atau menolak pengajuan berstatus `DIAJUKAN`; penolakan mewajibkan alasan. Persetujuan tahap TU mengubah status ke `DIVERIFIKASI_TU` untuk diproses BAUM. |
| QA-RBAC-05 | Perubahan status mencatat status lama/baru, aktor, role aktor, waktu, dan alasan penolakan; TU dapat membaca riwayat hanya untuk fakultasnya. |
| QA-RBAC-06 | Menu dan formulir “Ajukan peminjaman” hanya tampil untuk role `MAHASISWA`. Menyembunyikan menu adalah kontrol UX; API backend tetap harus mengembalikan `403` untuk role staf. |

## Skenario pengujian

### QA-RBAC-01 — Mahasiswa mengajukan peminjaman berhasil

1. Login sebagai Mahasiswa aktif.
2. Buat draft dengan resource dan barang aktif, jumlah tidak melebihi stok, tanggal H-7 atau lebih, dan data wajib valid.
3. Unggah Surat Bidang 3, KTM, dan Biodata Ormawa pada draft tersebut.
4. Kirim draft.

**Hasil yang diharapkan:** draft berhasil dibuat; dokumen diterima secara privat; pengiriman menghasilkan status `DIAJUKAN`.

### QA-RBAC-02 — Staf tidak dapat meminjam

Jalankan untuk masing-masing role `TU`, `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO` menggunakan token valid dan payload yang valid secara bentuk.

1. `POST /loan-requests`.
2. `POST /loan-requests/{id}/documents`.
3. `POST /loan-requests/{id}/submit`.

**Hasil yang diharapkan:** setiap tindakan ditolak dengan HTTP `403`; tidak ada draft atau dokumen baru yang tersimpan. Untuk submit/upload, gunakan ID draft yang ada di data uji agar hasil tidak bergantung pada ID acak.

### QA-RBAC-03 — Cakupan TU hanya fakultas sendiri

1. Login sebagai TU Fakultas A dan panggil `GET /loan-requests/tu/faculty`.
2. Pastikan daftar hanya memuat pengajuan Mahasiswa Fakultas A dan tidak menampilkan draft.
3. Minta riwayat, dokumen, verifikasi, atau penolakan untuk pengajuan Fakultas B.

**Hasil yang diharapkan:** daftar hanya berisi pengajuan dalam cakupan Fakultas A; setiap akses langsung ke pengajuan Fakultas B ditolak dengan HTTP `403`.

### QA-RBAC-04 — Keputusan TU tahap pertama

1. Login sebagai TU dari fakultas yang sama dengan peminjam.
2. Verifikasi pengajuan `DIAJUKAN` dengan data identitas dan dokumen wajib lengkap.
3. Ulangi pada pengajuan lain dengan `POST /loan-requests/{id}/reject` tanpa alasan, lalu dengan alasan.
4. Coba verifikasi/menolak pengajuan dengan status selain `DIAJUKAN`.

**Hasil yang diharapkan:** verifikasi berhasil mengubah status ke `DIVERIFIKASI_TU`; penolakan tanpa alasan ditolak; penolakan beralasan mengubah status ke `DITOLAK`; transisi dari status yang tidak sesuai ditolak.

### QA-RBAC-05 — Jejak audit status

1. Ambil `GET /loan-requests/{id}/status-history` untuk pengajuan dalam fakultas TU.
2. Ulangi dengan TU fakultas lain dan role selain TU.

**Hasil yang diharapkan:** riwayat memuat perubahan sejak migration audit dipasang beserta aktor, role, waktu, dan alasan bila ada. TU lintas fakultas dan role selain TU ditolak. Pengajuan yang dibuat sebelum migration mungkin tidak memiliki peristiwa historis.

### QA-RBAC-06 — Visibilitas form pada frontend

1. Login sebagai Mahasiswa dan pastikan menu serta form “Ajukan peminjaman” tampil.
2. Login sebagai TU, BAUM Staff, Kabag Umum, dan Kabiro; pastikan menu tidak tampil, aksi lanjut dari ketersediaan tidak tersedia, dan form tidak dapat dibuka dari state navigasi sebelumnya.
3. Dengan sesi staf, panggil API pengajuan secara langsung.

**Hasil yang diharapkan:** menu/form hanya tersedia bagi Mahasiswa; pemanggilan langsung ke API tetap menghasilkan HTTP `403`.

## Hasil eksekusi

QA mengisi status `Lulus/Gagal`, waktu, versi commit, lingkungan, dan bukti request/response tanpa menyertakan token, isi KTM, atau dokumen pribadi.

| ID skenario | Status | Bukti / catatan |
|---|---|---|
| QA-RBAC-01 | Belum dijalankan | |
| QA-RBAC-02 | Belum dijalankan | |
| QA-RBAC-03 | Belum dijalankan | |
| QA-RBAC-04 | Belum dijalankan | |
| QA-RBAC-05 | Belum dijalankan | |
| QA-RBAC-06 | Belum dijalankan | |

## Open issue di luar cakupan requirement ini

Gate berupa surat internal yang disetujui/ditandatangani staf sebelum BAUM menyetujui pengajuan belum dapat diuji sebagai requirement final. Jenis surat, pihak penandatangan, model tanda tangan, dan hubungan BAUM dengan keputusan akhir Kabag Umum masih perlu keputusan bisnis sesuai `.agents/business_rules.md`.
