# Manual Pengguna Sistem BAUM UKRI

Sistem Informasi Peminjaman Sarana dan Prasarana Universitas Kebangsaan Republik Indonesia (UKRI)

| Item | Keterangan |
|---|---|
| Versi | 0.1 (draf siap UAT; diperbarui sesuai keputusan PM 28 Des 2026) |
| Tanggal | 28 Desember 2026 |
| Penyusun | Anggraeni Ghea Saputri (System Analyst) |
| Sumber | SRS v2.0 (Bab 2.3, 4, 5, dan Lampiran B dan E); business_rules.md; kode backend commit 8b92aee |
| Status | Draf v0.1 untuk sesi UAT. Tangkapan layar UI produksi dan bagian bertanda **[Konfirmasi UI/BAUM]** dilengkapi menuju v1.0 pasca-UAT. |

## Pendahuluan

Manual ini menjelaskan cara memakai sistem peminjaman sarana dan prasarana UKRI untuk tiga kelompok pengguna:

- **Peminjam** (role MAHASISWA): mahasiswa (termasuk perwakilan Ormawa) yang mengajukan peminjaman ruang, laboratorium, dan barang BAUM.
- **TU Fakultas** (role TU): staf Tata Usaha yang memverifikasi pengajuan dari fakultasnya.
- **Pihak BAUM**: Staf BAUM (BAUM_STAFF), Kepala Bagian Umum (KABAG_UMUM), dan Kepala Biro Umum dan Kepegawaian (KABIRO).

Sistem menggantikan proses peminjaman manual. Surat persetujuan dibuat otomatis dalam format PDF setelah disetujui, sehingga tidak perlu dicetak dan ditandatangani manual.

## Masuk dan Keamanan Akun

- Masuk dengan email dan kata sandi. Mahasiswa dapat mendaftar sendiri melalui halaman pendaftaran, dan akun tersebut otomatis berperan MAHASISWA. Akun TU, Staf BAUM, Kabag Umum, dan Kabiro Umum dibuat oleh BAUM.
- Sesi berakhir setelah 10 menit tanpa aktivitas. Simpan pekerjaan sebelum meninggalkan layar. **[Konfirmasi UI: penyesuaian frontend untuk header `x-background-poll: true` pada polling latar belakang.]**
- Gunakan tombol Keluar di komputer bersama.
- Jika percobaan masuk terlalu sering dalam waktu singkat, sistem menolak dengan kode 429 dan menyebutkan waktu tunggu. Tunggu sesuai waktu tersebut.
- Akun yang dinonaktifkan tidak dapat masuk.

## Status Pengajuan

Setiap pengajuan berada pada satu status. Urutan normal adalah DRAFT, DIAJUKAN, DIVERIFIKASI_TU, DIPROSES_BAUM, DISETUJUI, DIKELUARKAN, dan SELESAI. Penolakan berakhir di DITOLAK.

| Status | Arti | Langkah berikutnya |
|---|---|---|
| DRAFT | Pengajuan sudah dibuat, belum dikirim. | Lengkapi berkas, lalu kirim. |
| DIAJUKAN | Pengajuan sudah dikirim dan menunggu TU. | TU memverifikasi atau menolak. |
| DIVERIFIKASI_TU | TU fakultas menyatakan berkas lengkap dan sah. | BAUM memproses. |
| DIPROSES_BAUM | Staf BAUM sudah memeriksa dan meneruskan ke Kabag Umum. | Kabag Umum memutuskan. |
| DISETUJUI | Kabag Umum menyetujui. Surat PDF tersedia. | Peminjam mengambil barang dengan surat PDF. |
| DIKELUARKAN | Barang sudah diserahkan dan dicatat BAUM. | Peminjam mengembalikan barang. |
| SELESAI | Barang sudah dikembalikan dan dicatat BAUM. | Tidak ada. |
| DITOLAK | Pengajuan ditolak. Alasan penolakan ditampilkan. | Buat pengajuan baru jika masih diperlukan. |

