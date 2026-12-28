import { STATUS_META, type LoanRequestStatus, type StatusTone } from './loanApproval'
import { getJakartaIsoDate, normalizeStockAvailability } from './security'

export type DashboardRoom = {
  id: string
  kode: string
  lantai: number
  nomor: number
  isActive?: boolean
  status?: string
}

export type DashboardLab = {
  id: string
  kode: string
  nama: string
  pengelola: string | null
}

export type DashboardItem = {
  id: string
  kode: string
  nama: string
  kategori: string
  totalStok: number
  jumlahDipinjam: number
  stokTersedia: number
}

export type DashboardLoanLite = {
  id: string
  status: LoanRequestStatus
  roomId: string | null
  labId: string | null
}

export type StockLevelInfo = {
  level: 'HABIS' | 'MENIPIS' | 'AMAN'
  label: string
  icon: string
  tone: 'danger' | 'warning' | 'success'
}

export type FloorRoomSummary = {
  lantai: number
  total: number
  available: number
  inUse: number
  unavailable: number
}

export type CategoryStockSummary = {
  kategori: string
  totalStok: number
  jumlahDipinjam: number
  stokTersedia: number
  itemCount: number
}

export type LoanStatusBar = {
  status: LoanRequestStatus
  label: string
  icon: string
  tone: StatusTone
  count: number
  percent: number
}

const ACTIVE_LOAN_STATUSES: readonly LoanRequestStatus[] = [
  'DIAJUKAN',
  'DIVERIFIKASI_TU',
  'DIPROSES_BAUM',
  'DISETUJUI',
  'DIKELUARKAN',
]

const STATUS_DISPLAY_ORDER: readonly LoanRequestStatus[] = [
  'DIAJUKAN',
  'DIVERIFIKASI_TU',
  'DIPROSES_BAUM',
  'DISETUJUI',
  'DIKELUARKAN',
  'SELESAI',
  'DITOLAK',
  'DRAFT',
]

const DASHBOARD_ALLOWED_ROLES: readonly string[] = [
  'TU',
  'BAUM_STAFF',
  'KABAG_UMUM',
  'KABIRO',
]

export function canViewDashboard(role: string): boolean {
  return DASHBOARD_ALLOWED_ROLES.includes(role)
}

export function getTodayIsoDate(now = new Date()): string {
  return getJakartaIsoDate(now)
}

export function getDashboardLoansEndpoint(role: string): string {
  if (role === 'MAHASISWA') return '/loan-requests/mine'
  if (role === 'TU') return '/loan-requests/tu/faculty'
  return '/loan-requests/baum'
}

export function getDashboardScopeLabel(role: string): string {
  if (role === 'MAHASISWA') return 'Pengajuan Anda'
  if (role === 'TU') return 'Fakultas Anda'
  return 'Antrean BAUM'
}

function classifyRoomStatus(room: DashboardRoom): 'available' | 'inUse' | 'unavailable' {
  if (room.status === 'Sedang Digunakan' || room.status === 'SEDANG_DIGUNAKAN') return 'inUse'
  if (
    room.status === 'Tidak Tersedia' ||
    room.status === 'TIDAK_TERSEDIA' ||
    room.isActive === false
  ) {
    return 'unavailable'
  }
  return 'available'
}

export function getStockLevel(
  item: Pick<DashboardItem, 'totalStok' | 'stokTersedia'>,
): StockLevelInfo {
  if (item.stokTersedia <= 0) {
    return { level: 'HABIS', label: 'Habis', icon: '✕', tone: 'danger' }
  }
  const threshold = Math.max(2, Math.ceil(item.totalStok * 0.2))
  if (item.stokTersedia <= threshold) {
    return { level: 'MENIPIS', label: 'Menipis', icon: '!', tone: 'warning' }
  }
  return { level: 'AMAN', label: 'Aman', icon: '✓', tone: 'success' }
}

