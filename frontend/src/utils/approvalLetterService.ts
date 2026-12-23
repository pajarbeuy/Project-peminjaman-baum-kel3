import {
  STATUS_META,
  formatDateId,
  formatDateTimeId,
  type LoanItemDetail,
  type LoanRequestStatus,
} from './loanApproval'

export type SuratPdfLifecycleState =
  | 'LOCKED'
  | 'READY'
  | 'REQUESTING'
  | 'DOWNLOADED'
  | 'ENDPOINT_MISSING'
  | 'ERROR'

export type Nfr02aStatus = 'MEMENUHI' | 'MENDEKATI' | 'MELEBIHI'

export type SuratPdfEndpointPair = {
  primary: string
  fallback: string
}

export type ApprovalLetterInput = {
  id: string
  status: LoanRequestStatus
  tanggalMulai: string
  durasiHari: number
  keperluan: string
  unitKerja: string
  penanggungJawab: string
  kontakPeminjam: string
  createdAt: string
  peminjamNama: string
  peminjamNim: string
  peminjamEmail: string
  namaFakultas?: string | null
  namaProgram?: string | null
  resourceLabel: string
  items?: readonly LoanItemDetail[]
}

export type ApprovalLetterData = {
  referenceNumber: string
  loanId: string
  statusLabel: string
  statusCode: LoanRequestStatus
  borrowerName: string
  borrowerNim: string
  borrowerEmail: string
  facultyName: string
  programName: string
  unitKerja: string
  penanggungJawab: string
  kontakPeminjam: string
  resourceLabel: string
  startDateLabel: string
  endDateLabel: string
  durasiHari: number
  keperluan: string
  createdAtLabel: string
  items: readonly LoanItemDetail[]
  approverTitle: string
  acknowledgedByTitle: string
}

export type ApprovalLetterFileMeta = {
  suggestedFilename: string
  storageVisibility: 'PRIVATE'
  storagePolicyNote: string
  primaryEndpoint: string
  fallbackEndpoint: string
  mimeType: 'application/pdf'
}

export type SaLetterFieldMappingRow = {
  fieldKey: string
  label: string
  sourcePath: string
  required: boolean
  validationStatus: 'Tersedia' | 'Perlu Validasi SA'
  notes: string
}

export const NFR02A_TARGET_MS = 10_000

export const SURAT_PDF_ELIGIBLE_STATUSES: readonly LoanRequestStatus[] = [
  'DISETUJUI',
  'DIKELUARKAN',
  'SELESAI',
]

