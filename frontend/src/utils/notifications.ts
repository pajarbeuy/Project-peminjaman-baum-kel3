import {
  STATUS_META,
  formatDateId,
  formatRoleLabel,
  type LoanRequestStatus,
  type StatusTone,
} from './loanApproval'

export type NotificationTriggerType =
  | 'INITIAL_SYNC'
  | 'STATUS_CHANGED'
  | 'NEW_REQUEST'
  | 'ACTION_CONFIRMED'

export type NotificationTargetPage = 'history' | 'approvals' | 'handover' | 'return'

export type NotificationFilter =
  | 'ALL'
  | 'UNREAD'
  | 'READ'
  | 'STATUS_CHANGED'
  | 'ACTION_REQUIRED'

export type NotificationSourceLoan = {
  id: string
  status: LoanRequestStatus
  tanggalMulai: string
  keperluan: string
  unitKerja?: string
  roomId: string | null
  labId: string | null
  rejectionReason?: string | null
  createdAt: string
  peminjam?: { namaLengkap?: string | null } | null
  ruang?: { kode: string; lantai: number } | null
  laboratorium?: { nama: string; kode: string } | null
}

export type NotificationResourceLookup = {
  rooms: Map<string, { kode: string; lantai: number }>
  labs: Map<string, { nama: string; kode: string }>
}

export type NotificationItem = {
  id: string
  loanId: string
  title: string
  message: string
  resourceLabel: string
  keperluan: string
  requesterName: string | null
  fromStatus: LoanRequestStatus | null
  toStatus: LoanRequestStatus
  actorLabel: string
  triggerType: NotificationTriggerType
  tone: StatusTone
  icon: string
  createdAt: string
  read: boolean
}

export type NotificationSnapshot = Record<
  string,
  { status: LoanRequestStatus; rejectionReason: string | null }
>

export type NotificationStore = {
  items: NotificationItem[]
  snapshot: NotificationSnapshot
  initialized: boolean
}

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

export const MAX_STORED_NOTIFICATIONS = 100
export const NOTIFICATION_POLL_INTERVAL_MS = 30_000

export const TRIGGER_META: Record<
  NotificationTriggerType,
  { label: string; shortLabel: string; icon: string; tone: StatusTone }
> = {
  INITIAL_SYNC: {
    label: 'Status terkini',
    shortLabel: 'Terkini',
    icon: '•',
    tone: 'neutral',
  },
  STATUS_CHANGED: {
    label: 'Status berubah',
    shortLabel: 'Berubah',
    icon: '↻',
    tone: 'info',
  },
  NEW_REQUEST: {
    label: 'Pengajuan baru',
    shortLabel: 'Baru',
    icon: '＋',
    tone: 'active',
  },
  ACTION_CONFIRMED: {
    label: 'Aksi diproses',
    shortLabel: 'Diproses',
    icon: '✓',
    tone: 'success',
  },
}

const ROLE_INITIAL_STATUSES: Record<string, readonly LoanRequestStatus[]> = {
  MAHASISWA: [
    'DIVERIFIKASI_TU',
    'DIPROSES_BAUM',
    'DISETUJUI',
    'DIKELUARKAN',
    'SELESAI',
    'DITOLAK',
  ],
  TU: ['DIAJUKAN', 'DIVERIFIKASI_TU', 'DITOLAK'],
  BAUM_STAFF: [
    'DIVERIFIKASI_TU',
    'DIPROSES_BAUM',
    'DISETUJUI',
    'DIKELUARKAN',
    'SELESAI',
    'DITOLAK',
  ],
  KABAG_UMUM: ['DIPROSES_BAUM', 'DISETUJUI', 'DITOLAK'],
  KABIRO: ['DISETUJUI', 'DIKELUARKAN', 'SELESAI', 'DITOLAK'],
}

