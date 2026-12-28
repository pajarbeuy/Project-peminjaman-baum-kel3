import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const sourceUrl = new URL('../src/utils/loanApproval.ts', import.meta.url)
const tsSource = await readFile(sourceUrl, 'utf8')
const transpiled = ts.transpileModule(tsSource, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText
const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`

const {
  MAX_REJECTION_REASON_LENGTH,
  STATUS_META,
  buildLoanActionBody,
  filterLoanRequests,
  getApprovalNavLabel,
  getAvailableActions,
  getDocumentDownloadEndpoint,
  getRejectAction,
  getRejectReasonPresets,
  getReviewDetailEndpoint,
  getReviewListEndpoint,
  getTuChecklistIssues,
  isActionableForRole,
  isStaffReviewerRole,
  sanitizeLoanDocumentList,
  sanitizeLoanDocumentMeta,
  validateRejectionReason,
} = await import(moduleUrl)

function makeRequest(overrides = {}) {
  return {
    id: 'req-123',
    userId: 'stu-1',
    tanggalMulai: '2026-12-30',
    durasiHari: 2,
    keperluan: 'Seminar teknologi kampus',
    unitKerja: 'HIMA Informatika',
    penanggungJawab: 'Budi Santoso',
    kontakPeminjam: '081234567890',
    roomId: 'room-1',
    labId: null,
    status: 'DIAJUKAN',
    rejectionReason: null,
    createdAt: '2026-12-19T05:00:00.000Z',
    peminjam: {
      id: 'stu-1',
      namaLengkap: 'Siti Rahma',
      email: 'siti@ukri.ac.id',
      nim: '2024001001',
      fakultasId: 'fac-fti',
      namaFakultas: 'Fakultas Teknik & Informatika',
      programId: 'prog-if',
      namaProgram: 'Informatika',
      akunAktif: true,
    },
    ruang: { id: 'room-1', kode: '6.1', lantai: 6, nomor: 1 },
    laboratorium: null,
    kelengkapanBerkas: { suratBidang3: true, biodata: true, ktm: true },
    dokumen: [],
    barang: [{ itemId: 'item-1', nama: 'Proyektor', kode: 'BRG-001', kategori: 'Elektronik', jumlah: 1 }],
    ...overrides,
  }
}

test('role visibility distinguishes staff reviewers from students', () => {
  assert.equal(isStaffReviewerRole('TU'), true)
  assert.equal(isStaffReviewerRole('BAUM_STAFF'), true)
  assert.equal(isStaffReviewerRole('KABAG_UMUM'), true)
  assert.equal(isStaffReviewerRole('KABIRO'), true)
  assert.equal(isStaffReviewerRole('MAHASISWA'), false)

  assert.equal(getApprovalNavLabel('TU'), 'Verifikasi pengajuan')
  assert.equal(getApprovalNavLabel('BAUM_STAFF'), 'Konfirmasi pengajuan')
  assert.equal(getApprovalNavLabel('KABAG_UMUM'), 'Konfirmasi pengajuan')
  assert.equal(getApprovalNavLabel('KABIRO'), 'Pantau pengajuan')
})

test('endpoint routing isolates TU and BAUM APIs and private document downloads', () => {
  assert.equal(getReviewListEndpoint('TU'), '/loan-requests/tu/faculty')
  assert.equal(getReviewListEndpoint('BAUM_STAFF'), '/loan-requests/baum')
  assert.equal(getReviewListEndpoint('KABAG_UMUM'), '/loan-requests/baum')
  assert.equal(getReviewListEndpoint('KABIRO'), '/loan-requests/baum')

  assert.equal(getReviewDetailEndpoint('TU', 'req/1'), '/loan-requests/tu/faculty/req%2F1')
  assert.equal(getReviewDetailEndpoint('BAUM_STAFF', 'req/1'), '/loan-requests/baum/req%2F1')

  assert.equal(
    getDocumentDownloadEndpoint('TU', 'req-1', 'doc-1'),
    '/loan-requests/req-1/documents/doc-1',
  )
  assert.equal(
    getDocumentDownloadEndpoint('BAUM_STAFF', 'req-1', 'doc-1'),
    '/loan-requests/baum/req-1/documents/doc-1',
  )
})

test('TU can verify complete DIAJUKAN request and reject with reason only on DIAJUKAN', () => {
  const complete = makeRequest({ status: 'DIAJUKAN' })
  assert.deepEqual(getTuChecklistIssues(complete), [])

  const actions = getAvailableActions('TU', complete)
  assert.deepEqual(actions.map((a) => a.key), ['verify', 'reject'])
  assert.equal(actions[0].endpoint, '/loan-requests/req-123/verify-tu')
  assert.equal(actions[0].disabled, false)
  assert.equal(actions[1].endpoint, '/loan-requests/req-123/reject')
  assert.equal(actions[1].requiresReason, true)

  const missingDocs = makeRequest({
    status: 'DIAJUKAN',
    kelengkapanBerkas: { suratBidang3: true, biodata: true, ktm: false },
    peminjam: { ...makeRequest().peminjam, nim: ' ', akunAktif: false },
  })
  const incompleteActions = getAvailableActions('TU', missingDocs)
  assert.equal(incompleteActions[0].disabled, true)
  assert.match(incompleteActions[0].disabledReason, /KTM/i)
  assert.match(incompleteActions[0].disabledReason, /NIM/i)
  assert.match(incompleteActions[0].disabledReason, /tidak aktif/i)
  assert.equal(incompleteActions[1].disabled, false)

  for (const status of ['DIVERIFIKASI_TU', 'DIPROSES_BAUM', 'DISETUJUI', 'DIKELUARKAN', 'SELESAI', 'DITOLAK']) {
    assert.deepEqual(getAvailableActions('TU', makeRequest({ status })), [])
  }
})

test('BAUM_STAFF gets exact lifecycle actions without invalid transitions', () => {
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DRAFT' })),
    [],
  )
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DIAJUKAN' })),
    [],
  )
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DIVERIFIKASI_TU' })).map((a) => a.key),
    ['process', 'reject'],
  )
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DIPROSES_BAUM' })).map((a) => a.key),
    ['reject'],
  )
  const baumReject = getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DIPROSES_BAUM' }))[0]
  assert.equal(baumReject.endpoint, '/loan-requests/req-123/reject')
  assert.deepEqual(buildLoanActionBody(baumReject, 'Stok habis'), { alasan: 'Stok habis' })
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DISETUJUI' })).map((a) => a.key),
    ['handover'],
  )
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DIKELUARKAN' })).map((a) => a.key),
    ['return'],
  )
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'SELESAI' })),
    [],
  )
  assert.deepEqual(
    getAvailableActions('BAUM_STAFF', makeRequest({ status: 'DITOLAK' })),
    [],
  )
})

test('KABAG_UMUM only acts on DIPROSES_BAUM via baum-decision and KABIRO is always read-only', () => {
  const kabagActions = getAvailableActions('KABAG_UMUM', makeRequest({ status: 'DIPROSES_BAUM' }))
  assert.deepEqual(
    kabagActions.map((a) => a.key),
    ['approve', 'reject'],
  )
  assert.equal(kabagActions[0].endpoint, '/loan-requests/req-123/baum-decision')
  assert.deepEqual(buildLoanActionBody(kabagActions[0]), { keputusan: 'SETUJU' })
  assert.equal(kabagActions[1].endpoint, '/loan-requests/req-123/baum-decision')
  assert.deepEqual(buildLoanActionBody(kabagActions[1], 'Bentrok jadwal'), {
    keputusan: 'TOLAK',
    alasan: 'Bentrok jadwal',
  })
  for (const status of ['DRAFT', 'DIAJUKAN', 'DIVERIFIKASI_TU', 'DISETUJUI', 'DIKELUARKAN', 'SELESAI', 'DITOLAK']) {
    assert.deepEqual(getAvailableActions('KABAG_UMUM', makeRequest({ status })), [])
  }
  for (const status of Object.keys(STATUS_META)) {
    assert.deepEqual(getAvailableActions('KABIRO', makeRequest({ status })), [])
    assert.equal(isActionableForRole('KABIRO', makeRequest({ status })), false)
  }
})

test('filterLoanRequests filters by status, actionable state, and search keyword', () => {
  const dataset = [
    makeRequest({ id: 'r1', status: 'DIVERIFIKASI_TU' }),
    makeRequest({
      id: 'r2',
      status: 'DIPROSES_BAUM',
      peminjam: { ...makeRequest().peminjam, namaLengkap: 'Andi Wijaya', nim: '2024009999' },
      unitKerja: 'BEM UKRI',
      ruang: null,
      laboratorium: { id: 'lab-1', kode: 'LAB-SI', nama: 'Lab Sistem Informasi', pengelola: 'FIKSI' },
      barang: [{ itemId: 'item-2', nama: 'Mikrofon Wireless', kode: 'BRG-002', kategori: 'Audio', jumlah: 2 }],
    }),
    makeRequest({ id: 'r3', status: 'SELESAI', unitKerja: 'UKM Musik' }),
  ]

  assert.equal(filterLoanRequests(dataset, 'BAUM_STAFF', 'ALL', '').length, 3)
  assert.deepEqual(
    filterLoanRequests(dataset, 'BAUM_STAFF', 'ACTIONABLE', '').map((r) => r.id),
    ['r1', 'r2'],
  )
  assert.deepEqual(
    filterLoanRequests(dataset, 'KABAG_UMUM', 'ACTIONABLE', '').map((r) => r.id),
    ['r2'],
  )
  assert.deepEqual(
    filterLoanRequests(dataset, 'BAUM_STAFF', 'ALL', '2024009999').map((r) => r.id),
    ['r2'],
  )
  assert.deepEqual(
    filterLoanRequests(dataset, 'BAUM_STAFF', 'ALL', 'lab sistem').map((r) => r.id),
    ['r2'],
  )
  assert.deepEqual(
    filterLoanRequests(dataset, 'BAUM_STAFF', 'ALL', 'mikrofon').map((r) => r.id),
    ['r2'],
  )
  assert.deepEqual(
    filterLoanRequests(dataset, 'BAUM_STAFF', 'ALL', 'ruang 6.1').map((r) => r.id),
    ['r1', 'r3'],
  )
  assert.deepEqual(
    filterLoanRequests(dataset, 'BAUM_STAFF', 'SELESAI', 'musik').map((r) => r.id),
    ['r3'],
  )
})

test('every status exposes both readable text and non-color icon indicator', () => {
  for (const [status, meta] of Object.entries(STATUS_META)) {
    assert.ok(meta.label.trim().length > 0, `label missing for ${status}`)
    assert.ok(meta.shortLabel.trim().length > 0, `shortLabel missing for ${status}`)
    assert.ok(meta.icon.trim().length > 0, `icon missing for ${status}`)
  }
})

test('getRejectAction returns reject action only for authorized roles and statuses', () => {
  assert.equal(getRejectAction('TU', makeRequest({ status: 'DIAJUKAN' }))?.key, 'reject')
  assert.equal(getRejectAction('TU', makeRequest({ status: 'DIVERIFIKASI_TU' })), null)

  assert.equal(getRejectAction('BAUM_STAFF', makeRequest({ status: 'DIVERIFIKASI_TU' }))?.key, 'reject')
  assert.equal(getRejectAction('BAUM_STAFF', makeRequest({ status: 'DIPROSES_BAUM' }))?.key, 'reject')
  assert.equal(getRejectAction('BAUM_STAFF', makeRequest({ status: 'DISETUJUI' })), null)
  assert.equal(getRejectAction('BAUM_STAFF', makeRequest({ status: 'DIKELUARKAN' })), null)
  assert.equal(getRejectAction('BAUM_STAFF', makeRequest({ status: 'SELESAI' })), null)
  assert.equal(getRejectAction('BAUM_STAFF', makeRequest({ status: 'DITOLAK' })), null)

  assert.equal(getRejectAction('KABAG_UMUM', makeRequest({ status: 'DIPROSES_BAUM' }))?.key, 'reject')
  assert.equal(getRejectAction('KABAG_UMUM', makeRequest({ status: 'DIVERIFIKASI_TU' })), null)

  assert.equal(getRejectAction('KABIRO', makeRequest({ status: 'DIPROSES_BAUM' })), null)
  assert.equal(getRejectAction('MAHASISWA', makeRequest({ status: 'DIAJUKAN' })), null)
})

test('validateRejectionReason enforces required text and max length', () => {
  assert.match(validateRejectionReason(''), /wajib/i)
  assert.match(validateRejectionReason('   \n\t  '), /wajib/i)
  assert.match(validateRejectionReason('a'.repeat(MAX_REJECTION_REASON_LENGTH + 1)), /maksimal/i)
  assert.equal(validateRejectionReason('a'.repeat(MAX_REJECTION_REASON_LENGTH)), null)
  assert.equal(validateRejectionReason('Berkas surat izin belum ditandatangani.'), null)
})

test('getRejectReasonPresets provides role-appropriate presets', () => {
  assert.ok(getRejectReasonPresets('TU').length > 0)
  assert.ok(getRejectReasonPresets('BAUM_STAFF').length > 0)
  assert.ok(getRejectReasonPresets('KABAG_UMUM').length > 0)
  assert.deepEqual(getRejectReasonPresets('KABIRO'), [])
  assert.deepEqual(getRejectReasonPresets('MAHASISWA'), [])
})

test('CR-03: sanitizeLoanDocumentMeta & sanitizeLoanDocumentList membuang storagePath dan field internal', () => {
  const rawDoc = {
    id: 'doc-1',
    loanRequestId: 'req-123',
    jenis: 'SURAT_BIDANG_3',
    namaAsli: 'surat-izin.pdf',
    mimeType: 'application/pdf',
    ukuran: 2048,
    storagePath: '/var/app/storage/private/documents/secret-uuid.pdf',
    internalChecksum: 'sha256:abc',
    createdAt: '2026-12-23T08:00:00.000Z',
  }

  const sanitized = sanitizeLoanDocumentMeta(rawDoc)
  assert.deepEqual(sanitized, {
    id: 'doc-1',
    jenis: 'SURAT_BIDANG_3',
    namaAsli: 'surat-izin.pdf',
    mimeType: 'application/pdf',
    ukuran: 2048,
    createdAt: '2026-12-23T08:00:00.000Z',
  })
  assert.equal('storagePath' in sanitized, false)
  assert.equal('internalChecksum' in sanitized, false)
  assert.equal(sanitizeLoanDocumentMeta({ id: 'bad', jenis: 'UNKNOWN' }), null)

  const list = sanitizeLoanDocumentList([rawDoc, null, { id: 'bad' }])
  assert.equal(list.length, 1)
  assert.equal('storagePath' in list[0], false)
})
