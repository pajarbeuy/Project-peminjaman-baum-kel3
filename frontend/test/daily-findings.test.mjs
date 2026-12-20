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

const findingsSource = await readFile(
  new URL('../src/utils/dailyFindings.ts', import.meta.url),
  'utf8',
)
const findingsJs = ts
  .transpileModule(findingsSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText
  .replace(/(['"])\.\/loanApproval\1/g, JSON.stringify(loanApprovalUrl))
  .replace(/(['"])\.\/security\1/g, JSON.stringify(securityUrl))

const {
  canAccessDailyFindings,
  createInitialSeedFindings,
  filterFindings,
  formatFindingsAsCsv,
  nextFindingId,
  sortFindings,
  summarizeFindings,
  validateFindingForm,
} = await import(toDataUrl(findingsJs))

test('canAccessDailyFindings hanya membuka menu untuk role staf', () => {
  assert.equal(canAccessDailyFindings('MAHASISWA'), false)
  assert.equal(canAccessDailyFindings('TU'), true)
  assert.equal(canAccessDailyFindings('BAUM_STAFF'), true)
  assert.equal(canAccessDailyFindings('KABAG_UMUM'), true)
  assert.equal(canAccessDailyFindings('KABIRO'), true)
})

test('sortFindings mengurutkan berdasarkan prioritas (P0-P3), status, lalu tanggal terbaru', () => {
  const sample = [
    {
      id: 'TMN-001',
      title: 'Low',
      description: 'desc',
      category: 'UI_UX',
      moduleArea: 'UI',
      priority: 'RENDAH',
      status: 'BARU',
      ownerRole: 'QA Engineer',
      ownerNote: '',
      reportedDate: '2026-12-20',
      reportedBy: 'QA',
      createdAt: '2026-12-20T01:00:00Z',
      updatedAt: '2026-12-20T01:00:00Z',
    },
    {
      id: 'TMN-002',
      title: 'Critical Done',
      description: 'desc',
      category: 'BACKEND',
      moduleArea: 'API',
      priority: 'KRITIS',
      status: 'SELESAI',
      ownerRole: 'Backend Engineer',
      ownerNote: '',
      reportedDate: '2026-12-19',
      reportedBy: 'QA',
      createdAt: '2026-12-19T01:00:00Z',
      updatedAt: '2026-12-19T01:00:00Z',
    },
    {
      id: 'TMN-003',
      title: 'Critical New',
      description: 'desc',
      category: 'KEAMANAN',
      moduleArea: 'Auth',
      priority: 'KRITIS',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: '',
      reportedDate: '2026-12-19',
      reportedBy: 'QA',
      createdAt: '2026-12-19T02:00:00Z',
      updatedAt: '2026-12-19T02:00:00Z',
    },
    {
      id: 'TMN-004',
      title: 'High In Progress',
      description: 'desc',
      category: 'INTEGRASI',
      moduleArea: 'PDF',
      priority: 'TINGGI',
      status: 'DIPROSES',
      ownerRole: 'System Analyst',
      ownerNote: '',
      reportedDate: '2026-12-20',
      reportedBy: 'QA',
      createdAt: '2026-12-20T02:00:00Z',
      updatedAt: '2026-12-20T02:00:00Z',
    },
  ]

  const ordered = sortFindings(sample)
  assert.deepEqual(
    ordered.map((item) => item.id),
    ['TMN-003', 'TMN-002', 'TMN-004', 'TMN-001'],
  )
})

test('summarizeFindings, filterFindings, dan nextFindingId bekerja akurat', () => {
  const seed = createInitialSeedFindings('2026-12-20')
  const stats = summarizeFindings(seed)
  assert.equal(stats.total, 7)
  assert.equal(stats.critical, 2)
  assert.equal(stats.high, 2)
  assert.equal(stats.done, 0)

  const onlySa = filterFindings(seed, {
    status: 'ALL',
    priority: 'ALL',
    ownerRole: 'System Analyst',
    date: '',
    query: '',
  })
  assert.equal(onlySa.length, 1)
  assert.equal(onlySa[0].id, 'TMN-002')

  const onlyCritical = filterFindings(seed, {
    status: 'OPEN',
    priority: 'KRITIS',
    ownerRole: 'ALL',
    date: '2026-12-20',
    query: 'surat-pdf',
  })
  assert.equal(onlyCritical.length, 1)
  assert.equal(onlyCritical[0].id, 'TMN-002')

  assert.equal(nextFindingId(seed), 'TMN-008')
})

test('validateFindingForm dan formatFindingsAsCsv memvalidasi input dan mengamankan formula CSV', () => {
  assert.ok(
    validateFindingForm({
      title: 'ab',
      description: 'Valid',
      category: 'BACKEND',
      moduleArea: 'API',
      priority: 'TINGGI',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: '',
      reportedDate: '2026-12-20',
    }),
  )
  assert.equal(
    validateFindingForm({
      title: 'Valid title',
      description: 'Deskripsi lengkap',
      category: 'BACKEND',
      moduleArea: 'API',
      priority: 'TINGGI',
      status: 'BARU',
      ownerRole: 'Backend Engineer',
      ownerNote: '',
      reportedDate: '2026-12-20',
    }),
    null,
  )

  const csv = formatFindingsAsCsv([
    {
      id: 'TMN-010',
      title: '=HYPERLINK("http://evil")',
      description: 'Baris 1\nBaris 2',
      category: 'KEAMANAN',
      moduleArea: 'Export',
      priority: 'KRITIS',
      status: 'BARU',
      ownerRole: 'QA Engineer',
      ownerNote: '',
      reportedDate: '2026-12-20',
      reportedBy: 'QA',
      createdAt: '2026-12-20T01:00:00Z',
      updatedAt: '2026-12-20T01:00:00Z',
    },
  ])
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'))
})
