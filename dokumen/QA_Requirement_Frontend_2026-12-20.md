# Requirement & Skenario Pengujian QA — Frontend BAUM UKRI (19–20 Desember 2026)

- **Branch referensi:** `fitur_ketersediaan_dan_pengajuan_barang` (commit `6ca8904`)
- **Cakupan:** Seluruh fitur dan perbaikan **frontend** yang dikerjakan pada **19–20 Desember 2026**
- **Basis verifikasi developer:** `npm --prefix frontend run build` (PASS), `npm --prefix frontend run lint` (PASS), `npm --prefix frontend test` (`75/75` PASS)
- **Status pengujian QA / browser E2E:** **Belum dijalankan**

> **Catatan lingkungan uji:**
> Jalankan frontend dan backend terbaru dari branch `fitur_ketersediaan_dan_pengajuan_barang` (termasuk migration & seed terbaru di backend). Pastikan akun uji tersedia untuk setiap role: `MAHASISWA`, `TU`, `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO`. Untuk bukti uji, jangan melampirkan token JWT, password, KTM asli, atau data pribadi nyata.

---

## 1. Daftar Requirement yang Dapat Diuji

| ID | Modul / Fitur | Role | Requirement | Status Backend Saat Ini |
|---|---|---|---|---|
| QA-FE-01 | Konfirmasi & Tolak dengan Alasan | `TU`, `BAUM_STAFF`, `KABAG_UMUM`, `KABIRO` | Tombol tolak langsung dengan alasan wajib tersedia sesuai tahap/role; `KABIRO` hanya baca saja | Siap diuji (`verify-tu`, `process-baum`, `approve`/`baum-decision`, `reject`) |
| QA-FE-02 | Serah Terima Sarana | `BAUM_STAFF` | Halaman khusus serah terima hanya tampil untuk `BAUM_STAFF`; checklist PDF, identitas/KTM, dan barang wajib lengkap sebelum `DIKELUARKAN` | Siap diuji (`POST /loan-requests/{id}/handover`) |
| QA-FE-03 | Ubah Pengajuan & Pesan Terkunci | `MAHASISWA` | Pengajuan `DRAFT`/`DIAJUKAN` dapat dibuka di halaman ubah; setelah `DIVERIFIKASI_TU` form terkunci dengan pesan jelas | Perlu verifikasi kontrak `PATCH /loan-requests/{id}` |
| QA-FE-04 | Dashboard Staf & Adaptive Polling (`S3-7` / `NFR-02`) | `TU`, `BAUM_STAFF`, `KABAG_UMUM`, `KABIRO` | Dashboard menampilkan ruang, lab, barang dipakai, stok, dan grafik; tidak tampil pada `MAHASISWA`; widget prototipe Adaptive Polling 4 detik & keputusan Sprint 4 tampil | Siap diuji (`/rooms`, `/labs`, `/items`, `/loan-requests/*`) |
| QA-FE-05 | Unduh Surat Persetujuan PDF (`surat-pdf` / `NFR-02a`) | `MAHASISWA`, staf | Tombol/halaman unduh hanya terbuka untuk status `DISETUJUI`/`DIKELUARKAN`/`SELESAI`; memanggil `GET /loan-requests/{id}/surat-pdf`, menampilkan status `NFR-02a` (< 10 dtk), pemetaan SA, dan opsi cetak PDF | Backend baru menyediakan `GET /loan-requests/{id}/surat-pdf` — siap diuji integrasi |
| QA-FE-06 | Pengembalian & Riwayat Pergerakan Stok | `BAUM_STAFF` | Pemeriksaan kondisi barang, konfirmasi `POST /loan-requests/{id}/return` → status `SELESAI`, stok tersedia bertambah aktual dari API, tabel riwayat `GET /items/movements` tampil | Status & stok siap diuji; penyimpanan `kondisi` per item masih `null` di backend |
| QA-FE-07 | Notifikasi & Pemicu Status | Semua role | Ikon lonceng persisten di top bar, dropdown daftar notifikasi, halaman tabel notifikasi, toast live, dan badge sidebar; pemicu saat status berubah & aksi selesai | Frontend aktif (polling 30 dtk + `localStorage`); sinkronisasi ke API DB `GET /notifications` belum disambungkan |
| QA-FE-08 | Manajemen Akun TU per Fakultas | `BAUM_STAFF` | Menu `Akun TU` hanya tampil untuk `BAUM_STAFF`; cakupan per fakultas, modal buat akun, ubah fakultas, aktifkan/nonaktifkan | **Belum selaras path:** frontend memanggil `/users?role=TU`, backend baru menyediakan `/users/tu*` (saat ini frontend berjalan pada mode pratinjau lokal jika mendapat `404`/`405`) |
| QA-FE-09 | Daftar Temuan Harian Terurut | Role staf | Menu `Temuan harian` tampil untuk staf; urut otomatis `P0→P3`, ubah prioritas/PIC/status inline, tambah/edit/hapus, filter, dan ekspor CSV | Frontend-only (`localStorage`) |
| QA-FE-10 | Keamanan Frontend & Staging | Semua | Header keamanan & CSP (Vite & `nginx.conf`), `ErrorBoundary`, `mode: 'cors'`/`credentials: 'omit'`, rate limit/cooldown auth & submit, validasi input, validasi upload 5 lapis (magic bytes), dan fix role check `MasterData` | Siap diuji di frontend & container Nginx staging |
| QA-FE-11 | Toggle Ikon Mata Konfirmasi Password | Publik (Daftar) | Input **Kata sandi** dan **Konfirmasi kata sandi** pada form registrasi memiliki tombol ikon mata (`eye`/`eyeOff`) independen dan aksesibel (`aria-pressed`, `aria-label`) | Siap diuji di UI |

