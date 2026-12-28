# Requirement Pengujian Ulang (Re-Test) QA — Perbaikan Frontend 22 Desember 2026

- **Tanggal:** 22 Desember 2026
- **Branch referensi:** `fitur_ketersediaan_dan_pengajuan_barang`
- **Commit yang diuji:** `06c0396` (`fix(frontend): update handover PDF message and add direct surat-pdf actions`)
- **Dokumen sebelumnya yang ikut di-push hari ini (`6b59937`):** `dokumen/QA_Requirement_Frontend_2026-12-20.md` dan `dokumen/Laporan_PM_Frontend_2026-12-20.md`
- **Cakupan perbaikan hari ini:**
  - `frontend/src/components/HandoverPanel.tsx`
  - `frontend/src/components/StudentLoanHistory.tsx`
- **Verifikasi developer sebelum push (Node `v22.22.2`):** `build` PASS (`3.36s`), `lint` PASS (`0` error/`0` warning), `test` PASS (`75/75` tes di 12 file)
- **Status pengujian ulang QA di browser:** **Belum dijalankan**

---

## 1. Tujuan Re-Test

Memastikan temuan QA **“Pesan serah-terima menyatakan PDF belum tersedia meskipun unduhan berhasil”** sudah benar-benar tertutup di sisi frontend, serta aksi pratinjau dan unduh surat persetujuan PDF berjalan akurat pada peran **`BAUM_STAFF`** dan **`MAHASISWA`**.

## 2. Prasyarat Lingkungan & Data Uji

1. Pastikan frontend dan backend berada pada branch **`fitur_ketersediaan_dan_pengajuan_barang`** terbaru (minimal commit **`06c0396`**).
2. Backend aktif dan terhubung ke database dengan migration/seed terbaru.
3. Akun uji tersedia untuk role **`BAUM_STAFF`** dan **`MAHASISWA`**.
4. Minimal tersedia **1 pengajuan peminjaman** berstatus **`DISETUJUI`** milik akun mahasiswa uji yang sudah memiliki surat persetujuan PDF dari backend (`GET /loan-requests/{id}/surat-pdf`).
5. Untuk bukti uji, **jangan** melampirkan token JWT, password, KTM asli, atau data pribadi nyata.

---

## 3. Daftar Requirement Re-Test

| ID | Modul / File | Role | Requirement |
|---|---|---|---|
| QA-RT-01 | Serah terima (`HandoverPanel.tsx`) | `BAUM_STAFF` | Pesan lama *“(Unduhan PDF otomatis belum tersedia dari backend.)”* sudah tidak tampil pada checklist verifikasi surat |
| QA-RT-02 | Serah terima (`HandoverPanel.tsx`) | `BAUM_STAFF` | Teks bantuan checklist secara akurat merujuk endpoint `GET /loan-requests/{id}/surat-pdf` dan pencocokan ID pengajuan serta jadwal |
| QA-RT-03 | Serah terima (`HandoverPanel.tsx`) | `BAUM_STAFF` | Tombol **`Pratinjau surat PDF`** membuka PDF resmi di tab baru (atau mengunduh bila pop-up diblokir browser) dan menampilkan banner hijau sukses berisi nama file, endpoint, dan status **`NFR-02a`** |
| QA-RT-04 | Serah terima (`HandoverPanel.tsx`) | `BAUM_STAFF` | Tombol **`Unduh surat PDF`** mengunduh berkas `.pdf` yang valid dan menampilkan banner hijau sukses berisi nama file, endpoint, dan status **`NFR-02a`** |
| QA-RT-05 | Serah terima (`HandoverPanel.tsx`) | `BAUM_STAFF` | Saat pengambilan PDF gagal (error jaringan, backend mati, `403`, `404`, atau `500`), muncul banner merah dengan pesan error yang akurat, dapat ditutup (`×`), dan tombol kembali aktif |
| QA-RT-06 | Serah terima (`HandoverPanel.tsx`) | `BAUM_STAFF` | Menutup modal lalu membuka pengajuan lain me-reset status tombol & banner notifikasi PDF (tidak membawa pesan dari pengajuan sebelumnya) |
| QA-RT-07 | Serah terima (`HandoverPanel.tsx`) | `BAUM_STAFF` | Aksesibilitas & alur serah terima tetap aman: tombol konfirmasi serah terima tetap terkunci sampai seluruh checklist (3/3) dicentang, dan tidak rusak oleh interaksi tombol pratinjau/unduh PDF |
| QA-RT-08 | Riwayat peminjaman (`StudentLoanHistory.tsx`) | `MAHASISWA` | Catatan pada modal detail pengajuan tidak lagi menyatakan unduhan surat PDF belum tersedia; secara akurat menyebut `GET /loan-requests/{id}/surat-pdf` untuk status `DISETUJUI` atau setelahnya, dan tombol **`Unduh surat persetujuan`** berfungsi |

---

## 4. Skenario Pengujian Langkah demi Langkah

