import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const source = await readFile(new URL('../src/utils/returnInspection.ts', import.meta.url), 'utf8')
const transpiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText
const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`

const {
  CONDITION_META,
  MOVEMENT_TYPE_META,
  canAccessReturnPage,
  computeActualReturnStockDeltas,
  computeProjectedReturnStockDeltas,
  countMovementTotals,
  countReturnBuckets,
  createInitialInspections,
  filterReturnRequests,
  filterStockMovements,
  summarizeInspectionConditions,
  validateReturnInspections,
} = await import(moduleUrl)

function makeRequest(overrides = {}) {
  return {
    id: 'ret-1',
    userId: 'stu-1',
    tanggalMulai: '2026-12-30',
    durasiHari: 1,
    keperluan: 'Seminar UKRI',
    unitKerja: 'HIMA Informatika',
    penanggungJawab: 'Budi Santoso',
    kontakPeminjam: '081234567890',
    roomId: 'r-1',
    labId: null,
    status: 'DIKELUARKAN',
    rejectionReason: null,
    createdAt: '2026-12-19T05:00:00.000Z',
    peminjam: {
      id: 'stu-1',
      namaLengkap: 'Siti Rahma',
      email: 'siti@ukri.ac.id',
      nim: '2024001001',
      fakultasId: 'fac-fti',
      namaFakultas: 'FTI',
      programId: 'prog-if',
      namaProgram: 'Informatika',
      akunAktif: true,
    },
    ruang: { id: 'r-1', kode: '6.1', lantai: 6, nomor: 1 },
    laboratorium: null,
    kelengkapanBerkas: { suratBidang3: true, biodata: true, ktm: true },
    dokumen: [],
    barang: [
      { itemId: 'i-1', nama: 'Proyektor', kode: 'BRG-01', kategori: 'Elektronik', jumlah: 1 },
      { itemId: 'i-2', nama: 'Kabel HDMI', kode: 'BRG-02', kategori: 'Aksesori', jumlah: 2 },
    ],
    ...overrides,
  }
}

test('canAccessReturnPage allows only BAUM_STAFF', () => {
  assert.equal(canAccessReturnPage('BAUM_STAFF'), true)
  assert.equal(canAccessReturnPage('TU'), false)
  assert.equal(canAccessReturnPage('KABAG_UMUM'), false)
  assert.equal(canAccessReturnPage('KABIRO'), false)
  assert.equal(canAccessReturnPage('MAHASISWA'), false)
})

test('inspection validation enforces checkbox and required notes for damaged or missing items', () => {
  const req = makeRequest()
  const initial = createInitialInspections(req)
  assert.equal(validateReturnInspections(req, initial).length, 2)

  // Cek semua BAIK -> valid
  const allGood = {
    'i-1': { ...initial['i-1'], checked: true, condition: 'BAIK' },
    'i-2': { ...initial['i-2'], checked: true, condition: 'BAIK' },
  }
  assert.deepEqual(validateReturnInspections(req, allGood), [])
  assert.deepEqual(summarizeInspectionConditions(req, allGood), {
    checkedCount: 2,
    totalCount: 2,
    issueCount: 0,
  })

  // Rusak ringan tanpa catatan -> tidak valid
  const missingNote = {
    'i-1': { ...initial['i-1'], checked: true, condition: 'RUSAK_RINGAN', note: '   ' },
    'i-2': { ...initial['i-2'], checked: true, condition: 'HILANG', note: '' },
  }
  const issues = validateReturnInspections(req, missingNote)
  assert.equal(issues.length, 2)
  assert.match(issues[0], /catatan wajib/i)
  assert.match(issues[1], /catatan wajib/i)
  assert.deepEqual(summarizeInspectionConditions(req, missingNote), {
    checkedCount: 2,
    totalCount: 2,
    issueCount: 2,
  })

  // Rusak ringan dengan catatan -> valid
  const withNote = {
    'i-1': { ...initial['i-1'], checked: true, condition: 'RUSAK_RINGAN', note: 'Lensa buram' },
    'i-2': { ...initial['i-2'], checked: true, condition: 'HILANG', note: '1 kabel belum kembali' },
  }
  assert.deepEqual(validateReturnInspections(req, withNote), [])
})

test('countReturnBuckets and filterReturnRequests isolate return lifecycle statuses', () => {
  const requests = [
    makeRequest({ id: '1', status: 'DISETUJUI' }),
    makeRequest({ id: '2', status: 'DIKELUARKAN' }),
    makeRequest({
      id: '3',
      status: 'DIKELUARKAN',
      peminjam: { ...makeRequest().peminjam, namaLengkap: 'Bagus Prasetyo', nim: '2024008888' },
    }),
    makeRequest({ id: '4', status: 'SELESAI' }),
  ]

  assert.deepEqual(countReturnBuckets(requests), {
    pendingReturn: 2,
    completed: 1,
    total: 3,
  })
  assert.deepEqual(
    filterReturnRequests(requests, 'ALL', '').map((r) => r.id),
    ['2', '3', '4'],
  )
  assert.deepEqual(
    filterReturnRequests(requests, 'DIKELUARKAN', '2024008888').map((r) => r.id),
    ['3'],
  )
  assert.deepEqual(
    filterReturnRequests(requests, 'SELESAI', '').map((r) => r.id),
    ['4'],
  )
})

test('every return condition exposes readable label and icon', () => {
  for (const [key, meta] of Object.entries(CONDITION_META)) {
    assert.ok(meta.label.trim().length > 0, `label missing for ${key}`)
    assert.ok(meta.icon.trim().length > 0, `icon missing for ${key}`)
  }
})

test('projected and actual stock deltas reflect stokTersedia increase after return', () => {
  const req = makeRequest()
  const beforeItems = [
    {
      id: 'i-1',
      kode: 'BRG-01',
      nama: 'Proyektor',
      kategori: 'Elektronik',
      totalStok: 5,
      jumlahDipinjam: 2,
      stokTersedia: 3,
    },
    {
      id: 'i-2',
      kode: 'BRG-02',
      nama: 'Kabel HDMI',
      kategori: 'Aksesori',
      totalStok: 10,
      jumlahDipinjam: 4,
      stokTersedia: 6,
    },
  ]

  const projected = computeProjectedReturnStockDeltas(beforeItems, req)
  assert.equal(projected[0].beforeAvailable, 3)
  assert.equal(projected[0].afterAvailable, 4)
  assert.equal(projected[0].beforeBorrowed, 2)
  assert.equal(projected[0].afterBorrowed, 1)
  assert.equal(projected[0].isVerifiedActual, false)

  const afterItems = [
    { ...beforeItems[0], jumlahDipinjam: 1, stokTersedia: 4 },
    { ...beforeItems[1], jumlahDipinjam: 2, stokTersedia: 8 },
  ]
  const actual = computeActualReturnStockDeltas(beforeItems, afterItems, req)
  assert.equal(actual[1].beforeAvailable, 6)
  assert.equal(actual[1].afterAvailable, 8)
  assert.equal(actual[1].isVerifiedActual, true)
})

test('countMovementTotals and filterStockMovements handle KELUAR and KEMBALI records', () => {
  const itemMap = new Map([
    [
      'i-1',
      {
        id: 'i-1',
        kode: 'BRG-01',
        nama: 'Proyektor',
        kategori: 'Elektronik',
        totalStok: 5,
        jumlahDipinjam: 1,
        stokTersedia: 4,
      },
    ],
    [
      'i-2',
      {
        id: 'i-2',
        kode: 'BRG-02',
        nama: 'Kabel HDMI',
        kategori: 'Aksesori',
        totalStok: 10,
        jumlahDipinjam: 2,
        stokTersedia: 8,
      },
    ],
  ])
  const movements = [
    {
      id: 'm-1',
      itemId: 'i-1',
      loanRequestId: 'ret-1',
      jenis: 'KELUAR',
      jumlah: 1,
      actorId: 'staff-1',
      kondisi: null,
      createdAt: '2026-12-19T08:00:00.000Z',
    },
    {
      id: 'm-2',
      itemId: 'i-1',
      loanRequestId: 'ret-1',
      jenis: 'KEMBALI',
      jumlah: 1,
      actorId: 'staff-1',
      kondisi: 'Baik',
      createdAt: '2026-12-19T12:00:00.000Z',
    },
    {
      id: 'm-3',
      itemId: 'i-2',
      loanRequestId: 'ret-2',
      jenis: 'KEMBALI',
      jumlah: 2,
      actorId: 'staff-1',
      kondisi: null,
      createdAt: '2026-12-19T12:30:00.000Z',
    },
  ]

  assert.deepEqual(countMovementTotals(movements), {
    total: 3,
    keluarCount: 1,
    kembaliCount: 2,
    keluarUnits: 1,
    kembaliUnits: 3,
  })
  assert.equal(filterStockMovements(movements, itemMap, 'KEMBALI', '').length, 2)
  assert.equal(filterStockMovements(movements, itemMap, 'KELUAR', '').length, 1)
  assert.equal(filterStockMovements(movements, itemMap, 'ALL', 'hdmi').length, 1)
  assert.equal(filterStockMovements(movements, itemMap, 'ALL', '', 'ret-1').length, 2)
  assert.equal(MOVEMENT_TYPE_META.KEMBALI.sign, '+')
  assert.equal(MOVEMENT_TYPE_META.KELUAR.sign, '-')
})