---

## 2. Skenario Pengujian Detail

### QA-FE-01 — Penolakan Cepat dengan Alasan & Pembatasan Role
1. Login sebagai `TU` (fakultas sesuai peminjam), buka menu verifikasi.
2. Pada pengajuan `DIAJUKAN`, klik tombol tolak tanpa mengisi alasan → **Diharapkan:** ditolak oleh validasi form.
3. Isi alasan (atau pilih preset) lalu konfirmasi → **Diharapkan:** status berubah `DITOLAK`, alasan terlihat pada tabel/detail, dan toast/notifikasi tercatat.
4. Login sebagai `KABIRO` → **Diharapkan:** tidak ada tombol aksi verifikasi/setuju/tolak (hanya baca saja).

### QA-FE-02 — Halaman Serah Terima (`BAUM_STAFF`)
1. Login sebagai `MAHASISWA`, `TU`, `KABAG_UMUM`, dan `KABIRO` → **Diharapkan:** menu `Serah terima` tidak tampil.
2. Login sebagai `BAUM_STAFF`, buka `Serah terima` → buka pengajuan `DISETUJUI`.
3. Pastikan tombol konfirmasi serah terima nonaktif sebelum seluruh checklist (PDF, identitas/KTM, rincian barang) dicentang.
4. Centang lengkap dan konfirmasi → **Diharapkan:** status berubah ke `DIKELUARKAN`.

### QA-FE-03 — Ubah Pengajuan & Pesan Terkunci (`MAHASISWA`)
1. Login sebagai `MAHASISWA`, buka `Riwayat peminjaman`.
2. Buka pengajuan `DRAFT`/`DIAJUKAN` → klik `Ubah` → **Diharapkan:** form terbuka dan validasi H-7, durasi, kontak berjalan.
3. Buka pengajuan `DIVERIFIKASI_TU` / `DIPROSES_BAUM` / `DISETUJUI` / `DITOLAK` → **Diharapkan:** form terkunci dengan pesan bahwa perubahan harus melalui pengajuan baru.

