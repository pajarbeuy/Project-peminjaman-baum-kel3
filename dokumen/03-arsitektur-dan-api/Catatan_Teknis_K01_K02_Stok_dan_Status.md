# Catatan Teknis — Penerapan Keputusan K-01 (Perubahan Stok) dan K-02 (Urutan Status Peminjaman)

## Metadata dan Sumber

- **Tanggal:** 2026-12-19
- **Branch aktif:** `fitur_ketersediaan_dan_pengajuan_barang`
- **Cakupan:** Backend NestJS + TypeORM + MySQL (`backend/src/`)
- **Sumber kanonik:**
  - [business_rules.md](../../.agents/business_rules.md) (`BR-03`, `BR-04`, `BR-05`, `BR-06`, `BR-09`, `BR-11`, `FR-31`)
  - [database_rules.md](../../.agents/database_rules.md)
  - [backend_rules.md](../../.agents/rules/backend_rules.md)
  - [API_Backend_Untuk_Frontend.md](./API_Backend_Untuk_Frontend.md)

> **Catatan keterlacakan sumber:** Kode literal `K-01` dan `K-02` tidak ditemukan pada berkas `.md`, `backend/src/`, maupun berkas `.docx` yang dapat dibaca di `dokumen/` (`Project_Plan.docx` gagal dibuka karena *Central Directory corrupt*). Pemetaan dalam catatan teknis ini mengikuti instruksi tugas (*"kapan stok berubah, urutan status"*) serta aturan kanonik `BR-06`/`FR-31` dan alur status pada `business_rules.md`. Jika rumusan resmi K-01/K-02 dari dokumen PM memiliki ketentuan tambahan, dokumen ini wajib disinkronkan.

---

## 1. Keputusan K-01 — Kapan Stok Berubah & Model Ketersediaan

### Prinsip domain
Sesuai `BR-05`, `BR-06`, dan `FR-31`, sistem memisahkan secara tegas antara:
1. **Validasi ketersediaan** (saat pengajuan dibuat dan saat keputusan akhir persetujuan), dan
2. **Pergerakan stok fisik operasional** (hanya saat serah-terima aktual dan pengembalian aktual oleh `BAUM_STAFF`).

Persetujuan (`DISETUJUI`) **bukan** bukti barang fisik sudah keluar, sehingga tidak mengubah `items.jumlahDipinjam` maupun membuat baris `stock_movements`.

### Matriks efek stok per tahap

| Tahap / Endpoint | Status | Efek ke `items.jumlahDipinjam` | Efek ke `stock_movements` | Validasi Stok / Jadwal |
|---|---|---|---|---|
| `POST /api/v1/loan-requests` | `→ DRAFT` | **Tidak berubah** | Tidak ada | Cek bentrok jadwal ruang/lab aktif + cek `jumlah <= totalStok - jumlahDipinjam` dengan `pessimistic_write` lock pada `items`. |
| `POST /api/v1/loan-requests/:id/submit` | `DRAFT → DIAJUKAN` | **Tidak berubah** | Tidak ada | Cek profil mahasiswa aktif, `fakultasId` terdaftar, dan 3 dokumen wajib lengkap. |
| `POST /api/v1/loan-requests/:id/tu-decision` (`SETUJU`) atau `verify-tu` | `DIAJUKAN → DIVERIFIKASI_TU` | **Tidak berubah** | Tidak ada | Cek cakupan fakultas `TU` (`BR-03`), identitas mahasiswa, dan 3 dokumen wajib. |
| `POST /api/v1/loan-requests/:id/process-baum` | `DIVERIFIKASI_TU → DIPROSES_BAUM` | **Tidak berubah** | Tidak ada | Transisi operasional oleh `BAUM_STAFF`. *(Lihat catatan keterbatasan di bagian 4.)* |
| `POST /api/v1/loan-requests/:id/baum-decision` (`SETUJU`) | `DIPROSES_BAUM → DISETUJUI` | **Tidak berubah** | Tidak ada | Cek ulang keaktifan & bentrok jadwal ruang/lab (`other.id != request.id`) + kecukupan stok dengan `pessimistic_write` lock pada `items` (`409` bila konflik/tidak cukup). |
| `POST /api/v1/loan-requests/:id/handover` | `DISETUJUI → DIKELUARKAN` | **Bertambah** (`+= detail.jumlah`) | Insert `KELUAR` | Transaksi + `pessimistic_write` lock pada `loan_requests` & `items`; tolak duplikasi pergerakan `KELUAR`; tolak bila `totalStok - jumlahDipinjam < detail.jumlah`. |
| `POST /api/v1/loan-requests/:id/return` | `DIKELUARKAN → SELESAI` | **Berkurang** (`-= detail.jumlah`) | Insert `KEMBALI` | Transaksi + `pessimistic_write` lock pada `loan_requests` & `items`; tolak duplikasi pergerakan `KEMBALI`; tolak bila `jumlahDipinjam < detail.jumlah`. |
| Penolakan (`tu-decision`/`baum-decision`/`reject`) | `→ DITOLAK` | **Tidak berubah** | Tidak ada | Alasan penolakan wajib diisi (`400` bila kosong). |

