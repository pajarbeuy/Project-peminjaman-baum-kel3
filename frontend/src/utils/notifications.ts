import {
  STATUS_META,
  formatRoleLabel,
  type LoanRequestStatus,
  type StatusTone,
} from './loanApproval'

export type ManualStatusTransitionPayload = {
  loanId: string
  fromStatus: LoanRequestStatus | null
  toStatus: LoanRequestStatus
  resourceLabel: string
  keperluan: string
  requesterName?: string | null
  reason?: string | null
  actorRole?: string
  actorName?: string
}

export type NotificationTargetPage = 'history' | 'approvals' | 'handover' | 'return'

export type NotificationFilter =
  | 'ALL'
  | 'UNREAD'
  | 'READ'
  | 'UNACKNOWLEDGED'
  | 'ACTION_REQUIRED'

export type BackendNotificationRecord = {
  id: string
  recipientId?: string
  loanRequestId: string
  type: string
  decisionStatus: LoanRequestStatus
  title: string
  message: string
  actorId?: string | null
  actorName?: string | null
  actorRole?: string | null
  isRead: boolean
  readAt?: string | null
  isAcknowledged: boolean
  acknowledgedAt?: string | null
  acknowledgedBy?: string | null
  createdAt: string
  pengajuan?: {
    id: string
    tanggalMulai: string
    durasiHari: number
    keperluan: string
    unitKerja: string
    status: LoanRequestStatus
    rejectionReason: string | null
  } | null
}

export type UnreadCountResponse = {
  unreadCount: number
  checkedAt: string
}

export type NotificationItem = {
  id: string
  loanId: string
  type: string
  title: string
  message: string
  unitKerja: string
  keperluan: string
  toStatus: LoanRequestStatus
  actorLabel: string
  tone: StatusTone
  icon: string
  createdAt: string
  read: boolean
  acknowledged: boolean
  acknowledgedAt: string | null
  needsAcknowledge: boolean
}

export const NOTIFICATION_POLL_INTERVAL_MS = 30_000

export const NOTIFICATION_ENDPOINTS = {
  list: '/notifications',
  unreadCount: '/notifications/unread-count',
  markRead: (id: string) => `/notifications/${encodeURIComponent(id)}/read`,
  readAll: '/notifications/read-all',
  acknowledge: (id: string) => `/notifications/${encodeURIComponent(id)}/acknowledge`,
}

export function buildNotificationsListEndpoint(params?: {
  unread?: boolean
  acknowledged?: boolean
}): string {
  const search = new URLSearchParams()
  if (typeof params?.unread === 'boolean') {
    search.set('unread', String(params.unread))
  }
  if (typeof params?.acknowledged === 'boolean') {
    search.set('acknowledged', String(params.acknowledged))
  }
  const qs = search.toString()
  return qs ? `${NOTIFICATION_ENDPOINTS.list}?${qs}` : NOTIFICATION_ENDPOINTS.list
}

export function getNotificationScopeLabel(role: string): string {
  if (role === 'MAHASISWA') return 'Notifikasi database untuk pengajuan peminjaman milik Anda.'
  if (role === 'TU') return 'Notifikasi verifikasi & perubahan status pengajuan di fakultas Anda.'
  if (role === 'KABAG_UMUM') return 'Notifikasi pengajuan menunggu keputusan akhir & hasil persetujuan.'
  if (role === 'KABIRO') return 'Notifikasi keputusan akhir yang memerlukan tanda diketahui oleh Kabiro.'
  return 'Notifikasi antrean proses, persetujuan, serah terima, dan pengembalian BAUM.'
}

export function getNotificationTargetPage(
  role: string,
  status: LoanRequestStatus,
): NotificationTargetPage {
  if (role === 'MAHASISWA') return 'history'
  if (role === 'BAUM_STAFF') {
    if (status === 'DISETUJUI') return 'handover'
    if (status === 'DIKELUARKAN') return 'return'
  }
  return 'approvals'
}

