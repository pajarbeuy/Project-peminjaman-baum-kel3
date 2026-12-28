export type LoanRequestStatus =
  | 'DRAFT'
  | 'DIAJUKAN'
  | 'DIVERIFIKASI_TU'
  | 'DIPROSES_BAUM'
  | 'DISETUJUI'
  | 'DIKELUARKAN'
  | 'SELESAI'
  | 'DITOLAK'

export type LoanDocumentKind = 'SURAT_BIDANG_3' | 'KTM' | 'BIODATA_ORMAWA'

export type LoanBorrowerInfo = {
  id: string
  namaLengkap: string
  email: string
  nim: string | null
  fakultasId: string | null
  namaFakultas: string | null
  programId: string | null
  namaProgram: string | null
  akunAktif: boolean
}

export type LoanRoomSummary = {
  id: string
  kode: string
  lantai: number
  nomor: number
}

export type LoanLabSummary = {
  id: string
  kode: string
  nama: string
  pengelola: string | null
}

export type LoanDocumentChecklist = {
  suratBidang3: boolean
  biodata: boolean
  ktm: boolean
}

export type LoanDocumentMeta = {
  id: string
  jenis: LoanDocumentKind
  namaAsli: string
  mimeType: string
  ukuran: number
  createdAt: string
}

const VALID_DOCUMENT_KINDS = new Set<LoanDocumentKind>([
  'SURAT_BIDANG_3',
  'KTM',
  'BIODATA_ORMAWA',
])

/**
 * Hanya mengambil field metadata dokumen yang aman untuk UI dan membuang field
 * internal server seperti `storagePath` agar tidak disimpan atau ditampilkan.
 */
export function sanitizeLoanDocumentMeta(raw: unknown): LoanDocumentMeta | null {
  if (typeof raw !== 'object' || raw === null) return null
  const entry = raw as Record<string, unknown>
  const id = typeof entry.id === 'string' ? entry.id.trim() : ''
  const jenis = typeof entry.jenis === 'string' ? (entry.jenis as LoanDocumentKind) : null
  const namaAsli = typeof entry.namaAsli === 'string' ? entry.namaAsli.trim() : ''
  const mimeType = typeof entry.mimeType === 'string' ? entry.mimeType.trim() : ''
  const ukuran = Number(entry.ukuran)
  const createdAt = typeof entry.createdAt === 'string' ? entry.createdAt : ''

  if (!id || !jenis || !VALID_DOCUMENT_KINDS.has(jenis) || !namaAsli || !mimeType) {
    return null
  }
  if (!Number.isFinite(ukuran) || ukuran < 0) {
    return null
  }

  return {
    id,
    jenis,
    namaAsli,
    mimeType,
    ukuran,
    createdAt,
  }
}

export function sanitizeLoanDocumentList(raw: unknown): LoanDocumentMeta[] {
  if (!Array.isArray(raw)) return []
  const result: LoanDocumentMeta[] = []
  for (const entry of raw) {
    const clean = sanitizeLoanDocumentMeta(entry)
    if (clean) result.push(clean)
  }
  return result
}

export type LoanItemDetail = {
  itemId: string
  nama: string | null
  kode: string | null
  kategori: string | null
  jumlah: number
}

export type LoanStatusHistoryEntry = {
  id: string
  loanRequestId: string
  fromStatus: LoanRequestStatus | null
  toStatus: LoanRequestStatus
  actorId: string
  actorRole: string
  actorName?: string | null
  reason: string | null
  createdAt: string
}

export type LoanRequestReport = {
  id: string
  userId: string
  tanggalMulai: string
  durasiHari: number
  keperluan: string
  unitKerja: string
  penanggungJawab: string
  kontakPeminjam: string
  roomId: string | null
  labId: string | null
  status: LoanRequestStatus
  rejectionReason: string | null
  createdAt: string
  peminjam: LoanBorrowerInfo | null
  ruang: LoanRoomSummary | null
  laboratorium: LoanLabSummary | null
  kelengkapanBerkas: LoanDocumentChecklist
  dokumen: LoanDocumentMeta[]
  barang: LoanItemDetail[]
}

