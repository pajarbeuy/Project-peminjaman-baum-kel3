export type RealtimeApproachKey = 'adaptive-polling' | 'sse' | 'websocket'

export type Nfr02Status = 'MEMENUHI' | 'MENDEKATI' | 'MELEBIHI'

export type RealtimePollState = 'LIVE' | 'SYNCING' | 'PAUSED' | 'HIDDEN' | 'BACKOFF'

export type RealtimePollDelayInput = {
  baseIntervalMs: number
  consecutiveErrors: number
  retryAfterSeconds?: number
  isTabVisible: boolean
  isEnabled: boolean
}

export type RealtimeTelemetrySample = {
  latencyMs: number
  hadError: boolean
  timestampIso: string
  changedCount: number
}

export type SpikeApproachComparison = {
  key: RealtimeApproachKey
  label: string
  decisionBadge: string
  recommended: boolean
  nfr02Target: string
  backendReady: string
  dependencyImpact: string
  proxyAndCorsComplexity: string
  sprint4Risk: string
  summary: string
}

export const REALTIME_DEFAULT_INTERVAL_MS = 4000
export const REALTIME_MAX_BACKOFF_MS = 30_000
export const NFR02_TARGET_MS = 5000

export const REALTIME_INTERVAL_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 2000, label: '2 detik (Agresif)' },
  { value: 4000, label: '4 detik (Rekomendasi NFR-02)' },
  { value: 10000, label: '10 detik (Hemat beban)' },
  { value: 30000, label: '30 detik (Latar ringan)' },
]

export const SPRINT_4_DECISION_SUMMARY = {
  spikeId: 'S3-7',
  wbsRef: 'WBS 4.8',
  srsRef: 'NFR-02 (< 5 detik) · FR-35 · US-B-07',
  riskRef: 'Risiko #8 (Mekanisme real-time dashboard)',
  status: 'DIPUTUSKAN — Adaptive Polling 4 detik',
  chosenKey: 'adaptive-polling' as RealtimeApproachKey,
  chosenLabel: 'Adaptive Polling (interval 4 detik saat tab aktif)',
  rationale:
    'Memenuhi target NFR-02 (< 5 detik) tanpa mengubah arsitektur backend, tanpa menambah dependency eksternal (Socket.IO/Redis), dan meminimalkan risiko jadwal Sprint 4 menuju feature freeze minggu 8. Tab tersembunyi otomatis menjeda polling; error atau HTTP 429 otomatis memicu exponential backoff.',
  revisitTrigger:
    'Evaluasi ulang ke SSE/WebSocket pasca-Sprint 4 apabila jumlah pengguna dashboard aktif bersamaan tinggi (> 100 sesi) atau beban HTTP polling di log server melebihi ambang kapasitas kampus.',
}

export const SPIKE_COMPARISON_MATRIX: readonly SpikeApproachComparison[] = [
  {
    key: 'adaptive-polling',
    label: 'Adaptive Polling (4 dtk)',
    decisionBadge: 'Terpilih Sprint 4',
    recommended: true,
    nfr02Target: 'Ya (≤ 4 dtk + latensi REST)',
    backendReady: 'Siap sekarang (pakai REST yang ada)',
    dependencyImpact: 'Nol dependency baru',
    proxyAndCorsComplexity: 'Rendah (HTTP/CORS standar)',
    sprint4Risk: 'Rendah — aman untuk feature freeze',
    summary:
      'Polling berkala dengan setTimeout adaptif, jeda otomatis saat tab tidak aktif, sinkron instan saat fokus ulang, dan exponential backoff saat error/429.',
  },
  {
    key: 'sse',
    label: 'Server-Sent Events (SSE)',
    decisionBadge: 'Kandidat Fase Lanjut',
    recommended: false,
    nfr02Target: 'Ya (< 1 dtk)',
    backendReady: 'Perlu endpoint stream baru di NestJS',
    dependencyImpact: 'Ringan (EventSource / fetch stream)',
    proxyAndCorsComplexity: 'Sedang (buffering nginx & auth header)',
    sprint4Risk: 'Sedang — perlu kerja backend & konfigurasi proxy',
    summary:
      'Cocok untuk aliran satu arah server → klien jika nanti kebutuhan pembaruan sub-detik diperlukan tanpa komunikasi dua arah.',
  },
  {
    key: 'websocket',
    label: 'WebSocket (Socket.IO)',
    decisionBadge: 'Ditunda pasca-Sprint 4',
    recommended: false,
    nfr02Target: 'Ya (< 0,5 dtk)',
    backendReady: 'Belum tersedia (perlu gateway & room RBAC)',
    dependencyImpact: 'Tinggi (socket.io, adapter skala bila multi-instance)',
    proxyAndCorsComplexity: 'Tinggi (Upgrade header, heartbeat, sticky session)',
    sprint4Risk: 'Tinggi — sesuai Risiko #8 di Dokumen Perencanaan',
    summary:
      'Memberikan latensi terendah tetapi menambah kompleksitas autentikasi token, otorisasi per role/fakultas, dan konfigurasi deployment yang tidak sebanding untuk kebutuhan satu arah dashboard saat ini.',
  },
]

