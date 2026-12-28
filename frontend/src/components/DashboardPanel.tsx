import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, apiRequest, apiRequestWithMeta, buildBackgroundPollHeaders } from '../services/api'
import { formatDateId, getApprovalNavLabel, isStaffReviewerRole } from '../utils/loanApproval'
import { canAccessHandover } from '../utils/handover'
import RealtimeDashboardPrototype from './RealtimeDashboardPrototype'
import {
  REALTIME_DEFAULT_INTERVAL_MS,
  buildDashboardSignature,
  computeNextPollDelayMs,
  resolvePollState,
  type RealtimeTelemetrySample,
} from '../utils/realtimeSpike'
import {
  buildLoanStatusDistribution,
  computeDashboardMetrics,
  getBorrowedItems,
  getDashboardLoansEndpoint,
  getDashboardScopeLabel,
  getInconsistentStockItems,
  getStockLevel,
  getStockWatchlist,
  getTodayIsoDate,
  groupItemsByCategory,
  groupRoomsByFloor,
  type DashboardItem,
  type DashboardLab,
  type DashboardLoanLite,
  type DashboardRoom,
} from '../utils/dashboard'
import { normalizeStockAvailability } from '../utils/security'

type DashboardUser = {
  namaLengkap: string
  role: string
}

type DashboardTargetPage = 'master' | 'availability' | 'booking' | 'history' | 'approvals' | 'handover'

type UsedResourceItem = {
  loanRequestId: string
  status: string
  tanggalMulai: string
  durasiHari: number
  unitKerja: string
  ruang: { id: string; kode: string; lantai: number; nomor: number } | null
  laboratorium: { id: string; kode: string; nama: string; pengelola: string | null } | null
}

type OverdueLoanItem = {
  id: string
  status: string
  tanggalMulai: string
  durasiHari: number
  unitKerja: string
  keperluan: string
  peminjam?: { namaLengkap?: string | null } | null
  ruang?: { kode: string; lantai: number } | null
  laboratorium?: { nama: string; kode: string } | null
  melewatiBatasWaktuTunggu?: boolean
  durasiMenungguJam?: number
  batasWaktuTungguJam?: number
}

type BackendDashboardData = {
  role: string
  generatedAt?: string
  fakultas?: { id: string; nama: string }
  menungguVerifikasiTu?: number
  jumlahMelewatiBatasWaktu?: number
  pengajuanMelewatiBatasWaktu?: OverdueLoanItem[]
  ruangSedangDipakai?: UsedResourceItem[]
  labSedangDipakai?: UsedResourceItem[]
  notifikasiBelumDiketahui?: number
}

type DashboardState = {
  rooms: DashboardRoom[]
  labs: DashboardLab[]
  items: DashboardItem[]
  loans: DashboardLoanLite[]
  backendSummary: BackendDashboardData | null
  lastNotModified: boolean
  loading: boolean
  errors: string[]
}

function formatError(label: string, reason: unknown): string {
  const detail = reason instanceof Error ? reason.message : 'Gagal memuat data.'
  return `${label}: ${detail}`
}

