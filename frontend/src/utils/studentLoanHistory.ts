import {
  STATUS_META,
  formatDateId,
  type LoanRequestStatus,
  type StatusTone,
} from './loanApproval'

export type StudentLoanRequest = {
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
}

export type StudentResourceLookup = {
  rooms: Map<string, { kode: string; lantai: number }>
  labs: Map<string, { nama: string; kode: string }>
}

export type StudentNotification = {
  key: string
  loanId: string
  status: LoanRequestStatus
  actorLabel: string
  title: string
  message: string
  tone: StatusTone
  icon: string
  tanggalMulai: string
  createdAt: string
  unread: boolean
}

export const NOTIFIABLE_STATUSES: readonly LoanRequestStatus[] = [
  'DIVERIFIKASI_TU',
  'DIPROSES_BAUM',
  'DISETUJUI',
  'DIKELUARKAN',
  'SELESAI',
  'DITOLAK',
]

const IN_PROGRESS_STATUSES: readonly LoanRequestStatus[] = [
  'DIAJUKAN',
  'DIVERIFIKASI_TU',
  'DIPROSES_BAUM',
]

const APPROVED_ACTIVE_STATUSES: readonly LoanRequestStatus[] = ['DISETUJUI', 'DIKELUARKAN']

export function getNotificationKey(loanId: string, status: LoanRequestStatus): string {
  return `${loanId}:${status}`
}

export function getReadStorageKey(userKey: string): string {
  return `baum.studentNotificationsRead.${userKey}`
}

export function getStudentStorageKey(fallbackName: string): string {
  try {
    const raw = sessionStorage.getItem('baum.user')
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'id' in parsed &&
      typeof parsed.id === 'string' &&
      parsed.id.trim()
    ) {
      return parsed.id.trim()
    }
  } catch {
    // Gunakan fallback nama bila sesi tidak dapat dibaca.
  }
  return fallbackName.trim().toLocaleLowerCase('id-ID') || 'mahasiswa'
}

export function readStoredNotificationKeys(userKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(getReadStorageKey(userKey))
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((entry): entry is string => typeof entry === 'string'))
  } catch {
    return new Set()
  }
}

export function saveStoredNotificationKeys(userKey: string, keys: ReadonlySet<string>): void {
  try {
    localStorage.setItem(getReadStorageKey(userKey), JSON.stringify(Array.from(keys)))
  } catch {
    // Abaikan kegagalan penyimpanan lokal (mis. mode privat browser).
  }
}

export function resolveStudentResourceLabel(
  loan: Pick<StudentLoanRequest, 'roomId' | 'labId'>,
  lookup: StudentResourceLookup,
): string {
  if (loan.roomId) {
    const room = lookup.rooms.get(loan.roomId)
    return room ? `Ruang ${room.kode} · Lt. ${room.lantai}` : 'Ruang kelas'
  }
  if (loan.labId) {
    const lab = lookup.labs.get(loan.labId)
    return lab ? `${lab.nama} · ${lab.kode}` : 'Laboratorium'
  }
  return 'Sarana belum tercatat'
}

function getNotificationCopy(
  loan: StudentLoanRequest,
  resourceLabel: string,
): { actorLabel: string; title: string; message: string } {
  const schedule = formatDateId(loan.tanggalMulai)
  const prefix = `${resourceLabel} (${schedule}):`

  switch (loan.status) {
    case 'DIVERIFIKASI_TU':
      return {
        actorLabel: 'TU Fakultas',
        title: 'Diverifikasi TU Fakultas',
        message: `${prefix} Pengajuan telah diverifikasi TU dan diteruskan ke BAUM untuk diproses.`,
      }
    case 'DIPROSES_BAUM':
      return {
        actorLabel: 'BAUM',
        title: 'Sedang diproses BAUM',
        message: `${prefix} Staf BAUM sedang memeriksa ketersediaan sarana dan stok barang.`,
      }
    case 'DISETUJUI':
      return {
        actorLabel: 'BAUM',
        title: 'Pengajuan disetujui',
        message: `${prefix} Pengajuan telah disetujui. Silakan koordinasi serah-terima barang dengan staf BAUM.`,
      }
    case 'DIKELUARKAN':
      return {
        actorLabel: 'BAUM',
        title: 'Barang telah diserahkan',
        message: `${prefix} Serah-terima barang keluar telah dicatat oleh staf BAUM.`,
      }
    case 'SELESAI':
      return {
        actorLabel: 'BAUM',
        title: 'Peminjaman selesai',
        message: `${prefix} Pengembalian barang telah dicatat dan peminjaman selesai.`,
      }
    case 'DITOLAK': {
      const reason = loan.rejectionReason?.trim()
      return {
        actorLabel: 'TU / BAUM',
        title: 'Pengajuan ditolak',
        message: reason
          ? `${prefix} Pengajuan ditolak dengan alasan: "${reason}".`
          : `${prefix} Pengajuan ditolak. Silakan periksa detail atau ajukan kembali.`,
      }
    }
    default:
      return {
        actorLabel: 'Sistem',
        title: STATUS_META[loan.status].label,
        message: `${prefix} Status pengajuan diperbarui.`,
      }
  }
}

