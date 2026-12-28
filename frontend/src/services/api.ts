import {
  BACKGROUND_POLL_HEADER,
  buildBackgroundPollHeaders,
  parseRetryAfterSeconds,
  resolveSafeApiBaseUrl,
  resolveSafeApiPath,
  sanitizeDownloadFilename,
} from '../utils/security'

const API_BASE_URL = resolveSafeApiBaseUrl(import.meta.env.VITE_API_URL)

export const SESSION_EXPIRED_EVENT = 'baum:session-expired'
export { BACKGROUND_POLL_HEADER, buildBackgroundPollHeaders }

const AUTH_SKIP_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh']

let activeRefreshPromise: Promise<string | null> | null = null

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

export type ApiResponseWithMeta<T> = {
  status: number
  data: T | null
  etag: string | null
  notModified: boolean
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

function shouldAttemptRefresh(path: string, hadToken: boolean, retried: boolean): boolean {
  if (!hadToken || retried) return false
  const cleanPath = path.split('?')[0]
  return !AUTH_SKIP_REFRESH_PATHS.some((prefix) => cleanPath === prefix)
}

function clearSessionAndNotify(message: string): void {
  try {
    sessionStorage.removeItem('baum.accessToken')
    sessionStorage.removeItem('baum.refreshToken')
    sessionStorage.removeItem('baum.user')
  } catch {
    // Abaikan kegagalan akses sessionStorage.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { message } }))
  }
}

async function performRefreshTokenRotation(): Promise<string | null> {
  const refreshToken = sessionStorage.getItem('baum.refreshToken')
  if (!refreshToken) return null

  const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    mode: 'cors',
    credentials: 'omit',
    referrerPolicy: 'strict-origin-when-cross-origin',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${refreshToken}`,
    },
  })

  if (!response.ok) {
    return null
  }

  const data: unknown = await response.json().catch(() => null)
  if (
    typeof data !== 'object'
    || data === null
    || !('accessToken' in data)
    || !('refreshToken' in data)
    || typeof (data as { accessToken?: unknown }).accessToken !== 'string'
    || typeof (data as { refreshToken?: unknown }).refreshToken !== 'string'
  ) {
    return null
  }

  const rotated = data as {
    accessToken: string
    refreshToken: string
    user?: unknown
  }
  sessionStorage.setItem('baum.accessToken', rotated.accessToken)
  sessionStorage.setItem('baum.refreshToken', rotated.refreshToken)
  if (rotated.user && typeof rotated.user === 'object') {
    sessionStorage.setItem('baum.user', JSON.stringify(rotated.user))
  }
  return rotated.accessToken
}

function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!activeRefreshPromise) {
    activeRefreshPromise = performRefreshTokenRotation()
      .catch(() => null)
      .finally(() => {
        activeRefreshPromise = null
      })
  }
  return activeRefreshPromise
}

async function fetchWithAuthRetry(
  safePath: string,
  init: RequestInit,
  retried = false,
): Promise<Response> {
  const token = sessionStorage.getItem('baum.accessToken')
  const headers = new Headers(init.headers)
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(
    `${API_BASE_URL}${safePath}`,
    buildSecureRequestInit({ ...init, headers }, token),
  )

  if (response.status === 401 && shouldAttemptRefresh(safePath, Boolean(token), retried)) {
    const newAccessToken = await refreshAccessTokenSingleFlight()
    if (newAccessToken) {
      return fetchWithAuthRetry(safePath, init, true)
    }
    const expiryMessage =
      'Sesi Anda telah berakhir atau tidak aktif selama 10 menit. Silakan masuk kembali.'
    clearSessionAndNotify(expiryMessage)
    throw new ApiError(expiryMessage, 401)
  }

  return response
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const safePath = resolveSafeApiPath(path)
  try {
    const response = await fetchWithAuthRetry(safePath, init)
    if (!response.ok) return throwHttpError(response)
    if (response.status === 204) return undefined as T
    const body: unknown = await response.json().catch(() => null)
    return body as T
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(
        'Server tidak dapat dijangkau atau permintaan diblokir kebijakan jaringan/CORS. Periksa koneksi dan konfigurasi backend.',
      )
    }
    throw error
  }
}

export async function apiRequestWithMeta<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiResponseWithMeta<T>> {
  const safePath = resolveSafeApiPath(path)
  try {
    const response = await fetchWithAuthRetry(safePath, init)
    const etag = response.headers.get('ETag')
    if (response.status === 304) {
      return { status: 304, data: null, etag, notModified: true }
    }
    if (!response.ok) return throwHttpError(response)
    const body: unknown = await response.json().catch(() => null)
    return { status: response.status, data: body as T, etag, notModified: false }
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
  try {
    const response = await fetchWithAuthRetry(safePath, init)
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
