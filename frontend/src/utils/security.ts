export type AllowedUploadMime = 'application/pdf' | 'image/jpeg' | 'image/png'

export type RateLimitResult = {
  allowed: boolean
  retryAfterSeconds: number
}

export type ClientRateLimiterOptions = {
  maxAttempts: number
  windowMs: number
  cooldownMs: number
}

export type ClientRateLimiter = {
  check: (nowMs?: number) => RateLimitResult
  record: (nowMs?: number) => RateLimitResult
  lockFor: (seconds: number, nowMs?: number) => RateLimitResult
  reset: () => void
}

export type MasterItemInput = {
  kode: string
  nama: string
  kategori: string
  totalStok: number
}

export type LoanFormInput = {
  tanggalMulai: string
  minDate: string
  durasiHari: number
  keperluan: string
  unitKerja: string
  penanggungJawab: string
  kontakPeminjam: string
  resourceId: string
}

export const DEFAULT_API_BASE_URL = 'http://localhost:3000/api/v1'
export const BACKGROUND_POLL_HEADER = 'x-background-poll'
export const WIB_TIME_ZONE = 'Asia/Jakarta'
export const ALLOWED_UPLOAD_MIME_TYPES: readonly AllowedUploadMime[] = [
  'application/pdf',
  'image/jpeg',
  'image/png',
]

const MIME_EXTENSIONS: Record<AllowedUploadMime, readonly string[]> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
}

const MIME_MAGIC_BYTES: Record<AllowedUploadMime, readonly number[]> = {
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  'image/jpeg': [0xff, 0xd8, 0xff], // JPEG SOI + marker prefix
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], // PNG signature
}

const DANGEROUS_DOUBLE_EXTENSION_RE =
  /\.(php|phtml|phar|exe|dll|bat|cmd|sh|ps1|js|mjs|cjs|ts|html|htm|svg|xml|jsp|asp|aspx)\.[a-z0-9]+$/i

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const NIM_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{3,29}$/
const PHONE_CHARS_RE = /^\+?[0-9\s-]+$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const RESERVED_FILENAME_CHARS = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*'])

function isDisallowedControlCode(code: number, keepNewlines: boolean): boolean {
  if (keepNewlines && (code === 0x09 || code === 0x0a || code === 0x0d)) {
    return false
  }
  return (code >= 0x00 && code <= 0x1f) || code === 0x7f
}

function stripControlChars(value: string, keepNewlines: boolean): string {
  let out = ''
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (!isDisallowedControlCode(code, keepNewlines)) {
      out += value[i]
    }
  }
  return out
}

function hasControlChars(value: string, allowNewlines = false): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (isDisallowedControlCode(value.charCodeAt(i), allowNewlines)) {
      return true
    }
  }
  return false
}

export function resolveSafeApiBaseUrl(
  rawUrl: string | undefined,
  fallback = DEFAULT_API_BASE_URL,
): string {
  const candidate = (rawUrl ?? '').trim()
  if (!candidate) return fallback
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback
    }
    if (parsed.username || parsed.password) {
      return fallback
    }
    return parsed.toString().replace(/\/+$/, '')
  } catch {
    return fallback
  }
}

export function resolveSafeApiPath(path: string): string {
  if (!path || typeof path !== 'string') {
    throw new Error('Path API tidak valid.')
  }
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('://')) {
    throw new Error('Path API harus berupa path relatif yang aman.')
  }
  if (path.includes('\r') || path.includes('\n') || hasControlChars(path)) {
    throw new Error('Path API mengandung karakter yang tidak diizinkan.')
  }
  return path
}

export function sanitizeDownloadFilename(filename: string, fallback = 'dokumen'): string {
  const cleanedRaw = stripControlChars(filename, false)
    .replace(/\\/g, '/')
    .split('/')
    .pop() ?? ''

  let out = ''
  for (const ch of cleanedRaw) {
    out += RESERVED_FILENAME_CHARS.has(ch) ? '_' : ch
  }

  const sanitized = out
    .replace(/\.{2,}/g, '.')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .trim()
    .slice(0, 150)

  return sanitized || fallback
}