### Model data dan invariant stok
- **`items`:** menyimpan `totalStok`, `jumlahDipinjam`, dan `isActive`. Nilai `stokTersedia` dihitung di service (`totalStok - jumlahDipinjam` pada `ItemsService.findAll()`).
  - Saat `PATCH /items/:id`, backend menolak perubahan jika `totalStok < jumlahDipinjam` (`409 ConflictException`).
- **`loan_request_items`:** rincian item dan `jumlah` yang diajukan (duplikat `itemId` dalam satu pengajuan ditolak `400`).
- **`stock_movements`:** histori audit pergerakan stok fisik dengan kolom `itemId`, `loanRequestId`, `jenis` (`KELUAR` | `KEMBALI`), `jumlah`, `actorId`, `kondisi`, dan `createdAt`.
- **Proteksi konkurensi & idempotensi:**
  - Operasi `create`, `baum-decision` (`SETUJU`), `handover`, dan `return` dijalankan dalam transaksi TypeORM dengan `pessimistic_write` lock agar dua permintaan bersamaan tidak menghasilkan stok negatif atau over-allocation.
  - `moveStock()` memeriksa keberadaan baris `stock_movements` untuk kombinasi `(loanRequestId, itemId, jenis)` sehingga serah-terima atau pengembalian ganda ditolak `409 ConflictException`.