export function getNotificationListEndpoint(role: string): string {
  if (role === 'MAHASISWA') return '/loan-requests/mine'
  if (role === 'TU') return '/loan-requests/tu/faculty'
  return '/loan-requests/baum'
}

export function getNotificationScopeLabel(role: string): string {
  if (role === 'MAHASISWA') return 'Pembaruan status pengajuan peminjaman milik Anda.'
  if (role === 'TU') return 'Notifikasi verifikasi & perubahan status pengajuan di fakultas Anda.'
  if (role === 'KABAG_UMUM') return 'Notifikasi pengajuan menunggu keputusan akhir & hasil persetujuan.'
  if (role === 'KABIRO') return 'Notifikasi pemberitahuan keputusan & status sarana (mode baca saja).'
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

export function getNotificationUserKey(fallbackName: string, role: string): string {
  let base = fallbackName.trim().toLocaleLowerCase('id-ID') || 'user'
  try {
    const raw = sessionStorage.getItem('baum.user')
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (
      typeof parsed === 'object'
      && parsed !== null
      && 'id' in parsed
      && typeof parsed.id === 'string'
      && parsed.id.trim()
    ) {
      base = parsed.id.trim()
    }
  } catch {
    // Gunakan fallback nama bila sesi tidak dapat dibaca.
  }
  return `${role}:${base}`
}

function getStoreStorageKey(userKey: string): string {
  return `baum.notificationsStore.v1.${userKey}`
}

export function createEmptyNotificationStore(): NotificationStore {
  return {
    items: [],
    snapshot: {},
    initialized: false,
  }
}

export function loadNotificationStore(userKey: string): NotificationStore {
  try {
    const raw = localStorage.getItem(getStoreStorageKey(userKey))
    if (!raw) return createEmptyNotificationStore()
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return createEmptyNotificationStore()
    }
    const candidate = parsed as Partial<NotificationStore>
    const items = Array.isArray(candidate.items)
      ? candidate.items.filter(
        (entry): entry is NotificationItem =>
          typeof entry === 'object'
          && entry !== null
          && typeof entry.id === 'string'
          && typeof entry.loanId === 'string'
          && typeof entry.title === 'string'
          && typeof entry.toStatus === 'string',
      )
      : []
    const snapshot =
      typeof candidate.snapshot === 'object' && candidate.snapshot !== null
        ? (candidate.snapshot as NotificationSnapshot)
        : {}
    return {
      items: items.slice(0, MAX_STORED_NOTIFICATIONS),
      snapshot,
      initialized: Boolean(candidate.initialized),
    }
  } catch {
    return createEmptyNotificationStore()
  }
}

export function saveNotificationStore(userKey: string, store: NotificationStore): void {
  try {
    const capped: NotificationStore = {
      items: store.items.slice(0, MAX_STORED_NOTIFICATIONS),
      snapshot: store.snapshot,
      initialized: store.initialized,
    }
    localStorage.setItem(getStoreStorageKey(userKey), JSON.stringify(capped))
  } catch {
    // Abaikan kegagalan penyimpanan lokal (mis. mode privat browser).
  }
}