### QA-RT-01 & QA-RT-02 — Verifikasi Teks Checklist Serah Terima
1. Login sebagai **`BAUM_STAFF`**.
2. Buka menu **`Serah terima`**.
3. Klik **`Periksa & serah terima`** pada pengajuan berstatus **`DISETUJUI`**.
4. Periksa item checklist pertama (*“Surat persetujuan PDF telah diverifikasi”*).
- **Hasil diharapkan:** tidak ada lagi teks *“Unduhan PDF otomatis belum tersedia dari backend”*; tampil arahan pencocokan PDF resmi dari `GET /loan-requests/{id}/surat-pdf` dengan ID pengajuan dan jadwal.

### QA-RT-03 — Pratinjau Surat PDF dari Modal Serah Terima
1. Pada modal yang sama, klik tombol **`Pratinjau surat PDF`**.
2. Periksa tab baru yang terbuka (atau unduhan otomatis jika browser memblokir pop-up) dan banner status di bawah tombol.
- **Hasil diharapkan:** berkas PDF terbuka dengan benar, dan muncul banner hijau (`role="status"`) bertuliskan *“Surat persetujuan PDF berhasil dibuka …”* (atau *“berhasil diunduh …”* saat fallback pop-up) beserta endpoint dan indikator **`NFR-02a`**.

### QA-RT-04 — Unduh Surat PDF dari Modal Serah Terima
1. Klik tombol **`Unduh surat PDF`**.
2. Periksa file yang terunduh dan banner status.
- **Hasil diharapkan:** berkas `surat-persetujuan-*.pdf` terunduh dan dapat dibuka sebagai PDF valid; banner hijau menampilkan nama file, endpoint `/loan-requests/{id}/surat-pdf`, dan status **`NFR-02a`** (`≤ 10 dtk`).

### QA-RT-05 — Penanganan Error Unduh/Pratinjau PDF
1. Hentikan server backend sementara (atau simulasikan respons `403`/`500` via DevTools / request blocking).
2. Klik **`Unduh surat PDF`** atau **`Pratinjau surat PDF`**.
3. Klik tombol `×` pada banner error.
- **Hasil diharapkan:** muncul banner merah (`role="alert"`) dengan pesan error yang jelas (tidak menampilkan pesan palsu *“berhasil”* dan tidak macet di status `Mengunduh…`); banner dapat ditutup dengan `×`.

### QA-RT-06 — Reset State Antar Pengajuan
1. Setelah banner sukses/error tampil pada pengajuan A, tutup modal serah terima.
2. Buka modal serah terima pada pengajuan B (`DISETUJUI`).
- **Hasil diharapkan:** banner notifikasi surat PDF dari pengajuan A tidak muncul pada pengajuan B, dan tombol dalam keadaan siap diklik.

### QA-RT-07 — Regresi Checklist & Keamanan Serah Terima
1. Pada modal serah terima (`DISETUJUI`), klik **`Pratinjau surat PDF`** / **`Unduh surat PDF`** tanpa mencentang checkbox apa pun.
2. Pastikan checkbox surat **tidak** otomatis tercentang dan tombol serah terima tetap nonaktif hingga ketiga item (surat PDF, identitas/KTM, barang) dicentang manual.
- **Hasil diharapkan:** tombol konfirmasi serah terima hanya aktif saat **`3/3 terverifikasi`**.

### QA-RT-08 — Konsistensi Catatan Detail Riwayat Mahasiswa
1. Login sebagai **`MAHASISWA`**.
2. Buka menu **`Riwayat peminjaman`**.
3. Klik **`Lihat detail`** pada pengajuan berstatus **`DISETUJUI`**, **`DIKELUARKAN`**, atau **`SELESAI`**.
4. Baca catatan di bawah rincian pengajuan lalu klik **`Unduh surat persetujuan`**.
- **Hasil diharapkan:** catatan tidak lagi menyatakan unduhan PDF belum tersedia; halaman unduh surat terbuka dan PDF dapat diunduh melalui `GET /loan-requests/{id}/surat-pdf`.

---

## 5. Tabel Hasil Eksekusi Re-Test QA

| ID | Status (`Lulus`/`Gagal`/`Blocked`) | Lingkungan & Commit | Bukti / Catatan (tanpa secret/PII) |
|---|---|---|---|
| QA-RT-01 | Belum dijalankan | | |
| QA-RT-02 | Belum dijalankan | | |
| QA-RT-03 | Belum dijalankan | | |
| QA-RT-04 | Belum dijalankan | | |
| QA-RT-05 | Belum dijalankan | | |
| QA-RT-06 | Belum dijalankan | | |
| QA-RT-07 | Belum dijalankan | | |
| QA-RT-08 | Belum dijalankan | | |

---

## 6. Kriteria Penutupan Temuan

Temuan QA *“Pesan serah-terima menyatakan PDF belum tersedia meskipun unduhan berhasil”* dapat ditandai **Selesai / Tertutup** apabila seluruh skenario **`QA-RT-01` s.d. `QA-RT-08`** berstatus **`Lulus`** pada lingkungan uji yang menggunakan commit **`06c0396`** atau lebih baru.

## 7. Referensi
- Commit `06c0396` (`frontend/src/components/HandoverPanel.tsx`, `frontend/src/components/StudentLoanHistory.tsx`)
- `dokumen/QA_Requirement_Frontend_2026-12-20.md` (untuk cakupan regresi penuh `QA-FE-01` s.d. `QA-FE-11`)
- `dokumen/Laporan_PM_Frontend_2026-12-20.md`