export function parseRetryAfterSeconds(
  headerValue: string | null,
  nowMs = Date.now(),
): number | undefined {
  if (!headerValue) return undefined
  const trimmed = headerValue.trim()
  if (!trimmed) return undefined

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed)
    if (!Number.isFinite(seconds) || seconds <= 0) return 1
    return Math.min(3600, Math.max(1, Math.ceil(seconds)))
  }

  const dateMs = Date.parse(trimmed)
  if (Number.isFinite(dateMs)) {
    const deltaSeconds = Math.ceil((dateMs - nowMs) / 1000)
    if (deltaSeconds <= 0) return 1
    return Math.min(3600, deltaSeconds)
  }

  return undefined
}

export function createClientRateLimiter(options: ClientRateLimiterOptions): ClientRateLimiter {
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts))
  const windowMs = Math.max(1000, Math.floor(options.windowMs))
  const cooldownMs = Math.max(1000, Math.floor(options.cooldownMs))

  let timestamps: number[] = []
  let lockedUntilMs = 0

  function prune(nowMs: number) {
    timestamps = timestamps.filter((ts) => nowMs - ts < windowMs)
  }

  function check(nowMs = Date.now()): RateLimitResult {
    prune(nowMs)
    if (lockedUntilMs > nowMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
      }
    }
    if (timestamps.length >= maxAttempts) {
      const oldestInWindow = timestamps[0]
      const waitMs = Math.max(1000, oldestInWindow + windowMs - nowMs)
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      }
    }
    return { allowed: true, retryAfterSeconds: 0 }
  }

  function record(nowMs = Date.now()): RateLimitResult {
    const status = check(nowMs)
    if (!status.allowed) return status

    timestamps.push(nowMs)
    if (timestamps.length >= maxAttempts) {
      lockedUntilMs = nowMs + cooldownMs
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(cooldownMs / 1000)),
      }
    }
    return { allowed: true, retryAfterSeconds: 0 }
  }

  function lockFor(seconds: number, nowMs = Date.now()): RateLimitResult {
    const safeSeconds = Math.min(3600, Math.max(1, Math.ceil(seconds)))
    lockedUntilMs = Math.max(lockedUntilMs, nowMs + safeSeconds * 1000)
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
    }
  }

  function reset() {
    timestamps = []
    lockedUntilMs = 0
  }

  return { check, record, lockFor, reset }
}

export function sanitizeTextInput(value: string, maxLength: number): string {
  return stripControlChars(value, true).replace(/\r\n/g, '\n').trim().slice(0, maxLength)
}

