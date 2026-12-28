# Laporan Uji Backend — UAT 29 & UAT 33 (Surat Persetujuan PDF)

## Metadata Pengujian

- **Tanggal pengujian:** 2026-12-19
- **Branch aktif:** `fitur_ketersediaan_dan_pengajuan_barang`
- **Cakupan:** Backend NestJS + TypeORM + MySQL + `pdfkit` (`AppModule` + `ValidationPipe` global + `JwtAuthGuard` + `RolesGuard`)
- **Lingkungan uji:** Database MySQL uji terisolasi `peminjaman_ukri_uat_pdf_tmp` (14 migration dijalankan dari awal, data uji non-PII sementara, lalu seluruh database uji, berkas unggahan sementara, dan PDF uji dibersihkan setelah pengujian).
- **Dokumen acuan:**
  - `SRS_UKRI_Kelompok3_Versi_2.0_Revisi.docx` (**UAT 29**, **UAT 33**, `FR-29a`, `BR-10`)
  - [testing_rules.md](../../.agents/testing_rules.md) (#13)
  - [API_Backend_Untuk_Frontend.md](../03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md)

---

## 1. Hasil Uji Fungsional UAT 29 & UAT 33

| Skenario | Endpoint & Kondisi Uji | Hasil Aktual | Status |
|---|---|---|---|
| **Pra-syarat status (`testing_rules.md` #13)** | `GET /api/v1/loan-requests/:id/surat-pdf` saat status masih `DIPROSES_BAUM` | HTTP **`409 Conflict`** | **Lulus** |
| **UAT 29 — Keputusan akhir & generasi PDF** | `POST /api/v1/loan-requests/:id/baum-decision` (`{ "keputusan": "SETUJU" }`) oleh `KABAG_UMUM` | HTTP **`201 Created`**, status menjadi **`DISETUJUI`**, file PDF otomatis dibuat di penyimpanan privat (`storage/private/approval-letters/{id}.pdf`) | **Lulus** |
| **UAT 33 — Unduh surat persetujuan PDF** | `GET /api/v1/loan-requests/:id/surat-pdf` oleh `MAHASISWA` pemilik | HTTP **`200 OK`**, `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="surat-persetujuan-a47d54be-adf7-49aa-8b2c-94e6f4dd3f2b.pdf"` | **Lulus** |
| **Kontrol akses (`testing_rules.md` #13)** | Tanpa token; `MAHASISWA` lain; `TU` fakultas lain (`FTI`); `TU` fakultas asal (`Fiksi`); `BAUM_STAFF`; `KABIRO` | Tanpa token **`401`**, `MAHASISWA` lain **`403`**, `TU` lintas fakultas **`403`**, `TU` fakultas asal **`200`**, `BAUM_STAFF` **`200`**, `KABIRO` **`200`** | **Lulus** |

---

## 2. Verifikasi Isi Surat, Ukuran File, dan Waktu Pembuatan

| Parameter | Nilai Terukur |
|---|---|
| **ID Pengajuan Uji** | `a47d54be-adf7-49aa-8b2c-94e6f4dd3f2b` |
| **Waktu pembuatan PDF (`baum-decision` `SETUJU` + transaksi DB + notifikasi + render & simpan PDF)** | **`47 ms`** |
| **Waktu unduh endpoint `GET /surat-pdf`** | **`15 ms`** |
| **Ukuran file PDF** | **`3.114 bytes`** (~`3,04 KB`) |
| **Header format PDF** | **`%PDF-1.3`** |
| **Verifikasi isi teks terdekode dari stream PDF (`zlib.inflateSync`)** | Kop `UNIVERSITAS KEBANGSAAN REPUBLIK INDONESIA` (**Ada**), judul `SURAT PERSETUJUAN PEMINJAMAN` (**Ada**), ID pengajuan (**Ada**), nama peminjam `Mahasiswa Uji PDF` (**Ada**), sarana `Ruang 6.1` (**Ada**), barang `Proyektor` (**Ada**), status `DISETUJUI` (**Ada**), approver `Kepala Bagian Umum UKRI` (**Ada**) |

---

## 3. Kesimpulan & Batasan

- **Kesimpulan:** Fitur generasi otomatis dan unduhan privat surat persetujuan PDF (`BR-10`, `FR-29a`) **lulus penuh** untuk skenario UAT 29 dan UAT 33 pada seluruh aspek isi surat, ukuran file (`3.114 bytes`), waktu pembuatan (`47 ms` termasuk transaksi keputusan), serta kontrol akses (`401`/`403`/`409`/`200`).
- **Catatan & batasan:**
  1. Template surat PDF saat ini adalah template resmi sementara menggunakan `pdfkit` (`business_rules.md` mencatat template final masih dapat disesuaikan oleh stakeholder).
  2. Pengujian dilakukan pada level API backend (belum mencakup tombol unduh PDF pada UI frontend).
