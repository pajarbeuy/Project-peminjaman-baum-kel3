import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const handoverSource = await readFile(new URL('../src/utils/handover.ts', import.meta.url), 'utf8')
const handoverJs = ts.transpileModule(handoverSource, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText
const moduleUrl = `data:text/javascript;base64,${Buffer.from(handoverJs, 'utf8').toString('base64')}`

const {
  INITIAL_HANDOVER_CHECKLIST,
  canAccessHandover,
  countHandoverBuckets,
  filterHandoverRequests,
  getMissingHandoverChecks,
  isHandoverChecklistComplete,
} = await import(moduleUrl)

function makeRequest(overrides = {}) {
  return {
    id: 'req-1',
    userId: 'stu-1',
    tanggalMulai: '2026-12-30',
    durasiHari: 1,
    keperluan: 'Seminar UKRI',
    unitKerja: 'HIMA Informatika',
    penanggungJawab: 'Budi Santoso',
    kontakPeminjam: '081234567890',
    roomId: 'r-1',
    labId: null,
    status: 'DISETUJUI',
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
    barang: [{ itemId: 'i-1', nama: 'Proyektor', kode: 'BRG-01', kategori: 'Elektronik', jumlah: 1 }],
    ...overrides,
  }
}

test('canAccessHandover allows only BAUM_STAFF', () => {
  assert.equal(canAccessHandover('BAUM_STAFF'), true)
  assert.equal(canAccessHandover('TU'), false)
  assert.equal(canAccessHandover('KABAG_UMUM'), false)
  assert.equal(canAccessHandover('KABIRO'), false)
  assert.equal(canAccessHandover('MAHASISWA'), false)
})

test('handover checklist requires PDF, identity/KTM, and item checks', () => {
  assert.equal(isHandoverChecklistComplete(INITIAL_HANDOVER_CHECKLIST), false)
  assert.equal(getMissingHandoverChecks(INITIAL_HANDOVER_CHECKLIST).length, 3)

  const partial = {
    approvalLetterVerified: true,
    identityVerified: false,
    itemsChecked: true,
  }
  assert.equal(isHandoverChecklistComplete(partial), false)
  assert.deepEqual(getMissingHandoverChecks(partial), ['Verifikasi identitas / KTM peminjam'])

  const complete = {
    approvalLetterVerified: true,
    identityVerified: true,
    itemsChecked: true,
  }
  assert.equal(isHandoverChecklistComplete(complete), true)
  assert.deepEqual(getMissingHandoverChecks(complete), [])
})

test('countHandoverBuckets counts only handover-lifecycle statuses', () => {
  const requests = [
    makeRequest({ id: '1', status: 'DIAJUKAN' }),
    makeRequest({ id: '2', status: 'DIVERIFIKASI_TU' }),
    makeRequest({ id: '3', status: 'DIPROSES_BAUM' }),
    makeRequest({ id: '4', status: 'DISETUJUI' }),
    makeRequest({ id: '5', status: 'DISETUJUI' }),
    makeRequest({ id: '6', status: 'DIKELUARKAN' }),
    makeRequest({ id: '7', status: 'SELESAI' }),
    makeRequest({ id: '8', status: 'DITOLAK' }),
  ]

  assert.deepEqual(countHandoverBuckets(requests), {
    readyForHandover: 2,
    checkedOut: 1,
    completed: 1,
    total: 4,
  })
})

test('filterHandoverRequests filters by handover statuses, tab, and keyword', () => {
  const requests = [
    makeRequest({ id: 'h1', status: 'DIPROSES_BAUM' }),
    makeRequest({ id: 'h2', status: 'DISETUJUI', peminjam: { ...makeRequest().peminjam, namaLengkap: 'Dina Lestari', nim: '2024002222' } }),
    makeRequest({
      id: 'h3',
      status: 'DIKELUARKAN',
      ruang: null,
      laboratorium: { id: 'l-1', kode: 'LAB-1', nama: 'Lab Jaringan', pengelola: 'FTI' },
      barang: [{ itemId: 'i-2', nama: 'Kabel HDMI', kode: 'BRG-02', kategori: 'Aksesori', jumlah: 2 }],
    }),
    makeRequest({ id: 'h4', status: 'SELESAI' }),
  ]

  assert.deepEqual(
    filterHandoverRequests(requests, 'ALL', '').map((r) => r.id),
    ['h2', 'h3', 'h4'],
  )
  assert.deepEqual(
    filterHandoverRequests(requests, 'DISETUJUI', '').map((r) => r.id),
    ['h2'],
  )
  assert.deepEqual(
    filterHandoverRequests(requests, 'ALL', '2024002222').map((r) => r.id),
    ['h2'],
  )
  assert.deepEqual(
    filterHandoverRequests(requests, 'ALL', 'kabel hdmi').map((r) => r.id),
    ['h3'],
  )
  assert.deepEqual(
    filterHandoverRequests(requests, 'ALL', 'lab jaringan').map((r) => r.id),
    ['h3'],
  )
})