export function buildStudentNotifications(
  loans: StudentLoanRequest[],
  readKeys: ReadonlySet<string>,
  lookup: StudentResourceLookup,
): StudentNotification[] {
  const notifications: StudentNotification[] = []

  for (const loan of loans) {
    if (!NOTIFIABLE_STATUSES.includes(loan.status)) continue
    const key = getNotificationKey(loan.id, loan.status)
    const meta = STATUS_META[loan.status]
    const resourceLabel = resolveStudentResourceLabel(loan, lookup)
    const copy = getNotificationCopy(loan, resourceLabel)
    notifications.push({
      key,
      loanId: loan.id,
      status: loan.status,
      actorLabel: copy.actorLabel,
      title: copy.title,
      message: copy.message,
      tone: meta.tone,
      icon: meta.icon,
      tanggalMulai: loan.tanggalMulai,
      createdAt: loan.createdAt,
      unread: !readKeys.has(key),
    })
  }

  return notifications.sort((a, b) => {
    if (a.unread !== b.unread) return a.unread ? -1 : 1
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
}

export function getStudentStageGuidance(status: LoanRequestStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Pengajuan masih berstatus draft dan belum dikirim. Lengkapi dokumen wajib lalu kirim pengajuan agar dapat diperiksa TU.'
    case 'DIAJUKAN':
      return 'Pengajuan telah masuk ke antrean TU Fakultas Anda untuk verifikasi identitas dan kelengkapan berkas.'
    case 'DIVERIFIKASI_TU':
      return 'TU Fakultas telah memverifikasi dan meneruskan pengajuan ke BAUM. Setelah tahap ini, pengajuan tidak dapat diubah; perubahan harus melalui pengajuan baru.'
    case 'DIPROSES_BAUM':
      return 'Staf BAUM sedang memeriksa ketersediaan ruang/laboratorium dan stok barang sebelum keputusan persetujuan.'
    case 'DISETUJUI':
      return 'Pengajuan telah disetujui. Pada tahap ini stok fisik belum berkurang hingga staf BAUM mencatat serah-terima barang keluar.'
    case 'DIKELUARKAN':
      return 'Barang telah diserahkan kepada peminjam dan tercatat sebagai keluar. Pastikan pengembalian dicatat oleh staf BAUM setelah kegiatan selesai.'
    case 'SELESAI':
      return 'Peminjaman telah selesai dan pengembalian barang sudah dicatat oleh staf BAUM.'
    case 'DITOLAK':
      return 'Pengajuan ditolak. Periksa alasan penolakan di atas dan buat pengajuan baru bila diperlukan.'
  }
}

export function filterStudentLoans(
  loans: StudentLoanRequest[],
  filter: string,
  query: string,
  lookup: StudentResourceLookup,
): StudentLoanRequest[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return loans.filter((loan) => {
    if (filter === 'IN_PROGRESS') {
      if (!IN_PROGRESS_STATUSES.includes(loan.status)) return false
    } else if (filter === 'APPROVED_ACTIVE') {
      if (!APPROVED_ACTIVE_STATUSES.includes(loan.status)) return false
    } else if (filter !== 'ALL' && loan.status !== filter) {
      return false
    }

    if (!normalizedQuery) return true

    const resourceLabel = resolveStudentResourceLabel(loan, lookup)
    const statusInfo = STATUS_META[loan.status]
    const searchable = [
      loan.id,
      loan.keperluan,
      loan.unitKerja,
      loan.penanggungJawab,
      loan.kontakPeminjam,
      loan.rejectionReason ?? '',
      resourceLabel,
      statusInfo.label,
      statusInfo.shortLabel,
    ]

    return searchable.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })
}

export const EDITABLE_LOAN_STATUSES: readonly LoanRequestStatus[] = ['DRAFT', 'DIAJUKAN']

export type StudentLoanEditDraft = {
  tanggalMulai: string
  durasiHari: number
  keperluan: string
  unitKerja: string
  penanggungJawab: string
  kontakPeminjam: string
  resourceType: 'room' | 'lab'
  resourceId: string
}

export function isLoanEditableByStudent(status: LoanRequestStatus): boolean {
  return EDITABLE_LOAN_STATUSES.includes(status)
}

export function getLoanLockMessage(status: LoanRequestStatus): string | null {
  if (isLoanEditableByStudent(status)) return null
  if (status === 'DITOLAK') {
    return 'Pengajuan yang sudah ditolak tidak dapat diubah. Silakan buat pengajuan baru dengan perbaikan sesuai alasan penolakan.'
  }
  return 'Pengajuan sudah diverifikasi TU sehingga terkunci dan tidak dapat diubah. Jika perlu perubahan, silakan buat pengajuan baru.'
}

export function createEditDraftFromLoan(loan: StudentLoanRequest): StudentLoanEditDraft {
  const resourceType: 'room' | 'lab' = loan.labId && !loan.roomId ? 'lab' : 'room'
  const resourceId = resourceType === 'room' ? (loan.roomId ?? '') : (loan.labId ?? '')
  return {
    tanggalMulai: loan.tanggalMulai ? loan.tanggalMulai.slice(0, 10) : '',
    durasiHari: loan.durasiHari,
    keperluan: loan.keperluan,
    unitKerja: loan.unitKerja,
    penanggungJawab: loan.penanggungJawab,
    kontakPeminjam: loan.kontakPeminjam,
    resourceType,
    resourceId,
  }
}

export function validateLoanEditDraft(draft: StudentLoanEditDraft, minDate: string): string | null {
  if (!draft.tanggalMulai) return 'Tanggal peminjaman wajib diisi.'
  if (draft.tanggalMulai < minDate) {
    return `Tanggal peminjaman harus minimal H-7 (${minDate}).`
  }
  if (!Number.isInteger(draft.durasiHari) || draft.durasiHari < 1) {
    return 'Durasi peminjaman harus berupa bilangan bulat minimal 1 hari.'
  }
  const keperluan = draft.keperluan.trim()
  if (!keperluan) return 'Keperluan peminjaman wajib diisi.'
  if (keperluan.length > 1000) return 'Keperluan peminjaman maksimal 1000 karakter.'
  if (!draft.unitKerja.trim()) return 'Unit kerja wajib diisi.'
  if (!draft.penanggungJawab.trim()) return 'Penanggung jawab wajib diisi.'
  if (!draft.kontakPeminjam.trim()) return 'Kontak peminjam wajib diisi.'
  if (!draft.resourceId) {
    return `Pilih ${draft.resourceType === 'room' ? 'ruang kelas' : 'laboratorium'} terlebih dahulu.`
  }
  return null
}

export const APPROVAL_LETTER_STATUSES: readonly LoanRequestStatus[] = [
  'DISETUJUI',
  'DIKELUARKAN',
  'SELESAI',
]

export function isApprovalLetterAvailable(status: LoanRequestStatus): boolean {
  return APPROVAL_LETTER_STATUSES.includes(status)
}

export function getApprovalLetterEndpoint(loanId: string): string {
  return `/loan-requests/${encodeURIComponent(loanId)}/approval-letter`
}

export function buildApprovalLetterFilename(
  loan: Pick<StudentLoanRequest, 'id' | 'tanggalMulai'>,
): string {
  const datePart = loan.tanggalMulai ? loan.tanggalMulai.slice(0, 10) : 'ukri'
  const idPart = loan.id.slice(0, 8) || 'surat'
  return `surat-persetujuan-${datePart}-${idPart}.pdf`
}

export function buildLetterReferenceNumber(
  loan: Pick<StudentLoanRequest, 'id' | 'createdAt'>,
): string {
  const parsed = new Date(loan.createdAt)
  const year = Number.isNaN(parsed.getTime()) ? new Date().getFullYear() : parsed.getFullYear()
  const code = (loan.id.slice(0, 8) || '00000000').toUpperCase()
  return `BAUM/UKRI/${year}/${code}`
}
