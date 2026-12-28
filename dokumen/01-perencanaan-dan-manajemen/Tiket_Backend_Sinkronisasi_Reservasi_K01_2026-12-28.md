# Tiket Backend — Sinkronisasi Validasi Reservasi K-01, Penyatuan Jalur Keputusan BAUM, & Hardening Ringan PDF (F-03)

- **Tanggal:** 28 Desember 2026 *(diperbarui 29 Desember 2026: penambahan Temuan PM-CR-29-01 & PM-CR-29-02)*
- **Penerbit:** Project Manager (Pajar) — mengacu pada `.agents/rules/project-manager.md`
- **Penerima Tugas:** Muhamad Abdul Azis (Backend Engineer)
- **Prioritas:** Tinggi (sebelum eksekusi UAT 21, UAT 29, dan UAT 33)
- **Aturan Role Wajib Dibaca:** `.agents/rules/backend-engineer.md`, `.agents/rules/backend_rules.md`, `.agents/rules/business_rules.md`, `.agents/security.md`, `.agents/rules/git_rules.md`
- **Dokumen Acuan:**
  - `dokumen/03-arsitektur-dan-api/Keputusan_Rumus_Stok_K01.md` (**Disahkan PM 28 Des 2026 — Opsi A**)
  - `dokumen/04-pengujian-dan-qa/Verifikasi_Audit_Log_FR37_UAT35.md` (`F-03`)
  - `dokumen/04-pengujian-dan-qa/Paket_Persiapan_UAT_39_Skenario.md` (`UAT 16`, `UAT 21`, `UAT 29`, `UAT 33`)

---

## 1. Objective and Context

Pada 28 Desember 2026, PM telah mengesahkan rumus resmi stok tersedia per tanggal **K-01 Opsi A**:

```
tersediaPada(b, d) = max(0, totalStok(b) − jumlahDipinjam(b) − reservasiPada(b, d))
```

dengan ```reservasiPada(item, d)``` merupakan penjumlahan seluruh kuantitas item pada pengajuan aktif yang rentang peminjamannya mencakup tanggal d, dengan mengecualikan pengajuan yang sedang divalidasi.

Endpoint baca `GET /api/v1/items/availability?date=YYYY-MM-DD` (`ItemsService.findAvailability`) sudah menerapkan Opsi A dengan benar. Namun hasil verifikasi silang kode oleh PM (**Temuan PM-CR-29-01 — Potensi Overcommit Stok saat Approval, High**) menemukan bahwa validasi penolakan stok pada **`LoanRequestsService`** (`create()` L72 & L84, `update()` L237, dan `assertAvailabilityForDecision()` L1073) masih hanya mengecek `requested.jumlah > item.totalStok - item.jumlahDipinjam` tanpa mengurangi `reservasiPada(b, d)` dari pengajuan aktif lain yang rentang tanggalnya bertumpang tindih. Akibatnya, dua pengajuan yang tumpang tindih pada tanggal sama (mis. stok 10, Pengajuan A meminta 8 dan Pengajuan B meminta 8) sama-sama bisa lolos disetujui lalu gagal saat serah terima (berpotensi gagal pada **UAT 21** / `FR-16` / `BR-05`). Sesuai `FR-31` & `UAT 29`, penyelesaian **wajib** memakai reservasi rentang tanggal Opsi A — **bukan** menambah `items.jumlahDipinjam` saat approval — sehingga stok fisik tetap berubah hanya saat `handover`/`return` dan kuota otomatis terlepas bila pengajuan berstatus `DITOLAK`.

Selain itu, terdapat dua perapian terkait di file yang sama:
- **Temuan PM-CR-29-02 (Dua Jalur Keputusan Akhir BAUM — Medium):** `decideByBaum()` dan `transition()` sama-sama menangani persetujuan/penolakan akhir `KABAG_UMUM` secara terpisah sehingga rawan menyimpang bila salah satu diperbarui; keduanya perlu disatukan agar `transition()` mendelegasikan keputusan akhir `KABAG_UMUM` ke `decideByBaum()`.
- **Hardening Ringan `F-03`:** Mekanisme *lazy regeneration* PDF di `getApprovalLetterPdf()` (`L483–L499`) sudah tersedia, sehingga cukup diberikan `try/catch` + `Logger.warn` pasca-commit agar tidak mengembalikan HTTP `500` sesaat apabila penulisan disk gagal tepat setelah transaksi `DISETUJUI` selesai.

---

## 2. Relevant Requirements & Acceptance Criteria