export type LoanRequestDetail = LoanRequestReport & {
  riwayatStatus: LoanStatusHistoryEntry[]
}

export type LoanActionKey = 'verify' | 'process' | 'approve' | 'reject' | 'handover' | 'return'

export type LoanActionDefinition = {
  key: LoanActionKey
  label: string
  confirmTitle: string
  confirmDescription: string
  successMessage: string
  endpoint: string
  tone: 'primary' | 'danger'
  requiresReason: boolean
  disabled: boolean
  disabledReason?: string
  bodyFormat?: 'none' | 'reject-reason' | 'baum-approve' | 'baum-reject'
}

export function buildLoanActionBody(
  action: Pick<LoanActionDefinition, 'requiresReason' | 'bodyFormat'>,
  reason?: string,
): Record<string, unknown> | undefined {
  const trimmed = reason?.trim() ?? ''
  if (action.bodyFormat === 'baum-approve') {
    return { keputusan: 'SETUJU' }
  }
  if (action.bodyFormat === 'baum-reject') {
    return { keputusan: 'TOLAK', alasan: trimmed }
  }
  if (action.bodyFormat === 'reject-reason' || action.requiresReason) {
    return { alasan: trimmed }
  }
  return undefined
}

export type StatusTone = 'neutral' | 'warning' | 'info' | 'success' | 'active' | 'danger'

export const STAFF_REVIEWER_ROLES = ['TU', 'BAUM_STAFF', 'KABAG_UMUM', 'KABIRO'] as const

export const WORKFLOW_STEPS: readonly LoanRequestStatus[] = [
  'DIAJUKAN',
  'DIVERIFIKASI_TU',
  'DIPROSES_BAUM',
  'DISETUJUI',
  'DIKELUARKAN',
  'SELESAI',
]

export const STATUS_META: Record<
  LoanRequestStatus,
  { label: string; shortLabel: string; icon: string; tone: StatusTone; stepIndex: number }
> = {
  DRAFT: { label: 'Draft', shortLabel: 'Draft', icon: '✎', tone: 'neutral', stepIndex: -1 },
  DIAJUKAN: {
    label: 'Menunggu verifikasi TU',
    shortLabel: 'Menunggu TU',
    icon: '●',
    tone: 'warning',
    stepIndex: 0,
  },
  DIVERIFIKASI_TU: {
    label: 'Diverifikasi TU',
    shortLabel: 'Diverifikasi TU',
    icon: '✓',
    tone: 'info',
    stepIndex: 1,
  },
  DIPROSES_BAUM: {
    label: 'Diproses BAUM',
    shortLabel: 'Diproses BAUM',
    icon: '⏱',
    tone: 'info',
    stepIndex: 2,
  },
  DISETUJUI: { label: 'Disetujui', shortLabel: 'Disetujui', icon: '✓', tone: 'success', stepIndex: 3 },
  DIKELUARKAN: {
    label: 'Barang dikeluarkan',
    shortLabel: 'Dikeluarkan',
    icon: '↗',
    tone: 'active',
    stepIndex: 4,
  },
  SELESAI: { label: 'Selesai', shortLabel: 'Selesai', icon: '✔', tone: 'success', stepIndex: 5 },
  DITOLAK: { label: 'Ditolak', shortLabel: 'Ditolak', icon: '✕', tone: 'danger', stepIndex: -1 },
}

export const DOCUMENT_KIND_LABELS: Record<LoanDocumentKind, string> = {
  SURAT_BIDANG_3: 'Surat izin Bidang 3',
  BIODATA_ORMAWA: 'Biodata Ormawa',
  KTM: 'Kartu Tanda Mahasiswa (KTM)',
}

