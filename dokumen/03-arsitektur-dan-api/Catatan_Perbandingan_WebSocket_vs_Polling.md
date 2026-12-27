# Catatan Perbandingan Teknis — WebSocket vs REST Polling (Sistem BAUM UKRI)

## Metadata dan Konteks

- **Tanggal:** 2026-12-19
- **Branch aktif:** `fitur_ketersediaan_dan_pengajuan_barang`
- **Referensi:**
  - [architecture.md](../../.agents/architecture.md)
  - [business_rules.md](../../.agents/business_rules.md)
  - [security.md](../../.agents/security.md)
  - [backend_rules.md](../../.agents/rules/backend_rules.md)
  - [API_Backend_Untuk_Frontend.md](./API_Backend_Untuk_Frontend.md)

### Konteks arsitektur saat ini
- **Stack backend:** REST API NestJS + TypeORM + MySQL + JWT (`accessToken` berlaku 10 menit, `refreshToken` 7 hari) + Swagger + Docker.
- **Batasan arsitektur:** sesuai [architecture.md](../../.agents/architecture.md), proyek menghindari penambahan Redis, message broker, microservices, atau dependency besar tanpa kebutuhan terverifikasi dan persetujuan PM.
- **Fondasi notifikasi yang tersedia:** tabel `notifications` sudah terindeks dengan `IDX_notifications_recipient_created (recipientId, createdAt)` dan `IDX_notifications_request (loanRequestId)`, serta endpoint `GET /api/v1/notifications`.
- **Fitur yang membutuhkan pembaruan data di UI:**
  1. Notifikasi dalam aplikasi (saat keputusan/status berubah).
  2. Status pengajuan pada halaman mahasiswa, `TU`, `BAUM_STAFF`, `KABAG_UMUM`, dan `KABIRO`.
  3. Tampilan ketersediaan ruang, laboratorium, dan stok barang.

---

## 1. Tabel Perbandingan Ringkas

| Aspek | REST Polling (Periodik / Adaptif) | WebSocket (mis. Socket.IO / `ws`) |
|---|---|---|
| **Beban koneksi server** | Koneksi HTTP singkat (*stateless*), ditutup setelah respons selesai. | Koneksi TCP persisten per tab/klien aktif sepanjang sesi. |
| **Beban memori & CPU** | Sangat rendah saat tidak ada request; meningkat linear dengan jumlah request per detik. | Memori tetap terpakai per koneksi aktif (socket state, heartbeat/ping-pong, room mapping). |
| **Beban query database** | Menjalankan query ringan secara periodik walau belum ada perubahan data. | Event-driven: query/emit hanya saat ada mutasi data, namun perlu fallback sinkronisasi saat *reconnect*. |
| **Skalabilitas multi-instance** | Mudah: *stateless*, cukup load balancer standar. | Memerlukan *sticky session* dan/atau *pub/sub adapter* eksternal (mis. Redis) agar event lintas instance terkirim. |
| **Kerumitan implementasi** | **Rendah** — memakai endpoint REST, DTO, guard, dan Swagger yang sudah ada tanpa dependency baru. | **Tinggi** — perlu gateway NestJS, dependency baru (`@nestjs/websockets`, `socket.io`), manajemen room, reconnect/backoff, dan penangan event duplikat/hilang. |
| **Keamanan & otorisasi** | Menggunakan ulang `JwtAuthGuard`, `RolesGuard`, validasi `BR-03`/`BR-04`, dan refresh token standar. | Memerlukan autentikasi handshake khusus, invalidasi/refresh saat JWT kedaluwarsa (10 menit) pada koneksi hidup, serta otorisasi ulang per event/channel. |
| **Operasional (Docker / Proxy)** | Berjalan mulus di konfigurasi HTTP standar tanpa perubahan khusus. | Memerlukan konfigurasi `Upgrade`/`Connection` header, timeout idle lebih panjang, dan monitoring koneksi putus. |
| **Pengujian otomatis** | Mudah diuji dengan Jest + `supertest` sesuai pola repo saat ini. | Membutuhkan test client WebSocket asinkron, simulasi disconnect/reconnect, dan verifikasi kebocoran event lintas role/fakultas. |
| **Latensi pembaruan** | Menengah (tergantung interval, mis. 15–60 detik; atau instan setelah aksi mutasi/fokus tab). | Sangat rendah (sub-detik / push instan). |
| **Kesesuaian kebutuhan BAUM UKRI** | **Sangat sesuai** untuk alur administratif kampus saat ini. | Berlebihan untuk kebutuhan MVP/saat ini (kecuali muncul kebutuhan push sub-detik terverifikasi). |

---

## 2. Analisis Mendalam

### A. Beban server & skalabilitas
- **REST Polling:** dengan indeks `(recipientId, createdAt)` pada `notifications`, satu query cek notifikasi milik satu pengguna sangat ringan. Apabila frontend memakai *Page Visibility API* (`document.hidden`) agar polling berhenti ketika tab tidak aktif, beban efektif turun drastis. Sebagai ilustrasi estimasi beban:
  - 100 pengguna aktif bersamaan × 1 request per 30 detik ≈ **3,3 request/detik**.
  - 100 pengguna aktif bersamaan × 1 request per 60 detik ≈ **1,7 request/detik**.
  - Angka tersebut masih jauh di bawah kapasitas NestJS + MySQL tunggal untuk skala layanan kampus. *(Catatan: target performa resmi masih harus diuji melalui load test sesuai [project_context.md](../../.agents/project_context.md).)*
