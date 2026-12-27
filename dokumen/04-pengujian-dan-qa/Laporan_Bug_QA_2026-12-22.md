# Laporan Bug Hasil Uji QA BAUM

**Tanggal pengujian:** 22 Desember 2026  
**Lingkungan:** Local QA  
**Frontend:** `http://localhost:5173`  
**Backend API:** `http://localhost:3000/api/v1`  
**Perubahan kode:** Tidak ada

> Pengujian memakai akun lokal yang diberikan pengguna dan dokumen dummy. Kredensial, token, serta data identitas akun tidak dicantumkan.

## Ringkasan

| ID | Temuan | Prioritas | Status bukti |
|---|---|---|---|
| QA-2026-01 | BAUM Staff ditampilkan dan diizinkan backend untuk menyetujui pengajuan akhir | P1 - Tinggi | UI dan izin endpoint terkonfirmasi; aksi tidak dijalankan sebagai BAUM |
| QA-2026-02 | Sesi lama menerima 401 dan frontend tidak memperbarui access token | P2 - Sedang | 401 teramati; penyebab konsisten dengan konfigurasi token dan pola request |
| QA-2026-03 | Pesan serah-terima menyatakan PDF belum tersedia meskipun unduhan berhasil | P3 - Rendah | Terkonfirmasi |

## QA-2026-01 - BAUM Staff Dapat Menyetujui Pengajuan Akhir

**Dampak:** Pengajuan dapat disetujui oleh role selain Kabag Umum. Ini bertentangan dengan aturan proyek bahwa keputusan akhir hanya dilakukan Kabag Umum.

**Langkah reproduksi:**
1. Masuk menggunakan akun role `BAUM_STAFF`.
2. Buka **Konfirmasi pengajuan**.
3. Buka detail pengajuan berstatus `DIPROSES_BAUM`.
4. Amati tombol **Setujui pengajuan**. Jangan tekan saat menguji pembatasan kewenangan.

**Hasil aktual:** UI menampilkan aksi persetujuan untuk BAUM Staff. Dekorator endpoint `POST /loan-requests/:id/approve` juga mengizinkan `Role.BAUM_STAFF` selain `Role.KABAG_UMUM`.

**Hasil yang diharapkan:** Hanya `KABAG_UMUM` yang dapat menyetujui atau menolak keputusan akhir. BAUM Staff seharusnya hanya menjalankan pemeriksaan dan proses sesuai kewenangannya.

**Bukti kode:**
- [loanApproval.ts](../../frontend/src/utils/loanApproval.ts#L288) memasukkan `BAUM_STAFF` ke aksi persetujuan.
- [loan-requests.controller.ts](../../backend/src/loan-requests/loan-requests.controller.ts#L407) memasang route persetujuan; [baris 409](../../backend/src/loan-requests/loan-requests.controller.ts#L409) memasukkan `BAUM_STAFF` dalam role yang diizinkan.
- Aturan kewenangan: [business_rules.md](../../.agents/rules/business_rules.md).

**Batas verifikasi:** Tombol tidak ditekan sebagai BAUM Staff agar pengajuan QA tidak disetujui oleh role yang salah. Izin tersebut terlihat di UI dan ditegaskan oleh dekorator backend.

## QA-2026-02 - Unauthorized pada Sesi yang Berjalan Lama

**Dampak:** Pengguna dapat melihat `Unauthorized` ketika sesi sudah berjalan lama; tindakan yang memerlukan API dapat gagal sampai pengguna login kembali.

**Langkah reproduksi / bukti:**
1. Login dan biarkan sesi berjalan.
2. Lanjutkan penggunaan halaman yang mengambil data dari API.
3. Amati respons `401 Unauthorized` pada request dalam sesi yang berjalan lama.

**Hasil aktual:** Respons `401` terlihat pada halaman yang tetap terbuka. Login ulang membuat halaman dapat diakses kembali. Frontend membaca `baum.accessToken` dan mengirimkannya pada request, tetapi tidak menjalankan refresh token otomatis.

**Hasil yang diharapkan:** Sebelum access token kedaluwarsa, frontend menggunakan refresh token untuk mendapatkan pasangan token baru; jika refresh gagal, pengguna diberi arahan login ulang secara konsisten dan tidak terus menerima request 401.

**Bukti kode:**
- [auth.service.ts](../../backend/src/auth/auth.service.ts#L160) menetapkan masa berlaku access token `10m`.
- [api.ts](../../frontend/src/services/api.ts#L99) mengambil access token untuk request; tidak ada pemanggilan endpoint refresh di frontend.
- Endpoint refresh backend tersedia di [auth.controller.ts](../../backend/src/auth/auth.controller.ts#L103).

**Batas verifikasi:** Respons 401 teramati dalam sesi yang berjalan lama, tetapi timer kedaluwarsa tepat 10 menit belum diuji dengan pengukuran terkontrol. Karena itu, hubungan sebab-akibat dengan expiry token dinilai sangat mungkin dan perlu dikonfirmasi lewat pengujian terjadwal.

## QA-2026-03 - Keterangan PDF pada Serah-Terima Tidak Sesuai

**Dampak:** Staf dapat mengira surat persetujuan PDF tidak tersedia dan tertahan saat proses serah-terima.

**Langkah reproduksi:**
1. Setujui pengajuan sebagai Kabag Umum.
2. Di riwayat mahasiswa, buka surat dan tekan **Unduh surat PDF**.
3. Sebagai BAUM Staff, buka **Serah terima** dan periksa checklist verifikasi PDF.

**Hasil aktual:** Pengunduhan PDF berhasil dan UI melaporkan waktu `0,14 detik`. Namun, checklist serah-terima masih menyatakan unduhan PDF otomatis belum tersedia.

**Hasil yang diharapkan:** Keterangan checklist menggambarkan status kemampuan backend saat ini dan mengarahkan staf ke cara memperoleh surat yang benar.

**Bukti kode:**
- Pesan lama berada di [HandoverPanel.tsx](../../frontend/src/components/HandoverPanel.tsx#L754).
- Endpoint PDF tersedia di [loan-requests.controller.ts](../../backend/src/loan-requests/loan-requests.controller.ts#L454).

## Ringkasan Skenario Uji

- Login mahasiswa, TU, BAUM Staff, dan Kabag Umum berhasil.
- Pengajuan pada batas H-7 diterima; pengiriman tanpa dokumen wajib ditolak di formulir.
- Permintaan 100 unit ketika stok tersedia 99 diblokir validasi browser.
- Siklus pengajuan QA selesai: `DIAJUKAN` -> `DIVERIFIKASI_TU` -> `DIPROSES_BAUM` -> `DISETUJUI` -> `DIKELUARKAN` -> `SELESAI`.
- Pengajuan uji: `1f3cd383-5c6a-45da-bb9d-59e511a6c8d7`, dengan keterangan `Uji QA lokal BAUM`.
- Pengembalian selesai; ketersediaan Kursi Kuliah kembali ke nilai awal 99 unit. Dokumen dummy tetap tersimpan sebagai bagian dari riwayat pengajuan QA.
- Layar antrean TU berhasil dimuat setelah login baru. Respons 401 muncul pada sesi yang berjalan lama.

## Pemeriksaan Otomatis

| Perintah | Hasil |
|---|---|
| Dari `backend`: `npm test -- --runInBand` | Lulus: 17 suite, 187 tes |
| Dari `frontend`: `npm test` | Lulus: 75 tes |

Pemeriksaan build dan lint tidak dijalankan karena task ini merupakan pengujian QA tanpa perubahan kode.