export function computeNextPollDelayMs(input: RealtimePollDelayInput): number | null {
  if (!input.isEnabled || !input.isTabVisible) {
    return null
  }
  const safeBase = Math.min(60_000, Math.max(1000, Math.floor(input.baseIntervalMs)))
  if (typeof input.retryAfterSeconds === 'number' && input.retryAfterSeconds > 0) {
    return Math.min(REALTIME_MAX_BACKOFF_MS, Math.ceil(input.retryAfterSeconds * 1000))
  }
  if (input.consecutiveErrors > 0) {
    const multiplier = Math.min(8, 2 ** Math.min(input.consecutiveErrors, 3))
    return Math.min(REALTIME_MAX_BACKOFF_MS, safeBase * multiplier)
  }
  return safeBase
}

export function evaluateNfr02Latency(
  latencyMs: number | null,
  intervalMs: number,
): { status: Nfr02Status; label: string; icon: string; estimatedMaxMs: number } {
  const safeLatency = latencyMs !== null && Number.isFinite(latencyMs) && latencyMs >= 0
    ? Math.round(latencyMs)
    : 0
  const estimatedMaxMs = Math.max(0, Math.round(intervalMs)) + safeLatency
  if (estimatedMaxMs <= NFR02_TARGET_MS) {
    return {
      status: 'MEMENUHI',
      label: 'Memenuhi NFR-02 (< 5 dtk)',
      icon: '✓',
      estimatedMaxMs,
    }
  }
  if (estimatedMaxMs <= 7000) {
    return {
      status: 'MENDEKATI',
      label: 'Mendekati batas 5 dtk',
      icon: '⏱',
      estimatedMaxMs,
    }
  }
  return {
    status: 'MELEBIHI',
    label: 'Melebihi target 5 dtk',
    icon: '⚠',
    estimatedMaxMs,
  }
}

export function computeAverageLatencyMs(samples: readonly RealtimeTelemetrySample[]): number | null {
  const valid = samples.filter((sample) => !sample.hadError && Number.isFinite(sample.latencyMs))
  if (valid.length === 0) return null
  const total = valid.reduce((sum, sample) => sum + sample.latencyMs, 0)
  return Math.round(total / valid.length)
}

export function resolvePollState(input: {
  isSyncing: boolean
  isEnabled: boolean
  isTabVisible: boolean
  consecutiveErrors: number
}): RealtimePollState {
  if (input.isSyncing) return 'SYNCING'
  if (!input.isEnabled) return 'PAUSED'
  if (!input.isTabVisible) return 'HIDDEN'
  if (input.consecutiveErrors > 0) return 'BACKOFF'
  return 'LIVE'
}

export const POLL_STATE_META: Record<
  RealtimePollState,
  { label: string; icon: string; tone: 'success' | 'info' | 'neutral' | 'warning' }
> = {
  LIVE: { label: 'Live · Adaptive Polling aktif', icon: '●', tone: 'success' },
  SYNCING: { label: 'Menyinkronkan data…', icon: '↻', tone: 'info' },
  PAUSED: { label: 'Live dijeda manual', icon: '⏸', tone: 'neutral' },
  HIDDEN: { label: 'Jeda otomatis (tab tersembunyi)', icon: '⏸', tone: 'neutral' },
  BACKOFF: { label: 'Mode backoff (error / batas laju)', icon: '⚠', tone: 'warning' },
}

export function buildDashboardSignature(input: {
  rooms: Array<{ id: string; status?: string; isActive?: boolean }>
  items: Array<{ id: string; stokTersedia: number; jumlahDipinjam: number }>
  loans: Array<{ id: string; status: string }>
}): string {
  const roomPart = input.rooms
    .map((r) => `${r.id}:${r.status ?? ''}:${r.isActive === false ? '0' : '1'}`)
    .sort()
    .join('|')
  const itemPart = input.items
    .map((i) => `${i.id}:${i.stokTersedia}:${i.jumlahDipinjam}`)
    .sort()
    .join('|')
  const loanPart = input.loans
    .map((l) => `${l.id}:${l.status}`)
    .sort()
    .join('|')
  return `${roomPart}#${itemPart}#${loanPart}`
}