export const ROLE_LABELS: Record<string, string> = {
  MAHASISWA: 'Mahasiswa',
  TU: 'TU Fakultas',
  BAUM_STAFF: 'Staf BAUM',
  KABAG_UMUM: 'Kabag Umum',
  KABIRO: 'Kabiro Umum & Kepegawaian',
}

export function isStaffReviewerRole(role: string): boolean {
  return (STAFF_REVIEWER_ROLES as readonly string[]).includes(role)
}

export function getApprovalNavLabel(role: string): string {
  if (role === 'TU') return 'Verifikasi pengajuan'
  if (role === 'KABIRO') return 'Pantau pengajuan'
  return 'Konfirmasi pengajuan'
}

export function getReviewListEndpoint(role: string): string {
  return role === 'TU' ? '/loan-requests/tu/faculty' : '/loan-requests/baum'
}

export function getReviewDetailEndpoint(role: string, requestId: string): string {
  const encodedId = encodeURIComponent(requestId)
  return role === 'TU' ? `/loan-requests/tu/faculty/${encodedId}` : `/loan-requests/baum/${encodedId}`
}

export function getDocumentDownloadEndpoint(role: string, requestId: string, documentId: string): string {
  const encodedRequestId = encodeURIComponent(requestId)
  const encodedDocId = encodeURIComponent(documentId)
  return role === 'TU'
    ? `/loan-requests/${encodedRequestId}/documents/${encodedDocId}`
    : `/loan-requests/baum/${encodedRequestId}/documents/${encodedDocId}`
}

export function getTuChecklistIssues(request: LoanRequestReport): string[] {
  const issues: string[] = []
  const borrower = request.peminjam

  if (!borrower) {
    issues.push('Data identitas peminjam tidak tersedia.')
  } else {
    if (!borrower.akunAktif) issues.push('Akun mahasiswa peminjam sedang tidak aktif.')
    if (!borrower.namaLengkap?.trim()) issues.push('Nama lengkap peminjam belum tercatat.')
    if (!borrower.nim?.trim()) issues.push('NIM peminjam belum tercatat.')
    if (!borrower.fakultasId) issues.push('Fakultas peminjam belum terdaftar.')
  }

  if (!request.kelengkapanBerkas.suratBidang3) issues.push('Surat izin Bidang 3 belum tersedia.')
  if (!request.kelengkapanBerkas.biodata) issues.push('Biodata Ormawa belum tersedia.')
  if (!request.kelengkapanBerkas.ktm) issues.push('Kartu Tanda Mahasiswa (KTM) belum tersedia.')

  return issues
}

