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

const auditSource = await readFile(
  new URL('../src/utils/auditLog.ts', import.meta.url),
  'utf8',
)
const auditJs = ts
  .transpileModule(auditSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText.replace(/(['"])\.\/loanApproval\1/g, JSON.stringify(loanApprovalUrl))

const {
  buildAuditLogsEndpoint,
  canAccessAuditLog,
  validateAuditDateRange,
} = await import(toDataUrl(auditJs))

test('canAccessAuditLog hanya mengizinkan role staf', () => {
  assert.equal(canAccessAuditLog('MAHASISWA'), false)
  assert.equal(canAccessAuditLog('TU'), true)
  assert.equal(canAccessAuditLog('BAUM_STAFF'), true)
  assert.equal(canAccessAuditLog('KABAG_UMUM'), true)
  assert.equal(canAccessAuditLog('KABIRO'), true)
})

test('buildAuditLogsEndpoint menyusun filter dan pagination sesuai kontrak backend', () => {
  assert.equal(
    buildAuditLogsEndpoint({
      status: 'DISETUJUI',
      actorRole: 'KABAG_UMUM',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
      page: 2,
      limit: 50,
    }),
    '/audit-logs?status=DISETUJUI&actorRole=KABAG_UMUM&dateFrom=2026-12-01&dateTo=2026-12-31&page=2&limit=50',
  )
  assert.equal(
    buildAuditLogsEndpoint({ page: 0, limit: 500 }),
    '/audit-logs?page=1&limit=100',
  )
})

test('validateAuditDateRange menolak dateFrom > dateTo', () => {
  assert.equal(validateAuditDateRange('2026-12-01', '2026-12-31'), null)
  assert.equal(validateAuditDateRange('', '2026-12-31'), null)
  assert.ok(validateAuditDateRange('2026-12-31', '2026-12-01'))
})