export function resolveNotificationResourceLabel(
  loan: Pick<NotificationSourceLoan, 'roomId' | 'labId' | 'ruang' | 'laboratorium'>,
  lookup: NotificationResourceLookup,
): string {
  if (loan.ruang) return `Ruang ${loan.ruang.kode} · Lt. ${loan.ruang.lantai}`
  if (loan.laboratorium) return `${loan.laboratorium.nama} · ${loan.laboratorium.kode}`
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

function getDefaultActorForStatus(status: LoanRequestStatus): string {
  switch (status) {
    case 'DRAFT':
    case 'DIAJUKAN':
      return 'Peminjam'
    case 'DIVERIFIKASI_TU':
      return 'TU Fakultas'
    case 'DIPROSES_BAUM':
    case 'DIKELUARKAN':
    case 'SELESAI':
      return 'BAUM'
    case 'DISETUJUI':
      return 'BAUM / Kabag Umum'
    case 'DITOLAK':
      return 'TU / BAUM'
  }
}

function buildStatusCopy(
  loan: NotificationSourceLoan,
  resourceLabel: string,
  role: string,
  fromStatus: LoanRequestStatus | null,
  triggerType: NotificationTriggerType,
): { title: string; message: string; actorLabel: string } {
  const schedule = loan.tanggalMulai ? formatDateId(loan.tanggalMulai) : 'jadwal belum tercatat'
  const prefix = `${resourceLabel} (${schedule})`
  const borrower = loan.peminjam?.namaLengkap?.trim()
  const who = borrower && role !== 'MAHASISWA' ? ` atas nama ${borrower}` : ''

  if (triggerType === 'NEW_REQUEST') {
    if (role === 'MAHASISWA') {
      return {
        title: loan.status === 'DRAFT' ? 'Draft pengajuan dibuat' : 'Pengajuan berhasil dikirim',
        message: `${prefix}: Pengajuan kini berstatus ${STATUS_META[loan.status].label}.`,
        actorLabel: 'Peminjam',
      }
    }
    return {
      title: 'Pengajuan baru masuk',
      message: `${prefix}${who}: Memasuki antrean dengan status ${STATUS_META[loan.status].label}.`,
      actorLabel: borrower ? borrower : 'Peminjam',
    }
  }

  const reason = loan.rejectionReason?.trim()
  const transitionSuffix = fromStatus
    ? ` (dari ${STATUS_META[fromStatus].shortLabel} → ${STATUS_META[loan.status].shortLabel})`
    : ''

  switch (loan.status) {
    case 'DIAJUKAN':
      return {
        title: role === 'TU' ? 'Menunggu verifikasi TU' : 'Pengajuan dikirim',
        message: `${prefix}${who}: Pengajuan menunggu verifikasi berkas oleh TU Fakultas${transitionSuffix}.`,
        actorLabel: 'Peminjam',
      }
    case 'DIVERIFIKASI_TU':
      return {
        title: role === 'BAUM_STAFF' ? 'Siap diproses BAUM' : 'Diverifikasi TU Fakultas',
        message: `${prefix}${who}: Pengajuan telah diverifikasi TU dan diteruskan ke BAUM${transitionSuffix}.`,
        actorLabel: 'TU Fakultas',
      }
    case 'DIPROSES_BAUM':
      return {
        title: role === 'KABAG_UMUM' ? 'Menunggu keputusan akhir' : 'Sedang diproses BAUM',
        message: `${prefix}${who}: Pengajuan sedang ditinjau untuk persetujuan sarana dan stok${transitionSuffix}.`,
        actorLabel: 'BAUM',
      }
    case 'DISETUJUI':
      return {
        title: role === 'BAUM_STAFF' ? 'Siap serah terima' : 'Pengajuan disetujui',
        message: `${prefix}${who}: Pengajuan telah disetujui${transitionSuffix}.`,
        actorLabel: 'BAUM / Kabag Umum',
      }
    case 'DIKELUARKAN':
      return {
        title: role === 'BAUM_STAFF' ? 'Menunggu pengembalian' : 'Barang telah diserahkan',
        message: `${prefix}${who}: Serah terima barang keluar telah dicatat${transitionSuffix}.`,
        actorLabel: 'BAUM',
      }
    case 'SELESAI':
      return {
        title: 'Peminjaman selesai',
        message: `${prefix}${who}: Pengembalian barang telah dicatat dan selesai${transitionSuffix}.`,
        actorLabel: 'BAUM',
      }
    case 'DITOLAK':
      return {
        title: 'Pengajuan ditolak',
        message: reason
          ? `${prefix}${who}: Ditolak dengan alasan "${reason}"${transitionSuffix}.`
          : `${prefix}${who}: Pengajuan ditolak${transitionSuffix}.`,
        actorLabel: 'TU / BAUM',
      }
    default:
      return {
        title: STATUS_META[loan.status].label,
        message: `${prefix}${who}: Status diperbarui${transitionSuffix}.`,
        actorLabel: getDefaultActorForStatus(loan.status),
      }
  }
}

export function detectNotificationChanges(input: {
  loans: NotificationSourceLoan[]
  role: string
  lookup: NotificationResourceLookup
  previousSnapshot: NotificationSnapshot
  initialized: boolean
  existingItems: NotificationItem[]
  nowIso?: string
}): {
  nextSnapshot: NotificationSnapshot
  newEvents: NotificationItem[]
  mergedItems: NotificationItem[]
} {
  const {
    loans,
    role,
    lookup,
    previousSnapshot,
    initialized,
    existingItems,
    nowIso = new Date().toISOString(),
  } = input

  const nextSnapshot: NotificationSnapshot = {}
  const newEvents: NotificationItem[] = []
  const allowedInitial = ROLE_INITIAL_STATUSES[role] ?? ROLE_INITIAL_STATUSES.MAHASISWA

  for (const loan of loans) {
    nextSnapshot[loan.id] = {
      status: loan.status,
      rejectionReason: loan.rejectionReason ?? null,
    }

    const resourceLabel = resolveNotificationResourceLabel(loan, lookup)
    const meta = STATUS_META[loan.status]
    const requesterName = loan.peminjam?.namaLengkap?.trim() ?? null

    if (!initialized) {
      if (!allowedInitial.includes(loan.status)) continue
      const id = `init:${loan.id}:${loan.status}`
      if (existingItems.some((item) => item.id === id)) continue
      const copy = buildStatusCopy(loan, resourceLabel, role, null, 'INITIAL_SYNC')
      newEvents.push({
        id,
        loanId: loan.id,
        title: copy.title,
        message: copy.message,
        resourceLabel,
        keperluan: loan.keperluan,
        requesterName,
        fromStatus: null,
        toStatus: loan.status,
        actorLabel: copy.actorLabel,
        triggerType: 'INITIAL_SYNC',
        tone: meta.tone,
        icon: meta.icon,
        createdAt: loan.createdAt || nowIso,
        read: false,
      })
      continue
    }

    const prev = previousSnapshot[loan.id]
    if (!prev) {
      // Abaikan DRAFT orang lain dan fokus pada status relevan untuk role saat ini.
      if (role !== 'MAHASISWA' && loan.status === 'DRAFT') continue
      const id = `new:${loan.id}:${loan.status}`
      if (existingItems.some((item) => item.id === id)) continue
      const copy = buildStatusCopy(loan, resourceLabel, role, null, 'NEW_REQUEST')
      newEvents.push({
        id,
        loanId: loan.id,
        title: copy.title,
        message: copy.message,
        resourceLabel,
        keperluan: loan.keperluan,
        requesterName,
        fromStatus: null,
        toStatus: loan.status,
        actorLabel: copy.actorLabel,
        triggerType: 'NEW_REQUEST',
        tone: meta.tone,
        icon: meta.icon,
        createdAt: nowIso,
        read: false,
      })
      continue
    }

    if (prev.status !== loan.status) {
      const id = `chg:${loan.id}:${prev.status}->${loan.status}:${nowIso}`
      const copy = buildStatusCopy(loan, resourceLabel, role, prev.status, 'STATUS_CHANGED')
      newEvents.push({
        id,
        loanId: loan.id,
        title: copy.title,
        message: copy.message,
        resourceLabel,
        keperluan: loan.keperluan,
        requesterName,
        fromStatus: prev.status,
        toStatus: loan.status,
        actorLabel: copy.actorLabel,
        triggerType: 'STATUS_CHANGED',
        tone: meta.tone,
        icon: meta.icon,
        createdAt: nowIso,
        read: false,
      })
    }
  }

  const seenIds = new Set<string>()
  const mergedItems: NotificationItem[] = []
  for (const item of [...newEvents, ...existingItems]) {
    if (seenIds.has(item.id)) continue
    seenIds.add(item.id)
    mergedItems.push(item)
  }

  mergedItems.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  return {
    nextSnapshot,
    newEvents,
    mergedItems: mergedItems.slice(0, MAX_STORED_NOTIFICATIONS),
  }
}

export function createManualStatusNotification(
  payload: ManualStatusTransitionPayload,
  nowIso = new Date().toISOString(),
): NotificationItem {
  const meta = STATUS_META[payload.toStatus]
  const fromLabel = payload.fromStatus ? STATUS_META[payload.fromStatus].shortLabel : null
  const toLabel = meta.shortLabel
  const actorLabel = payload.actorRole
    ? formatRoleLabel(payload.actorRole)
    : getDefaultActorForStatus(payload.toStatus)
  const who = payload.requesterName ? ` atas nama ${payload.requesterName}` : ''
  const transition = fromLabel ? ` (${fromLabel} → ${toLabel})` : ''
  const reasonText = payload.reason?.trim() ? ` Alasan: "${payload.reason.trim()}".` : ''

  return {
    id: `act:${payload.loanId}:${payload.fromStatus ?? 'NONE'}->${payload.toStatus}:${nowIso}`,
    loanId: payload.loanId,
    title: `Status berubah ke ${toLabel}`,
    message: `${payload.resourceLabel}${who}: Transisi status berhasil dicatat${transition}.${reasonText}`,
    resourceLabel: payload.resourceLabel,
    keperluan: payload.keperluan,
    requesterName: payload.requesterName ?? null,
    fromStatus: payload.fromStatus,
    toStatus: payload.toStatus,
    actorLabel: payload.actorName ? `${payload.actorName} (${actorLabel})` : actorLabel,
    triggerType: 'ACTION_CONFIRMED',
    tone: meta.tone,
    icon: meta.icon,
    createdAt: nowIso,
    read: false,
  }
}

export function countNotificationStats(items: NotificationItem[], role: string): {
  total: number
  unread: number
  read: number
  statusChanged: number
  actionRequired: number
} {
  let unread = 0
  let read = 0
  let statusChanged = 0
  let actionRequired = 0

  for (const item of items) {
    if (item.read) read += 1
    else unread += 1
    if (item.triggerType === 'STATUS_CHANGED' || item.triggerType === 'ACTION_CONFIRMED') {
      statusChanged += 1
    }
    if (isActionRequiredForRole(role, item.toStatus)) {
      actionRequired += 1
    }
  }

  return {
    total: items.length,
    unread,
    read,
    statusChanged,
    actionRequired,
  }
}

export function filterNotifications(
  items: NotificationItem[],
  role: string,
  filter: NotificationFilter,
  statusFilter: string,
  query: string,
): NotificationItem[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return items.filter((item) => {
    if (filter === 'UNREAD' && item.read) return false
    if (filter === 'READ' && !item.read) return false
    if (
      filter === 'STATUS_CHANGED'
      && item.triggerType !== 'STATUS_CHANGED'
      && item.triggerType !== 'ACTION_CONFIRMED'
    ) {
      return false
    }
    if (filter === 'ACTION_REQUIRED' && !isActionRequiredForRole(role, item.toStatus)) {
      return false
    }

    if (statusFilter !== 'ALL' && item.toStatus !== statusFilter) {
      return false
    }

    if (!normalizedQuery) return true

    const triggerInfo = TRIGGER_META[item.triggerType]
    const fromLabel = item.fromStatus ? STATUS_META[item.fromStatus].shortLabel : ''
    const toLabel = STATUS_META[item.toStatus].label
    const haystack = [
      item.title,
      item.message,
      item.resourceLabel,
      item.keperluan,
      item.loanId,
      item.requesterName ?? '',
      item.actorLabel,
      triggerInfo.label,
      fromLabel,
      toLabel,
    ]
    return haystack.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })
}
