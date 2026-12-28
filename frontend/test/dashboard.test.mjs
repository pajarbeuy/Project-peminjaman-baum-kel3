import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function toDataUrl(code) {
  return `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`
}

const loanApprovalSource = await readFile(
  new URL('../src/utils/loanApproval.ts', import.meta.url),
  'utf8',
)
const loanApprovalUrl = toDataUrl(
  ts.transpileModule(loanApprovalSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText,
)

const securitySource = await readFile(
  new URL('../src/utils/security.ts', import.meta.url),
  'utf8',
)
const securityUrl = toDataUrl(
  ts.transpileModule(securitySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText,
)

const dashboardSource = await readFile(
  new URL('../src/utils/dashboard.ts', import.meta.url),
  'utf8',
)
const dashboardJs = ts
  .transpileModule(dashboardSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText
  .replace(/(['"])\.\/loanApproval\1/g, JSON.stringify(loanApprovalUrl))
  .replace(/(['"])\.\/security\1/g, JSON.stringify(securityUrl))

const {
  buildLoanStatusDistribution,
  canViewDashboard,
  computeDashboardMetrics,
  getBorrowedItems,
  getDashboardLoansEndpoint,
  getDashboardScopeLabel,
  getInconsistentStockItems,
  getStockLevel,
  getStockWatchlist,
  getTodayIsoDate,
  groupItemsByCategory,
  groupRoomsByFloor,
} = await import(toDataUrl(dashboardJs))

test('canViewDashboard hides dashboard from MAHASISWA and allows staff roles', () => {
  assert.equal(canViewDashboard('MAHASISWA'), false)
  assert.equal(canViewDashboard('TU'), true)
  assert.equal(canViewDashboard('BAUM_STAFF'), true)
  assert.equal(canViewDashboard('KABAG_UMUM'), true)
  assert.equal(canViewDashboard('KABIRO'), true)
})

test('dashboard loans endpoint and scope label isolate each role', () => {
  assert.equal(getDashboardLoansEndpoint('MAHASISWA'), '/loan-requests/mine')
  assert.equal(getDashboardLoansEndpoint('TU'), '/loan-requests/tu/faculty')
  assert.equal(getDashboardLoansEndpoint('BAUM_STAFF'), '/loan-requests/baum')
  assert.equal(getDashboardLoansEndpoint('KABAG_UMUM'), '/loan-requests/baum')
  assert.equal(getDashboardLoansEndpoint('KABIRO'), '/loan-requests/baum')

  assert.equal(getDashboardScopeLabel('MAHASISWA'), 'Pengajuan Anda')
  assert.equal(getDashboardScopeLabel('TU'), 'Fakultas Anda')
  assert.equal(getDashboardScopeLabel('BAUM_STAFF'), 'Antrean BAUM')
})

test('computeDashboardMetrics aggregates rooms, labs, physical stock, and loans', () => {
  const rooms = [
    { id: 'r1', kode: '6.1', lantai: 6, nomor: 1, isActive: true, status: 'Tersedia' },
    { id: 'r2', kode: '6.2', lantai: 6, nomor: 2, isActive: true, status: 'Sedang Digunakan' },
    { id: 'r3', kode: '7.1', lantai: 7, nomor: 1, isActive: false, status: 'Tidak Tersedia' },
  ]
  const labs = [
    { id: 'l1', kode: 'LAB-1', nama: 'Lab SI', pengelola: 'FIKSI' },
    { id: 'l2', kode: 'LAB-2', nama: 'Lab IF', pengelola: 'FTI' },
  ]
  const items = [
    { id: 'i1', kode: 'B1', nama: 'Proyektor', kategori: 'Elektronik', totalStok: 10, jumlahDipinjam: 4, stokTersedia: 6 },
    { id: 'i2', kode: 'B2', nama: 'Kabel HDMI', kategori: 'Aksesori', totalStok: 5, jumlahDipinjam: 4, stokTersedia: 1 },
    { id: 'i3', kode: 'B3', nama: 'Kursi Lipat', kategori: 'Furnitur', totalStok: 20, jumlahDipinjam: 20, stokTersedia: 0 },
  ]
  const loans = [
    { id: 'p1', status: 'DIAJUKAN', roomId: 'r1', labId: null },
    { id: 'p2', status: 'DIKELUARKAN', roomId: null, labId: 'l1' },
    { id: 'p3', status: 'DISETUJUI', roomId: null, labId: 'l2' },
    { id: 'p4', status: 'SELESAI', roomId: 'r2', labId: null },
  ]

  const metrics = computeDashboardMetrics(rooms, labs, items, loans)
  assert.deepEqual(metrics, {
    totalRooms: 3,
    roomsAvailable: 1,
    roomsInUse: 1,
    roomsUnavailable: 1,
    totalLabs: 2,
    labsInUse: 1,
    totalStockUnits: 35,
    totalBorrowedUnits: 28,
    totalAvailableUnits: 7,
    borrowedItemTypes: 3,
    lowStockCount: 1,
    outOfStockCount: 1,
    totalLoans: 4,
    activeLoansCount: 3,
  })
})

test('groupRoomsByFloor groups and sorts floors ascending with status counts', () => {
  const floors = groupRoomsByFloor([
    { id: 'r1', kode: '7.1', lantai: 7, nomor: 1, status: 'Tersedia' },
    { id: 'r2', kode: '6.1', lantai: 6, nomor: 1, status: 'Sedang Digunakan' },
    { id: 'r3', kode: '6.2', lantai: 6, nomor: 2, status: 'Tersedia' },
  ])
  assert.deepEqual(floors, [
    { lantai: 6, total: 2, available: 1, inUse: 1, unavailable: 0 },
    { lantai: 7, total: 1, available: 1, inUse: 0, unavailable: 0 },
  ])
})

test('groupItemsByCategory, getBorrowedItems, and getStockWatchlist order accurately', () => {
  const items = [
    { id: '1', kode: 'A', nama: 'Mic', kategori: 'Audio', totalStok: 6, jumlahDipinjam: 0, stokTersedia: 6 },
    { id: '2', kode: 'B', nama: 'Speaker', kategori: 'Audio', totalStok: 4, jumlahDipinjam: 3, stokTersedia: 1 },
    { id: '3', kode: 'C', nama: 'Proyektor', kategori: 'Visual', totalStok: 12, jumlahDipinjam: 5, stokTersedia: 7 },
  ]

  const cats = groupItemsByCategory(items)
  assert.equal(cats[0].kategori, 'Visual')
  assert.equal(cats[1].kategori, 'Audio')
  assert.equal(cats[1].totalStok, 10)
  assert.equal(cats[1].jumlahDipinjam, 3)
  assert.equal(cats[1].stokTersedia, 7)

  assert.deepEqual(getBorrowedItems(items).map((i) => i.id), ['3', '2'])
  assert.deepEqual(getStockWatchlist(items).map((i) => i.id), ['2', '1', '3'])
})

test('getStockLevel classifies HABIS, MENIPIS, and AMAN with text and icon', () => {
  assert.equal(getStockLevel({ totalStok: 10, stokTersedia: 0 }).level, 'HABIS')
  assert.equal(getStockLevel({ totalStok: 10, stokTersedia: 2 }).level, 'MENIPIS')
  assert.equal(getStockLevel({ totalStok: 10, stokTersedia: 8 }).level, 'AMAN')
  assert.ok(getStockLevel({ totalStok: 10, stokTersedia: 0 }).icon.length > 0)
  assert.ok(getStockLevel({ totalStok: 10, stokTersedia: 2 }).label.length > 0)
})

test('buildLoanStatusDistribution returns ordered non-zero bars with percentages', () => {
  const bars = buildLoanStatusDistribution([
    { id: '1', status: 'DISETUJUI', roomId: null, labId: null },
    { id: '2', status: 'DISETUJUI', roomId: null, labId: null },
    { id: '3', status: 'DIAJUKAN', roomId: null, labId: null },
    { id: '4', status: 'SELESAI', roomId: null, labId: null },
  ])
  assert.deepEqual(
    bars.map((b) => ({ status: b.status, count: b.count, percent: b.percent })),
    [
      { status: 'DIAJUKAN', count: 1, percent: 25 },
      { status: 'DISETUJUI', count: 2, percent: 50 },
      { status: 'SELESAI', count: 1, percent: 25 },
    ],
  )
  assert.deepEqual(buildLoanStatusDistribution([]), [])
})

test('CR-08 & CR-02: getTodayIsoDate memakai WIB dan getInconsistentStockItems mendeteksi anomali stok', () => {
  assert.equal(getTodayIsoDate(new Date('2026-12-27T17:30:00.000Z')), '2026-12-28')

  const anomalies = getInconsistentStockItems([
    { id: 'ok', kode: 'A', nama: 'Mic', kategori: 'Audio', totalStok: 5, jumlahDipinjam: 2, stokTersedia: 3 },
    { id: 'neg', kode: 'B', nama: 'Proyektor', kategori: 'Visual', totalStok: 2, jumlahDipinjam: 2, stokTersedia: -1 },
  ])
  assert.deepEqual(anomalies.map((item) => item.id), ['neg'])
})
