# Requirement dan Skenario QA — Sinkronisasi Reservasi K-01, Keputusan BAUM, & Ketahanan PDF (F-03)

**Tanggal:** 29 Desember 2026  
**Target API:** `http://localhost:3000/api/v1`  
**Acuan UAT Terkait:** `UAT 16`, `UAT 21`, `UAT 29`, `UAT 33` (`Paket_Persiapan_UAT_39_Skenario.md`)

## Prasyarat Lingkungan Uji

- Jalankan migration terbaru (`npm run migration:run`) dan pastikan seed master data ruang, lab, barang, serta akun uji (`MAHASISWA`, `TU`, `BAUM_STAFF`, `KABAG_UMUM`, `KABIRO`) tersedia.
- Siapkan 1 jenis barang uji aktif dengan `totalStok = 10` (`jumlahDipinjam = 0` di awal) dan 2 ruang berbeda agar penolakan karena **kuota stok barang** dapat diuji tanpa terblokir oleh bentrok ruang.

## Daftar Requirement QA

| ID | Referensi | Requirement yang Dapat Diuji |
|---|---|---|
| **QA-K01-01** | PM-CR-29-01, UAT 21, FR-16 | Saat ada pengajuan aktif (`DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, `DISETUJUI`) yang mereservasi sebagian stok pada tanggal yang tumpang tindih `[tanggalMulai, tanggalMulai + durasiHari)`, pengajuan baru (`POST /loan-requests`), pembaruan (`PATCH /loan-requests/:id`), pengiriman (`POST /loan-requests/:id/submit`), dan keputusan persetujuan (`baum-decision` / `/approve`) yang meminta jumlah melebihi sisa kuota Opsi A wajib ditolak dengan HTTP **`409 Conflict`**. |
| **QA-K01-02** | K-01 Opsi A | Dua pengajuan pada **rentang tanggal terpisah** (interval setengah terbuka tidak beririsan, misalnya Pengajuan A `10–11 Jan` dan Pengajuan B `12–13 Jan`) tetap diperbolehkan meskipun total kuantitas keduanya melebihi `totalStok`. |
| **QA-K01-03** | BR-06, U-4 | Pengajuan berstatus `DIKELUARKAN` dihitung hanya melalui `items.jumlahDipinjam` dan **tidak** dihitung dua kali sebagai reservasi pada validasi `create`/`update`/`submit`/`approve` maupun `GET /items/availability?date=`. |
| **QA-K01-04** | FR-22, FR-31, UAT 29 | Persetujuan akhir (`DISETUJUI`) **tidak** mengubah `items.jumlahDipinjam`. Jika pengajuan yang sebelumnya mereservasi stok diputuskan `DITOLAK`, kuota reservasi tanggal tersebut langsung terlepas kembali dan dapat dipakai pengajuan lain. |
| **QA-K01-05** | PM-CR-29-02 | Pemanggilan `POST /loan-requests/:id/approve` dan `POST /loan-requests/:id/reject` oleh `KABAG_UMUM` menghasilkan perilaku identik dengan `POST /loan-requests/:id/baum-decision` (validasi jadwal & stok, riwayat status, dan notifikasi diketahui ke `KABIRO`). Role selain `KABAG_UMUM` ditolak **`403`** pada `/approve`. |
| **QA-K01-06** | F-03, UAT 33 | Jika file PDF surat persetujuan belum tersedia di disk sesaat setelah status menjadi `DISETUJUI`, status `DISETUJUI` tetap tersimpan (`201`) dan `GET /loan-requests/:id/surat-pdf` tetap mengembalikan file PDF valid (`200`, `application/pdf`) melalui *lazy regeneration*. |
| **QA-K01-07** | P0 Sona, CR-02 | `GET /api/v1/items` dan `GET /api/v1/items/availability?date=YYYY-MM-DD` tetap mengembalikan properti `stokTersedia` (`>= 0`), dan format tanggal salah pada `/items/availability` mengembalikan **`400 Bad Request`**. |

## Skenario Uji QA

### Skenario 1 — Pencegahan Overcommit Stok pada Tanggal Tumpang Tindih (`QA-K01-01`, `UAT 21`)
1. Pastikan barang uji `totalStok = 10`, `jumlahDipinjam = 0`.
2. Login sebagai Mahasiswa A, buat pengajuan pada **Ruang 1** untuk tanggal `d` (minimal H-7, durasi 2 hari) meminta **8 unit** barang uji, lalu kirim (`submit`) hingga status `DIAJUKAN`.
3. Periksa `GET /api/v1/items/availability?date=<d>` → pastikan `jumlahTerpakai = 8`, `stokTersedia = 2`.
4. Login sebagai Mahasiswa B, coba ajukan peminjaman pada **Ruang 2** untuk tanggal `d` meminta **5 unit** barang uji (`POST /api/v1/loan-requests`) → pastikan **ditolak HTTP `409`** dengan pesan stok tidak mencukupi pada tanggal yang diminta.
5. Ulangi skenario bila Pengajuan B dibuat sebagai `DRAFT` sebelum Pengajuan A dikirim: kirim Pengajuan A dulu (`DIAJUKAN`), lalu kirim Pengajuan B (`POST /loan-requests/{idB}/submit`) → pastikan Pengajuan B **ditolak HTTP `409`**.
6. Uji juga pada `PATCH /loan-requests/{id}/` (mengubah tanggal/jumlah agar overlap melebihi kuota) dan pada tahap `POST /loan-requests/{id}/baum-decision` (`SETUJU`) → harus **ditolak HTTP `409`** bila kuota sisa tidak mencukupi.

### Skenario 2 — Rentang Tanggal Terpisah, Pelepasan Kuota, & Non-Double-Counting (`QA-K01-02`, `QA-K01-03`, `QA-K01-04`)
1. Pengajuan A (`totalStok = 10`) mereservasi **8 unit** untuk tanggal `d` durasi 2 hari (`[d, d+2)`).
2. Buat Pengajuan C untuk tanggal `d+2` durasi 1 hari meminta **8 unit** → pastikan **diterima HTTP `201`** (rentang tidak tumpang tindih).
3. Putuskan Pengajuan A menjadi `DITOLAK` oleh TU atau BAUM → panggil ulang `GET /api/v1/items/availability?date=<d>` dan pastikan `stokTersedia` kembali **10**, lalu ajukan **8 unit** pada tanggal `d` → **harus berhasil `201`**.
4. Proses satu pengajuan **4 unit** hingga `DIKELUARKAN` (serah terima), sehingga `items.jumlahDipinjam = 4`. Panggil `GET /api/v1/items/availability?date=<tanggal_pinjam>` → pastikan `jumlahDipinjam = 4`, `jumlahTerpakai = 0`, dan `stokTersedia = 6` (bukan `2`).

### Skenario 3 — Konsistensi Jalur Keputusan BAUM & Lazy PDF (`QA-K01-05`, `QA-K01-06`, `UAT 29`, `UAT 33`)
1. Siapkan pengajuan berstatus `DIPROSES_BAUM`.
2. Panggil `POST /api/v1/loan-requests/{id}/approve` dengan token `BAUM_STAFF` → pastikan **ditolak HTTP `403`**.
3. Panggil `POST /api/v1/loan-requests/{id}/approve` dengan token `KABAG_UMUM` → pastikan status menjadi `DISETUJUI`, `items.jumlahDipinjam` tidak berubah, riwayat status tercatat, dan notifikasi diketahui masuk ke akun `KABIRO`.
4. Hapus sementara file PDF surat persetujuan di disk untuk pengajuan berstatus `DISETUJUI` (di lingkungan uji lokal), lalu panggil `GET /api/v1/loan-requests/{id}/surat-pdf` → pastikan tetap mengembalikan **`200`** (`Content-Type: application/pdf`) dan file ter-generate ulang.