export const SA_LETTER_FIELD_MAPPING: readonly SaLetterFieldMappingRow[] = [
  {
    fieldKey: 'nomorSurat',
    label: 'Nomor Referensi Surat',
    sourcePath: 'loan.id + loan.createdAt (atau kolom backend nomorSurat)',
    required: true,
    validationStatus: 'Perlu Validasi SA',
    notes: 'Format sementara BAUM/UKRI/{tahun}/{8-char ID}; format penomoran resmi menunggu validasi SA/BR-10.',
  },
  {
    fieldKey: 'namaPeminjam',
    label: 'Nama Peminjam',
    sourcePath: 'user.namaLengkap / peminjam.namaLengkap',
    required: true,
    validationStatus: 'Tersedia',
    notes: 'Diambil dari akun terautentikasi atau relasi peminjam.',
  },
  {
    fieldKey: 'nim',
    label: 'NIM',
    sourcePath: 'user.nim / peminjam.nim',
    required: true,
    validationStatus: 'Tersedia',
    notes: 'Wajib untuk pengajuan mahasiswa (BR-02).',
  },
  {
    fieldKey: 'fakultasProdi',
    label: 'Fakultas & Program Studi',
    sourcePath: 'peminjam.namaFakultas / peminjam.namaProgram',
    required: false,
    validationStatus: 'Perlu Validasi SA',
    notes: 'Sudah tersedia di endpoint TU/BAUM; konfirmasi apakah wajib pada kop/isi surat resmi.',
  },
  {
    fieldKey: 'unitKerja',
    label: 'Unit Kerja / Organisasi',
    sourcePath: 'loan.unitKerja',
    required: true,
    validationStatus: 'Tersedia',
    notes: 'Nama himpunan/BEM/unit pemohon.',
  },
  {
    fieldKey: 'sarana',
    label: 'Ruang / Laboratorium',
    sourcePath: 'ruang.{kode,lantai} | laboratorium.{nama,kode}',
    required: true,
    validationStatus: 'Tersedia',
    notes: 'Tepat satu resource utama per pengajuan.',
  },
  {
    fieldKey: 'daftarBarang',
    label: 'Rincian Barang Inventaris',
    sourcePath: 'barang[].{nama,kode,kategori,jumlah}',
    required: true,
    validationStatus: 'Tersedia',
    notes: 'Tercetak sebagai daftar barang yang disetujui; stok fisik baru berkurang saat serah terima (BR-06).',
  },
  {
    fieldKey: 'jadwal',
    label: 'Tanggal Mulai, Selesai & Durasi',
    sourcePath: 'loan.tanggalMulai + loan.durasiHari',
    required: true,
    validationStatus: 'Tersedia',
    notes: 'Tanggal selesai dihitung otomatis dari tanggal mulai + (durasi - 1) hari.',
  },
  {
    fieldKey: 'keperluan',
    label: 'Keperluan Kegiatan',
    sourcePath: 'loan.keperluan',
    required: true,
    validationStatus: 'Tersedia',
    notes: 'Maksimal 1000 karakter.',
  },
  {
    fieldKey: 'penandatangan',
    label: 'Blok Persetujuan & Mengetahui',
    sourcePath: 'BR-04 (Kabag Umum menyetujui, Kabiro mengetahui)',
    required: true,
    validationStatus: 'Perlu Validasi SA',
    notes: 'Nama pejabat, NIP, dan mekanisme tanda tangan (basah/QR/TTE) menunggu finalisasi BR-10.',
  },
  {
    fieldKey: 'filePath',
    label: 'Lokasi Penyimpanan File PDF',
    sourcePath: 'backend storage privat (tidak diekspos ke frontend)',
    required: true,
    validationStatus: 'Perlu Validasi SA',
    notes: 'Kolom path fisik hanya disimpan di DB backend; frontend mengakses via endpoint terautentikasi GET /loan-requests/{id}/surat-pdf.',
  },
]

export function isSuratPdfEligible(status: LoanRequestStatus): boolean {
  return SURAT_PDF_ELIGIBLE_STATUSES.includes(status)
}

export function shouldAutoGenerateSuratPdf(
  previousStatus: LoanRequestStatus | null,
  nextStatus: LoanRequestStatus,
): boolean {
  return previousStatus !== 'DISETUJUI' && nextStatus === 'DISETUJUI'
}

export function getSuratPdfEndpoint(loanId: string): string {
  return `/loan-requests/${encodeURIComponent(loanId)}/surat-pdf`
}

export function getSuratPdfEndpoints(loanId: string): SuratPdfEndpointPair {
  const encodedId = encodeURIComponent(loanId)
  return {
    primary: `/loan-requests/${encodedId}/surat-pdf`,
    fallback: `/loan-requests/${encodedId}/approval-letter`,
  }
}

export function buildSuratPdfFilename(loanId: string, tanggalMulai: string): string {
  const datePart = tanggalMulai ? tanggalMulai.slice(0, 10) : 'ukri'
  const idPart = loanId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)
  return `surat-persetujuan-${datePart}-${idPart || 'surat'}.pdf`
}

export function buildSuratReferenceNumber(loanId: string, createdAt: string): string {
  const parsed = new Date(createdAt)
  const year = Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear()
  const code = (loanId.slice(0, 8) || '00000000').toUpperCase()
  return `BAUM/UKRI/${year}/${code}`
}

