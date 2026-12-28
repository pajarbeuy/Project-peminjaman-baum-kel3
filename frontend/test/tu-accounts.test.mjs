import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function toDataUrl(code) {
  return `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`
}

const securitySource = await readFile(
  new URL('../src/utils/security.ts', import.meta.url),
  'utf8',
)
const securityJs = ts.transpileModule(securitySource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const securityUrl = toDataUrl(securityJs)

const tuSource = await readFile(
  new URL('../src/utils/tuAccounts.ts', import.meta.url),
  'utf8',
)
const tuJs = ts
  .transpileModule(tuSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText.replace(/(['"])\.\/security\1/g, JSON.stringify(securityUrl))

const {
  TU_ACCOUNTS_ENDPOINTS,
  buildTuListEndpoint,
  canManageTuAccounts,
  filterTuAccounts,
  getFacultyTuCounts,
  summarizeTuCoverage,
  validateCreateTuAccountForm,
  validateUpdateTuAccountForm,
} = await import(toDataUrl(tuJs))

const faculties = [
  { id: 'fac-1', nama: 'Fakultas Fiksi' },
  { id: 'fac-2', nama: 'Fakultas FTI' },
  { id: 'fac-3', nama: 'Fakultas Hukum' },
]

const accounts = [
  {
    id: 'tu-1',
    namaLengkap: 'Rina Marlina',
    email: 'tu.fiksi@ukri.ac.id',
    role: 'TU',
    fakultasId: 'fac-1',
    isActive: true,
    createdAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'tu-2',
    namaLengkap: 'Agus Setiawan',
    email: 'tu.fti@ukri.ac.id',
    role: 'TU',
    fakultasId: 'fac-2',
    isActive: false,
    createdAt: '2026-12-02T08:00:00.000Z',
  },
]

test('canManageTuAccounts mengizinkan BAUM_STAFF dan KABAG_UMUM', () => {
  assert.equal(canManageTuAccounts('BAUM_STAFF'), true)
  assert.equal(canManageTuAccounts('KABAG_UMUM'), true)
  assert.equal(canManageTuAccounts('MAHASISWA'), false)
  assert.equal(canManageTuAccounts('TU'), false)
  assert.equal(canManageTuAccounts('KABIRO'), false)
  assert.equal(TU_ACCOUNTS_ENDPOINTS.list, '/users/tu')
  assert.equal(TU_ACCOUNTS_ENDPOINTS.create, '/users/tu')
  assert.equal(TU_ACCOUNTS_ENDPOINTS.update('tu 1'), '/users/tu/tu%201')
  assert.equal(TU_ACCOUNTS_ENDPOINTS.updateStatus('tu-1'), '/users/tu/tu-1/status')
  assert.equal(
    buildTuListEndpoint({ fakultasId: 'fac-1', isActive: true }),
    '/users/tu?fakultasId=fac-1&isActive=true',
  )
})

test('validateCreateTuAccountForm dan validateUpdateTuAccountForm memvalidasi input ketat', () => {
  assert.equal(
    validateCreateTuAccountForm(
      {
        namaLengkap: 'Dewi Lestari',
        email: 'tu.hukum@ukri.ac.id',
        password: 'Password123',
        confirmPassword: 'Password123',
        fakultasId: 'fac-3',
      },
      ['tu.fiksi@ukri.ac.id'],
    ),
    null,
  )

  // Email duplikat
  assert.ok(
    validateCreateTuAccountForm(
      {
        namaLengkap: 'Duplikat',
        email: 'TU.FIKSI@ukri.ac.id',
        password: 'Password123',
        confirmPassword: 'Password123',
        fakultasId: 'fac-1',
      },
      ['tu.fiksi@ukri.ac.id'],
    ),
  )

  // Password lemah / tidak cocok / fakultas kosong
  assert.ok(
    validateCreateTuAccountForm({
      namaLengkap: 'Test',
      email: 'baru@ukri.ac.id',
      password: 'passwordonly',
      confirmPassword: 'passwordonly',
      fakultasId: 'fac-3',
    }),
  )
  assert.ok(
    validateCreateTuAccountForm({
      namaLengkap: 'Test',
      email: 'baru@ukri.ac.id',
      password: 'Password123',
      confirmPassword: 'Password999',
      fakultasId: 'fac-3',
    }),
  )
  assert.ok(
    validateCreateTuAccountForm({
      namaLengkap: 'Test',
      email: 'baru@ukri.ac.id',
      password: 'Password123',
      confirmPassword: 'Password123',
      fakultasId: '',
    }),
  )

  assert.equal(validateUpdateTuAccountForm({ namaLengkap: 'Rina M.', fakultasId: 'fac-2' }), null)
  assert.ok(validateUpdateTuAccountForm({ namaLengkap: '', fakultasId: 'fac-2' }))
  assert.ok(validateUpdateTuAccountForm({ namaLengkap: 'Rina M.', fakultasId: '' }))
})

test('summarizeTuCoverage, getFacultyTuCounts, dan filterTuAccounts bekerja akurat', () => {
  const summary = summarizeTuCoverage(faculties, accounts)
  assert.deepEqual(summary, {
    totalFaculties: 3,
    coveredFaculties: 1,
    uncoveredFaculties: 2,
    totalAccounts: 2,
    activeAccounts: 1,
    inactiveAccounts: 1,
  })

  const counts = getFacultyTuCounts(faculties, accounts)
  assert.equal(counts[0].activeCount, 1)
  assert.equal(counts[1].activeCount, 0)
  assert.equal(counts[1].inactiveCount, 1)
  assert.equal(counts[2].activeCount, 0)

  const facultyMap = new Map(faculties.map((f) => [f.id, f.nama]))
  assert.equal(filterTuAccounts(accounts, facultyMap, 'ACTIVE', 'ALL', '').length, 1)
  assert.equal(filterTuAccounts(accounts, facultyMap, 'INACTIVE', 'ALL', '').length, 1)
  assert.equal(filterTuAccounts(accounts, facultyMap, 'ALL', 'fac-2', '').length, 1)
  assert.equal(filterTuAccounts(accounts, facultyMap, 'ALL', 'ALL', 'fiksi').length, 1)
})
