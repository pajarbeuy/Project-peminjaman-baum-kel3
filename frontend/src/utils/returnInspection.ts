import type { LoanRequestReport, LoanRequestStatus } from './loanApproval'

export const RETURN_STATUSES: readonly LoanRequestStatus[] = ['DIKELUARKAN', 'SELESAI']

export type ReturnFilterTab = 'ALL' | 'DIKELUARKAN' | 'SELESAI'

export type ItemReturnCondition = 'BAIK' | 'RUSAK_RINGAN' | 'RUSAK_BERAT' | 'HILANG'

export type ItemInspectionEntry = {
  itemId: string
  condition: ItemReturnCondition
  note: string
  checked: boolean
}

export const CONDITION_META: Record<
  ItemReturnCondition,
  { label: string; icon: string; tone: 'success' | 'warning' | 'danger'; requiresNote: boolean }
> = {
  BAIK: { label: 'Baik & lengkap', icon: '✓', tone: 'success', requiresNote: false },
  RUSAK_RINGAN: { label: 'Rusak ringan', icon: '!', tone: 'warning', requiresNote: true },
  RUSAK_BERAT: { label: 'Rusak berat', icon: '✕', tone: 'danger', requiresNote: true },
  HILANG: { label: 'Hilang / kurang', icon: '✕', tone: 'danger', requiresNote: true },
}

export const CONDITION_OPTIONS: readonly ItemReturnCondition[] = [
  'BAIK',
  'RUSAK_RINGAN',
  'RUSAK_BERAT',
  'HILANG',
]

export function canAccessReturnPage(role: string): boolean {
  return role === 'BAUM_STAFF'
}

export function createInitialInspections(
  request: LoanRequestReport,
): Record<string, ItemInspectionEntry> {
  const map: Record<string, ItemInspectionEntry> = {}
  for (const item of request.barang) {
    map[item.itemId] = {
      itemId: item.itemId,
      condition: 'BAIK',
      note: '',
      checked: false,
    }
  }
  return map
}

export function validateReturnInspections(
  request: LoanRequestReport,
  inspections: Record<string, ItemInspectionEntry>,
): string[] {
  const issues: string[] = []
  for (const item of request.barang) {
    const label = item.nama ?? item.kode ?? item.itemId
    const entry = inspections[item.itemId]
    if (!entry || !entry.checked) {
      issues.push(`${label}: belum dicentang sudah diperiksa.`)
      continue
    }
    const meta = CONDITION_META[entry.condition]
    if (meta.requiresNote && !entry.note.trim()) {
      issues.push(`${label}: catatan wajib diisi untuk kondisi "${meta.label}".`)
    }
  }
  return issues
}

export function summarizeInspectionConditions(
  request: LoanRequestReport,
  inspections: Record<string, ItemInspectionEntry>,
): { checkedCount: number; totalCount: number; issueCount: number } {
  let checkedCount = 0
  let issueCount = 0
  for (const item of request.barang) {
    const entry = inspections[item.itemId]
    if (!entry) continue
    if (entry.checked) checkedCount += 1
    if (entry.condition !== 'BAIK') issueCount += 1
  }
  return { checkedCount, totalCount: request.barang.length, issueCount }
}

export function countReturnBuckets(requests: LoanRequestReport[]): {
  pendingReturn: number
  completed: number
  total: number
} {
  let pendingReturn = 0
  let completed = 0
  for (const request of requests) {
    if (request.status === 'DIKELUARKAN') pendingReturn += 1
    else if (request.status === 'SELESAI') completed += 1
  }
  return { pendingReturn, completed, total: pendingReturn + completed }
}

