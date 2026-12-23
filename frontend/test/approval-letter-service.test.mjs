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

const serviceSource = await readFile(
  new URL('../src/utils/approvalLetterService.ts', import.meta.url),
  'utf8',
)
const serviceJs = ts
  .transpileModule(serviceSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  .outputText.replace(/(['"])\.\/loanApproval\1/g, JSON.stringify(loanApprovalUrl))

const {
  NFR02A_TARGET_MS,
  SA_LETTER_FIELD_MAPPING,
  buildApprovalLetterFileMeta,
  buildSuratPdfFilename,
  computeEndDateIso,
  evaluateNfr02aLatency,
  getSuratPdfEndpoint,
  getSuratPdfEndpoints,
  isSuratPdfEligible,
  mapLoanToApprovalLetterData,
  shouldAutoGenerateSuratPdf,
} = await import(toDataUrl(serviceJs))

test('surat-pdf hanya tersedia dan terpicu otomatis saat status DISETUJUI', () => {
  assert.equal(isSuratPdfEligible('DRAFT'), false)
  assert.equal(isSuratPdfEligible('DIAJUKAN'), false)
  assert.equal(isSuratPdfEligible('DIVERIFIKASI_TU'), false)
  assert.equal(isSuratPdfEligible('DIPROSES_BAUM'), false)
  assert.equal(isSuratPdfEligible('DITOLAK'), false)
  assert.equal(isSuratPdfEligible('DISETUJUI'), true)
  assert.equal(isSuratPdfEligible('DIKELUARKAN'), true)
  assert.equal(isSuratPdfEligible('SELESAI'), true)

  assert.equal(shouldAutoGenerateSuratPdf('DIPROSES_BAUM', 'DISETUJUI'), true)
  assert.equal(shouldAutoGenerateSuratPdf('DISETUJUI', 'DISETUJUI'), false)
  assert.equal(shouldAutoGenerateSuratPdf('DISETUJUI', 'DIKELUARKAN'), false)
})

test('endpoint kontrak surat-pdf dan metadata lokasi file tetap privat', () => {
  assert.equal(getSuratPdfEndpoint('loan 123'), '/loan-requests/loan%20123/surat-pdf')
  const pair = getSuratPdfEndpoints('abc-456')
  assert.equal(pair.primary, '/loan-requests/abc-456/surat-pdf')
  assert.equal(pair.fallback, '/loan-requests/abc-456/approval-letter')

  const meta = buildApprovalLetterFileMeta('abc-456-789', '2026-12-30')
  assert.equal(meta.storageVisibility, 'PRIVATE')
  assert.equal(meta.mimeType, 'application/pdf')
  assert.equal(meta.suggestedFilename, 'surat-persetujuan-2026-12-30-abc-456-.pdf')
  assert.ok(!/\/storage\/|C:\\/.test(meta.storagePolicyNote))
  assert.equal(buildSuratPdfFilename('../bad/id', '2026-12-30'), 'surat-persetujuan-2026-12-30-badid.pdf')
})

test('pemetaan data surat SA menghitung tanggal selesai dan menyertakan barang', () => {
  assert.equal(computeEndDateIso('2026-12-30', 1), '2026-12-30')
  assert.equal(computeEndDateIso('2026-12-30', 3), '2027-01-01')

  const mapped = mapLoanToApprovalLetterData({
    id: 'abcdef12-3456-7890',
    status: 'DISETUJUI',
    tanggalMulai: '2026-12-30',
    durasiHari: 2,
    keperluan: 'Seminar UKRI',
    unitKerja: 'HIMA IF',
    penanggungJawab: 'Budi Santoso',
    kontakPeminjam: '081234567890',
    createdAt: '2026-12-19T08:00:00.000Z',
    peminjamNama: 'Siti Rahma',
    peminjamNim: '2024001001',
    peminjamEmail: 'siti@ukri.ac.id',
    namaFakultas: 'FTI',
    namaProgram: 'Informatika',
    resourceLabel: 'Ruang 7.12 · Lt. 7',
    items: [{ itemId: 'i-1', nama: 'Proyektor', kode: 'BRG-01', kategori: 'Elektronik', jumlah: 1 }],
  })

  assert.equal(mapped.referenceNumber, 'BAUM/UKRI/2026/ABCDEF12')
  assert.equal(mapped.items.length, 1)
  assert.equal(mapped.approverTitle, 'Kepala Bagian Umum')
  assert.equal(mapped.acknowledgedByTitle, 'Kepala Biro Umum dan Kepegawaian')
  assert.ok(SA_LETTER_FIELD_MAPPING.some((row) => row.fieldKey === 'filePath'))
  assert.ok(SA_LETTER_FIELD_MAPPING.some((row) => row.fieldKey === 'daftarBarang'))
})

test('evaluateNfr02aLatency mengukur target batas 10 detik (NFR-02a)', () => {
  assert.equal(NFR02A_TARGET_MS, 10_000)
  assert.equal(evaluateNfr02aLatency(1800).status, 'MEMENUHI')
  assert.equal(evaluateNfr02aLatency(10_000).status, 'MEMENUHI')
  assert.equal(evaluateNfr02aLatency(11_200).status, 'MENDEKATI')
  assert.equal(evaluateNfr02aLatency(13_500).status, 'MELEBIHI')
})
