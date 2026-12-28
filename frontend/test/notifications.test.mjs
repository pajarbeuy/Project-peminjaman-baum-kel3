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
  NOTIFICATION_ENDPOINTS,
  buildNotificationsListEndpoint,
  countNotificationStats,
  filterNotifications,
  getNotificationTargetPage,
  mapBackendNotification,
} = await import(toDataUrl(notificationsJs))

test('endpoint kontrak notifikasi DB dan target navigasi sesuai role', () => {
  assert.equal(NOTIFICATION_ENDPOINTS.list, '/notifications')
  assert.equal(NOTIFICATION_ENDPOINTS.unreadCount, '/notifications/unread-count')
  assert.equal(NOTIFICATION_ENDPOINTS.readAll, '/notifications/read-all')
  assert.equal(NOTIFICATION_ENDPOINTS.markRead('id 1'), '/notifications/id%201/read')
  assert.equal(NOTIFICATION_ENDPOINTS.acknowledge('id-2'), '/notifications/id-2/acknowledge')
  assert.equal(
    buildNotificationsListEndpoint({ unread: true, acknowledged: false }),
    '/notifications?unread=true&acknowledged=false',
  )

  assert.equal(getNotificationTargetPage('MAHASISWA', 'DISETUJUI'), 'history')
  assert.equal(getNotificationTargetPage('BAUM_STAFF', 'DISETUJUI'), 'handover')
  assert.equal(getNotificationTargetPage('BAUM_STAFF', 'DIKELUARKAN'), 'return')
  assert.equal(getNotificationTargetPage('KABAG_UMUM', 'DIPROSES_BAUM'), 'approvals')
  assert.equal(getNotificationTargetPage('KABIRO', 'DISETUJUI'), 'approvals')
})

test('mapBackendNotification menandai needsAcknowledge khusus KABIRO', () => {
  const raw = {
    id: 'n-1',
    loanRequestId: 'loan-1',
    type: 'KEPUTUSAN_AKHIR_DIKETAHUI',
    decisionStatus: 'DISETUJUI',
    title: 'Keputusan akhir: Disetujui',
    message: 'Pengajuan HIMA IF telah disetujui.',
    actorName: 'Dr. Budi',
    actorRole: 'KABAG_UMUM',
    isRead: false,
    isAcknowledged: false,
    acknowledgedAt: null,
    createdAt: '2026-12-28T10:00:00.000Z',
    pengajuan: {
      id: 'loan-1',
      tanggalMulai: '2026-12-30',
      durasiHari: 2,
      keperluan: 'Workshop AI',
      unitKerja: 'HIMA IF',
      status: 'DISETUJUI',
      rejectionReason: null,
    },
  }

  const forKabiro = mapBackendNotification(raw, 'KABIRO')
  assert.equal(forKabiro.needsAcknowledge, true)
  assert.equal(forKabiro.read, false)
  assert.equal(forKabiro.unitKerja, 'HIMA IF')
  assert.match(forKabiro.actorLabel, /Dr\. Budi/)

  const forBaum = mapBackendNotification(raw, 'BAUM_STAFF')
  assert.equal(forBaum.needsAcknowledge, false)

  const alreadyAck = mapBackendNotification({ ...raw, isAcknowledged: true, isRead: true }, 'KABIRO')
  assert.equal(alreadyAck.needsAcknowledge, false)
  assert.equal(alreadyAck.read, true)
})

test('countNotificationStats dan filterNotifications mendukung filter unread dan acknowledged', () => {
  const items = [
    mapBackendNotification(
      {
        id: 'n-a',
        loanRequestId: 'l-1',
        type: 'KEPUTUSAN_AKHIR_DIKETAHUI',
        decisionStatus: 'DISETUJUI',
        title: 'Disetujui A',
        message: 'HIMA IF',
        isRead: false,
        isAcknowledged: false,
        createdAt: '2026-12-28T10:00:00.000Z',
        pengajuan: {
          id: 'l-1',
          tanggalMulai: '2026-12-30',
          durasiHari: 1,
          keperluan: 'Seminar',
          unitKerja: 'HIMA IF',
          status: 'DISETUJUI',
          rejectionReason: null,
        },
      },
      'KABIRO',
    ),
    mapBackendNotification(
      {
        id: 'n-b',
        loanRequestId: 'l-2',
        type: 'PERUBAHAN_STATUS',
        decisionStatus: 'DITOLAK',
        title: 'Ditolak B',
        message: 'BEM',
        isRead: true,
        isAcknowledged: true,
        createdAt: '2026-12-28T09:00:00.000Z',
        pengajuan: {
          id: 'l-2',
          tanggalMulai: '2026-12-30',
          durasiHari: 1,
          keperluan: 'Rapat',
          unitKerja: 'BEM',
          status: 'DITOLAK',
          rejectionReason: 'Bentrok',
        },
      },
      'KABIRO',
    ),
  ]

  assert.deepEqual(countNotificationStats(items, 'KABIRO'), {
    total: 2,
    unread: 1,
    read: 1,
    unacknowledged: 1,
    actionRequired: 1,
  })
  assert.equal(filterNotifications(items, 'KABIRO', 'UNREAD', 'ALL', '').length, 1)
  assert.equal(filterNotifications(items, 'KABIRO', 'UNACKNOWLEDGED', 'ALL', '').length, 1)
  assert.equal(filterNotifications(items, 'KABIRO', 'ALL', 'DITOLAK', '').length, 1)
  assert.equal(filterNotifications(items, 'KABIRO', 'ALL', 'ALL', 'seminar').length, 1)
})