export function filterReturnRequests(
  requests: LoanRequestReport[],
  tab: ReturnFilterTab,
  query: string,
): LoanRequestReport[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return requests.filter((request) => {
    if (!RETURN_STATUSES.includes(request.status)) return false
    if (tab !== 'ALL' && request.status !== tab) return false
    if (!normalizedQuery) return true

    const searchableParts = [
      request.id,
      request.peminjam?.namaLengkap ?? '',
      request.peminjam?.nim ?? '',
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

export type StockMovementType = 'KELUAR' | 'KEMBALI'

export type StockItemSnapshot = {
  id: string
  kode: string
  nama: string
  kategori: string
  totalStok: number
  jumlahDipinjam: number
  stokTersedia: number
}

export type StockMovementRecord = {
  id: string
  itemId: string
  loanRequestId: string
  jenis: StockMovementType
  jumlah: number
  actorId: string
  kondisi: string | null
  createdAt: string
}

export type ReturnStockDelta = {
  itemId: string
  kode: string
  nama: string
  returnedQty: number
  totalStok: number
  beforeBorrowed: number
  afterBorrowed: number
  beforeAvailable: number
  afterAvailable: number
  isVerifiedActual: boolean
}

export const MOVEMENT_TYPE_META: Record<
  StockMovementType,
  { label: string; shortLabel: string; icon: string; tone: 'warning' | 'success'; sign: '+' | '-' }
> = {
  KELUAR: {
    label: 'Barang keluar',
    shortLabel: 'Keluar',
    icon: '↗',
    tone: 'warning',
    sign: '-',
  },
  KEMBALI: {
    label: 'Barang kembali',
    shortLabel: 'Kembali',
    icon: '↙',
    tone: 'success',
    sign: '+',
  },
}

export function computeProjectedReturnStockDeltas(
  items: readonly StockItemSnapshot[],
  request: LoanRequestReport,
): ReturnStockDelta[] {
  const itemMap = new Map(items.map((item) => [item.id, item]))
  return request.barang.map((line) => {
    const stock = itemMap.get(line.itemId)
    const totalStok = stock?.totalStok ?? 0
    const beforeBorrowed = stock?.jumlahDipinjam ?? 0
    const afterBorrowed = Math.max(0, beforeBorrowed - line.jumlah)
    const beforeAvailable = stock?.stokTersedia ?? Math.max(0, totalStok - beforeBorrowed)
    const afterAvailable = stock
      ? Math.min(totalStok, beforeAvailable + line.jumlah)
      : beforeAvailable + line.jumlah

    return {
      itemId: line.itemId,
      kode: stock?.kode ?? line.kode ?? '—',
      nama: stock?.nama ?? line.nama ?? line.itemId,
      returnedQty: line.jumlah,
      totalStok,
      beforeBorrowed,
      afterBorrowed,
      beforeAvailable,
      afterAvailable,
      isVerifiedActual: false,
    }
  })
}

export function computeActualReturnStockDeltas(
  beforeItems: readonly StockItemSnapshot[],
  afterItems: readonly StockItemSnapshot[],
  request: LoanRequestReport,
): ReturnStockDelta[] {
  const beforeMap = new Map(beforeItems.map((item) => [item.id, item]))
  const afterMap = new Map(afterItems.map((item) => [item.id, item]))

  return request.barang.map((line) => {
    const before = beforeMap.get(line.itemId)
    const after = afterMap.get(line.itemId)
    const totalStok = after?.totalStok ?? before?.totalStok ?? 0
    const beforeBorrowed = before?.jumlahDipinjam ?? 0
    const afterBorrowed = after?.jumlahDipinjam ?? Math.max(0, beforeBorrowed - line.jumlah)
    const beforeAvailable = before?.stokTersedia ?? Math.max(0, totalStok - beforeBorrowed)
    const afterAvailable = after?.stokTersedia ?? Math.min(totalStok, beforeAvailable + line.jumlah)

    return {
      itemId: line.itemId,
      kode: after?.kode ?? before?.kode ?? line.kode ?? '—',
      nama: after?.nama ?? before?.nama ?? line.nama ?? line.itemId,
      returnedQty: line.jumlah,
      totalStok,
      beforeBorrowed,
      afterBorrowed,
      beforeAvailable,
      afterAvailable,
      isVerifiedActual: Boolean(before && after),
    }
  })
}

export function countMovementTotals(movements: readonly StockMovementRecord[]): {
  total: number
  keluarCount: number
  kembaliCount: number
  keluarUnits: number
  kembaliUnits: number
} {
  let keluarCount = 0
  let kembaliCount = 0
  let keluarUnits = 0
  let kembaliUnits = 0

  for (const movement of movements) {
    if (movement.jenis === 'KELUAR') {
      keluarCount += 1
      keluarUnits += movement.jumlah
    } else if (movement.jenis === 'KEMBALI') {
      kembaliCount += 1
      kembaliUnits += movement.jumlah
    }
  }

  return {
    total: movements.length,
    keluarCount,
    kembaliCount,
    keluarUnits,
    kembaliUnits,
  }
}

export function filterStockMovements(
  movements: readonly StockMovementRecord[],
  itemMap: ReadonlyMap<string, StockItemSnapshot>,
  filterType: 'ALL' | StockMovementType,
  query: string,
  loanRequestId?: string,
): StockMovementRecord[] {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')

  return movements.filter((movement) => {
    if (loanRequestId && movement.loanRequestId !== loanRequestId) return false
    if (filterType !== 'ALL' && movement.jenis !== filterType) return false
    if (!normalizedQuery) return true

    const item = itemMap.get(movement.itemId)
    const typeLabel = MOVEMENT_TYPE_META[movement.jenis]?.label ?? movement.jenis
    const haystack = [
      movement.id,
      movement.itemId,
      movement.loanRequestId,
      movement.kondisi ?? '',
      typeLabel,
      item?.nama ?? '',
      item?.kode ?? '',
      item?.kategori ?? '',
    ]
    return haystack.some((part) => part.toLocaleLowerCase('id-ID').includes(normalizedQuery))
  })
}
