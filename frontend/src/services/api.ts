import {
  parseRetryAfterSeconds,
  resolveSafeApiBaseUrl,
  resolveSafeApiPath,
  sanitizeDownloadFilename,
} from '../utils/security'

const API_BASE_URL = resolveSafeApiBaseUrl(import.meta.env.VITE_API_URL)

export class ApiError extends Error {
  readonly status?: number
  readonly retryAfterSeconds?: number

  constructor(message: string, status?: number, retryAfterSeconds?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export type DownloadedFile = {
  blob: Blob
  filename: string
  contentType: string
}

const HTTP_ERROR_HINTS: Record<number, string> = {
  400: 'Periksa kembali data yang dikirim.',
  401: 'Sesi login tidak valid atau sudah berakhir. Silakan masuk kembali.',
  403: 'Akun Anda tidak memiliki izin untuk melakukan tindakan ini.',
  404: 'Data atau endpoint yang diminta tidak ditemukan.',
  409: 'Terjadi konflik data. Perbarui data lalu coba lagi.',
  429: 'Terlalu banyak permintaan. Tunggu beberapa saat sebelum mencoba lagi.',
  500: 'Server mengalami kendala. Coba lagi beberapa saat kemudian.',
}

async function throwHttpError(response: Response): Promise<never> {
  const retryAfterSeconds = response.status === 429
    ? parseRetryAfterSeconds(response.headers.get('Retry-After'))
    : undefined

  const body: unknown = await response.json().catch(() => null)
  const message = typeof body === 'object' && body !== null && 'message' in body
    ? (body as { message?: unknown }).message
    : null
  const detail = Array.isArray(message)
    ? message.filter((entry): entry is string => typeof entry === 'string').join(' ')
    : typeof message === 'string'
      ? message
      : null

  if (response.status === 429) {
    const waitMessage = retryAfterSeconds
      ? `Terlalu banyak permintaan. Tunggu ${retryAfterSeconds} detik sebelum mencoba lagi.`
      : (detail ?? HTTP_ERROR_HINTS[429])
    throw new ApiError(waitMessage, 429, retryAfterSeconds)
  }

  throw new ApiError(
    detail ?? HTTP_ERROR_HINTS[response.status] ?? `Permintaan gagal (HTTP ${response.status}).`,
    response.status,
  )
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) return throwHttpError(response)
  const body: unknown = await response.json().catch(() => null)
  return body as T
}

function parseDownloadFilename(disposition: string | null, fallback: string): string {
  const safeFallback = sanitizeDownloadFilename(fallback, 'dokumen')
  if (!disposition) return safeFallback
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;\s]+)/i)
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].replace(/^["']|["']$/g, ''))
      if (decoded.trim()) return sanitizeDownloadFilename(decoded, safeFallback)
    } catch {
      // Gunakan fallback bila encoding header tidak valid.
    }
  }
  const plainMatch = disposition.match(/filename="?([^";]+)"?/i)
  if (plainMatch?.[1]?.trim()) return sanitizeDownloadFilename(plainMatch[1], safeFallback)
  return safeFallback
}

function buildSecureRequestInit(init: RequestInit, token: string | null): RequestInit {
  return {
    ...init,
    mode: 'cors',
    credentials: 'omit',
    referrerPolicy: 'strict-origin-when-cross-origin',
    cache: token ? 'no-store' : init.cache,
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const safePath = resolveSafeApiPath(path)
  const token = sessionStorage.getItem('baum.accessToken')
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  try {
    const response = await fetch(
      `${API_BASE_URL}${safePath}`,
      buildSecureRequestInit({ ...init, headers }, token),
    )
    return await readResponse<T>(response)
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(
        'Server tidak dapat dijangkau atau permintaan diblokir kebijakan jaringan/CORS. Periksa koneksi dan konfigurasi backend.',
      )
    }
    throw error
  }
}

export async function apiDownload(
  path: string,
  fallbackFilename = 'dokumen',
  init: RequestInit = {},
): Promise<DownloadedFile> {
  const safePath = resolveSafeApiPath(path)
  const token = sessionStorage.getItem('baum.accessToken')
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  try {
    const response = await fetch(
      `${API_BASE_URL}${safePath}`,
      buildSecureRequestInit({ ...init, headers }, token),
    )
    if (!response.ok) return throwHttpError(response)
    return {
      blob: await response.blob(),
      filename: parseDownloadFilename(response.headers.get('Content-Disposition'), fallbackFilename),
      contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
    }
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(
        'Server tidak dapat dijangkau atau permintaan diblokir kebijakan jaringan/CORS. Periksa koneksi dan konfigurasi backend.',
      )
    }
    throw error
  }
}
