# Laporan Uji Backend — UAT 36 (Dashboard BAUM) & Kecepatan Pembaruan

## Metadata Pengujian

- **Tanggal pengujian:** 2026-12-19
- **Branch aktif:** `fitur_ketersediaan_dan_pengajuan_barang`
- **Cakupan:** Backend NestJS + TypeORM + MySQL (`AppModule` + `ValidationPipe` global + `JwtAuthGuard`)
- **Lingkungan uji:** Database MySQL uji terisolasi `peminjaman_ukri_uat_tmp` (14 migration dijalankan dari awal, data uji non-PII sementara, lalu seluruh database uji & berkas sementara dibersihkan setelah pengujian).
- **Dokumen acuan:**
  - `SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx` (**UAT 36** / `FR-33`, `FR-35`)
  - [Keputusan_Sprint_4_Polling.md](../03-arsitektur-dan-api/Keputusan_Sprint_4_Polling.md)
  - [Catatan_Teknis_K01_K02_Stok_dan_Status.md](../03-arsitektur-dan-api/Catatan_Teknis_K01_K02_Stok_dan_Status.md)

---

## 1. Hasil Uji Fungsional UAT 36 (End-to-End Backend API)

Alur penuh yang diuji: `POST /auth/register` (`MAHASISWA`) → `POST /loan-requests` (`DRAFT`, ruang `6.1`, 2 unit `Proyektor` dari stok total 8) → upload 3 berkas wajib → `submit` (`DIAJUKAN`) → `tu-decision` (`SETUJU` → `DIVERIFIKASI_TU`) → `process-baum` (`DIPROSES_BAUM`) → `baum-decision` (`SETUJU` → `DISETUJUI`) → `handover` (`DIKELUARKAN`) → `GET /dashboard` → `return` (`SELESAI`) → `GET /dashboard`.

| Tahap Verifikasi | Hasil Aktual | Status |
|---|---|---|
| **Baseline sebelum pengajuan** | `GET /api/v1/dashboard` (`200 OK`), `ETag: "db5e7d89c57e950ce3b6b06459b8d9ab"`, `pengajuanDikeluarkan: 0`. | **Lulus** |
| **Setelah `baum-decision` (`SETUJU` → `DISETUJUI`)** | `GET /api/v1/dashboard` dengan `If-None-Match` lama mengembalikan `200 OK` dan `ETag` baru (`etagChanged: true`). Stok fisik **`jumlahDipinjam` tetap `0`** dan `stokTersedia` tetap `8` (sesuai `BR-06`/`FR-31`). | **Lulus** |
| **Setelah `handover` (`DISETUJUI → DIKELUARKAN`)** | `POST /loan-requests/:id/handover` selesai dalam **`17 ms`**. Polling `GET /api/v1/dashboard` dengan `ETag` sebelumnya langsung mengembalikan `200 OK` + `ETag` baru: `pengajuanDikeluarkan` = `1`, `saranaSedangDipakai` memuat ruang `6.1` (`status: DIKELUARKAN`), `barangSedangDipinjam` memuat `Proyektor` (`jumlahSedangDipinjam: 2`, `jumlahPengajuan: 1`), dan `stokTerbaru` menampilkan `totalStok: 8`, `jumlahDipinjam: 2`, `stokTersedia: 6`. | **Lulus** |
| **Notifikasi Kabiro setelah keputusan akhir** | `GET /api/v1/notifications/unread-count` oleh `KABIRO` mengembalikan `unreadCount: 1`. | **Lulus** |
| **Setelah `return` (`DIKELUARKAN → SELESAI`)** | `GET /api/v1/dashboard` dengan `ETag` sebelumnya mengembalikan `200 OK` + `ETag` baru: `pengajuanDikeluarkan` kembali `0`, `jumlahDipinjam` kembali `0`, dan `stokTersedia` kembali `8`. | **Lulus** |

---

## 2. Hasil Uji Kecepatan Pembaruan (Polling Backend)

| Metrik Pengukuran | Sampel Latensi (ms) | Rata-rata | Ukuran Body | Status HTTP |
|---|---|---|---|---|
| **Mutasi `POST /loan-requests/:id/handover`** | `17` *(1 sampel)* | `17,0 ms` | — | `201 Created` |
| **Refresh `GET /api/v1/dashboard` tepat setelah `handover`** | `16` *(1 sampel)* | `16,0 ms` | `1.520 bytes` | `200 OK` *(ETag berubah)* |
| **`GET /api/v1/dashboard` (`If-None-Match`, sebelum mutasi)** | `9, 5, 4, 5, 4` *(5 iterasi)* | `5,4 ms` | `0 bytes` | `304 Not Modified` |
| **`GET /api/v1/dashboard` (`If-None-Match`, sesudah `handover`)** | `10, 10, 11, 5, 6` *(5 iterasi)* | `8,4 ms` | `0 bytes` | `304 Not Modified` |
| **`GET /api/v1/notifications/unread-count` (`MAHASISWA`)** | `5, 3, 4, 2, 2` *(5 iterasi)* | `3,2 ms` | Ringan (`{ unreadCount, checkedAt }`) | `200 OK` |

### Analisis Singkat
- **Deteksi perubahan data di backend:** pada panggilan pertama setelah `handover`, `ETag` berubah secara deterministik sehingga `GET /dashboard` mengembalikan data terbaru dalam **`16 ms`** tanpa menunggu jeda sinkronisasi/cache stale.
- **Efisiensi polling idle:** ketika data tidak berubah, 10 dari 10 panggilan polling menghasilkan **`304 Not Modified`** (`0 bytes` body) dengan rata-rata **`5,4–8,4 ms`**.
- **Polling badge notifikasi:** `GET /notifications/unread-count` merespons dalam **`2–5 ms`** (rata-rata **`3,2 ms`**).

---

## 3. Kesimpulan & Batasan Pengujian

- **Kesimpulan backend:** **UAT 36 lulus penuh** di level API backend + MySQL (seluruh 14 migration, otorisasi role, pemisahan stok approval vs serah-terima `BR-06`, agregasi ruang/barang `DIKELUARKAN`, pengembalian stok, notifikasi, dan perubahan `ETag`).
- **Batasan (di luar cakupan `backend-engineer.md`):**
  1. Pengujian dilakukan in-process (`supertest` terhadap `AppModule` + MySQL lokal pada 1 mesin pengembangan), bukan *load test* jaringan multi-klien.
  2. Kecepatan pembaruan tampilan di browser (interval polling 30–60 detik / *immediate refetch* pada komponen React) belum diuji karena implementasi UI dashboard di frontend belum dibuat.
