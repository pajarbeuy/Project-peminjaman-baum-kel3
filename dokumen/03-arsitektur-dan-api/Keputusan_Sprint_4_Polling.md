# Keputusan Teknis Sprint 4 — Hasil Uji Prototipe & Penetapan REST Polling Adaptif (Backend)

## Metadata dan Referensi

- **Tanggal:** 2026-12-19
- **Branch aktif:** `fitur_ketersediaan_dan_pengajuan_barang`
- **Cakupan:** Backend NestJS + TypeORM + MySQL (`backend/src/`)
- **Dokumen rujukan:**
  - [Catatan_Perbandingan_WebSocket_vs_Polling.md](./Catatan_Perbandingan_WebSocket_vs_Polling.md)
  - [API_Backend_Untuk_Frontend.md](./API_Backend_Untuk_Frontend.md)
  - [architecture.md](../../.agents/architecture.md)

---

## 1. Tujuan Uji Prototipe

Memvalidasi secara terukur bahwa pendekatan **REST Polling adaptif** di backend (`GET /api/v1/dashboard` dengan `ETag` / `304 Not Modified` serta `GET /api/v1/notifications/unread-count`) berjalan cepat, hemat bandwidth, dan aman di atas database MySQL lokal tanpa menambah WebSocket, Redis, atau dependency baru.

---

## 2. Hasil Uji Prototipe Backend (Terukur)

Pengujian dijalankan terhadap aplikasi NestJS terkompilasi (`AppModule` + `ValidationPipe` global + `JwtAuthGuard`) yang terhubung ke database MySQL lokal `peminjaman_ukri` menggunakan akun `BAUM_STAFF` (`baum.staf@ukri.ac.id`) pada `2026-12-19`:

| Skenario Uji | Endpoint & Header | HTTP Status | Ukuran Body | Waktu Respons | Header & Catatan |
|---|---|---|---|---|---|
| **1. Ambil data dashboard awal** | `GET /api/v1/dashboard` *(Bearer token)* | `200 OK` | `884 bytes` | `18 ms` | `Cache-Control: private, no-cache`, `ETag: "988e185ac2ab697edc4979ce1bd6a730"`, `totalJenisBarang: 3` |
| **2. Polling ulang saat data belum berubah** | `GET /api/v1/dashboard` + `If-None-Match: "988e185ac2ab697edc4979ce1bd6a730"` | `304 Not Modified` | `0 bytes` *(hemat 100% body)* | `8 ms` | `ETag` sama, tidak mengirim ulang payload JSON |
| **3. Polling ringan badge notifikasi** | `GET /api/v1/notifications/unread-count` *(Bearer token)* | `200 OK` | `56 bytes` | `7 ms` | `Cache-Control: private, no-cache`, body `{"unreadCount":0,"checkedAt":"..."}` |

Selain uji in-process ke DB lokal di atas, seluruh suite pengujian otomatis backend (`npm run test`, 11 suite / 156 test), `npm run build`, dan `npm run lint` (`0 warnings, 0 errors`) juga telah lulus.

---

## 3. Keputusan Resmi untuk Sprint 4 (Backend)

1. **Tetapkan REST Polling Adaptif sebagai mekanisme pembaruan data Sprint 4** — **tidak** mengimplementasikan WebSocket/Socket.IO maupun Redis pada Sprint 4, sesuai [architecture.md](../../.agents/architecture.md) dan hasil uji prototipe (`0 bytes` pada `304 Not Modified`, `56 bytes` / `7 ms` pada `unread-count`).
2. **Kontrak backend Sprint 4 dikunci pada endpoint berikut:**
   - `GET /api/v1/dashboard` (dengan `ETag`, `If-None-Match` → `304`, `Cache-Control: private, no-cache`, `generatedAt`, serta CORS `exposedHeaders: ['ETag']`).
   - `GET /api/v1/notifications/unread-count` (untuk seluruh role terautentikasi, `isRead = false`, menggunakan indeks `IDX_notifications_recipient_read_created`).
   - `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`, `PATCH /api/v1/notifications/read-all`, dan `PATCH /api/v1/notifications/:id/acknowledge` (khusus `KABIRO`).
3. **Integrasi yang disarankan untuk Frontend pada Sprint 4:**
   - Jalankan polling `GET /api/v1/dashboard` (mengirim `If-None-Match`) dan `GET /api/v1/notifications/unread-count` setiap **30–60 detik** hanya ketika tab aktif (`!document.hidden`).
   - Hentikan timer saat tab tersembunyi dan lakukan *immediate refetch* saat tab kembali fokus atau sesudah aksi mutasi.
   - Ambil daftar lengkap `GET /api/v1/notifications` hanya ketika pengguna membuka panel/daftar notifikasi atau ketika `unreadCount` meningkat.

---

## 4. Kriteria Evaluasi Ulang (Pasca-Sprint 4)

Keputusan ini hanya perlu ditinjau ulang ke SSE/WebSocket apabila setelah Sprint 4:
1. Stakeholder menetapkan SLA pembaruan UI sub-detik (`< 2 detik`), atau
2. Hasil *load testing* jam sibuk menunjukkan polling adaptif melampaui kapasitas DB yang disepakati.

*(Implementasi hook polling dan komponen UI di sisi frontend menjadi tanggung jawab tim Frontend pada Sprint 4.)*
