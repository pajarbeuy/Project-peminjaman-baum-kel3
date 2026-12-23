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
const loanApprovalJs = ts.transpileModule(loanApprovalSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const loanApprovalUrl = toDataUrl(loanApprovalJs)

const historySource = await readFile(
  new URL('../src/utils/studentLoanHistory.ts', import.meta.url),
  'utf8',
)
const historyJs = ts
  .transpileModule(historySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText.replace(/(['"])\.\/loanApproval\1/g, JSON.stringify(loanApprovalUrl))

const { STATUS_META } = await import(loanApprovalUrl)
const {
  buildApprovalLetterFilename,
  buildLetterReferenceNumber,
  buildStudentNotifications,
  createEditDraftFromLoan,
  filterStudentLoans,
  getApprovalLetterEndpoint,
  getLoanLockMessage,
  getNotificationKey,
  getStudentStageGuidance,
  isApprovalLetterAvailable,
  isLoanEditableByStudent,
  resolveStudentResourceLabel,
  validateLoanEditDraft,
} = await import(toDataUrl(historyJs))

const lookup = {
  rooms: new Map([['room-6-1', { kode: '6.1', lantai: 6 }]]),
  labs: new Map([['lab-si', { nama: 'Lab Sistem Informasi', kode: 'LAB-SI' }]]),
}

function makeLoan(overrides = {}) {
  return {
    id: 'loan-1',
    userId: 'stu-1',
    tanggalMulai: '2026-12-30',
    durasiHari: 2,
    keperluan: 'Seminar Himpunan Mahasiswa',
    unitKerja: 'HIMA Informatika',
    penanggungJawab: 'Rina Saputri',
    kontakPeminjam: '081234567890',
    roomId: 'room-6-1',
    labId: null,
    status: 'DIAJUKAN',
    rejectionReason: null,
    createdAt: '2026-12-18T08:00:00.000Z',
    ...overrides,
  }
}

test('buildStudentNotifications excludes DRAFT and DIAJUKAN and includes TU/BAUM statuses', () => {
  const loans = [
    makeLoan({ id: 'l-draft', status: 'DRAFT' }),
    makeLoan({ id: 'l-submitted', status: 'DIAJUKAN' }),
    makeLoan({ id: 'l-tu', status: 'DIVERIFIKASI_TU', createdAt: '2026-12-19T01:00:00.000Z' }),
    makeLoan({ id: 'l-baum', status: 'DIPROSES_BAUM', createdAt: '2026-12-19T02:00:00.000Z' }),
    makeLoan({ id: 'l-ok', status: 'DISETUJUI', createdAt: '2026-12-19T03:00:00.000Z' }),
    makeLoan({
      id: 'l-rej',
      status: 'DITOLAK',
      rejectionReason: 'Jadwal bentrok dengan UAS',
      createdAt: '2026-12-19T04:00:00.000Z',
    }),
  ]

  const notifs = buildStudentNotifications(loans, new Set(), lookup)
  assert.equal(notifs.length, 4)
  assert.equal(notifs.some((n) => n.loanId === 'l-draft' || n.loanId === 'l-submitted'), false)

  const byId = new Map(notifs.map((n) => [n.loanId, n]))
  assert.equal(byId.get('l-tu').actorLabel, 'TU Fakultas')
  assert.equal(byId.get('l-baum').actorLabel, 'BAUM')
  assert.equal(byId.get('l-ok').actorLabel, 'BAUM')
  assert.match(byId.get('l-ok').title, /disetujui/i)
  assert.match(byId.get('l-rej').message, /Jadwal bentrok dengan UAS/)
})

test('notifications track read state per loan status and prioritize unread items first', () => {
  const loans = [
    makeLoan({ id: 'loan-a', status: 'DIVERIFIKASI_TU', createdAt: '2026-12-19T10:00:00.000Z' }),
    makeLoan({ id: 'loan-b', status: 'DISETUJUI', createdAt: '2026-12-19T08:00:00.000Z' }),
  ]

  const readKeys = new Set([getNotificationKey('loan-a', 'DIVERIFIKASI_TU')])
  const firstPass = buildStudentNotifications(loans, readKeys, lookup)
  assert.equal(firstPass[0].loanId, 'loan-b')
  assert.equal(firstPass[0].unread, true)
  assert.equal(firstPass[1].loanId, 'loan-a')
  assert.equal(firstPass[1].unread, false)

  // Saat status loan-a berubah ke DISETUJUI, notifikasi baru harus kembali unread.
  const progressed = [
    makeLoan({ id: 'loan-a', status: 'DISETUJUI', createdAt: '2026-12-19T10:00:00.000Z' }),
    loans[1],
  ]
  const secondPass = buildStudentNotifications(progressed, readKeys, lookup)
  assert.equal(secondPass[0].loanId, 'loan-a')
  assert.equal(secondPass[0].unread, true)
})

test('resolveStudentResourceLabel resolves room, lab, and safe fallback labels', () => {
  assert.equal(resolveStudentResourceLabel({ roomId: 'room-6-1', labId: null }, lookup), 'Ruang 6.1 · Lt. 6')
  assert.equal(
    resolveStudentResourceLabel({ roomId: null, labId: 'lab-si' }, lookup),
    'Lab Sistem Informasi · LAB-SI',
  )
  assert.equal(resolveStudentResourceLabel({ roomId: 'missing', labId: null }, lookup), 'Ruang kelas')
  assert.equal(resolveStudentResourceLabel({ roomId: null, labId: 'missing' }, lookup), 'Laboratorium')
  assert.equal(resolveStudentResourceLabel({ roomId: null, labId: null }, lookup), 'Sarana belum tercatat')
})

test('filterStudentLoans supports group filters, exact statuses, and keyword search', () => {
  const loans = [
    makeLoan({ id: 'a1', status: 'DIAJUKAN', keperluan: 'Rapat kerja HIMTI' }),
    makeLoan({
      id: 'a2',
      status: 'DIVERIFIKASI_TU',
      keperluan: 'Workshop UI/UX',
      roomId: null,
      labId: 'lab-si',
    }),
    makeLoan({ id: 'a3', status: 'DISETUJUI', keperluan: 'Lomba debat' }),
    makeLoan({ id: 'a4', status: 'DIKELUARKAN', keperluan: 'Pentas seni' }),
    makeLoan({ id: 'a5', status: 'SELESAI', keperluan: 'Pelatihan kader' }),
    makeLoan({ id: 'a6', status: 'DITOLAK', keperluan: 'Bazar', rejectionReason: 'Dokumen KTM buram' }),
  ]

  assert.deepEqual(
    filterStudentLoans(loans, 'IN_PROGRESS', '', lookup).map((l) => l.id),
    ['a1', 'a2'],
  )
  assert.deepEqual(
    filterStudentLoans(loans, 'APPROVED_ACTIVE', '', lookup).map((l) => l.id),
    ['a3', 'a4'],
  )
  assert.deepEqual(
    filterStudentLoans(loans, 'ALL', 'lab sistem', lookup).map((l) => l.id),
    ['a2'],
  )
  assert.deepEqual(
    filterStudentLoans(loans, 'ALL', 'ktm buram', lookup).map((l) => l.id),
    ['a6'],
  )
  assert.deepEqual(
    filterStudentLoans(loans, 'SELESAI', 'kader', lookup).map((l) => l.id),
    ['a5'],
  )
})

test('getStudentStageGuidance provides non-empty explanation for every status', () => {
  for (const status of Object.keys(STATUS_META)) {
    const text = getStudentStageGuidance(status)
    assert.ok(text.trim().length > 10, `guidance missing for ${status}`)
  }
})

test('isLoanEditableByStudent locks requests after TU verification', () => {
  assert.equal(isLoanEditableByStudent('DRAFT'), true)
  assert.equal(isLoanEditableByStudent('DIAJUKAN'), true)
  assert.equal(getLoanLockMessage('DRAFT'), null)
  assert.equal(getLoanLockMessage('DIAJUKAN'), null)

  for (const status of ['DIVERIFIKASI_TU', 'DIPROSES_BAUM', 'DISETUJUI', 'DIKELUARKAN', 'SELESAI', 'DITOLAK']) {
    assert.equal(isLoanEditableByStudent(status), false)
    const msg = getLoanLockMessage(status)
    assert.ok(typeof msg === 'string' && msg.includes('pengajuan baru'), `lock message missing for ${status}`)
  }
})

test('createEditDraftFromLoan maps room and lab correctly', () => {
  const roomDraft = createEditDraftFromLoan(makeLoan({ roomId: 'room-6-1', labId: null, tanggalMulai: '2026-12-30T00:00:00.000Z' }))
  assert.equal(roomDraft.resourceType, 'room')
  assert.equal(roomDraft.resourceId, 'room-6-1')
  assert.equal(roomDraft.tanggalMulai, '2026-12-30')

  const labDraft = createEditDraftFromLoan(makeLoan({ roomId: null, labId: 'lab-si' }))
  assert.equal(labDraft.resourceType, 'lab')
  assert.equal(labDraft.resourceId, 'lab-si')
})

test('validateLoanEditDraft enforces H-7, duration, required fields, and max length', () => {
  const minDate = '2026-12-26'
  const valid = createEditDraftFromLoan(makeLoan({ tanggalMulai: '2026-12-30', durasiHari: 2 }))
  assert.equal(validateLoanEditDraft(valid, minDate), null)

  assert.match(validateLoanEditDraft({ ...valid, tanggalMulai: '2026-12-25' }, minDate), /H-7/i)
  assert.match(validateLoanEditDraft({ ...valid, tanggalMulai: '' }, minDate), /tanggal/i)
  assert.match(validateLoanEditDraft({ ...valid, durasiHari: 0 }, minDate), /durasi/i)
  assert.match(validateLoanEditDraft({ ...valid, durasiHari: 1.5 }, minDate), /durasi/i)
  assert.match(validateLoanEditDraft({ ...valid, keperluan: '   ' }, minDate), /keperluan/i)
  assert.match(validateLoanEditDraft({ ...valid, keperluan: 'x'.repeat(1001) }, minDate), /1000/i)
  assert.match(validateLoanEditDraft({ ...valid, unitKerja: '' }, minDate), /unit kerja/i)
  assert.match(validateLoanEditDraft({ ...valid, penanggungJawab: '' }, minDate), /penanggung jawab/i)
  assert.match(validateLoanEditDraft({ ...valid, kontakPeminjam: '' }, minDate), /kontak/i)
  assert.match(validateLoanEditDraft({ ...valid, resourceId: '' }, minDate), /ruang kelas/i)
})

test('approval letter helpers allow download only after DISETUJUI and format metadata', () => {
  for (const status of ['DRAFT', 'DIAJUKAN', 'DIVERIFIKASI_TU', 'DIPROSES_BAUM', 'DITOLAK']) {
    assert.equal(isApprovalLetterAvailable(status), false)
  }
  for (const status of ['DISETUJUI', 'DIKELUARKAN', 'SELESAI']) {
    assert.equal(isApprovalLetterAvailable(status), true)
  }

  assert.equal(
    getApprovalLetterEndpoint('abc/123'),
    '/loan-requests/abc%2F123/approval-letter',
  )
  assert.equal(
    buildApprovalLetterFilename({ id: 'abcd1234-ef56', tanggalMulai: '2026-12-30' }),
    'surat-persetujuan-2026-12-30-abcd1234.pdf',
  )
  assert.equal(
    buildLetterReferenceNumber({ id: 'abcd1234-ef56', createdAt: '2026-12-19T08:00:00.000Z' }),
    'BAUM/UKRI/2026/ABCD1234',
  )
})