1. **Sinkronisasi Validasi Reservasi Rentang Tanggal pada `LoanRequestsService` (`K-01`, `BR-05`, `BR-06`, `FR-16`, `UAT 21`):**
   - Pada `create()`, `update()` (ketika `items`, `tanggalMulai`, atau `durasiHari` berubah), `submit()`, dan `assertAvailabilityForDecision()` (dipanggil oleh `decideByBaum()` dan `transition(..., 'approve')`):
     - Tetap lakukan di dalam transaksi database dengan `pessimistic_write` lock pada baris `items` terkait.
     - Hitung reservasi barang yang bertumpang tindih dengan rentang tanggal pengajuan `[tanggalMulai, tanggalMulai + durasiHari)` dari pengajuan lain yang berstatus:
       - `DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, `DISETUJUI`.
     - **Kecualikan** `request.id` milik pengajuan sendiri saat `update()`, `submit()`, dan `assertAvailabilityForDecision()`.
     - **Jangan** menghitung ulang status `DIKELUARKAN` (sudah tercatat pada `item.jumlahDipinjam`), maupun `DRAFT`, `SELESAI`, dan `DITOLAK`.
     - Pastikan untuk setiap hari `d` dalam rentang `[tanggalMulai, tanggalMulai + durasiHari)` (atau agregat puncak irisan harian pada rentang tersebut), syarat berikut terpenuhi:
       `requested.jumlah <= Math.max(0, item.totalStok - item.jumlahDipinjam - reservasiPada(item, d))`.
     - Bila melampaui sisa kuota, tolak dengan `ConflictException` (`409`) dan pesan yang jelas (`Stok barang <nama> tidak mencukupi pada tanggal yang diminta.`).
2. **Pemetaan Lengkap Unit Test `U-1` s.d. `U-9` & Uji Konkurensi/Overlap:**
   - Pada `backend/src/items/items.service.spec.ts`, pastikan seluruh 9 skenario `U-1` s.d. `U-9` pada `Keputusan_Rumus_Stok_K01.md` Bagian 6 terpetakan jelas (termasuk `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, dan tanggal di luar rentang `U-7`).
   - Pada `backend/src/loan-requests/loan-requests.service.spec.ts`, tambahkan unit test untuk skenario:
     - Pengajuan baru/approve yang tumpang tindih tanggal dan melebihi sisa stok Opsi A ditolak dengan `ConflictException` (`409`).
     - Pengajuan pada rentang tanggal terpisah (tidak tumpang tindih) tetap lolos.
     - Pengajuan `DIKELUARKAN` tidak terhitung ganda saat cek `create`/`update`/`approve`.
3. **Hardening Ringan `F-03` — Non-Blocking Post-Commit PDF Generation:**
   - Pada `decideByBaum()` (`loan-requests.service.ts` L716) dan `transition()` (`L796`), bungkus pemanggilan `await this.generateApprovalLetterForRequest(...)` dengan `try/catch` dan log peringatan menggunakan NestJS `Logger` (`this.logger.warn(...)`).
   - **Jangan** memindahkan I/O pembuatan PDF ke dalam transaksi `pessimistic_write` database. Jika penulisan awal gagal, status `DISETUJUI` tetap tersimpan bersih dan `GET /api/v1/loan-requests/:id/surat-pdf` akan otomatis men-generate ulang PDF melalui *lazy regeneration* yang sudah ada (`L483–L499`).
   - Tambahkan unit test yang membuktikan kegagalan `generateAndSave` saat approval tidak membuat `decideByBaum()` melempar error setelah transaksi commit.
4. **Stabilitas Kontrak API untuk Frontend (`P0 Sona`):**
   - **Dilarang** menghapus atau mengganti nama properti JSON `stokTersedia` pada `GET /api/v1/items` dan `GET /api/v1/items/availability?date=`.
   - Perjelas deskripsi perbedaan kedua angka stok (`stok fisik saat ini` vs `stok tersedia pada tanggal dipilih`) pada anotasi Swagger controller `items` serta `dokumen/03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md`.
5. **Penyatuan Jalur Keputusan Akhir BAUM (`PM-CR-29-02` — `decideByBaum` & `transition`):**
   - Pertahankan route controller `POST /api/v1/loan-requests/:id/approve` dan `POST /api/v1/loan-requests/:id/reject` agar kontrak endpoint dan unit/E2E test yang ada tetap kompatibel.
   - Di dalam `LoanRequestsService.transition()`:
     - Saat `action === 'approve'`, delegasikan langsung ke `return this.decideByBaum(requestId, actorId, role, { keputusan: BaumDecision.SETUJU });` sehingga validasi role `KABAG_UMUM`, lock transaksi `pessimistic_write`, `assertAvailabilityForDecision()`, pencatatan `loan_request_status_history`, notifikasi peminjam + Kabiro, dan `try/catch` pembuatan PDF awal (`F-03`) hanya berada di satu sumber kebenaran (`decideByBaum()`).
     - Saat `action === 'reject'` dan `role === Role.KABAG_UMUM`, validasi `reason?.trim()` lalu delegasikan ke `return this.decideByBaum(requestId, actorId, role, { keputusan: BaumDecision.TOLAK, alasan: reason });`.
   - Tambahkan atau sesuaikan unit test di `backend/src/loan-requests/loan-requests.service.spec.ts` yang memastikan pemanggilan `transition(..., 'approve')` dan `transition(..., 'reject')` oleh `KABAG_UMUM` mengeksekusi jalur keputusan tunggal yang sama dengan `decideByBaum()`.

