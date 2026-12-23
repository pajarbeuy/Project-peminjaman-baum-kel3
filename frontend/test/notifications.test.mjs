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

const notificationsSource = await readFile(
  new URL('../src/utils/notifications.ts', import.meta.url),
  'utf8',
)
const notificationsJs = ts
  .transpileModule(notificationsSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText.replace(/(['"])\.\/loanApproval\1/g, JSON.stringify(loanApprovalUrl))

const {
  TRIGGER_META,
  countNotificationStats,
  createManualStatusNotification,
  detectNotificationChanges,
  filterNotifications,
  getNotificationListEndpoint,
  getNotificationTargetPage,
  isActionRequiredForRole,
} = await import(toDataUrl(notificationsJs))

function makeLoan(overrides = {}) {
  return {
    id: 'loan-1',
    status: 'DIAJUKAN',
    tanggalMulai: '2026-12-30',
    keperluan: 'Seminar Nasional UKRI',
    unitKerja: 'HIMA Informatika',
    roomId: 'room-1',
    labId: null,
    rejectionReason: null,
    createdAt: '2026-12-19T08:00:00.000Z',
    peminjam: { namaLengkap: 'Siti Rahma' },
    ruang: { kode: '6.1', lantai: 6 },
    laboratorium: null,
    ...overrides,
  }
}

const emptyLookup = { rooms: new Map(), labs: new Map() }

test('endpoint dan target halaman notifikasi terisolasi sesuai role', () => {
  assert.equal(getNotificationListEndpoint('MAHASISWA'), '/loan-requests/mine')
  assert.equal(getNotificationListEndpoint('TU'), '/loan-requests/tu/faculty')
  assert.equal(getNotificationListEndpoint('BAUM_STAFF'), '/loan-requests/baum')
  assert.equal(getNotificationListEndpoint('KABAG_UMUM'), '/loan-requests/baum')
  assert.equal(getNotificationListEndpoint('KABIRO'), '/loan-requests/baum')

  assert.equal(getNotificationTargetPage('MAHASISWA', 'DISETUJUI'), 'history')
  assert.equal(getNotificationTargetPage('BAUM_STAFF', 'DISETUJUI'), 'handover')
  assert.equal(getNotificationTargetPage('BAUM_STAFF', 'DIKELUARKAN'), 'return')
  assert.equal(getNotificationTargetPage('BAUM_STAFF', 'DIVERIFIKASI_TU'), 'approvals')
  assert.equal(getNotificationTargetPage('TU', 'DIAJUKAN'), 'approvals')
  assert.equal(getNotificationTargetPage('KABAG_UMUM', 'DIPROSES_BAUM'), 'approvals')
  assert.equal(getNotificationTargetPage('KABIRO', 'DISETUJUI'), 'approvals')
})

test('isActionRequiredForRole menandai aksi sesuai kewenangan setiap role', () => {
  assert.equal(isActionRequiredForRole('TU', 'DIAJUKAN'), true)
  assert.equal(isActionRequiredForRole('TU', 'DIVERIFIKASI_TU'), false)
  assert.equal(isActionRequiredForRole('BAUM_STAFF', 'DIVERIFIKASI_TU'), true)
  assert.equal(isActionRequiredForRole('BAUM_STAFF', 'DISETUJUI'), true)
  assert.equal(isActionRequiredForRole('BAUM_STAFF', 'DIKELUARKAN'), true)
  assert.equal(isActionRequiredForRole('BAUM_STAFF', 'SELESAI'), false)
  assert.equal(isActionRequiredForRole('KABAG_UMUM', 'DIPROSES_BAUM'), true)
  assert.equal(isActionRequiredForRole('KABAG_UMUM', 'DISETUJUI'), false)
  assert.equal(isActionRequiredForRole('KABIRO', 'DISETUJUI'), false)
  assert.equal(isActionRequiredForRole('MAHASISWA', 'DITOLAK'), true)
  assert.equal(isActionRequiredForRole('MAHASISWA', 'DIAJUKAN'), false)
})

test('sinkronisasi awal menanam snapshot tanpa memicu STATUS_CHANGED palsu', () => {
  const initialLoans = [
    makeLoan({ id: 'l-1', status: 'DIAJUKAN' }),
    makeLoan({ id: 'l-2', status: 'DIVERIFIKASI_TU' }),
  ]

  const result = detectNotificationChanges({
    loans: initialLoans,
    role: 'MAHASISWA',
    lookup: emptyLookup,
    previousSnapshot: {},
    initialized: false,
    existingItems: [],
    nowIso: '2026-12-19T10:00:00.000Z',
  })

  assert.equal(Object.keys(result.nextSnapshot).length, 2)
  assert.equal(result.newEvents.length, 1)
  assert.equal(result.newEvents[0].loanId, 'l-2')
  assert.equal(result.newEvents[0].triggerType, 'INITIAL_SYNC')
  assert.equal(result.newEvents[0].fromStatus, null)
})

test('pemicu perubahan status mendeteksi transisi dan pengajuan baru dengan riwayat lengkap', () => {
  const step1 = detectNotificationChanges({
    loans: [makeLoan({ id: 'l-1', status: 'DIAJUKAN' })],
    role: 'MAHASISWA',
    lookup: emptyLookup,
    previousSnapshot: {},
    initialized: false,
    existingItems: [],
    nowIso: '2026-12-19T10:00:00.000Z',
  })

  const step2 = detectNotificationChanges({
    loans: [
      makeLoan({ id: 'l-1', status: 'DIVERIFIKASI_TU' }),
      makeLoan({ id: 'l-2', status: 'DIAJUKAN', keperluan: 'Rapat Koordinasi' }),
    ],
    role: 'MAHASISWA',
    lookup: emptyLookup,
    previousSnapshot: step1.nextSnapshot,
    initialized: true,
    existingItems: step1.mergedItems,
    nowIso: '2026-12-19T10:05:00.000Z',
  })

  assert.equal(step2.newEvents.length, 2)
  const changed = step2.newEvents.find((e) => e.loanId === 'l-1')
  const created = step2.newEvents.find((e) => e.loanId === 'l-2')
  assert.equal(changed.triggerType, 'STATUS_CHANGED')
  assert.equal(changed.fromStatus, 'DIAJUKAN')
  assert.equal(changed.toStatus, 'DIVERIFIKASI_TU')
  assert.match(changed.message, /Menunggu TU → Diverifikasi TU/)

  assert.equal(created.triggerType, 'NEW_REQUEST')
  assert.equal(created.toStatus, 'DIAJUKAN')

  // Transisi berikutnya (penolakan dengan alasan) tetap mempertahankan event lama
  const step3 = detectNotificationChanges({
    loans: [
      makeLoan({
        id: 'l-1',
        status: 'DITOLAK',
        rejectionReason: 'KTM belum terbaca jelas.',
      }),
      makeLoan({ id: 'l-2', status: 'DIAJUKAN', keperluan: 'Rapat Koordinasi' }),
    ],
    role: 'MAHASISWA',
    lookup: emptyLookup,
    previousSnapshot: step2.nextSnapshot,
    initialized: true,
    existingItems: step2.mergedItems,
    nowIso: '2026-12-19T10:10:00.000Z',
  })

  assert.equal(step3.newEvents.length, 1)
  assert.equal(step3.newEvents[0].fromStatus, 'DIVERIFIKASI_TU')
  assert.equal(step3.newEvents[0].toStatus, 'DITOLAK')
  assert.match(step3.newEvents[0].message, /KTM belum terbaca jelas/)
  assert.equal(step3.mergedItems.length, 3)
})

test('createManualStatusNotification membuat event aksi instan lengkap dengan ikon dan aktor', () => {
  const notif = createManualStatusNotification(
    {
      loanId: 'loan-99',
      fromStatus: 'DIPROSES_BAUM',
      toStatus: 'DISETUJUI',
      resourceLabel: 'Ruang 7.12 · Lt. 7',
      keperluan: 'Workshop AI',
      requesterName: 'Andi Wijaya',
      actorRole: 'KABAG_UMUM',
      actorName: 'Dr. Budi',
    },
    '2026-12-19T11:00:00.000Z',
  )

  assert.equal(notif.triggerType, 'ACTION_CONFIRMED')
  assert.equal(notif.fromStatus, 'DIPROSES_BAUM')
  assert.equal(notif.toStatus, 'DISETUJUI')
  assert.equal(notif.read, false)
  assert.ok(notif.icon)
  assert.match(notif.actorLabel, /Dr\. Budi/)
  assert.match(notif.message, /Workshop AI|Ruang 7\.12/)
})

test('filterNotifications dan countNotificationStats mendukung tab, status, dan pencarian', () => {
  const items = [
    createManualStatusNotification(
      {
        loanId: 'l-a',
        fromStatus: 'DIVERIFIKASI_TU',
        toStatus: 'DIPROSES_BAUM',
        resourceLabel: 'Ruang 6.2 · Lt. 6',
        keperluan: 'Kuliah Umum',
        actorRole: 'BAUM_STAFF',
      },
      '2026-12-19T11:00:00.000Z',
    ),
    {
      ...createManualStatusNotification(
        {
          loanId: 'l-b',
          fromStatus: 'DISETUJUI',
          toStatus: 'DIKELUARKAN',
          resourceLabel: 'Lab Jaringan · LAB-02',
          keperluan: 'Praktikum Keamanan',
          actorRole: 'BAUM_STAFF',
        },
        '2026-12-19T11:05:00.000Z',
      ),
      read: true,
    },
  ]

  const stats = countNotificationStats(items, 'BAUM_STAFF')
  assert.deepEqual(stats, {
    total: 2,
    unread: 1,
    read: 1,
    statusChanged: 2,
    actionRequired: 2,
  })

  assert.equal(filterNotifications(items, 'BAUM_STAFF', 'UNREAD', 'ALL', '').length, 1)
  assert.equal(filterNotifications(items, 'BAUM_STAFF', 'READ', 'ALL', '').length, 1)
  assert.equal(
    filterNotifications(items, 'BAUM_STAFF', 'ALL', 'DIKELUARKAN', '').length,
    1,
  )
  assert.equal(
    filterNotifications(items, 'BAUM_STAFF', 'ALL', 'ALL', 'jaringan').length,
    1,
  )
  assert.equal(Object.keys(TRIGGER_META).length, 4)
})