export function isActionRequiredForRole(role: string, status: LoanRequestStatus): boolean {
  if (role === 'TU') return status === 'DIAJUKAN'
  if (role === 'BAUM_STAFF') {
    return (
      status === 'DIVERIFIKASI_TU'
      || status === 'DIPROSES_BAUM'
      || status === 'DISETUJUI'
      || status === 'DIKELUARKAN'
    )
  }
  if (role === 'KABAG_UMUM') return status === 'DIPROSES_BAUM'
  if (role === 'MAHASISWA') return status === 'DRAFT' || status === 'DITOLAK'
  return false
}

export function getNotificationTypeMeta(type: string): {
  label: string
  shortLabel: string
  tone: StatusTone
} {
  if (type === 'KEPUTUSAN_AKHIR_DIKETAHUI') {
    return { label: 'Keputusan akhir', shortLabel: 'Keputusan', tone: 'active' }
  }
  return { label: 'Status berubah', shortLabel: 'Status', tone: 'info' }
}

export function mapBackendNotification(
  record: BackendNotificationRecord,
  role: string,
): NotificationItem {
  const status: LoanRequestStatus = record.decisionStatus in STATUS_META
    ? record.decisionStatus
    : (record.pengajuan?.status ?? 'DIAJUKAN')
  const meta = STATUS_META[status] ?? STATUS_META.DIAJUKAN
  const actorRoleText = record.actorRole ? formatRoleLabel(record.actorRole) : ''
  const actorLabel = record.actorName
    ? (actorRoleText ? `${record.actorName} (${actorRoleText})` : record.actorName)
    : (actorRoleText || 'Sistem')
  const isFinalAck = record.type === 'KEPUTUSAN_AKHIR_DIKETAHUI'

  return {
    id: record.id,
    loanId: record.loanRequestId || record.pengajuan?.id || '',
    type: record.type,
    title: record.title,
    message: record.message,
    unitKerja: record.pengajuan?.unitKerja ?? '—',
    keperluan: record.pengajuan?.keperluan ?? '—',
    toStatus: status,
    actorLabel,
    tone: meta.tone,
    icon: meta.icon,
    createdAt: record.createdAt,
    read: Boolean(record.isRead),
    acknowledged: Boolean(record.isAcknowledged),
    acknowledgedAt: record.acknowledgedAt ?? null,
    needsAcknowledge: role === 'KABIRO' && isFinalAck && !record.isAcknowledged,
  }
}

export function countNotificationStats(items: readonly NotificationItem[], role: string): {
  total: number
  unread: number
  read: number
  unacknowledged: number
  actionRequired: number
} {
  let unread = 0
  let read = 0
  let unacknowledged = 0
  let actionRequired = 0

  for (const item of items) {
    if (item.read) read += 1
    else unread += 1
    if (item.needsAcknowledge) unacknowledged += 1
    if (isActionRequiredForRole(role, item.toStatus) || item.needsAcknowledge) {
      actionRequired += 1
    }
  }

  return {
    total: items.length,
    unread,
    read,
    unacknowledged,
    actionRequired,
  }
}

export function filterNotifications(
  items: readonly NotificationItem[],
  role: string,
  filter: NotificationFilter,
  statusFilter: string,
  query: string,
): NotificationItem[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return items.filter((item) => {
    if (filter === 'UNREAD' && item.read) return false
    if (filter === 'READ' && !item.read) return false
    if (filter === 'UNACKNOWLEDGED' && !item.needsAcknowledge) return false
    if (
      filter === 'ACTION_REQUIRED'
      && !isActionRequiredForRole(role, item.toStatus)
      && !item.needsAcknowledge
    ) {
      return false
    }

    if (statusFilter !== 'ALL' && item.toStatus !== statusFilter) {
      return false
    }

    if (!normalizedQuery) return true

    const typeInfo = getNotificationTypeMeta(item.type)
    const toLabel = STATUS_META[item.toStatus]?.label ?? item.toStatus
    const haystack = [
      item.title,
      item.message,
      item.unitKerja,
      item.keperluan,
      item.loanId,
      item.actorLabel,
      typeInfo.label,
      toLabel,
    ]
    return haystack.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })
}