*Catatan rilis v1.0 (Keputusan PM 28 Des 2026):* Status `PERLU_LENGKAPI` dan `PERLU_RESCHEDULE` yang muncul pada SRS Lampiran E tidak digunakan pada rilis v1.0. Apabila berkas perlu diperbaiki sebelum diverifikasi TU, peminjam dapat mengubah pengajuan selama masih berstatus `DIAJUKAN`; apabila sudah ditolak, peminjam membuat pengajuan baru.

---

## Bagian A — Peminjam (Role MAHASISWA)

### A.1 Syarat sebelum mengajukan

- **Surat izin kegiatan dari Bidang 3 (Kemahasiswaan)** sudah terbit. Sistem hanya menerima surat yang sudah diterbitkan. Sistem tidak menerbitkan izin.
- **Biodata**: nama lengkap, NIM, fakultas, nomor WhatsApp, unit kerja (termasuk nama Ormawa bila mengajukan atas nama organisasi), dan penanggung jawab kegiatan.
- **KTM** (kartu tanda mahasiswa).
- **Waktu pengajuan**: kirim paling lambat 7 hari sebelum hari pelaksanaan (H-7, mengacu zona waktu WIB). Sistem menolak pengajuan yang kurang dari 7 hari.

*Catatan jenis berkas wajib:* Sistem mewajibkan tiga jenis berkas: surat izin Bidang 3 (`SURAT_BIDANG_3`), berkas biodata peminjam/organisasi (disimpan pada sistem dengan kode `BIODATA_ORMAWA` untuk seluruh peminjam), dan KTM (`KTM`).

### A.2 Membuat pengajuan

1. Masuk, lalu buka menu pengajuan baru. Pengajuan dimulai dengan status DRAFT.
2. Isi tanggal mulai, durasi dalam hari, dan keperluan kegiatan.
3. Pilih tepat satu ruang atau satu laboratorium, **serta** pilih minimal satu barang beserta jumlahnya. Satu barang tidak boleh dipilih dua kali dalam satu pengajuan.
4. Sebelum mengirim, lihat jumlah tersedia untuk setiap barang pada tanggal tersebut. Jumlah yang diminta tidak boleh melebihi jumlah tersedia.
5. Unggah tiga berkas wajib (surat izin Bidang 3, biodata, dan KTM). Sistem memeriksa jenis (PDF, JPEG, PNG) dan ukuran berkas.
6. Kirim pengajuan. Jika berkas belum lengkap, sistem menampilkan kelengkapan yang kurang dan pengajuan tidak terkirim. Jika berhasil, status menjadi DIAJUKAN.

### A.3 Mengubah pengajuan

Selama status masih DIAJUKAN, Anda dapat mengubah daftar barang, keperluan, unit kerja, penanggung jawab, kontak, dan mengunggah ulang berkas. Setiap perubahan tercatat di riwayat pengajuan.

Setelah TU memverifikasi, pengajuan tidak dapat diubah. Buat pengajuan baru jika masih diperlukan.

### A.4 Memantau status

Daftar pengajuan Anda menampilkan status terkini. Setiap perubahan status juga memunculkan notifikasi di dalam aplikasi. Pengajuan yang ditolak menampilkan alasan penolakan.

### A.5 Mengambil barang dengan surat PDF

1. Setelah status DISETUJUI, unduh surat persetujuan PDF dari halaman pengajuan. Surat dapat diunduh oleh pemilik pengajuan, TU fakultas asal pengajuan, dan pihak BAUM. TU fakultas lain tidak dapat mengunduh.
2. Datang ke BAUM dan tunjukkan surat PDF beserta identitas Anda.
3. Staf BAUM memeriksa surat dan identitas, lalu menyerahkan barang. Status berubah menjadi DIKELUARKAN.