export function sanitizeSingleLineInput(value: string, maxLength: number): string {
  return stripControlChars(value, false).replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

export function validateEmailInput(email: string): string | null {
  const normalized = sanitizeSingleLineInput(email, 254).toLowerCase()
  if (!normalized) return 'Email institusi wajib diisi.'
  if (normalized.length > 254 || hasControlChars(email) || !EMAIL_RE.test(normalized)) {
    return 'Format email institusi tidak valid.'
  }
  return null
}

export function validatePasswordInput(
  password: string,
  requireComplexity: boolean,
): string | null {
  if (!password) return 'Kata sandi wajib diisi.'
  if (password.length < 8) return 'Kata sandi minimal 8 karakter.'
  if (password.length > 128) return 'Kata sandi maksimal 128 karakter.'
  if (requireComplexity && (!/[A-Za-z]/.test(password) || !/\d/.test(password))) {
    return 'Kata sandi harus mengandung huruf dan angka.'
  }
  return null
}

export function validateNimInput(nim: string): string | null {
  const normalized = sanitizeSingleLineInput(nim, 30)
  if (!normalized) return 'NIM wajib diisi.'
  if (!NIM_RE.test(normalized)) {
    return 'NIM hanya boleh berisi huruf, angka, titik, atau tanda hubung (4–30 karakter).'
  }
  return null
}

export function validatePhoneInput(phone: string): string | null {
  const normalized = sanitizeSingleLineInput(phone, 20)
  if (!normalized) return 'Kontak peminjam wajib diisi.'
  if (!PHONE_CHARS_RE.test(normalized)) {
    return 'Nomor kontak hanya boleh berisi angka, spasi, tanda hubung, atau awalan +.'
  }
  const digitsOnly = normalized.replace(/\D/g, '')
  if (digitsOnly.length < 8 || digitsOnly.length > 15) {
    return 'Nomor kontak harus terdiri dari 8–15 digit angka.'
  }
  return null
}

export function validateMasterItemInput(input: MasterItemInput): string | null {
  const kode = sanitizeSingleLineInput(input.kode, 40)
  const nama = sanitizeSingleLineInput(input.nama, 120)
  const kategori = sanitizeSingleLineInput(input.kategori, 80)

  if (!kode) return 'Kode barang wajib diisi.'
  if (!nama) return 'Nama barang wajib diisi.'
  if (!kategori) return 'Kategori barang wajib diisi.'
  if (!Number.isInteger(input.totalStok) || input.totalStok < 0 || input.totalStok > 100000) {
    return 'Total stok harus berupa bilangan bulat antara 0 hingga 100.000.'
  }
  return null
}

export function buildBackgroundPollHeaders(
  isBackgroundPoll: boolean,
): Record<string, string> | undefined {
  return isBackgroundPoll ? { [BACKGROUND_POLL_HEADER]: 'true' } : undefined
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false
  const [yearStr, monthStr, dayStr] = value.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return (
    parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day
  )
}

export function getJakartaIsoDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const year = parts.find((part) => part.type === 'year')?.value ?? ''
  const month = parts.find((part) => part.type === 'month')?.value ?? ''
  const day = parts.find((part) => part.type === 'day')?.value ?? ''
  return `${year}-${month}-${day}`
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate) || !Number.isInteger(days)) {
    throw new Error('Tanggal atau jumlah hari tidak valid.')
  }
  const [year, month, day] = isoDate.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1, day))
  target.setUTCDate(target.getUTCDate() + days)
  const nextYear = String(target.getUTCFullYear())
  const nextMonth = String(target.getUTCMonth() + 1).padStart(2, '0')
  const nextDay = String(target.getUTCDate()).padStart(2, '0')
  return `${nextYear}-${nextMonth}-${nextDay}`
}

export function getMinEligibleLoanDateWib(daysAhead = 7, now = new Date()): string {
  return addDaysToIsoDate(getJakartaIsoDate(now), daysAhead)
}

export type NormalizedStockAvailability = {
  totalStok: number
  jumlahDipinjam: number
  jumlahTerpakai: number
  stokTersedia: number
  isInconsistent: boolean
}

export function normalizeStockAvailability(item: {
  totalStok: number
  jumlahDipinjam: number
  stokTersedia: number
  jumlahTerpakai?: number
}): NormalizedStockAvailability {
  const rawTotal = Number(item.totalStok)
  const rawBorrowed = Number(item.jumlahDipinjam)
  const rawReserved = item.jumlahTerpakai === undefined ? 0 : Number(item.jumlahTerpakai)
  const rawAvailable = Number(item.stokTersedia)

  const totalStok = Number.isFinite(rawTotal) ? Math.max(0, rawTotal) : 0
  const jumlahDipinjam = Number.isFinite(rawBorrowed) ? Math.max(0, rawBorrowed) : 0
  const jumlahTerpakai = Number.isFinite(rawReserved) ? Math.max(0, rawReserved) : 0
  const stokTersedia = Number.isFinite(rawAvailable) ? Math.max(0, rawAvailable) : 0

  const isInconsistent =
    !Number.isFinite(rawTotal)
    || !Number.isFinite(rawBorrowed)
    || !Number.isFinite(rawAvailable)
    || rawTotal < 0
    || rawBorrowed < 0
    || rawReserved < 0
    || rawAvailable < 0
    || rawAvailable > totalStok
    || jumlahDipinjam + jumlahTerpakai > totalStok

  return {
    totalStok,
    jumlahDipinjam,
    jumlahTerpakai,
    stokTersedia,
    isInconsistent,
  }
}