### QA-FE-04 — Dashboard Staf & Prototipe Adaptive Polling (`NFR-02`)
1. Login sebagai `MAHASISWA` → **Diharapkan:** menu `Dashboard` **tidak tampil**.
2. Login sebagai `BAUM_STAFF` / `TU` / `KABAG_UMUM` / `KABIRO` → buka `Dashboard`.
3. Verifikasi kartu KPI (ruang, lab, barang dipakai, stok) dan grafik ringkas tampil.
4. Pada widget prototipe real-time: uji ubah interval (`2`, `4`, `10`, `30` dtk), tombol `Jeda live` / `Aktifkan live`, `Sinkron sekarang`, dan `Lihat keputusan Sprint 4`.
5. **Diharapkan:** status `NFR-02` dan tabel perbandingan (`Adaptive Polling` terpilih) tampil jelas; latensi tercatat saat backend aktif; polling berhenti saat tab browser disembunyikan.

### QA-FE-05 — Unduh Surat Persetujuan PDF (`surat-pdf` & `NFR-02a`)
1. Login sebagai `MAHASISWA` → pastikan tombol unduh surat **tidak tersedia** sebelum status `DISETUJUI`.
2. Pada pengajuan `DISETUJUI` / `DIKELUARKAN` / `SELESAI`, buka halaman surat → klik **`Lihat pemetaan data SA`** dan **`Unduh surat PDF`**.
3. Login sebagai staf → buka modal detail pengajuan `DISETUJUI` → klik **`Unduh surat-pdf`**.
4. **Diharapkan:** PDF terunduh dari `GET /loan-requests/{id}/surat-pdf` (dengan indikator durasi `NFR-02a ≤ 10 dtk`); tombol `Cetak / Simpan sebagai PDF` berfungsi sebagai alternatif.

### QA-FE-06 — Pengembalian Lewat API & Riwayat Stok
1. Login sebagai `BAUM_STAFF`, buka menu `Pengembalian`.
2. Buka pengajuan `DIKELUARKAN` → periksa tabel **Proyeksi penambahan stok tersedia**.
3. Pilih kondisi `Rusak ringan`/`Rusak berat`/`Hilang` tanpa mengisi catatan → **Diharapkan:** tombol konfirmasi diblokir.
4. Centang seluruh barang, isi catatan bila perlu, lalu konfirmasi → **Diharapkan:** status berubah `SELESAI`, tampil kartu **Pemulihan stok terkonfirmasi dari API** (`stokTersedia` bertambah), dan mutasi `KEMBALI` muncul pada tabel `Riwayat pergerakan stok barang` (`GET /items/movements`).
5. Catat bahwa nilai `kondisi` pada respons backend saat ini masih `null` (sudah didokumentasikan sebagai gap integrasi).

### QA-FE-07 — Ikon Lonceng, Tabel Notifikasi & Toast Live
1. Login dengan tiap role → verifikasi ikon lonceng muncul di top bar dan menu `Notifikasi` muncul di sidebar.
2. Klik ikon lonceng → dropdown menampilkan maks. 8 notifikasi terbaru, badge jumlah belum dibaca, tombol `Tandai semua`, `Muat ulang`, dan `Lihat tabel notifikasi`. Tekan `Escape` → dropdown tertutup.
3. Lakukan perubahan status pengajuan (mis. `TU` memverifikasi atau `BAUM_STAFF` memproses) → **Diharapkan:** toast live muncul, entri baru tercatat di tabel `Notifikasi` (`from → to`, aktor, waktu).
4. Uji tab filter (`Semua`, `Belum dibaca`, `Sudah dibaca`, `Status berubah`, `Perlu tindakan`), pencarian, `Tandai dibaca`/`Tandai baru`, dan `Hapus yang dibaca`.

### QA-FE-08 — Manajemen Akun TU (`BAUM_STAFF`)
1. Pastikan menu `Akun TU` hanya tampil untuk `BAUM_STAFF`.
2. Buka `Akun TU` → uji validasi modal buat akun (email duplikat, password tanpa huruf+angka, konfirmasi tidak sama, fakultas kosong).
3. Verifikasi banner mode tampil jujur bila endpoint belum selaras (`/users?role=TU` vs backend `/users/tu`). *(Wajib dicatat sebagai temuan integrasi sampai path FE diselaraskan.)*