export default function DashboardPanel({
  user,
  onNavigate,
}: {
  user: DashboardUser
  onNavigate: (page: DashboardTargetPage) => void
}) {
  const today = useMemo(() => getTodayIsoDate(), [])
  const loansEndpoint = getDashboardLoansEndpoint(user.role)
  const scopeLabel = getDashboardScopeLabel(user.role)
  const canBorrow = user.role === 'MAHASISWA'
  const canReview = isStaffReviewerRole(user.role)
  const canManageHandover = canAccessHandover(user.role)

  const [showAllStock, setShowAllStock] = useState(false)
  const [liveEnabled, setLiveEnabled] = useState(true)
  const [pollIntervalMs, setPollIntervalMs] = useState(REALTIME_DEFAULT_INTERVAL_MS)
  const [isTabVisible, setIsTabVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible',
  )
  const [isSyncing, setIsSyncing] = useState(false)
  const [consecutiveErrors, setConsecutiveErrors] = useState(0)
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | undefined>(undefined)
  const [samples, setSamples] = useState<RealtimeTelemetrySample[]>([])
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null)
  const [tickCount, setTickCount] = useState(0)
  const [changeCount, setChangeCount] = useState(0)
  const [state, setState] = useState<DashboardState>({
    rooms: [],
    labs: [],
    items: [],
    loans: [],
    backendSummary: null,
    lastNotModified: false,
    loading: true,
    errors: [],
  })

  const abortRef = useRef<AbortController | null>(null)
  const signatureRef = useRef<string | null>(null)
  const etagRef = useRef<string | null>(null)
  const hasLoadedOnceRef = useRef(false)
  const consecutiveErrorsRef = useRef(0)

  const fetchDashboard = useCallback(
    async (silent: boolean) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      const startedAt = performance.now()

      setIsSyncing(true)
      if (!silent && !hasLoadedOnceRef.current) {
        setState((current) => ({ ...current, loading: true, errors: [] }))
      }

      const pollHeaders: Record<string, string> = buildBackgroundPollHeaders(silent) ?? {}
      const dashHeaders: Record<string, string> = { ...pollHeaders }
      if (etagRef.current) dashHeaders['If-None-Match'] = etagRef.current

      try {
        const dashRes = await apiRequestWithMeta<BackendDashboardData>('/dashboard', {
          signal: controller.signal,
          headers: dashHeaders,
        })
        if (controller.signal.aborted) return

        if (dashRes.etag) {
          etagRef.current = dashRes.etag
        }

        const latencyMs = Math.max(1, Math.round(performance.now() - startedAt))

        // 304 Not Modified: pertahankan state terakhir tanpa menimpa data.
        if (dashRes.notModified && hasLoadedOnceRef.current) {
          consecutiveErrorsRef.current = 0
          setConsecutiveErrors(0)
          setRetryAfterSeconds(undefined)
          setState((current) => ({ ...current, lastNotModified: true, loading: false, errors: [] }))
          setTickCount((count) => count + 1)
          setSamples((current) => [
            {
              latencyMs,
              hadError: false,
              timestampIso: new Date().toISOString(),
              changedCount: 0,
            },
            ...current,
          ].slice(0, 12))
          return
        }

        const results = await Promise.allSettled([
          apiRequest<DashboardRoom[]>(`/rooms?date=${encodeURIComponent(today)}`, {
            signal: controller.signal,
            headers: pollHeaders,
          }),
          apiRequest<DashboardLab[]>('/labs', { signal: controller.signal, headers: pollHeaders }),
          apiRequest<DashboardItem[]>('/items', { signal: controller.signal, headers: pollHeaders }),
          apiRequest<DashboardLoanLite[]>(loansEndpoint, {
            signal: controller.signal,
            headers: pollHeaders,
          }),
        ])
        if (controller.signal.aborted) return

        const [roomsRes, labsRes, itemsRes, loansRes] = results
        const errors: string[] = []
        let detectedRetryAfter: number | undefined

        const rooms = roomsRes.status === 'fulfilled' ? roomsRes.value : []
        const labs = labsRes.status === 'fulfilled' ? labsRes.value : []
        const items = itemsRes.status === 'fulfilled' ? itemsRes.value : []
        const loans = loansRes.status === 'fulfilled' ? loansRes.value : []

        for (const [label, res] of [
          ['Ruang kelas', roomsRes],
          ['Laboratorium', labsRes],
          ['Barang & stok', itemsRes],
          ['Pengajuan', loansRes],
        ] as const) {
          if (res.status === 'rejected') {
            errors.push(formatError(label, res.reason))
            if (res.reason instanceof ApiError && res.reason.status === 429) {
              detectedRetryAfter = Math.max(
                detectedRetryAfter ?? 0,
                res.reason.retryAfterSeconds ?? 10,
              )
            }
          }
        }

        const totalLatencyMs = Math.max(1, Math.round(performance.now() - startedAt))
        const allFailed = errors.length === 4
        const hadError = errors.length > 0
        const nextSignature = buildDashboardSignature({ rooms, items, loans })
        const changed =
          !allFailed && signatureRef.current !== null && signatureRef.current !== nextSignature

        if (!allFailed) {
          signatureRef.current = nextSignature
          hasLoadedOnceRef.current = true
          setState({
            rooms,
            labs,
            items,
            loans,
            backendSummary: dashRes.data,
            lastNotModified: false,
            loading: false,
            errors,
          })
          setLastUpdatedAt(dashRes.data?.generatedAt ?? new Date().toISOString())
        } else {
          setState((current) => ({
            ...current,
            backendSummary: dashRes.data ?? current.backendSummary,
            lastNotModified: false,
            loading: false,
            errors,
          }))
        }

        const nextErrors = hadError ? consecutiveErrorsRef.current + 1 : 0
        consecutiveErrorsRef.current = nextErrors
        setConsecutiveErrors(nextErrors)
        setRetryAfterSeconds(detectedRetryAfter)
        setTickCount((count) => count + 1)
        if (changed) {
          setChangeCount((count) => count + 1)
        }
        setSamples((current) => [
          {
            latencyMs: totalLatencyMs,
            hadError,
            timestampIso: new Date().toISOString(),
            changedCount: changed ? 1 : 0,
          },
          ...current,
        ].slice(0, 12))
      } catch (error) {
        if (controller.signal.aborted) return
        const latencyMs = Math.max(1, Math.round(performance.now() - startedAt))
        const retryAfter = error instanceof ApiError && error.status === 429
          ? error.retryAfterSeconds ?? 10
          : undefined
        const nextErrors = consecutiveErrorsRef.current + 1
        consecutiveErrorsRef.current = nextErrors
        setConsecutiveErrors(nextErrors)
        setRetryAfterSeconds(retryAfter)
        setState((current) => ({
          ...current,
          loading: false,
          lastNotModified: false,
          errors: [formatError('Dashboard API', error)],
        }))
        setTickCount((count) => count + 1)
        setSamples((current) => [
          {
            latencyMs,
            hadError: true,
            timestampIso: new Date().toISOString(),
            changedCount: 0,
          },
          ...current,
        ].slice(0, 12))
      } finally {
        if (!controller.signal.aborted) {
          setIsSyncing(false)
        }
      }
    },
    [today, loansEndpoint],
  )

  useEffect(() => {
    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible'
      setIsTabVisible(visible)
      if (visible && liveEnabled) {
        void fetchDashboard(true)
      }
    }
    const handleFocus = () => {
      if (liveEnabled && document.visibilityState === 'visible') {
        void fetchDashboard(true)
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleFocus)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleFocus)
    }
  }, [fetchDashboard, liveEnabled])

  useEffect(() => {
    void Promise.resolve().then(() => fetchDashboard(false))
    return () => {
      abortRef.current?.abort()
    }
  }, [fetchDashboard])

  const nextDelayMs = computeNextPollDelayMs({
    baseIntervalMs: pollIntervalMs,
    consecutiveErrors,
    retryAfterSeconds,
    isTabVisible,
    isEnabled: liveEnabled,
  })

  useEffect(() => {
    if (nextDelayMs === null) return
    const timer = window.setTimeout(() => {
      void fetchDashboard(true)
    }, nextDelayMs)
    return () => window.clearTimeout(timer)
  }, [fetchDashboard, nextDelayMs, tickCount])

  const pollState = resolvePollState({
    isSyncing,
    isEnabled: liveEnabled,
    isTabVisible,
    consecutiveErrors,
  })

  const metrics = useMemo(
    () => computeDashboardMetrics(state.rooms, state.labs, state.items, state.loans),
    [state.rooms, state.labs, state.items, state.loans],
  )
  const floorSummaries = useMemo(() => groupRoomsByFloor(state.rooms), [state.rooms])
  const categorySummaries = useMemo(() => groupItemsByCategory(state.items), [state.items])
  const borrowedItems = useMemo(() => getBorrowedItems(state.items), [state.items])
  const stockWatchlist = useMemo(() => getStockWatchlist(state.items), [state.items])
  const inconsistentStockItems = useMemo(
    () => getInconsistentStockItems(state.items),
    [state.items],
  )
  const statusBars = useMemo(() => buildLoanStatusDistribution(state.loans), [state.loans])

  const activeLabIds = useMemo(() => {
    const ids = new Set<string>()
    for (const loan of state.loans) {
      if (loan.status === 'DIKELUARKAN' && loan.labId) ids.add(loan.labId)
    }
    return ids
  }, [state.loans])

  const displayedStock = showAllStock ? stockWatchlist : stockWatchlist.slice(0, 6)

  const donutRadius = 46
  const donutCircumference = 2 * Math.PI * donutRadius
  const usedRatio =
    metrics.totalStockUnits > 0
      ? Math.min(1, metrics.totalBorrowedUnits / metrics.totalStockUnits)
      : 0
  const usedPercent = Math.round(usedRatio * 100)
  const availablePercent = metrics.totalStockUnits > 0 ? 100 - usedPercent : 0
  const usedStroke = usedRatio * donutCircumference

  const primaryAction = canBorrow
    ? { label: 'Ajukan peminjaman', target: 'booking' as DashboardTargetPage }
    : canReview
      ? { label: getApprovalNavLabel(user.role), target: 'approvals' as DashboardTargetPage }
      : { label: 'Cek ketersediaan', target: 'availability' as DashboardTargetPage }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">DASHBOARD RINGKAS · UKRI</p>
          <h1>Dashboard sarana &amp; prasarana</h1>
          <p>
            Ringkasan ruang kelas, laboratorium, barang yang sedang dipakai, stok tersedia, dan
            distribusi pengajuan pada {formatDateId(today)}.
          </p>
        </div>
        <div className="st-row-actions">
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => void fetchDashboard(false)}
            disabled={isSyncing}
          >
            {isSyncing ? 'Memuat…' : 'Muat ulang'}
          </button>
          <button
            type="button"
            className="st-button"
            onClick={() => onNavigate(primaryAction.target)}
          >
            {primaryAction.label}
          </button>
        </div>
      </div>

      {state.errors.length > 0 && (
        <div className="st-alert" role="alert">
          <div>
            <strong>Sebagian data dashboard belum dapat dimuat:</strong>
            <ul className="st-issue-list">
              {state.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => void fetchDashboard(false)}
          >
            Coba lagi
          </button>
        </div>
      )}

      <RealtimeDashboardPrototype
        pollState={pollState}
        isEnabled={liveEnabled}
        intervalMs={pollIntervalMs}
        nextDelayMs={nextDelayMs}
        consecutiveErrors={consecutiveErrors}
        samples={samples}
        lastUpdatedAt={lastUpdatedAt}
        tickCount={tickCount}
        changeCount={changeCount}
        onToggleEnabled={() => setLiveEnabled((current) => !current)}
        onChangeInterval={(nextMs) => {
          setPollIntervalMs(nextMs)
          setRetryAfterSeconds(undefined)
        }}
        onManualSync={() => void fetchDashboard(false)}
      />

      {/* Row 1: KPI Cards */}
      <div className="st-approval-stats" aria-label="Ringkasan utama sarana dan prasarana">
        <button
          type="button"
          className="st-stat-card"
          onClick={() => onNavigate('availability')}
        >
          <span className="st-stat-label">Ruang kelas</span>
          <strong className="st-stat-value">{state.loading ? '—' : metrics.totalRooms}</strong>
          <span className="st-stat-hint">
            {metrics.roomsAvailable} tersedia · {metrics.roomsInUse} dipakai hari ini
          </span>
        </button>

        <button
          type="button"
          className="st-stat-card"
          onClick={() => onNavigate('availability')}
        >
          <span className="st-stat-label">Laboratorium</span>
          <strong className="st-stat-value">{state.loading ? '—' : metrics.totalLabs}</strong>
          <span className="st-stat-hint">
            {metrics.labsInUse > 0
              ? `${metrics.labsInUse} berstatus dikeluarkan`
              : 'Data lab aktif terdaftar'}
          </span>
        </button>

        <button
          type="button"
          className="st-stat-card"
          onClick={() => onNavigate(canManageHandover ? 'handover' : 'master')}
        >
          <span className="st-stat-label">Barang sedang dipakai</span>
          <strong className="st-stat-value">
            {state.loading ? '—' : metrics.totalBorrowedUnits}
          </strong>
          <span className="st-stat-hint">
            Dari {metrics.borrowedItemTypes} jenis barang keluar
          </span>
        </button>

        <button
          type="button"
          className="st-stat-card"
          onClick={() => onNavigate('master')}
        >
          <span className="st-stat-label">Stok barang tersedia</span>
          <strong className="st-stat-value">
            {state.loading ? '—' : `${metrics.totalAvailableUnits}/${metrics.totalStockUnits}`}
          </strong>
          <span className="st-stat-hint">
            {metrics.outOfStockCount} habis · {metrics.lowStockCount} menipis
          </span>
        </button>
      </div>

      {/* Ringkasan SLA Menunggu Lama & Sarana Dipakai dari GET /api/v1/dashboard */}
      {state.backendSummary && (
        <section className="st-detail-card" aria-label="Penanda SLA dan sarana sedang dipakai">
          <div className="st-detail-card-head">
            <h3>
              Pemantauan SLA &amp; Sarana Dipakai (<code>GET /dashboard</code>)
            </h3>
            <span className={`st-spike-state is-${state.lastNotModified ? 'info' : 'success'}`}>
              {state.lastNotModified ? '304 Not Modified (ETag sama)' : '200 OK (data terbaru)'}
            </span>
          </div>

          <div className="st-approval-stats">
            <div className="st-stat-card">
              <span className="st-stat-label">Melewati batas tunggu (SLA)</span>
              <strong className="st-stat-value">
                {state.backendSummary.jumlahMelewatiBatasWaktu ?? 0}
              </strong>
              <span className="st-stat-hint">
                Batas:{' '}
                {state.backendSummary.pengajuanMelewatiBatasWaktu?.[0]?.batasWaktuTungguJam ?? 24}{' '}
                jam
              </span>
            </div>
            {Array.isArray(state.backendSummary.ruangSedangDipakai) && (
              <div className="st-stat-card">
                <span className="st-stat-label">Ruang sedang dipakai / disetujui</span>
                <strong className="st-stat-value">
                  {state.backendSummary.ruangSedangDipakai.length}
                </strong>
                <span className="st-stat-hint">Dari field ruangSedangDipakai</span>
              </div>
            )}
            {Array.isArray(state.backendSummary.labSedangDipakai) && (
              <div className="st-stat-card">
                <span className="st-stat-label">Lab sedang dipakai / disetujui</span>
                <strong className="st-stat-value">
                  {state.backendSummary.labSedangDipakai.length}
                </strong>
                <span className="st-stat-hint">Dari field labSedangDipakai</span>
              </div>
            )}
            {typeof state.backendSummary.notifikasiBelumDiketahui === 'number' && (
              <div className="st-stat-card">
                <span className="st-stat-label">Notifikasi belum diketahui</span>
                <strong className="st-stat-value">
                  {state.backendSummary.notifikasiBelumDiketahui}
                </strong>
                <span className="st-stat-hint">Khusus Kabiro Umum</span>
              </div>
            )}
          </div>

          {(state.backendSummary.pengajuanMelewatiBatasWaktu?.length ?? 0) > 0 && (
            <div className="st-alert" role="status">
              <div>
                <strong>
                  Perhatian: {state.backendSummary.jumlahMelewatiBatasWaktu} pengajuan melewati
                  batas waktu tunggu!
                </strong>
                <ul className="st-issue-list">
                  {state.backendSummary.pengajuanMelewatiBatasWaktu?.slice(0, 5).map((item) => (
                    <li key={item.id}>
                      <strong>{item.unitKerja}</strong> ({item.status}) — menunggu{' '}
                      <strong>{item.durasiMenungguJam ?? 0} jam</strong> (batas{' '}
                      {item.batasWaktuTungguJam ?? 24} jam) · {formatDateId(item.tanggalMulai)}
                    </li>
                  ))}
                </ul>
              </div>
              {canReview && (
                <button
                  type="button"
                  className="st-button st-button-secondary"
                  onClick={() => onNavigate('approvals')}
                >
                  Tinjau antrean
                </button>
              )}
            </div>
          )}

          {((state.backendSummary.ruangSedangDipakai?.length ?? 0) > 0
            || (state.backendSummary.labSedangDipakai?.length ?? 0) > 0) && (
            <div className="st-table-wrap">
              <table className="st-table">
                <thead>
                  <tr>
                    <th>Jenis</th>
                    <th>Nama / Kode</th>
                    <th>Unit Kerja</th>
                    <th>Jadwal</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.backendSummary.ruangSedangDipakai?.map((entry) => (
                    <tr key={`room-${entry.loanRequestId}`}>
                      <td>Ruang</td>
                      <td>
                        <strong>
                          Ruang {entry.ruang?.kode ?? '—'} (Lt. {entry.ruang?.lantai ?? '—'})
                        </strong>
                      </td>
                      <td>{entry.unitKerja}</td>
                      <td>
                        {formatDateId(entry.tanggalMulai)} ({entry.durasiHari} hari)
                      </td>
                      <td>{entry.status}</td>
                    </tr>
                  ))}
                  {state.backendSummary.labSedangDipakai?.map((entry) => (
                    <tr key={`lab-${entry.loanRequestId}`}>
                      <td>Lab</td>
                      <td>
                        <strong>
                          {entry.laboratorium?.nama ?? '—'} ({entry.laboratorium?.kode ?? '—'})
                        </strong>
                      </td>
                      <td>{entry.unitKerja}</td>
                      <td>
                        {formatDateId(entry.tanggalMulai)} ({entry.durasiHari} hari)
                      </td>
                      <td>{entry.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Row 2: Grafik Ringkas */}
      <div className="st-dash-charts-grid">
        <section className="st-dash-card" aria-labelledby="chart-stock-heading">
          <div className="st-dash-card-head">
            <div>
              <h2 id="chart-stock-heading">Grafik stok barang</h2>
              <p className="st-muted">Perbandingan unit tersedia dan sedang dipakai per kategori.</p>
            </div>
          </div>

          {state.loading ? (
            <p className="st-muted" role="status">Memuat grafik stok…</p>
          ) : metrics.totalStockUnits === 0 ? (
            <p className="st-muted">Belum ada data stok barang untuk ditampilkan.</p>
          ) : (
            <>
              <div className="st-dash-donut-row">
                <svg
                  className="st-dash-donut"
                  viewBox="0 0 120 120"
                  role="img"
                  aria-label={`${availablePercent}% stok tersedia dan ${usedPercent}% sedang dipakai`}
                >
                  <title>
                    Stok tersedia {availablePercent}% ({metrics.totalAvailableUnits} unit), sedang
                    dipakai {usedPercent}% ({metrics.totalBorrowedUnits} unit)
                  </title>
                  <circle
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke="#dcece8"
                    strokeWidth="16"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke="#1f5556"
                    strokeWidth="16"
                    strokeDasharray={`${donutCircumference - usedStroke} ${donutCircumference}`}
                    strokeDashoffset="0"
                    transform="rotate(-90 60 60)"
                  />
                  {usedStroke > 0 && (
                    <circle
                      cx="60"
                      cy="60"
                      r={donutRadius}
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="16"
                      strokeDasharray={`${usedStroke} ${donutCircumference}`}
                      strokeDashoffset={-(donutCircumference - usedStroke)}
                      transform="rotate(-90 60 60)"
                    />
                  )}
                  <text x="60" y="56" textAnchor="middle" className="st-donut-pct">
                    {availablePercent}%
                  </text>
                  <text x="60" y="72" textAnchor="middle" className="st-donut-sub">
                    Tersedia
                  </text>
                </svg>

                <ul className="st-dash-legend">
                  <li>
                    <span className="st-legend-swatch is-available" aria-hidden="true" />
                    <span>
                      Tersedia: <strong>{metrics.totalAvailableUnits}</strong> unit (
                      {availablePercent}%)
                    </span>
                  </li>
                  <li>
                    <span className="st-legend-swatch is-used" aria-hidden="true" />
                    <span>
                      Sedang dipakai: <strong>{metrics.totalBorrowedUnits}</strong> unit (
                      {usedPercent}%)
                    </span>
                  </li>
                  <li>
                    <span className="st-legend-swatch is-total" aria-hidden="true" />
                    <span>
                      Total inventaris: <strong>{metrics.totalStockUnits}</strong> unit (
                      {state.items.length} jenis)
                    </span>
                  </li>
                </ul>
              </div>

              <div className="st-bar-list">
                {categorySummaries.map((cat) => {
                  const total = Math.max(1, cat.totalStok)
                  const availWidth = Math.round((cat.stokTersedia / total) * 100)
                  const usedWidth = Math.round((cat.jumlahDipinjam / total) * 100)
                  return (
                    <div className="st-bar-row" key={cat.kategori}>
                      <div className="st-bar-meta">
                        <strong>{cat.kategori}</strong>
                        <span>
                          {cat.stokTersedia} tersedia · {cat.jumlahDipinjam} dipakai (total{' '}
                          {cat.totalStok})
                        </span>
                      </div>
                      <div className="st-bar-track" aria-hidden="true">
                        <div className="st-bar-fill is-success" style={{ width: `${availWidth}%` }} />
                        <div className="st-bar-fill is-used" style={{ width: `${usedWidth}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </section>

        <section className="st-dash-card" aria-labelledby="chart-loans-heading">
          <div className="st-dash-card-head">
            <div>
              <h2 id="chart-loans-heading">Distribusi status pengajuan</h2>
              <p className="st-muted">
                Cakupan: <strong>{scopeLabel}</strong> ({metrics.totalLoans} total ·{' '}
                {metrics.activeLoansCount} aktif)
              </p>
            </div>
          </div>

          {state.loading ? (
            <p className="st-muted" role="status">Memuat grafik pengajuan…</p>
          ) : statusBars.length === 0 ? (
            <p className="st-muted">Belum ada data pengajuan pada cakupan {scopeLabel}.</p>
          ) : (
            <div className="st-bar-list">
              {statusBars.map((bar) => (
                <div className="st-bar-row" key={bar.status}>
                  <div className="st-bar-meta">
                    <span className={`st-loan-badge is-${bar.tone}`}>
                      <span aria-hidden="true">{bar.icon}</span>
                      <span>{bar.label}</span>
                    </span>
                    <span>
                      <strong>{bar.count}</strong> pengajuan ({bar.percent}%)
                    </span>
                  </div>
                  <div className="st-bar-track" aria-hidden="true">
                    <div
                      className={`st-bar-fill is-${bar.tone}`}
                      style={{ width: `${Math.max(4, bar.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Ruang Kelas & Laboratorium */}
      <div className="st-review-grid st-dash-section-grid">
        <section className="st-dash-card" aria-labelledby="dash-rooms-heading">
          <div className="st-dash-card-head">
            <div>
              <h2 id="dash-rooms-heading">Ruang kelas per lantai</h2>
              <p className="st-muted">Ketersediaan hari ini ({formatDateId(today)}).</p>
            </div>
            <button
              type="button"
              className="st-button st-button-secondary"
              onClick={() => onNavigate('availability')}
            >
              Lihat ketersediaan
            </button>
          </div>

          {state.loading ? (
            <p className="st-muted" role="status">Memuat data ruang…</p>
          ) : floorSummaries.length === 0 ? (
            <p className="st-muted">Belum ada data ruang kelas aktif.</p>
          ) : (
            <ul className="st-floor-list">
              {floorSummaries.map((floor) => {
                const availPct = Math.round((floor.available / Math.max(1, floor.total)) * 100)
                const usedPct = Math.round((floor.inUse / Math.max(1, floor.total)) * 100)
                return (
                  <li key={floor.lantai} className="st-floor-row">
                    <div className="st-bar-meta">
                      <strong>Lantai {floor.lantai} ({floor.total} ruang)</strong>
                      <span>
                        {floor.available} tersedia · {floor.inUse} dipakai
                        {floor.unavailable > 0 ? ` · ${floor.unavailable} tidak tersedia` : ''}
                      </span>
                    </div>
                    <div className="st-bar-track" aria-hidden="true">
                      <div className="st-bar-fill is-success" style={{ width: `${availPct}%` }} />
                      <div className="st-bar-fill is-used" style={{ width: `${usedPct}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="st-dash-card" aria-labelledby="dash-labs-heading">
          <div className="st-dash-card-head">
            <div>
              <h2 id="dash-labs-heading">Laboratorium</h2>
              <p className="st-muted">Daftar laboratorium aktif di sistem.</p>
            </div>
          </div>

          {state.loading ? (
            <p className="st-muted" role="status">Memuat data laboratorium…</p>
          ) : state.labs.length === 0 ? (
            <p className="st-muted">Belum ada data laboratorium aktif.</p>
          ) : (
            <div className="st-table-wrap">
              <table className="st-table">
                <thead>
                  <tr>
                    <th>Laboratorium</th>
                    <th>Kode</th>
                    <th>Pengelola</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.labs.map((lab) => {
                    const inUse = activeLabIds.has(lab.id)
                    return (
                      <tr key={lab.id}>
                        <td>{lab.nama}</td>
                        <td className="st-muted">{lab.kode}</td>
                        <td>{lab.pengelola ?? '—'}</td>
                        <td>
                          <span className={`st-loan-badge ${inUse ? 'is-active' : 'is-success'}`}>
                            <span aria-hidden="true">{inUse ? '↗' : '✓'}</span>
                            <span>{inUse ? 'Dipakai' : 'Aktif'}</span>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="st-note">
            Catatan: API jadwal laboratorium per tanggal belum tersedia. Status &ldquo;Dipakai&rdquo;
            di sini merujuk pada pengajuan berstatus <strong>DIKELUARKAN</strong> dalam cakupan{' '}
            {scopeLabel}.
          </p>
        </section>
      </div>

      {/* Row 4: Barang yang Sedang Dipakai & Pantauan Stok */}
      <div className="st-review-grid st-dash-section-grid">
        <section className="st-dash-card" aria-labelledby="dash-borrowed-heading">
          <div className="st-dash-card-head">
            <div>
              <h2 id="dash-borrowed-heading">Barang yang sedang dipakai</h2>
              <p className="st-muted">Barang fisik yang sedang keluar melalui serah terima.</p>
            </div>
            {canManageHandover && (
              <button
                type="button"
                className="st-button st-button-secondary"
                onClick={() => onNavigate('handover')}
              >
                Buka serah terima
              </button>
            )}
          </div>

          {state.loading ? (
            <p className="st-muted" role="status">Memuat barang yang sedang dipakai…</p>
          ) : borrowedItems.length === 0 ? (
            <div className="st-empty">
              Tidak ada barang inventaris yang sedang dipinjam / keluar saat ini.
            </div>
          ) : (
            <div className="st-table-wrap">
              <table className="st-table">
                <thead>
                  <tr>
                    <th>Barang</th>
                    <th>Kategori</th>
                    <th>Dipakai</th>
                    <th>Sisa</th>
                  </tr>
                </thead>
                <tbody>
                  {borrowedItems.map((item) => {
                    const safeStock = normalizeStockAvailability(item)
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="st-cell-primary">{item.nama}</div>
                          <div className="st-cell-meta">{item.kode}</div>
                        </td>
                        <td>{item.kategori}</td>
                        <td>
                          <span className="st-loan-badge is-warning">
                            <span aria-hidden="true">↗</span>
                            <span>{safeStock.jumlahDipinjam}</span>
                          </span>
                        </td>
                        <td>{safeStock.stokTersedia}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="st-note">
            Pengajuan berstatus <strong>DISETUJUI</strong> belum masuk ke angka ini hingga staf
            BAUM mencatat serah terima (<strong>DIKELUARKAN</strong>).
          </p>
        </section>

        <section className="st-dash-card" aria-labelledby="dash-stock-heading">
          <div className="st-dash-card-head">
            <div>
              <h2 id="dash-stock-heading">Pantauan stok barang</h2>
              <p className="st-muted">Diurutkan dari stok tersedia paling sedikit.</p>
            </div>
            {stockWatchlist.length > 6 && (
              <button
                type="button"
                className="st-button st-button-secondary"
                onClick={() => setShowAllStock((all) => !all)}
              >
                {showAllStock ? 'Tampilkan ringkas' : `Lihat semua (${stockWatchlist.length})`}
              </button>
            )}
          </div>

          {inconsistentStockItems.length > 0 && (
            <div className="st-alert" role="alert">
              <span>
                Perhatian: terdeteksi inkonsistensi angka stok pada{' '}
                <strong>{inconsistentStockItems.length}</strong> barang dari server. Nilai negatif
                disembunyikan sebagai 0; mohon konfirmasi data stok di backend.
              </span>
            </div>
          )}

          {state.loading ? (
            <p className="st-muted" role="status">Memuat pantauan stok…</p>
          ) : stockWatchlist.length === 0 ? (
            <p className="st-muted">Belum ada data barang inventaris.</p>
          ) : (
            <div className="st-table-wrap">
              <table className="st-table">
                <thead>
                  <tr>
                    <th>Barang</th>
                    <th>Tersedia / total</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedStock.map((item) => {
                    const safeStock = normalizeStockAvailability(item)
                    const level = getStockLevel({
                      totalStok: safeStock.totalStok,
                      stokTersedia: safeStock.stokTersedia,
                    })
                    const pct = Math.round(
                      (safeStock.stokTersedia / Math.max(1, safeStock.totalStok)) * 100,
                    )
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="st-cell-primary">{item.nama}</div>
                          <div className="st-cell-meta">{item.kategori}</div>
                        </td>
                        <td>
                          <div className="st-cell-primary">
                            {safeStock.stokTersedia} / {safeStock.totalStok}
                          </div>
                          <div className="st-mini-meter" aria-hidden="true">
                            <div
                              className={`st-bar-fill is-${level.tone}`}
                              style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                            />
                          </div>
                        </td>
                        <td>
                          <span className={`st-loan-badge is-${safeStock.isInconsistent ? 'warning' : level.tone}`}>
                            <span aria-hidden="true">{safeStock.isInconsistent ? '!' : level.icon}</span>
                            <span>{safeStock.isInconsistent ? 'Perlu cek stok' : level.label}</span>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </section>
  )
}
