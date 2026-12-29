# Keputusan Rumus Stok Tersedia per Tanggal (K-01 / BR-06)

| Item | Keterangan |
|---|---|
| Penyusun | Anggraeni Ghea Saputri (System Analyst) |
| Tanggal | 28 Desember 2026 |
| Untuk | Muhamad Abdul Azis (Backend Engineer), sebagai dasar perbaikan dan verifikasi |
| Persetujuan | Project Manager (Pajar). Status: **Disahkan PM (28 Desember 2026) — Opsi A ditetapkan sebagai rumus resmi** |
| Referensi delegasi | Delegasi P1 Tugas 2; Catatan_Teknis_K01_K02_Stok_dan_Status.md bagian 1 |
| Sumber SRS | SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx: BR-05, BR-06, FR-16, FR-30, FR-31, UC-04 |
| Sumber aturan | business_rules.md (BR-06: "jangan menyederhanakan dua konsep ini menjadi satu") |
| Kode yang diperiksa | backend commit 8b92aee: `items.service.ts` L26–L39; `items.service.spec.ts`; `loan-requests.service.ts` L72, L84, L237, L1073 |

## 1. Keputusan

**Stok fisik dan stok yang direservasi adalah dua konsep yang dipisah.**

1. **Stok fisik** berubah hanya saat serah terima (`handover`, pengajuan menjadi DIKELUARKAN) dan saat pengembalian (`return`, pengajuan menjadi SELESAI). Persetujuan Kabag Umum tidak mengubah stok fisik. Dasar: FR-31, aturan "persetujuan bukan bukti barang sudah keluar" di business_rules.md, dan backlog PB-26 yang sudah Selesai.
2. **Stok tersedia pada tanggal d** dihitung dengan rumus berikut:

   ```
   tersediaPada(b, d) = max(0, jumlahTotal(b) − jumlahDipinjam(b) − reservasiPada(b, d))
   ```

Keputusan ini adalah **Opsi A** pada bagian 4 dan telah **disahkan oleh Project Manager pada 28 Desember 2026**.

## 2. Definisi Komponen

| Komponen | Sumber data | Status pengajuan yang dihitung | Catatan |
|---|---|---|---|
| `jumlahTotal(b)` | `items.totalStok` | — | Stok seluruh barang aktif. |
| `jumlahDipinjam(b)` | `items.jumlahDipinjam` | Pengajuan DIKELUARKAN yang belum SELESAI | Bertambah saat `handover`, berkurang saat `return`. |
| `reservasiPada(b, d)` | `loan_request_items.jumlah` pada pengajuan yang rentang tanggalnya mencakup d | DIAJUKAN, DIVERIFIKASI_TU, DIPROSES_BAUM, DISETUJUI | Rentang: `tanggalMulai <= d < tanggalMulai + durasiHari` (hari kalender). |
| Tidak dihitung | — | DRAFT, DIKELUARKAN (di sisi reservasi), SELESAI, DITOLAK | DRAFT belum dikirim (BR-05 berlaku saat dikirim). DIKELUARKAN sudah ada di `jumlahDipinjam`. |

## 3. Verifikasi terhadap Kode (commit 8b92aee)

| Aspek | Kode | Hasil |
|---|---|---|
| Format tanggal | `items.service.ts` L27–L28: regex `YYYY-MM-DD`, error `BadRequestException` | Sesuai (HTTP 400) |
| Reservasi per status di endpoint ketersediaan | Query `items.service.ts` L30–L33: `lr.status IN ('DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI')` dan rentang tanggal `tanggalMulai <= ? AND DATE_ADD(tanggalMulai, INTERVAL durasiHari DAY) > ?` | Sesuai dengan rumus Opsi A |
| DIKELUARKAN tidak dihitung dua kali | Komentar L30 dan query yang tidak memasukkan DIKELUARKAN ke `jumlahTerpakai` | Sesuai |
| Batas bawah nol | `Math.max(0, totalStok − jumlahDipinjam − jumlahTerpakai)` (L34) | Sesuai |
| Unit test | `items.service.spec.ts` memuat tiga test: format tanggal (400), tidak ada double-count dan stok tidak negatif, pemetaan K-01 (DIAJUKAN/DISETUJUI lewat reservasi, DIKELUARKAN lewat `jumlahDipinjam`, SELESAI dan DITOLAK tidak dikurangi) | Mencakup lima status yang diminta delegasi; pemetaan penuh `U-1` s.d. `U-9` dilengkapi pada tiket Azis. |
| **Temuan sinkronisasi PM pada `LoanRequestsService`** | `loan-requests.service.ts` `create()` (L72, L84), `update()` (L237), dan `assertAvailabilityForDecision()` (L1073) saat ini baru memeriksa `requested.jumlah > item.totalStok - item.jumlahDipinjam` (belum mengurangi `reservasiPada` pada irisan rentang tanggal). | **Belum selaras dengan Opsi A.** Ditindaklanjuti melalui tiket backend khusus untuk Azis: `dokumen/01-perencanaan-dan-manajemen/Tiket_Backend_Sinkronisasi_Reservasi_K01_2026-12-28.md`. |