**[Konfirmasi BAUM]** Template surat PDF mengikuti kesepakatan final BAUM (sign-off tersimpan pada dokumen manajemen proyek).

### A.6 Mengembalikan barang

Kembalikan barang ke BAUM setelah masa peminjaman. Staf BAUM memeriksa kondisi barang dan mencatat pengembalian. Status berubah menjadi SELESAI. Jika barang rusak atau hilang, BAUM menindaklanjuti di luar sistem. **[Konfirmasi BAUM: pencatatan kondisi barang di sistem pada iterasi lanjutan.]**

---

## Bagian B — TU Fakultas (Role TU)

### B.1 Hak akses

TU hanya melihat dan memproses pengajuan dari fakultasnya sendiri. Pengajuan dari fakultas lain tidak tampil dan tidak dapat dibuka. TU juga tidak dapat membuat pengajuan, mengunggah dokumen, atau mengirim pengajuan.

### B.2 Memverifikasi pengajuan

1. Masuk, lalu buka daftar pengajuan fakultas.
2. Pilih pengajuan berstatus DIAJUKAN.
3. Periksa identitas peminjam dan ketiga berkas wajib. Sistem juga memeriksa bahwa peminjam aktif dan datanya lengkap.
4. Jika berkas sah dan lengkap, pilih **Setujui**. Status menjadi DIVERIFIKASI_TU dan pengajuan diteruskan ke BAUM.
5. Jika tidak dapat disetujui, pilih **Tolak** dan **isi alasan penolakan**. Penolakan tanpa alasan tidak diterima sistem. Status menjadi DITOLAK dan alasan tampil bagi peminjam.

Setiap keputusan TU tercatat beserta nama, peran, dan waktunya.

---

## Bagian C — Pihak BAUM

### C.1 Staf BAUM (Role BAUM_STAFF)

1. **Memproses pengajuan.** Buka pengajuan berstatus DIVERIFIKASI_TU, periksa ketersediaan, lalu tandai diproses. Status menjadi DIPROSES_BAUM.
2. **Menolak.** Staf BAUM dapat menolak pengajuan berstatus DIVERIFIKASI_TU atau DIPROSES_BAUM. Alasan wajib diisi. Status menjadi DITOLAK.
3. **Mencatat serah terima.** Saat peminjam menunjukkan surat PDF dan barang diserahkan, catat serah terima di sistem. Status menjadi DIKELUARKAN. Stok fisik berkurang dan riwayat stok keluar tercatat. Stok hanya berubah pada tahap ini, bukan saat persetujuan.
4. **Mencatat pengembalian.** Catat barang yang kembali. Status menjadi SELESAI. Stok fisik bertambah dan riwayat stok kembali tercatat.
5. **Mengelola data master.** Tambah, ubah, atau nonaktifkan data fakultas, program studi, ruang, laboratorium, dan barang. Kode barang yang sudah dipakai tidak dapat dipakai lagi.
6. **Mengelola akun TU.** Tambah akun TU, tetapkan fakultasnya, dan aktifkan atau nonaktifkan akun. Kabag Umum juga dapat melakukan hal ini.

### C.2 Kepala Bagian Umum (Role KABAG_UMUM)

- Kabag Umum adalah pengambil keputusan akhir. Hanya akun dengan jabatan ini yang dapat menyetujui atau menolak pengajuan berstatus DIPROSES_BAUM.
- **Setujui**: status menjadi DISETUJUI. Sistem langsung membuat surat PDF dan memberi notifikasi kepada Kabiro Umum serta peminjam.
- **Tolak**: wajib mengisi alasan. Status menjadi DITOLAK, dan Kabiro Umum menerima notifikasi.
- Pengajuan tidak dapat disetujui jika stok atau jadwal ruang atau laboratorium sudah tidak tersedia. Sistem memeriksa ulang saat keputusan dibuat.