- **WebSocket:** lebih hemat untuk *round-trip* saat frekuensi perubahan data sangat tinggi (ratusan event per menit per pengguna). Namun untuk sistem peminjaman dengan frekuensi transisi rendah, biaya mempertahankan ratusan koneksi idle, heartbeat, serta prasyarat Redis/sticky session bila backend dijalankan lebih dari 1 container justru lebih tinggi daripada manfaatnya.

### B. Kerumitan teknis & keamanan
- **REST Polling:** tidak menambah dependency baru di `backend/package.json` dan tetap konsisten dengan seluruh aturan keamanan backend:
  - Setiap request melewati `JwtAuthGuard`, `RolesGuard`, dan pemeriksaan kepemilikan/cakupan fakultas (`BR-03`).
  - Kontrak terdokumentasi otomatis di Swagger.
  - Refresh token ketika `accessToken` 10 menit kedaluwarsa berjalan lewat mekanisme interceptor HTTP biasa.
- **WebSocket:** menambah permukaan risiko keamanan dan kompleksitas pemeliharaan:
  - JWT tidak boleh diletakkan di query string URL (berisiko bocor ke access log proxy); harus dikirim melalui payload handshake/header aman.
  - Saat `accessToken` kedaluwarsa setelah 10 menit, koneksi yang sudah terbuka harus direvalidasi atau diputus agar pengguna yang dicabut aksesnya tidak tetap menerima event.
  - Kesalahan pemetaan room/channel (mis. broadcast notifikasi fakultas A ke TU fakultas B atau data mahasiswa lain) dapat melanggar `BR-03` dan privasi data.

### C. Kebutuhan real-time domain Sistem BAUM UKRI
- Alur inti peminjaman (`DRAFT → DIAJUKAN → DIVERIFIKASI_TU → DIPROSES_BAUM → DISETUJUI → DIKELUARKAN → SELESAI`) adalah proses verifikasi administratif dengan skala waktu **menit hingga hari**, bukan aplikasi chat, kolaborasi dokumen, atau transaksi berlatensi milidetik.
- **Penting — konsistensi stok & jadwal tidak bergantung pada real-time UI:**
  - Pencegahan bentrok jadwal ruang/laboratorium dan over-allocation stok tetap ditegakkan di backend melalui **transaksi MySQL + `pessimistic_write` lock** saat `create`, `update`, `baum-decision` (`SETUJU`), `handover`, dan `return` (lihat [Catatan_Teknis_K01_K02_Stok_dan_Status.md](./Catatan_Teknis_K01_K02_Stok_dan_Status.md)).
  - Karena itu, jeda tampilan 30–60 detik di browser tidak pernah merusak integritas data atau menyebabkan *double-booking*.

---

## 3. Rekomendasi Teknis

### Pilihan yang direkomendasikan saat ini: **REST Polling Adaptif**
1. **Polling adaptif hanya saat tab aktif** dengan interval **30–60 detik** untuk daftar/jumlah notifikasi, dan dihentikan otomatis saat tab tidak terlihat (`document.visibilityState === 'hidden'`).
2. **Immediate refetch** ketika:
   - Pengguna kembali fokus ke tab browser (`visibilitychange` / `focus`).
   - Pengguna selesai melakukan aksi mutasi (mengirim pengajuan, verifikasi TU, keputusan Kabag, serah-terima, pengembalian).
3. **Optimasi backend bila trafik meningkat (tanpa menambah infrastruktur baru):**
   - Sediakan endpoint ringan khusus hitungan belum dibaca (mis. `GET /api/v1/notifications/unread-count`) sehingga polling tidak perlu memuat daftar lengkap sebelum pengguna membuka panel notifikasi.
   - Terapkan pagination / batas jumlah item pada daftar notifikasi dan gunakan indeks `(recipientId, createdAt)` yang sudah ada.
   - Tambahkan HTTP caching ringan (`ETag` / `304 Not Modified`) atau parameter `since` bila diperlukan.

### Alternatif menengah & kriteria evaluasi ulang
- **Alternatif menengah — Server-Sent Events (SSE):** lebih sederhana dibanding WebSocket karena satu arah (server → klien) di atas HTTP standar, cocok jika suatu saat diperlukan push notifikasi satu arah tanpa interaksi dua arah. Tetap membutuhkan manajemen koneksi persisten, autentikasi JWT, dan penanganan multi-instance.
- **Kapan mengevaluasi ulang pindah ke SSE / WebSocket:**
  1. Stakeholder secara eksplisit menetapkan kebutuhan SLA latensi notifikasi sub-detik (mis. `< 2 detik`).
  2. Hasil load test menunjukkan polling adaptif (bahkan setelah `unread-count` & optimasi query) menimbulkan beban DB yang signifikan pada jam sibuk.
  3. Muncul fitur baru yang benar-benar dua arah dan real-time (mis. live chat peminjam–BAUM atau papan antrean loket serah-terima langsung).
  4. Tim siap menyetujui penambahan dependency serta kebutuhan operasional (konfigurasi proxy/timeout dan Redis adapter bila *scale-out* > 1 instance).

---

## 4. Open Issues Terkait
- Target performa/SLA latensi pembaruan notifikasi dan estimasi jumlah pengguna aktif bersamaan saat jam puncak belum ditetapkan final oleh stakeholder ([project_context.md](../../.agents/project_context.md)).
- Kanal notifikasi tambahan di luar aplikasi (email/WhatsApp) masih berstatus belum final ([business_rules.md](../../.agents/business_rules.md)).