export function getAvailableActions(role: string, request: LoanRequestReport): LoanActionDefinition[] {
  const encodedId = encodeURIComponent(request.id)

  if (role === 'TU' && request.status === 'DIAJUKAN') {
    const issues = getTuChecklistIssues(request)
    return [
      {
        key: 'verify',
        label: 'Verifikasi & teruskan ke BAUM',
        confirmTitle: 'Konfirmasi verifikasi TU',
        confirmDescription:
          'Status akan berubah dari DIAJUKAN menjadi DIVERIFIKASI_TU dan pengajuan otomatis masuk ke antrean BAUM.',
        successMessage: 'Pengajuan berhasil diverifikasi TU dan diteruskan ke antrean BAUM.',
        endpoint: `/loan-requests/${encodedId}/verify-tu`,
        tone: 'primary',
        requiresReason: false,
        disabled: issues.length > 0,
        disabledReason: issues.length > 0 ? issues.join(' ') : undefined,
      },
      {
        key: 'reject',
        label: 'Tolak pengajuan',
        confirmTitle: 'Tolak pengajuan peminjaman',
        confirmDescription: 'Status akan berubah menjadi DITOLAK. Alasan penolakan wajib dicatat dan tidak dapat diurungkan.',
        successMessage: 'Pengajuan berhasil ditolak oleh TU.',
        endpoint: `/loan-requests/${encodedId}/reject`,
        tone: 'danger',
        requiresReason: true,
        disabled: false,
      },
    ]
  }

  if (role === 'BAUM_STAFF' && request.status === 'DIVERIFIKASI_TU') {
    return [
      {
        key: 'process',
        label: 'Mulai proses BAUM',
        confirmTitle: 'Mulai pemeriksaan BAUM',
        confirmDescription:
          'Status berubah menjadi DIPROSES_BAUM untuk pemeriksaan ketersediaan sarana dan stok.',
        successMessage: 'Pengajuan kini berstatus Diproses BAUM.',
        endpoint: `/loan-requests/${encodedId}/process-baum`,
        tone: 'primary',
        requiresReason: false,
        disabled: false,
      },
      {
        key: 'reject',
        label: 'Tolak pengajuan',
        confirmTitle: 'Tolak pengajuan peminjaman',
        confirmDescription: 'Status akan berubah menjadi DITOLAK. Alasan penolakan wajib dicatat.',
        successMessage: 'Pengajuan berhasil ditolak.',
        endpoint: `/loan-requests/${encodedId}/reject`,
        tone: 'danger',
        requiresReason: true,
        disabled: false,
      },
    ]
  }

  if (role === 'BAUM_STAFF' && request.status === 'DIPROSES_BAUM') {
    return [
      {
        key: 'reject',
        label: 'Tolak pengajuan',
        confirmTitle: 'Tolak pengajuan peminjaman',
        confirmDescription: 'Status akan berubah menjadi DITOLAK. Alasan penolakan wajib dicatat.',
        successMessage: 'Pengajuan berhasil ditolak oleh BAUM.',
        endpoint: `/loan-requests/${encodedId}/reject`,
        tone: 'danger',
        requiresReason: true,
        disabled: false,
        bodyFormat: 'reject-reason',
      },
    ]
  }

  if (role === 'KABAG_UMUM' && request.status === 'DIPROSES_BAUM') {
    return [
      {
        key: 'approve',
        label: 'Setujui pengajuan',
        confirmTitle: 'Konfirmasi keputusan akhir (setuju)',
        confirmDescription:
          'Status berubah menjadi DISETUJUI, surat persetujuan PDF dibuat otomatis, dan notifikasi dikirim ke Kabiro. Persetujuan belum mengurangi stok fisik barang hingga serah-terima dicatat.',
        successMessage:
          'Keputusan akhir disetujui. Surat persetujuan PDF dan notifikasi Kabiro diproses otomatis.',
        endpoint: `/loan-requests/${encodedId}/baum-decision`,
        tone: 'primary',
        requiresReason: false,
        disabled: false,
        bodyFormat: 'baum-approve',
      },
      {
        key: 'reject',
        label: 'Tolak pengajuan',
        confirmTitle: 'Konfirmasi keputusan akhir (tolak)',
        confirmDescription:
          'Status akan berubah menjadi DITOLAK dan notifikasi dikirim ke Kabiro serta peminjam. Alasan penolakan wajib dicatat.',
        successMessage: 'Keputusan akhir penolakan berhasil dicatat.',
        endpoint: `/loan-requests/${encodedId}/baum-decision`,
        tone: 'danger',
        requiresReason: true,
        disabled: false,
        bodyFormat: 'baum-reject',
      },
    ]
  }

  if (role === 'BAUM_STAFF' && request.status === 'DISETUJUI') {
    return [
      {
        key: 'handover',
        label: 'Catat serah-terima (barang keluar)',
        confirmTitle: 'Konfirmasi serah-terima barang',
        confirmDescription:
          'Status berubah menjadi DIKELUARKAN dan jumlah barang dipinjam akan bertambah secara transaksional di stok operasional.',
        successMessage: 'Serah-terima berhasil dicatat. Barang kini berstatus dikeluarkan.',
        endpoint: `/loan-requests/${encodedId}/handover`,
        tone: 'primary',
        requiresReason: false,
        disabled: false,
      },
    ]
  }

  if (role === 'BAUM_STAFF' && request.status === 'DIKELUARKAN') {
    return [
      {
        key: 'return',
        label: 'Catat pengembalian (selesai)',
        confirmTitle: 'Konfirmasi pengembalian barang',
        confirmDescription:
          'Status berubah menjadi SELESAI dan stok barang yang dipinjam akan dikembalikan ke stok tersedia.',
        successMessage: 'Pengembalian berhasil dicatat. Pengajuan telah selesai.',
        endpoint: `/loan-requests/${encodedId}/return`,
        tone: 'primary',
        requiresReason: false,
        disabled: false,
      },
    ]
  }

  return []
}

