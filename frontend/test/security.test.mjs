import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const source = await readFile(new URL('../src/utils/security.ts', import.meta.url), 'utf8')
const transpiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText
const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`

const {
  DEFAULT_API_BASE_URL,
  BACKGROUND_POLL_HEADER,
  buildBackgroundPollHeaders,
  isValidIsoDate,
  getJakartaIsoDate,
  addDaysToIsoDate,
  getMinEligibleLoanDateWib,
  normalizeStockAvailability,
  resolveSafeApiBaseUrl,
  resolveSafeApiPath,
  sanitizeDownloadFilename,
  parseRetryAfterSeconds,
  createClientRateLimiter,
  sanitizeTextInput,
  sanitizeSingleLineInput,
  validateEmailInput,
  validatePasswordInput,
  validateNimInput,
  validatePhoneInput,
  validateMasterItemInput,
  validateLoanFormInput,
  validateUploadFilename,
  matchesMagicBytes,
  validateUploadFileMetadata,
  validateUploadFile,
} = await import(moduleUrl)

test('resolveSafeApiBaseUrl hanya mengizinkan http/https tanpa kredensial', () => {
  assert.equal(resolveSafeApiBaseUrl('https://api.ukri.ac.id/v1///'), 'https://api.ukri.ac.id/v1')
  assert.equal(resolveSafeApiBaseUrl('http://localhost:3000/api/v1/'), 'http://localhost:3000/api/v1')
  assert.equal(resolveSafeApiBaseUrl('javascript:alert(1)'), DEFAULT_API_BASE_URL)
  assert.equal(resolveSafeApiBaseUrl('data:text/html,<script>alert(1)</script>'), DEFAULT_API_BASE_URL)
  assert.equal(resolveSafeApiBaseUrl('https://user:pass@api.ukri.ac.id/v1'), DEFAULT_API_BASE_URL)
  assert.equal(resolveSafeApiBaseUrl('not-a-url'), DEFAULT_API_BASE_URL)
})

test('resolveSafeApiPath menolak protocol-relative URL, skema, dan CRLF', () => {
  assert.equal(resolveSafeApiPath('/loan-requests?page=1'), '/loan-requests?page=1')
  assert.throws(() => resolveSafeApiPath('//evil.example/api'))
  assert.throws(() => resolveSafeApiPath('https://evil.example/api'))
  assert.throws(() => resolveSafeApiPath('loan-requests'))
  assert.throws(() => resolveSafeApiPath('/loan-requests\r\nX-Injected: 1'))
  assert.throws(() => resolveSafeApiPath('/loan-requests\u0000'))
})

test('sanitizeDownloadFilename menghapus path traversal dan karakter berbahaya', () => {
  assert.equal(sanitizeDownloadFilename('../../etc/passwd'), 'passwd')
  assert.equal(sanitizeDownloadFilename('..\\..\\secret\\surat:izin?.pdf'), 'surat_izin_.pdf')
  assert.equal(sanitizeDownloadFilename('   \u0000  '), 'dokumen')
  assert.equal(sanitizeDownloadFilename('surat..persetujuan.pdf'), 'surat.persetujuan.pdf')
})

test('parseRetryAfterSeconds mendukung angka detik, HTTP-date, dan clamping', () => {
  const now = Date.UTC(2026, 11, 19, 10, 0, 0)
  assert.equal(parseRetryAfterSeconds('45', now), 45)
  assert.equal(parseRetryAfterSeconds('99999', now), 3600)
  assert.equal(parseRetryAfterSeconds('0', now), 1)
  assert.equal(parseRetryAfterSeconds('Sat, 19 Dec 2026 10:02:00 GMT', now), 120)
  assert.equal(parseRetryAfterSeconds('invalid-value', now), undefined)
  assert.equal(parseRetryAfterSeconds(null, now), undefined)
})

test('createClientRateLimiter membatasi burst percobaan dan menghormati lockFor/reset', () => {
  const limiter = createClientRateLimiter({ maxAttempts: 3, windowMs: 60_000, cooldownMs: 20_000 })
  const t0 = 1_000_000

  assert.equal(limiter.record(t0).allowed, true)
  assert.equal(limiter.record(t0 + 1000).allowed, true)
  const third = limiter.record(t0 + 2000)
  assert.equal(third.allowed, false)
  assert.equal(third.retryAfterSeconds, 20)

  assert.equal(limiter.check(t0 + 10_000).allowed, false)
  assert.equal(limiter.check(t0 + 10_000).retryAfterSeconds, 12)

  // Setelah cooldown lewat, percobaan di jendela lama tetap dicegah atau reset membersihkan state
  limiter.reset()
  assert.equal(limiter.check(t0 + 25_000).allowed, true)

  const locked = limiter.lockFor(45, t0 + 30_000)
  assert.equal(locked.allowed, false)
  assert.equal(locked.retryAfterSeconds, 45)
})

test('sanitizer menghapus karakter kontrol dan membatasi panjang input', () => {
  assert.equal(sanitizeTextInput('  Baris 1\u0000\u0007\nBaris 2  ', 50), 'Baris 1\nBaris 2')
  assert.equal(sanitizeSingleLineInput('Nama\r\n  Lengkap\t  UKRI\u0008', 10), 'Nama Lengk')
})

test('validator email, password, NIM, dan telepon bekerja sesuai aturan', () => {
  assert.equal(validateEmailInput('mahasiswa@ukri.ac.id'), null)
  assert.ok(validateEmailInput('bukan-email'))
  assert.ok(validateEmailInput(''))

  assert.equal(validatePasswordInput('Rahasia123', true), null)
  assert.ok(validatePasswordInput('kurang', true))
  assert.ok(validatePasswordInput('hurufsajaya', true))
  assert.equal(validatePasswordInput('hurufsajaya', false), null)

  assert.equal(validateNimInput('2024001001'), null)
  assert.ok(validateNimInput('20<script>'))
  assert.ok(validateNimInput('12'))

  assert.equal(validatePhoneInput('+62 812-3456-7890'), null)
  assert.ok(validatePhoneInput('0812abc'))
  assert.ok(validatePhoneInput('12345'))
})

test('validator master item dan formulir peminjaman menolak input tidak valid', () => {
  assert.equal(
    validateMasterItemInput({ kode: 'BRG-01', nama: 'Proyektor', kategori: 'Elektronik', totalStok: 5 }),
    null,
  )
  assert.ok(
    validateMasterItemInput({ kode: '', nama: 'Proyektor', kategori: 'Elektronik', totalStok: 5 }),
  )
  assert.ok(
    validateMasterItemInput({ kode: 'BRG-01', nama: 'Proyektor', kategori: 'Elektronik', totalStok: -1 }),
  )

  const validLoan = {
    tanggalMulai: '2026-12-30',
    minDate: '2026-12-26',
    durasiHari: 2,
    keperluan: 'Seminar teknologi',
    unitKerja: 'HIMA Informatika',
    penanggungJawab: 'Budi Santoso',
    kontakPeminjam: '081234567890',
    resourceId: 'room-1',
  }
  assert.equal(validateLoanFormInput(validLoan), null)
  assert.ok(validateLoanFormInput({ ...validLoan, tanggalMulai: '2026-12-20' }))
  assert.ok(validateLoanFormInput({ ...validLoan, durasiHari: 45 }))
  assert.ok(validateLoanFormInput({ ...validLoan, kontakPeminjam: 'invalid' }))
  assert.ok(validateLoanFormInput({ ...validLoan, resourceId: '' }))
})

test('validasi unggah berkas memeriksa nama, ekstensi ganda, ukuran, MIME, dan magic bytes', async () => {
  const maxBytes = 10 * 1024 * 1024

  assert.equal(validateUploadFilename('surat-izin.pdf'), null)
  assert.ok(validateUploadFilename('../surat.pdf'))
  assert.ok(validateUploadFilename('shell.php.pdf'))
  assert.ok(validateUploadFilename('payload.html.png'))
  assert.ok(validateUploadFilename('bad\u0000.pdf'))

  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
  const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const htmlBytes = new Uint8Array(Buffer.from('<html><script>alert(1)</script></html>'))

  assert.equal(matchesMagicBytes(pdfBytes, 'application/pdf'), true)
  assert.equal(matchesMagicBytes(jpgBytes, 'image/jpeg'), true)
  assert.equal(matchesMagicBytes(pngBytes, 'image/png'), true)
  assert.equal(matchesMagicBytes(htmlBytes, 'application/pdf'), false)

  assert.ok(validateUploadFileMetadata({ name: 'kosong.pdf', type: 'application/pdf', size: 0 }, maxBytes))
  assert.ok(validateUploadFileMetadata({ name: 'besar.pdf', type: 'application/pdf', size: maxBytes + 1 }, maxBytes))
  assert.ok(validateUploadFileMetadata({ name: 'salah.png', type: 'application/pdf', size: 100 }, maxBytes))
  assert.ok(validateUploadFileMetadata({ name: 'script.svg', type: 'image/svg+xml', size: 100 }, maxBytes))

  const validPdf = new File([pdfBytes], 'surat.pdf', { type: 'application/pdf' })
  assert.equal(await validateUploadFile(validPdf, maxBytes), null)

  const validPng = new File([pngBytes], 'ktm.png', { type: 'image/png' })
  assert.equal(await validateUploadFile(validPng, maxBytes), null)

  const spoofedPdf = new File([htmlBytes], 'palsu.pdf', { type: 'application/pdf' })
  assert.ok(await validateUploadFile(spoofedPdf, maxBytes))
})

test('CR-07: buildBackgroundPollHeaders hanya memasang header untuk polling latar belakang', () => {
  assert.equal(BACKGROUND_POLL_HEADER, 'x-background-poll')
  assert.deepEqual(buildBackgroundPollHeaders(true), { 'x-background-poll': 'true' })
  assert.equal(buildBackgroundPollHeaders(false), undefined)
})

test('CR-08: perhitungan tanggal WIB (Asia/Jakarta) dan batas H-7 konsisten sekitar tengah malam', () => {
  assert.equal(isValidIsoDate('2026-12-28'), true)
  assert.equal(isValidIsoDate('2024-02-29'), true)
  assert.equal(isValidIsoDate('2026-02-30'), false)
  assert.equal(isValidIsoDate('2026-13-01'), false)
  assert.equal(isValidIsoDate('28-12-2026'), false)

  // 2026-12-27 17:30 UTC == 2026-12-28 00:30 WIB (sudah ganti hari di WIB, belum di UTC)
  const afterMidnightWib = new Date('2026-12-27T17:30:00.000Z')
  assert.equal(getJakartaIsoDate(afterMidnightWib), '2026-12-28')
  assert.equal(addDaysToIsoDate('2026-12-28', 7), '2027-01-04')
  assert.equal(getMinEligibleLoanDateWib(7, afterMidnightWib), '2027-01-04')

  // 2026-12-27 16:59 UTC == 2026-12-27 23:59 WIB (masih 27 Des di WIB)
  const beforeMidnightWib = new Date('2026-12-27T16:59:59.000Z')
  assert.equal(getJakartaIsoDate(beforeMidnightWib), '2026-12-27')
  assert.equal(getMinEligibleLoanDateWib(7, beforeMidnightWib), '2027-01-03')

  // Validator form menolak tanggal kalender fiktif
  assert.ok(
    validateLoanFormInput({
      tanggalMulai: '2026-02-30',
      minDate: '2026-02-01',
      durasiHari: 1,
      keperluan: 'Rapat',
      unitKerja: 'BEM',
      penanggungJawab: 'Ani',
      kontakPeminjam: '081234567890',
      resourceId: 'room-1',
    }),
  )
})

test('CR-02: normalizeStockAvailability menjaga tampilan stok aman dan menandai inkonsistensi', () => {
  assert.deepEqual(
    normalizeStockAvailability({
      totalStok: 10,
      jumlahDipinjam: 3,
      jumlahTerpakai: 2,
      stokTersedia: 5,
    }),
    {
      totalStok: 10,
      jumlahDipinjam: 3,
      jumlahTerpakai: 2,
      stokTersedia: 5,
      isInconsistent: false,
    },
  )

  const negative = normalizeStockAvailability({
    totalStok: 4,
    jumlahDipinjam: 3,
    jumlahTerpakai: 3,
    stokTersedia: -2,
  })
  assert.equal(negative.stokTersedia, 0)
  assert.equal(negative.isInconsistent, true)

  const overflow = normalizeStockAvailability({
    totalStok: 5,
    jumlahDipinjam: 4,
    jumlahTerpakai: 2,
    stokTersedia: 1,
  })
  assert.equal(overflow.isInconsistent, true)
})