export function computeEndDateIso(tanggalMulai: string, durasiHari: number): string {
  const base = new Date(`${tanggalMulai.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(base.getTime())) return tanggalMulai
  const extraDays = Math.max(0, Math.floor(durasiHari) - 1)
  base.setDate(base.getDate() + extraDays)
  const year = base.getFullYear()
  const month = String(base.getMonth() + 1).padStart(2, '0')
  const day = String(base.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function mapLoanToApprovalLetterData(input: ApprovalLetterInput): ApprovalLetterData {
  const endDateIso = computeEndDateIso(input.tanggalMulai, input.durasiHari)
  return {
    referenceNumber: buildSuratReferenceNumber(input.id, input.createdAt),
    loanId: input.id,
    statusLabel: STATUS_META[input.status].label,
    statusCode: input.status,
    borrowerName: input.peminjamNama.trim() || '—',
    borrowerNim: input.peminjamNim.trim() || '—',
    borrowerEmail: input.peminjamEmail.trim() || '—',
    facultyName: input.namaFakultas?.trim() || '—',
    programName: input.namaProgram?.trim() || '—',
    unitKerja: input.unitKerja.trim() || '—',
    penanggungJawab: input.penanggungJawab.trim() || '—',
    kontakPeminjam: input.kontakPeminjam.trim() || '—',
    resourceLabel: input.resourceLabel.trim() || '—',
    startDateLabel: formatDateId(input.tanggalMulai),
    endDateLabel: formatDateId(endDateIso),
    durasiHari: input.durasiHari,
    keperluan: input.keperluan.trim() || '—',
    createdAtLabel: formatDateTimeId(input.createdAt),
    items: input.items ?? [],
    approverTitle: 'Kepala Bagian Umum',
    acknowledgedByTitle: 'Kepala Biro Umum dan Kepegawaian',
  }
}

export function buildApprovalLetterFileMeta(
  loanId: string,
  tanggalMulai: string,
): ApprovalLetterFileMeta {
  const endpoints = getSuratPdfEndpoints(loanId)
  return {
    suggestedFilename: buildSuratPdfFilename(loanId, tanggalMulai),
    storageVisibility: 'PRIVATE',
    storagePolicyNote:
      'Lokasi penyimpanan fisik berkas PDF dikelola secara privat oleh backend dan tidak diekspos ke browser.',
    primaryEndpoint: endpoints.primary,
    fallbackEndpoint: endpoints.fallback,
    mimeType: 'application/pdf',
  }
}

export function evaluateNfr02aLatency(durationMs: number): {
  status: Nfr02aStatus
  label: string
  icon: string
  durationMs: number
} {
  const safeMs = Number.isFinite(durationMs) && durationMs >= 0 ? Math.round(durationMs) : 0
  if (safeMs <= NFR02A_TARGET_MS) {
    return {
      status: 'MEMENUHI',
      label: `Memenuhi NFR-02a (${(safeMs / 1000).toFixed(2)} dtk ≤ 10 dtk)`,
      icon: '✓',
      durationMs: safeMs,
    }
  }
  if (safeMs <= 12_000) {
    return {
      status: 'MENDEKATI',
      label: `Mendekati batas NFR-02a (${(safeMs / 1000).toFixed(2)} dtk)`,
      icon: '⏱',
      durationMs: safeMs,
    }
  }
  return {
    status: 'MELEBIHI',
    label: `Melebihi target NFR-02a (${(safeMs / 1000).toFixed(2)} dtk > 10 dtk)`,
    icon: '⚠',
    durationMs: safeMs,
  }
}

export const SURAT_PDF_STATE_META: Record<
  SuratPdfLifecycleState,
  { label: string; icon: string; tone: 'neutral' | 'success' | 'info' | 'warning' | 'danger' }
> = {
  LOCKED: { label: 'Menunggu status DISETUJUI', icon: '🔒', tone: 'neutral' },
  READY: { label: 'Siap diunduh (trigger DISETUJUI terpenuhi)', icon: '✓', tone: 'success' },
  REQUESTING: { label: 'Menghubungi layanan surat-pdf…', icon: '↻', tone: 'info' },
  DOWNLOADED: { label: 'PDF berhasil diunduh', icon: '✓', tone: 'success' },
  ENDPOINT_MISSING: { label: 'Endpoint surat-pdf backend belum aktif', icon: '⏱', tone: 'warning' },
  ERROR: { label: 'Gagal memuat surat PDF', icon: '⚠', tone: 'danger' },
}