**Kesimpulan verifikasi:** Endpoint baca `GET /api/v1/items/availability?date=` sudah sesuai Opsi A. Agar validasi penolakan pengajuan (`FR-16` / `UAT 21`) konsisten 100% dengan angka ketersediaan tersebut, Azis perlu menyelaraskan pengecekan reservasi rentang tanggal pada `LoanRequestsService` sesuai tiket tindak lanjut PM.

## 4. Opsi yang Dipertimbangkan

| Opsi | Rumus | Kelebihan | Kekurangan | Posisi |
|---|---|---|---|---|
| A | total − dipinjam − reservasi (DIAJUKAN s.d. DISETUJUI) | Mencegah overbooking; DIKELUARKAN tidak dihitung dua kali; sudah diimplementasikan di `findAvailability` | Query rentang tanggal; untuk tanggal masa depan cenderung konservatif | **Disahkan PM (28 Des 2026)** |
| B | total − dipinjam (hanya DIKELUARKAN) | Sederhana; sesuai teks BR-06 apa adanya | Dua pengajuan yang bertumpang tindih bisa lolos untuk jumlah yang sama | Tidak dipilih |
| C | total − dipinjam − reservasi dari DIAJUKAN saja | Reservasi lebih awal | Pengajuan yang sudah disetujui bisa dikalahkan pengajuan baru; approve harus cek ulang | Tidak dipilih |

## 5. Contoh Perhitungan

Barang proyektor, `totalStok` = 10.

| Pengajuan | Status | Rentang | Qty | Masuk `jumlahDipinjam` | Masuk reservasi |
|---|---|---|---|---|---|
| P-099 | SELESAI | 3–4 Jan | 2 | Tidak | Tidak |
| P-101 | DIKELUARKAN | 10–12 Jan | 3 | Ya | Tidak |
| P-102 | DISETUJUI | 11 Jan | 2 | Tidak | Ya |
| P-103 | DIAJUKAN | 11–13 Jan | 4 | Tidak | Ya |
| P-104 | DITOLAK | 11 Jan | 5 | Tidak | Tidak |

| Tanggal d | jumlahDipinjam | reservasiPada | Tersedia (Opsi A) | Tersedia (Opsi B) | Penjelasan |
|---|---|---|---|---|---|
| 9 Jan | 3 | 0 | 7 | 7 | Belum ada reservasi |
| 11 Jan | 3 | 6 (2 + 4) | 1 | 7 | Opsi A menahan 6 unit dari P-102 dan P-103 |
| 12 Jan | 3 | 4 | 3 | 7 | P-103 masih berlaku |
| 14 Jan | 3 | 0 | 7 | 7 | Konservatif: P-101 sudah lewat tanggalnya tetapi masih tercatat DIKELUARKAN |

Hasil 11 Januari sejalan dengan FR-16: pengajuan baru untuk 2 unit atau lebih pada tanggal itu ditolak setelah validasi reservasi pada `LoanRequestsService` diselaraskan (lihat tiket Azis).

## 6. Skenario Uji (Tugas 2)

Daftar ini adalah acuan minimum. Azis perlu memastikan setiap skenario terpetakan ke test di `items.service.spec.ts` dan `loan-requests.service.spec.ts`.

| No | Skenario | Hasil yang diharapkan | Acuan |
|---|---|---|---|
| U-1 | Pengajuan DIAJUKAN mencakup d | Qty masuk reservasi pada d | BR-05, FR-16 |
| U-2 | Pengajuan DIVERIFIKASI_TU atau DIPROSES_BAUM mencakup d | Qty masuk reservasi pada d | BR-09 |
| U-3 | Pengajuan DISETUJUI mencakup d | Qty masuk reservasi pada d | FR-31 (persetujuan belum mengeluarkan barang) |
| U-4 | Pengajuan DIKELUARKAN | Qty masuk `jumlahDipinjam`, tidak masuk reservasi | BR-06 |
| U-5 | Pengajuan SELESAI | Tidak dihitung di kedua komponen | FR-34 |
| U-6 | Pengajuan DITOLAK | Tidak dihitung di kedua komponen | FR-22 |
| U-7 | Tanggal d di luar rentang pengajuan | Tidak dihitung | Definisi rentang |
| U-8 | Reservasi melebihi total | Hasil dibatasi nol | CR-02 |
| U-9 | Format tanggal salah | HTTP 400 | CR-02 |