### Temuan teknis pada kalkulasi `findAvailability(date)`
Di [items.service.ts](../../backend/src/items/items.service.ts#L21-L24), query `GET /api/v1/items/availability?date=YYYY-MM-DD` menghitung:
- `jumlahTerpakai` = total `loan_request_items.jumlah` dari pengajuan aktif berstatus `'DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI','DIKELUARKAN'` yang tanggalnya mencakup `date`, lalu
- `stokTersedia = row.totalStok - Number(row.jumlahDipinjam) - Number(row.jumlahTerpakai)`.

> **Risiko double-counting:** barang pada pengajuan berstatus `DIKELUARKAN` sudah ditambahkan ke `items.jumlahDipinjam` saat `handover`, namun juga ikut dihitung dalam `jumlahTerpakai`. Perlu keputusan & perbaikan terpisah (mis. memisahkan `jumlahKeluar` dari `jumlahTerreservasi` atau mengecualikan `DIKELUARKAN` dari `jumlahTerpakai` sesuai desain final `BR-06`). Kode tidak diubah diam-diam pada catatan teknis ini.

---

## 2. Keputusan K-02 — Urutan Status (State Machine) & Otorisasi Transisi

### Daftar status resmi
Didefinisikan dalam enum `LoanRequestStatus` di [loan-request-status.enum.ts](../../backend/src/common/enums/loan-request-status.enum.ts):

`DRAFT` · `DIAJUKAN` · `DIVERIFIKASI_TU` · `DIPROSES_BAUM` · `DISETUJUI` · `DIKELUARKAN` · `SELESAI` · `DITOLAK`

Status `DIKELUARKAN` **dipertahankan** (tidak dihapus) karena menjadi pemisah wajib antara persetujuan administratif (`DISETUJUI`), serah-terima fisik (`handover`), dan pengembalian (`return`).

### Diagram transisi status

```mermaid
stateDiagram-v2
    [*] --> DRAFT: MAHASISWA (create)
    DRAFT --> DIAJUKAN: MAHASISWA (submit, 3 dokumen lengkap)
    DIAJUKAN --> DIVERIFIKASI_TU: TU fakultas asal (tu-decision SETUJU / verify-tu)
    DIAJUKAN --> DITOLAK: TU fakultas asal (tu-decision TOLAK / reject + alasan)
    DIVERIFIKASI_TU --> DIPROSES_BAUM: BAUM_STAFF (process-baum)
    DIVERIFIKASI_TU --> DITOLAK: BAUM_STAFF (reject + alasan)
    DIPROSES_BAUM --> DISETUJUI: KABAG_UMUM (baum-decision SETUJU)*
    DIPROSES_BAUM --> DITOLAK: KABAG_UMUM / BAUM_STAFF (reject + alasan)
    DISETUJUI --> DIKELUARKAN: BAUM_STAFF (handover, stok keluar)
    DIKELUARKAN --> SELESAI: BAUM_STAFF (return, stok kembali)
    DITOLAK --> [*]
    SELESAI --> [*]
```

*\*Catatan: Endpoint baru `POST /api/v1/loan-requests/:id/baum-decision` mengunci keputusan akhir hanya untuk `KABAG_UMUM` (`BR-04`). Endpoint legacy `POST /api/v1/loan-requests/:id/approve` masih menerima `BAUM_STAFF` dan `KABAG_UMUM` untuk backward compatibility (lihat bagian 4).*

### Matriks transisi eksplisit

| Status Asal | Status Tujuan | Role Berwenang | Endpoint | Validasi Kunci & Efek Samping |
|---|---|---|---|---|
| *(baru)* | `DRAFT` | `MAHASISWA` | `POST /loan-requests` | Minimal H-7, tepat 1 ruang/lab aktif, >= 1 barang tanpa duplikat, cek stok & jadwal. Catat riwayat (`null → DRAFT`). |
| `DRAFT` | `DIAJUKAN` | `MAHASISWA` (pemilik) | `POST /loan-requests/:id/submit` | Akun aktif, `namaLengkap`/`nim`/`fakultasId` valid & terdaftar, 3 dokumen wajib lengkap. Catat riwayat. |
| `DIAJUKAN` | `DIVERIFIKASI_TU` | `TU` (fakultas asal) | `POST /loan-requests/:id/tu-decision` (`SETUJU`) / `verify-tu` | Cek `BR-03`, identitas mahasiswa aktif, 3 dokumen wajib. Catat riwayat. Setelah ini peminjam tidak dapat mengubah pengajuan. |
| `DIAJUKAN` | `DITOLAK` | `TU` (fakultas asal) | `POST /loan-requests/:id/tu-decision` (`TOLAK`) / `reject` | Cek `BR-03`, `alasan` wajib. Catat `rejectionReason` & riwayat. |
| `DIVERIFIKASI_TU` | `DIPROSES_BAUM` | `BAUM_STAFF` | `POST /loan-requests/:id/process-baum` | Hanya status `DIVERIFIKASI_TU`. Catat riwayat. |
| `DIVERIFIKASI_TU` | `DITOLAK` | `BAUM_STAFF` | `POST /loan-requests/:id/reject` | `alasan` wajib. Catat `rejectionReason` & riwayat. |
| `DIPROSES_BAUM` | `DISETUJUI` | `KABAG_UMUM` *(legacy `approve`: +`BAUM_STAFF`)* | `POST /loan-requests/:id/baum-decision` (`SETUJU`) / `approve` | Cek ulang jadwal ruang/lab & stok (`baum-decision`). Stok fisik tetap tidak berubah. Catat riwayat + buat notifikasi `KEPUTUSAN_AKHIR_DIKETAHUI` ke `KABIRO`. |
| `DIPROSES_BAUM` | `DITOLAK` | `KABAG_UMUM` *(+`BAUM_STAFF` pada `reject`)* | `POST /loan-requests/:id/baum-decision` (`TOLAK`) / `reject` | `alasan` wajib. Catat `rejectionReason` & riwayat. Keputusan `KABAG_UMUM` membuat notifikasi ke `KABIRO`. |
| `DISETUJUI` | `DIKELUARKAN` | `BAUM_STAFF` | `POST /loan-requests/:id/handover` | Transaksi + lock, `jumlahDipinjam += jumlah`, insert `stock_movements(KELUAR)`, catat riwayat. |
| `DIKELUARKAN` | `SELESAI` | `BAUM_STAFF` | `POST /loan-requests/:id/return` | Transaksi + lock, `jumlahDipinjam -= jumlah`, insert `stock_movements(KEMBALI)`, catat riwayat. |

### Penanganan error & jejak audit
- **Transisi ilegal / ganda:** ditolak dengan `409 ConflictException`.
- **Role / kepemilikan / cakupan fakultas tidak sesuai:** ditolak dengan `403 ForbiddenException`.
- **Alasan penolakan kosong atau payload invalid:** ditolak dengan `400 BadRequestException`.
- **Resource tidak ditemukan:** ditolak dengan `404 NotFoundException`.
- **Audit trail (`loan_request_status_history`):** setiap transisi menulis `loanRequestId`, `fromStatus`, `toStatus`, `actorId` (dari JWT), `actorRole`, `reason`, dan `createdAt` (server) dalam transaksi yang sama dengan perubahan status.
- **Notifikasi diketahui (`notifications`):** keputusan akhir (`DISETUJUI`/`DITOLAK` oleh `KABAG_UMUM`) otomatis menerbitkan notifikasi `KEPUTUSAN_AKHIR_DIKETAHUI` ke seluruh akun `KABIRO` aktif dalam transaksi yang sama.

---

## 3. Pemetaan File Implementasi & Pengujian

| Komponen | File |
|---|---|
| Enum status & stok | `backend/src/common/enums/loan-request-status.enum.ts`, `backend/src/common/enums/stock-movement-type.enum.ts`, `backend/src/common/enums/notification-type.enum.ts` |
| Entity | `backend/src/loan-requests/entities/loan-request.entity.ts`, `loan-request-item.entity.ts`, `loan-request-status-history.entity.ts`, `backend/src/stock/entities/stock-movement.entity.ts`, `backend/src/items/entities/item.entity.ts`, `backend/src/notifications/entities/notification.entity.ts` |
| Service & controller | `backend/src/loan-requests/loan-requests.service.ts`, `loan-requests.controller.ts`, `backend/src/items/items.service.ts`, `backend/src/notifications/notifications.service.ts`, `notifications.controller.ts` |
| DTO keputusan | `backend/src/loan-requests/dto/tu-decision.dto.ts`, `baum-decision.dto.ts`, `reject-loan-request.dto.ts` |
| Migration relevan | `1729607400000-CreateItemsAndLoanRequestsTables.ts`, `1729607600000-AddDraftLoanRequestStatus.ts`, `1729607700000-CreateStockMovementsTable.ts`, `1729607800000-CreateLoanRequestStatusHistoryTable.ts`, `1729607900000-CreateNotificationsTable.ts` |
| Pengujian otomatis | `backend/src/loan-requests/loan-requests.service.spec.ts`, `loan-requests.controller.spec.ts`, `backend/src/notifications/notifications.service.spec.ts`, `notifications.controller.spec.ts` |

*(Catatan: pada eksekusi pengujian terakhir sebelum dokumen ini dibuat, seluruh 7 test suite / 83 test backend lulus, `npm run build` dan `npm run lint` juga lulus. Tidak ada pengujian ulang yang diperlukan karena dokumen ini tidak mengubah kode.)*

---

## 4. Open Issues & Risiko Tersisa

1. **Double-counting `DIKELUARKAN` di `ItemsService.findAvailability(date)`:** perlu penyelarasan rumus ketersediaan tanggal agar barang berstatus `DIKELUARKAN` tidak dikurangi dua kali (`jumlahDipinjam` dan `jumlahTerpakai`).
2. **Konflik `BR-04` pada endpoint legacy `POST /loan-requests/:id/approve`:** masih mengizinkan `BAUM_STAFF` dan `KABAG_UMUM`, sementara `POST /loan-requests/:id/baum-decision` sudah mengunci ke `KABAG_UMUM`. Perlu keputusan apakah endpoint legacy akan dibatasi ke `KABAG_UMUM` atau didepresiasi.
3. **Cek ketersediaan saat `process-baum`:** belum memeriksa ulang jadwal ruang/lab dan stok pada tahap `DIVERIFIKASI_TU → DIPROSES_BAUM` (saat ini cek ulang dilakukan pada `baum-decision` `SETUJU` dan `handover`).
4. **Pengembalian sebagian & kondisi barang:** `returnItems()` saat ini memproses seluruh item sekaligus dan menyimpan `kondisi: null` pada `stock_movements`. Belum mendukung pencatatan kondisi rusak/hilang atau pengembalian parsial.
5. **Di luar cakupan K-01/K-02:** generasi surat persetujuan PDF (`BR-10`), endpoint detail & riwayat status khusus `MAHASISWA`, serta notifikasi perubahan status untuk `MAHASISWA`/staf lain belum diimplementasikan.
