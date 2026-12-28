import { isStaffReviewerRole, type LoanRequestStatus } from './loanApproval'

export type AuditLogPengajuanSummary = {
  id: string
  status: LoanRequestStatus
  tanggalMulai: string
  durasiHari: number
  unitKerja: string
}

export type AuditLogEntry = {
  id: string
  loanRequestId: string
  fromStatus: LoanRequestStatus | null
  toStatus: LoanRequestStatus
  actorId: string
  actorName: string | null
  actorRole: string
  reason: string | null
  createdAt: string
  pengajuan: AuditLogPengajuanSummary | null
}

export type AuditLogMeta = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export type AuditLogResponse = {
  items: AuditLogEntry[]
  meta: AuditLogMeta
}

export type AuditLogQueryParams = {
  status?: LoanRequestStatus | ''
  actorRole?: string
  dateFrom?: string
  dateTo?: string
  page: number
  limit: number
}

export const AUDIT_LOG_ENDPOINTS = {
  list: '/audit-logs',
}

export const AUDIT_LOG_LIMIT_OPTIONS: readonly number[] = [10, 20, 50]

export const AUDIT_ACTOR_ROLE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'MAHASISWA', label: 'Mahasiswa' },
  { value: 'TU', label: 'Tata Usaha (TU)' },
  { value: 'BAUM_STAFF', label: 'Staf BAUM' },
  { value: 'KABAG_UMUM', label: 'Kabag Umum' },
  { value: 'KABIRO', label: 'Kabiro Umum' },
]

export function canAccessAuditLog(role: string): boolean {
  return isStaffReviewerRole(role)
}

export function validateAuditDateRange(dateFrom: string, dateTo: string): string | null {
  if (dateFrom && dateTo && dateFrom > dateTo) {
    return 'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.'
  }
  return null
}

export function buildAuditLogsEndpoint(params: AuditLogQueryParams): string {
  const search = new URLSearchParams()
  if (params.status) search.set('status', params.status)
  if (params.actorRole) search.set('actorRole', params.actorRole)
  if (params.dateFrom) search.set('dateFrom', params.dateFrom)
  if (params.dateTo) search.set('dateTo', params.dateTo)
  search.set('page', String(Math.max(1, Math.floor(params.page || 1))))
  const clampedLimit = Math.min(100, Math.max(1, Math.floor(params.limit || 20)))
  search.set('limit', String(clampedLimit))
  return `${AUDIT_LOG_ENDPOINTS.list}?${search.toString()}`
}