### QA-FE-09 — Daftar Temuan Harian Terurut
1. Login sebagai role staf (bukan `MAHASISWA`), buka `Temuan harian`.
2. Tambah temuan baru dengan prioritas `P0 · Kritis` → **Diharapkan:** otomatis muncul di urutan paling atas.
3. Ubah prioritas/status/PIC langsung dari dropdown baris → **Diharapkan:** urutan otomatis diperbarui.
4. Uji filter (KPI, tab, prioritas, PIC, tanggal, pencarian) dan `Ekspor CSV` → **Diharapkan:** file CSV terunduh dalam kondisi terurut dan aman dari formula injection.

### QA-FE-10 — Keamanan Frontend & Staging
1. **Header & CSP:** periksa `DevTools → Network → Response Headers` saat `npm --prefix frontend run preview` atau pada container Nginx (`frontend/nginx.conf`): pastikan `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`, dan `Content-Security-Policy` hadir. Cek endpoint `/healthz` mengembalikan `200 ok`.
2. **Role Check `MasterData`:** login sebagai `MAHASISWA` yang nama/emailnya mengandung teks `BAUM_STAFF` → **Diharapkan:** tombol `Tambah barang`, `Edit`, `Nonaktifkan` **tidak muncul**.
3. **Rate Limit / Cooldown:** gagal login 5 kali berturut-turut → **Diharapkan:** tombol terkunci `Tunggu 30 detik…`.
4. **Unggah Berkas:** pada `Ajukan peminjaman`, unggah file `.html` yang diubah ekstensi menjadi `palsu.pdf`, file `shell.php.pdf`, dan file `0 byte` → **Diharapkan:** semua ditolak dengan pesan error jelas dan input file di-reset.
5. **Validasi Input:** uji email invalid, NIM dengan simbol (`20<script>`), nomor kontak berisi huruf / < 8 digit, durasi > 30 hari, tanggal < H-7 → **Diharapkan:** ditolak sebelum request dikirim.
6. **Code Splitting:** pastikan halaman berpindah lancar (fallback `Memuat halaman…` singkat bila koneksi lambat) tanpa layar putih.

### QA-FE-11 — Ikon Mata Konfirmasi Kata Sandi
1. Buka halaman utama → klik **`Daftar sekarang`**.
2. Isi kolom **Kata sandi** dan **Konfirmasi kata sandi**.
3. Klik ikon mata pada **Konfirmasi kata sandi** → **Diharapkan:** teks terlihat dan ikon berubah menjadi mata dicoret (`eyeOff`); kolom **Kata sandi** tidak ikut berubah (kontrol independen).
4. Berpindah ke mode **`Masuk`** lalu kembali ke **`Daftar sekarang`** → **Diharapkan:** kedua kolom kembali tersembunyi.

---

## 3. Tabel Hasil Eksekusi QA

| ID | Status | Lingkungan / Commit | Bukti / Catatan |
|---|---|---|---|
| QA-FE-01 | Belum dijalankan | | |
| QA-FE-02 | Belum dijalankan | | |
| QA-FE-03 | Belum dijalankan | | |
| QA-FE-04 | Belum dijalankan | | |
| QA-FE-05 | Belum dijalankan | | |
| QA-FE-06 | Belum dijalankan | | |
| QA-FE-07 | Belum dijalankan | | |
| QA-FE-08 | Belum dijalankan | | Catatan: selaraskan path `/users/tu` FE–BE terlebih dahulu untuk uji DB penuh |
| QA-FE-09 | Belum dijalankan | | |
| QA-FE-10 | Belum dijalankan | | |
| QA-FE-11 | Belum dijalankan | | |

---

## 4. Referensi Terkait
- `dokumen/API_Backend_Untuk_Frontend.md`
- `dokumen/QA_Requirement_RBAC_Peminjaman.md`
- `dokumen/Daftar_Temuan_Harian.md`
- `.agents/rules/frontend_rules.md`
- `.agents/rules/business_rules.md`