export function computeDashboardMetrics(
  rooms: DashboardRoom[],
  labs: DashboardLab[],
  items: DashboardItem[],
  loans: DashboardLoanLite[],
) {
  let roomsAvailable = 0
  let roomsInUse = 0
  let roomsUnavailable = 0
  for (const room of rooms) {
    const status = classifyRoomStatus(room)
    if (status === 'available') roomsAvailable += 1
    else if (status === 'inUse') roomsInUse += 1
    else roomsUnavailable += 1
  }

  const activeLabIds = new Set<string>()
  let activeLoansCount = 0
  for (const loan of loans) {
    if (ACTIVE_LOAN_STATUSES.includes(loan.status)) activeLoansCount += 1
    if (loan.status === 'DIKELUARKAN' && loan.labId) activeLabIds.add(loan.labId)
  }

  let totalStockUnits = 0
  let totalBorrowedUnits = 0
  let totalAvailableUnits = 0
  let borrowedItemTypes = 0
  let lowStockCount = 0
  let outOfStockCount = 0

  for (const item of items) {
    totalStockUnits += Math.max(0, Number(item.totalStok) || 0)
    totalBorrowedUnits += Math.max(0, Number(item.jumlahDipinjam) || 0)
    totalAvailableUnits += Math.max(0, Number(item.stokTersedia) || 0)
    if ((Number(item.jumlahDipinjam) || 0) > 0) borrowedItemTypes += 1
    const level = getStockLevel(item).level
    if (level === 'HABIS') outOfStockCount += 1
    else if (level === 'MENIPIS') lowStockCount += 1
  }

  return {
    totalRooms: rooms.length,
    roomsAvailable,
    roomsInUse,
    roomsUnavailable,
    totalLabs: labs.length,
    labsInUse: activeLabIds.size,
    totalStockUnits,
    totalBorrowedUnits,
    totalAvailableUnits,
    borrowedItemTypes,
    lowStockCount,
    outOfStockCount,
    totalLoans: loans.length,
    activeLoansCount,
  }
}

export function groupRoomsByFloor(rooms: DashboardRoom[]): FloorRoomSummary[] {
  const byFloor = new Map<number, FloorRoomSummary>()
  for (const room of rooms) {
    const floor = Number(room.lantai)
    const entry = byFloor.get(floor) ?? {
      lantai: floor,
      total: 0,
      available: 0,
      inUse: 0,
      unavailable: 0,
    }
    entry.total += 1
    const status = classifyRoomStatus(room)
    if (status === 'available') entry.available += 1
    else if (status === 'inUse') entry.inUse += 1
    else entry.unavailable += 1
    byFloor.set(floor, entry)
  }
  return Array.from(byFloor.values()).sort((a, b) => a.lantai - b.lantai)
}

export function groupItemsByCategory(items: DashboardItem[]): CategoryStockSummary[] {
  const byCategory = new Map<string, CategoryStockSummary>()
  for (const item of items) {
    const key = item.kategori?.trim() || 'Lainnya'
    const entry = byCategory.get(key) ?? {
      kategori: key,
      totalStok: 0,
      jumlahDipinjam: 0,
      stokTersedia: 0,
      itemCount: 0,
    }
    entry.totalStok += Math.max(0, Number(item.totalStok) || 0)
    entry.jumlahDipinjam += Math.max(0, Number(item.jumlahDipinjam) || 0)
    entry.stokTersedia += Math.max(0, Number(item.stokTersedia) || 0)
    entry.itemCount += 1
    byCategory.set(key, entry)
  }
  return Array.from(byCategory.values()).sort((a, b) => b.totalStok - a.totalStok)
}

export function getBorrowedItems(items: DashboardItem[]): DashboardItem[] {
  return items
    .filter((item) => (Number(item.jumlahDipinjam) || 0) > 0)
    .sort((a, b) => {
      const diff = (Number(b.jumlahDipinjam) || 0) - (Number(a.jumlahDipinjam) || 0)
      return diff !== 0 ? diff : a.nama.localeCompare(b.nama, 'id-ID')
    })
}

export function getStockWatchlist(items: DashboardItem[]): DashboardItem[] {
  return [...items].sort((a, b) => {
    const diff = (Number(a.stokTersedia) || 0) - (Number(b.stokTersedia) || 0)
    return diff !== 0 ? diff : a.nama.localeCompare(b.nama, 'id-ID')
  })
}

export function getInconsistentStockItems(items: DashboardItem[]): DashboardItem[] {
  return items.filter((item) => normalizeStockAvailability(item).isInconsistent)
}

export function buildLoanStatusDistribution(loans: DashboardLoanLite[]): LoanStatusBar[] {
  if (loans.length === 0) return []
  const counts = new Map<LoanRequestStatus, number>()
  for (const loan of loans) {
    counts.set(loan.status, (counts.get(loan.status) ?? 0) + 1)
  }
  const bars: LoanStatusBar[] = []
  for (const status of STATUS_DISPLAY_ORDER) {
    const count = counts.get(status) ?? 0
    if (count === 0) continue
    const meta = STATUS_META[status]
    bars.push({
      status,
      label: meta.shortLabel,
      icon: meta.icon,
      tone: meta.tone,
      count,
      percent: Math.round((count / loans.length) * 100),
    })
  }
  return bars
}