export function validateLoanFormInput(input: LoanFormInput): string | null {
  if (!isValidIsoDate(input.tanggalMulai)) {
    return 'Format tanggal peminjaman tidak valid.'
  }
  if (input.tanggalMulai < input.minDate) {
    return 'Tanggal peminjaman harus minimal tujuh hari dari hari ini (H-7).'
  }
  if (!Number.isInteger(input.durasiHari) || input.durasiHari < 1 || input.durasiHari > 30) {
    return 'Durasi peminjaman harus berupa bilangan bulat 1–30 hari.'
  }

  const keperluan = sanitizeTextInput(input.keperluan, 1000)
  if (!keperluan) return 'Keperluan peminjaman wajib diisi.'
  if (input.keperluan.trim().length > 1000) return 'Keperluan maksimal 1000 karakter.'

  const unitKerja = sanitizeSingleLineInput(input.unitKerja, 120)
  if (!unitKerja) return 'Unit kerja wajib diisi.'

  const penanggungJawab = sanitizeSingleLineInput(input.penanggungJawab, 120)
  if (!penanggungJawab) return 'Penanggung jawab wajib diisi.'

  const phoneError = validatePhoneInput(input.kontakPeminjam)
  if (phoneError) return phoneError

  if (!sanitizeSingleLineInput(input.resourceId, 120)) {
    return 'Pilih ruang kelas atau laboratorium terlebih dahulu.'
  }

  return null
}

function getFileExtension(filename: string): string {
  const dotIndex = filename.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === filename.length - 1) return ''
  return filename.slice(dotIndex).toLowerCase()
}

export function validateUploadFilename(filename: string): string | null {
  if (!filename || !filename.trim()) {
    return 'Nama berkas tidak valid.'
  }
  if (filename.length > 180) {
    return 'Nama berkas terlalu panjang (maksimal 180 karakter).'
  }
  if (hasControlChars(filename)) {
    return 'Nama berkas mengandung karakter yang tidak diizinkan.'
  }
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return 'Nama berkas mengandung karakter path yang tidak aman.'
  }
  if (DANGEROUS_DOUBLE_EXTENSION_RE.test(filename)) {
    return 'Nama berkas mengandung ekstensi ganda yang tidak diizinkan.'
  }
  return null
}

export function matchesMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  const normalizedMime = mimeType.toLowerCase() as AllowedUploadMime
  const signature = MIME_MAGIC_BYTES[normalizedMime]
  if (!signature || bytes.length < signature.length) return false
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return false
  }
  return true
}

export function validateUploadFileMetadata(
  file: { name: string; type: string; size: number },
  maxBytes: number,
): string | null {
  const filenameError = validateUploadFilename(file.name)
  if (filenameError) return filenameError

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'Berkas tidak boleh kosong (0 byte).'
  }
  if (file.size > maxBytes) {
    return `Ukuran berkas melebihi batas ${Math.ceil(maxBytes / 1024 / 1024)} MB.`
  }

  const normalizedMime = file.type.toLowerCase() as AllowedUploadMime
  if (!ALLOWED_UPLOAD_MIME_TYPES.includes(normalizedMime)) {
    return 'Format dokumen harus PDF, JPG, atau PNG.'
  }

  const extension = getFileExtension(file.name)
  const allowedExtensions = MIME_EXTENSIONS[normalizedMime]
  if (!allowedExtensions.includes(extension)) {
    return 'Ekstensi berkas tidak sesuai dengan format dokumen (PDF, JPG, atau PNG).'
  }

  return null
}

export async function validateUploadFile(file: File, maxBytes: number): Promise<string | null> {
  const metadataError = validateUploadFileMetadata(file, maxBytes)
  if (metadataError) return metadataError

  try {
    const headerBuffer = await file.slice(0, 8).arrayBuffer()
    const headerBytes = new Uint8Array(headerBuffer)
    if (!matchesMagicBytes(headerBytes, file.type)) {
      return 'Isi berkas tidak sesuai dengan format yang dipilih (indikasi berkas tidak valid atau dimanipulasi).'
    }
  } catch {
    return 'Berkas tidak dapat dibaca untuk pemeriksaan keamanan.'
  }

  return null
}