export const MAX_REJECTION_REASON_LENGTH = 1000

const TU_REJECT_REASON_PRESETS: readonly string[] = [
  'Berkas wajib belum lengkap atau belum sesuai.',
  'Dokumen pendukung tidak terbaca dengan jelas.',
  'Data identitas peminjam tidak sesuai dengan data fakultas.',
]

const BAUM_REJECT_REASON_PRESETS: readonly string[] = [
  'Jadwal ruang atau laboratorium bentrok dengan agenda lain.',
  'Stok barang inventaris tidak mencukupi pada tanggal yang diajukan.',
  'Keperluan atau rincian peminjaman belum memenuhi ketentuan operasional.',
]

export function getRejectAction(role: string, request: LoanRequestReport): LoanActionDefinition | null {
  return getAvailableActions(role, request).find((action) => action.key === 'reject') ?? null
}

export function validateRejectionReason(reason: string): string | null {
  const trimmed = reason.trim()
  if (!trimmed) return 'Alasan penolakan wajib diisi sebelum mengonfirmasi.'
  if (trimmed.length > MAX_REJECTION_REASON_LENGTH) {
    return `Alasan penolakan maksimal ${MAX_REJECTION_REASON_LENGTH} karakter.`
  }
  return null
}

export function getRejectReasonPresets(role: string): readonly string[] {
  if (role === 'TU') return TU_REJECT_REASON_PRESETS
  if (role === 'BAUM_STAFF' || role === 'KABAG_UMUM') return BAUM_REJECT_REASON_PRESETS
  return []
}

export function isActionableForRole(role: string, request: LoanRequestReport): boolean {
  return getAvailableActions(role, request).length > 0
}

export function filterLoanRequests(
  requests: LoanRequestReport[],
  role: string,
  statusFilter: string,
  query: string,
): LoanRequestReport[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return requests.filter((request) => {
    if (statusFilter === 'ACTIONABLE') {
      if (!isActionableForRole(role, request)) return false
    } else if (statusFilter !== 'ALL' && request.status !== statusFilter) {
      return false
    }

    if (!normalizedQuery) return true

    const searchableParts = [
      request.id,
      request.peminjam?.namaLengkap ?? '',
      request.peminjam?.nim ?? '',
      request.peminjam?.email ?? '',
      request.peminjam?.namaFakultas ?? '',
      request.peminjam?.namaProgram ?? '',
      request.unitKerja,
      request.penanggungJawab,
      request.keperluan,
      request.ruang ? `ruang ${request.ruang.kode} lantai ${request.ruang.lantai}` : '',
      request.laboratorium ? `${request.laboratorium.nama} ${request.laboratorium.kode}` : '',
      ...request.barang.flatMap((item) => [item.nama ?? '', item.kode ?? '', item.kategori ?? '']),
    ]

    return searchableParts.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })
}

export function formatRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role
}

export function formatDateId(dateStr: string): string {
  if (!dateStr) return '—'
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/)
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(dateStr)
  if (Number.isNaN(date.getTime())) return dateStr
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatDateTimeId(isoStr: string): string {
  if (!isoStr) return '—'
  const date = new Date(isoStr)
  if (Number.isNaN(date.getTime())) return isoStr
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
