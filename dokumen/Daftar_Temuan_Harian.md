# Daftar Temuan Harian — Backend & Integrasi (Terurut Berdasarkan Prioritas)

**Tanggal:** 2026-12-19  
**Cakupan:** Hasil pengumpulan temuan harian sisi backend & kesiapan integrasi pada repository `Project-peminjaman-baum-kel3`.

## Ringkasan Prioritas

| Urutan | ID | Prioritas | Temuan | Dampak | Penanggung Jawab | Aksi Tindak Lanjut | Status |
|---|---|---|---|---|---|---|---|
| 1 | TH-01 | **P0 (Kritis)** | Pengujian E2E HTTP terhadap MySQL lokal belum dijalankan ulang setelah penambahan fitur terbaru (`users/tu`, `labs?date`, `loan-wait-sla`) | Unit test (16 suite / 184 test) lulus dengan mock, tetapi query SQL `LabsService.findAvailability(date)` dan endpoint `/api/v1/users/tu*` belum teruji langsung ke database MySQL | **QA & Backend Engineer** | Sudah dijalankan lewat `npm run test:e2e` terhadap MySQL lokal (`health`, `labs?date`, `rooms?date`, `users/tu`, `dashboard`) | **Selesai (Lokal)** |
| 2 | TH-02 | **P1 (Tinggi)** | Antarmuka frontend untuk endpoint backend baru belum tersambung | API manajemen akun TU (`/api/v1/users/tu*`), ketersediaan lab (`/api/v1/labs?date=YYYY-MM-DD`), dan penanda batas waktu tunggu (`melewatiBatasWaktuTunggu`, `pengajuanMelewatiBatasWaktu`, `ruangSedangDipakai`, `labSedangDipakai`) sudah tersedia di backend tetapi belum tampil di UI | **Frontend Engineer** | Integrasikan halaman manajemen akun TU oleh BAUM, status lab pada form/kalender, dan badge penanda batas waktu tunggu di dashboard & daftar pengajuan | Open |
| 3 | TH-03 | **P1 (Tinggi)** | Variabel environment `LOAN_WAIT_SLA_HOURS` belum terdokumentasi di konfigurasi deploy/`API_Backend_Untuk_Frontend.md` | Saat ini batas waktu tunggu menggunakan default 24 jam jika `LOAN_WAIT_SLA_HOURS` tidak disetel; tim Ops/QA berisiko tidak mengetahui cara mengubah SLA tanpa melihat kode | **Backend Engineer** | `LOAN_WAIT_SLA_HOURS=24` sudah ditambahkan ke `backend/.env.example` | **Selesai (Lokal)** |
| 4 | TH-04 | **P2 (Sedang)** | Dokumen ringkasan kontrak statis `dokumen/API_Backend_Untuk_Frontend.md` belum memuat endpoint terbaru | Swagger sudah mutakhir, namun tim frontend yang membaca markdown statis perlu referensi endpoint `/api/v1/users/tu*`, `/api/v1/labs/availability`, dan field SLA baru | **Backend Engineer** | Perbarui `dokumen/API_Backend_Untuk_Frontend.md` sesuai anotasi Swagger terbaru | Open |
| 5 | TH-05 | **P2 (Sedang)** | Perubahan backend dan dokumen di working tree belum di-commit | Kode baru belum masuk ke riwayat git cabang aktif | **Backend Engineer** | Lakukan review diff lalu commit & push sesuai `.agents/rules/git_rules.md` setelah disetujui | Open |
| 6 | TH-06 | **P3 (Rendah)** | Penyelarasan akun TU untuk 8 fakultas (termasuk perubahan FE -> `tu.fe@ukri.ac.id`) | Perlu dipastikan QA menguji login seluruh 8 akun TU sesuai daftar fakultas terbaru | **QA** | Verifikasi login 8 akun TU dari `backend/src/database/seeds/seed-staff.ts` pada lingkungan uji | Siap Uji |

## Catatan Referensi Teknis
- Verifikasi otomatis backend terakhir: `npm run build` (0 error), `npm run lint` (`oxlint`: 0 warning, 0 error pada 124 file), `npm run test` (16/16 suite, 184/184 test lulus dengan mock).
- Penanda batas waktu tunggu diimplementasikan di `backend/src/common/utils/loan-wait-sla.util.ts` dan dipakai di `loan-requests.service.ts` serta `dashboard.service.ts`.
- Manajemen akun TU diimplementasikan di `backend/src/users/users.controller.ts` dan `backend/src/users/users.service.ts` (khusus `BAUM_STAFF` dan `KABAG_UMUM`).
