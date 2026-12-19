const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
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
  500: 'Server mengalami kendala. Coba lagi beberapa saat kemudian.',
}

async function throwHttpError(response: Response): Promise<never> {
  const body: unknown = await response.json().catch(() => null)
  const message = typeof body === 'object' && body !== null && 'message' in body
    ? (body as { message?: unknown }).message
    : null
  const detail = Array.isArray(message) ? message.join(' ') : typeof message === 'string' ? message : null
  throw new ApiError(detail ?? HTTP_ERROR_HINTS[response.status] ?? `Permintaan gagal (HTTP ${response.status}).`, response.status)
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) return throwHttpError(response)
  const body: unknown = await response.json().catch(() => null)
  return body as T
}

function parseDownloadFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;\s]+)/i)
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].replace(/^["']|["']$/g, ''))
      if (decoded.trim()) return decoded
    } catch {
      // Gunakan fallback bila encoding header tidak valid.
    }
  }
  const plainMatch = disposition.match(/filename="?([^";]+)"?/i)
  if (plainMatch?.[1]?.trim()) return plainMatch[1].trim()
  return fallback
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = sessionStorage.getItem('baum.accessToken')
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  try {
    return await readResponse<T>(await fetch(`${API_BASE_URL}${path}`, { ...init, headers }))
  } catch (error) {
    if (error instanceof TypeError) throw new ApiError('Server tidak dapat dijangkau. Periksa koneksi dan coba lagi.')
    throw error
  }
}

export async function apiDownload(
  path: string,
  fallbackFilename = 'dokumen',
  init: RequestInit = {},
): Promise<DownloadedFile> {
  const token = sessionStorage.getItem('baum.accessToken')
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
    if (!response.ok) return throwHttpError(response)
    return {
      blob: await response.blob(),
      filename: parseDownloadFilename(response.headers.get('Content-Disposition'), fallbackFilename),
      contentType: response.headers.get('Content-Type') ?? 'application/octet-stream',
    }
  } catch (error) {
    if (error instanceof TypeError) throw new ApiError('Server tidak dapat dijangkau. Periksa koneksi dan coba lagi.')
    throw error
  }
}