---

## 3. Allowed Files / Subsystem

- `backend/src/loan-requests/**`
- `backend/src/items/**`
- `dokumen/03-arsitektur-dan-api/API_Backend_Untuk_Frontend.md`

---

## 4. Explicit Non-Goals

- **Dilarang** mengubah file di `frontend/`.
- **Dilarang** menambah `items.jumlahDipinjam` pada saat approval (`DISETUJUI`) — stok fisik hanya berubah pada `handover` (`DIKELUARKAN`) dan `return` (`SELESAI`) sesuai `FR-31` & `UAT 29`.
- **Dilarang** mengaktifkan *default pagination* yang memotong array respons pada `GET /loan-requests/mine`, `/tu/faculty`, dan `/baum` tanpa penyesuaian UI Frontend (ditunda ke backlog v1.1 pada `Daftar_Temuan_Harian.md` agar tidak merusak layar Sona saat UAT).
- **Dilarang** mengubah enum `LoanRequestStatus` (status `PERLU_LENGKAPI`/`PERLU_RESCHEDULE` ditunda di luar v1.0 sesuai keputusan PM).
- **Dilarang** membuat migrasi destruktif atau menambah dependency eksternal baru.

---

## 5. Implementation Constraints & Review Requirements

1. **Transaction & Concurrency**
   - Seluruh validasi reservasi harus membaca data dalam transaksi yang sama dengan operasi perubahan pengajuan.
   - Locking harus konsisten untuk seluruh jalur yang dapat mengubah kapasitas reservasi.
   - Untuk pengajuan multi-item, penguncian dilakukan dengan urutan ID item ascending untuk mengurangi risiko deadlock.
   - Jangan mengandalkan validasi frontend sebagai mekanisme pengamanan stok.

2. **Date & Reservation Calculation**
   - Gunakan interval tanggal half-open `[tanggalMulai, tanggalSelesai)`.
   - Pastikan perhitungan tanggal menggunakan representasi tanggal yang konsisten dan tidak terpengaruh pergeseran timezone.
   - Reservasi dihitung berdasarkan total kuantitas item dari seluruh pengajuan aktif yang overlap.

3. **Error Handling**
   - Kegagalan validasi stok harus menghasilkan `ConflictException` HTTP 409.
   - Kegagalan pembuatan PDF setelah approval commit tidak boleh mengubah hasil approval.
   - Jangan menangkap dan menyembunyikan error transaksi utama.

4. **Code Review**
   - Hindari duplikasi logika perhitungan reservasi pada beberapa method.
   - Gunakan helper/service internal yang dapat digunakan kembali oleh `create()`, `update()`, `submit()`, dan approval flow.
   - Jangan mengubah kontrak API yang sudah digunakan frontend tanpa persetujuan PM.

## 6. Definition of Done

Pekerjaan dinyatakan selesai apabila:

- [ ] Seluruh acceptance criteria terpenuhi.
- [ ] Unit test dan integration test yang relevan berhasil.
- [ ] Seluruh perintah verifikasi menghasilkan exit code 0.
- [ ] Tidak ada perubahan di luar allowed files tanpa persetujuan PM.
- [ ] Tidak ada perubahan kontrak API yang tidak disetujui.
- [ ] Bukti hasil pengujian dilampirkan dalam laporan.
- [ ] Perubahan sudah melalui code review PM sebelum merge.

## 7. Expected Deliverables & Verification Evidence

Kembalikan laporan singkat berisi:
1. Ringkasan perubahan fungsi & daftar file yang diubah.
2. Bukti pemetaan skenario `U-1` s.d. `U-9` dan uji overlap reservasi `LoanRequestsService`.
3. Perintah dan hasil aktual dari direktori `backend/`:
   - `npm run lint`
   - `npx tsc --noEmit -p tsconfig.build.json`
   - `npx tsc --noEmit -p tsconfig.test.json`
   - `npm test -- --passWithNoTests --forceExit`
   - `npm run build`
4. Catatan risiko atau dampak integrasi bagi QA (`UAT 16`, `UAT 21`, `UAT 29`, `UAT 33`) dan Frontend.