**[Konfirmasi UI]** Tombol Setujui hanya tampil untuk akun Kabag Umum (penyelarasan frontend ditangani pada Delegasi P0 Frontend).

### C.3 Kepala Biro Umum dan Kepegawaian (Role KABIRO)

- Kabiro Umum menerima notifikasi setiap kali Kabag Umum memutuskan pengajuan, baik disetujui maupun ditolak.
- Kabiro Umum dapat menandai notifikasi sebagai diketahui (`acknowledge`). Tindakan ini tercatat pada riwayat status/audit log sebagai bentuk pengawasan. Kabiro Umum tidak dapat mengubah keputusan.
- Kabiro Umum dapat membuka audit log untuk meninjau setiap perubahan beserta pelaku dan waktunya.

### C.4 Dashboard dan audit log

- **Dashboard** menampilkan ruang, laboratorium, dan barang yang sedang dipakai, serta stok terbaru. Dashboard diperbarui setelah keputusan dan serah terima.
- **Audit log** menampilkan riwayat setiap perubahan status: status lama, status baru, pelaku, peran, alasan (jika ada), dan waktu. Data dapat difilter berdasarkan tanggal, status, dan pelaku. Audit log tidak menampilkan riwayat stok; riwayat stok ada di menu pergerakan barang.

---

## Stok Tersedia

Sesuai keputusan resmi `K-01` (disahkan PM 28 Desember 2026), sistem menampilkan dua jenis angka stok dengan makna berbeda:

- **Stok fisik saat ini**: jumlah barang yang belum sedang dipinjam (`totalStok − jumlahDipinjam`). Angka ini berubah saat barang diserahkan (`DIKELUARKAN`) atau dikembalikan (`SELESAI`).
- **Stok tersedia pada tanggal tertentu**: jumlah barang yang bisa diajukan untuk tanggal yang dipilih (`max(0, totalStok − jumlahDipinjam − reservasiPadaTanggal)`). Angka ini turut mengurangi barang yang sedang direservasi oleh pengajuan aktif pada tanggal tersebut (status `DIAJUKAN`, `DIVERIFIKASI_TU`, `DIPROSES_BAUM`, atau `DISETUJUI`).

---

## Pertanyaan yang Sering Muncul

| Masalah | Penyebab dan tindakan |
|---|---|
| Tidak bisa masuk | Periksa email dan kata sandi. Jika akun tidak aktif, hubungi BAUM. |
| Pesan 429 "terlalu banyak permintaan" | Terlalu banyak percobaan masuk dalam waktu singkat. Tunggu sesuai waktu yang ditampilkan. |
| Keluar sendiri dari aplikasi | Sesi berakhir setelah 10 menit tanpa aktivitas. Masuk kembali. |
| Pengajuan ditolak karena H-7 | Tanggal mulai kurang dari 7 hari dari hari pengajuan (WIB). Pilih tanggal yang lebih jauh. |
| Jumlah melebihi stok | Jumlah yang diminta melebihi stok tersedia pada tanggal tersebut. Kurangi jumlah atau pilih tanggal lain. |
| Berkas ditolak | Jenis atau ukuran berkas tidak sesuai, atau isi berkas tidak sesuai jenisnya. Unggah ulang dengan berkas yang sesuai. |
| Pengajuan tidak dapat diubah | Pengajuan sudah diverifikasi TU. Buat pengajuan baru. |
| Surat PDF belum tersedia | Surat hanya tersedia setelah status DISETUJUI. Jika sudah DISETUJUI tetapi surat belum tersedia, coba unduh ulang atau laporkan ke BAUM. |

## Catatan Versi

Versi 0.1 disusun untuk sesi UAT dan telah diselaraskan dengan keputusan PM (28 Desember 2026). Setelah UAT dan integrasi UI selesai, manual diperbarui menjadi versi 1.0 dengan dilengkapi tangkapan layar dari versi produksi.