## 7. Dua Angka Stok yang Berbeda & Ketentuan Kontrak API

Backend mengembalikan dua angka "stok tersedia" yang berbeda:

- `GET /api/v1/items` (`findAll()`): `totalStok − jumlahDipinjam`. Ini stok fisik saat ini, tanpa reservasi.
- `GET /api/v1/items/availability?date=` (`findAvailability()`): stok pada tanggal tertentu, dengan reservasi.

**Ketentuan Kontrak API (Keputusan PM 28 Des 2026):**
- Nama properti JSON **`stokTersedia`** pada kedua endpoint **tidak boleh dihapus atau diganti** agar tidak memutus integrasi Frontend yang sedang berjalan (`P0 Sona`).
- Pembedaan makna kedua angka dilakukan melalui **label tampilan antarmuka (UI)** (misalnya *"Stok Fisik Saat Ini"* pada daftar inventaris vs *"Stok Tersedia pada Tanggal Dipilih"* pada formulir/cek ketersediaan) serta penjelasan eksplisit pada Swagger dan `dokumen/03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md`. Field pendamping opsional hanya boleh ditambahkan secara *additive* tanpa menghapus `stokTersedia`.

## 8. Risiko dan Batasan

- **Tanggal masa depan**: `jumlahDipinjam` dihitung terhadap kondisi saat ini. Barang yang akan dikembalikan sebelum tanggal d tetap dianggap keluar. Ini disengaja untuk mencegah overbooking. Jika BAUM meminta lebih presisi, rumus perlu memperhitungkan tanggal kembali yang direncanakan.
- **Konkurensi & sinkronisasi validasi**: `findAvailability` adalah baca tanpa lock, sehingga angka yang ditampilkan bisa sedikit tertinggal saat dua pengajuan dibuat bersamaan. Pemeriksaan final dengan `pessimistic_write` lock pada `LoanRequestsService` (`create`, `update`, `submit`, `assertAvailabilityForDecision`) saat ini masih memeriksa stok fisik saja (`totalStok - jumlahDipinjam`) dan sedang diselaraskan agar turut memperhitungkan `reservasiPada` melalui tiket `Tiket_Backend_Sinkronisasi_Reservasi_K01_2026-12-28.md`.
- **Ruang dan laboratorium** tidak memakai stok. Ketersediaannya diperiksa melalui konflik jadwal (FR-19, FR-32) dan tidak masuk rumus ini.

## 9. Usulan Revisi BR-06 (untuk SRS berikutnya)

Teks BR-06 saat ini: "Stok tersedia dihitung sebagai jumlah total dikurangi jumlah yang sedang dipinjam pada pengajuan yang disetujui."

Usulan teks baru (dicatat sebagai addendum SRS berikutnya; SRS v2.0 tidak ditimpa dalam tugas ini):

> Stok tersedia pada tanggal tertentu dihitung sebagai jumlah total dikurangi jumlah barang yang sedang keluar (pengajuan berstatus DIKELUARKAN dan belum SELESAI) dan jumlah barang yang direservasi oleh pengajuan aktif (berstatus DIAJUKAN, DIVERIFIKASI_TU, DIPROSES_BAUM, atau DISETUJUI) yang rentang tanggalnya mencakup tanggal tersebut. Hasil tidak boleh kurang dari nol. Persetujuan tidak mengubah stok fisik (FR-31).

## 10. Sign-off

| Peran | Nama | Keputusan | Status |
|---|---|---|---|
| Pengusul | Anggraeni Ghea Saputri (SA) | Opsi A dan rumus di bagian 1 | Diusulkan (28 Des 2026) |
| Persetujuan | Pajar (PM) | Opsi A disahkan sebagai rumus resmi; usulan BR-06 dicatat untuk addendum SRS; key JSON `stokTersedia` dipertahankan; validasi reservasi di `LoanRequestsService` ditugaskan ke Azis | **Disahkan (28 Des 2026)** |
| Implementasi dan verifikasi | Muhamad Abdul Azis (BE) | Rumus sudah ada di `ItemsService.findAvailability`; lengkapi sinkronisasi `LoanRequestsService` & pemetaan `U-1` s.d. `U-9` (`Tiket_Backend_Sinkronisasi_Reservasi_K01_2026-12-28.md`) | Ditugaskan |
| Verifikasi UAT | Naufal (QA) | UAT 16 dan UAT 21 | Menunggu sesi UAT |
