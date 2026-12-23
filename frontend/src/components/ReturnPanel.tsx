import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiRequest } from '../services/api'
import {
  STATUS_META,
  formatDateId,
  formatDateTimeId,
  formatRoleLabel,
  getReviewDetailEndpoint,
  type LoanRequestDetail,
  type LoanRequestReport,
} from '../utils/loanApproval'
import {
  CONDITION_META,
  CONDITION_OPTIONS,
  MOVEMENT_TYPE_META,
  computeActualReturnStockDeltas,
  computeProjectedReturnStockDeltas,
  countMovementTotals,
  countReturnBuckets,
  createInitialInspections,
  filterReturnRequests,
  filterStockMovements,
  summarizeInspectionConditions,
  validateReturnInspections,
  type ItemInspectionEntry,
  type ItemReturnCondition,
  type ReturnFilterTab,
  type ReturnStockDelta,
  type StockItemSnapshot,
  type StockMovementRecord,
  type StockMovementType,
} from '../utils/returnInspection'
import type { ManualStatusTransitionPayload } from '../utils/notifications'

type PanelUser = {
  namaLengkap: string
  role: string
}

type ListState = {
  data: LoanRequestReport[]
  loading: boolean
  error: string
}

type DetailState = {
  data: LoanRequestDetail | null
  loading: boolean
  error: string
}

type NoticeState = {
  tone: 'success' | 'error'
  message: string
}

type StockState = {
  items: StockItemSnapshot[]
  movements: StockMovementRecord[]
  loading: boolean
  error: string
}

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba lagi.'
}

export default function ReturnPanel({
  user,
  onStatusTransition,
}: {
  user: PanelUser
  onStatusTransition?: (payload: ManualStatusTransitionPayload) => void
}) {
  const [refreshKey, setRefreshKey] = useState(0)
  const [listState, setListState] = useState<ListState>({ data: [], loading: true, error: '' })
  const [stockState, setStockState] = useState<StockState>({
    items: [],
    movements: [],
    loading: true,
    error: '',
  })
  const [activeTab, setActiveTab] = useState<ReturnFilterTab>('DIKELUARKAN')
  const [searchQuery, setSearchQuery] = useState('')
  const [movementFilter, setMovementFilter] = useState<'ALL' | StockMovementType>('ALL')
  const [movementQuery, setMovementQuery] = useState('')
  const [pageNotice, setPageNotice] = useState<NoticeState | null>(null)

  const [selectedSummary, setSelectedSummary] = useState<LoanRequestReport | null>(null)
  const [detailState, setDetailState] = useState<DetailState>({
    data: null,
    loading: false,
    error: '',
  })
  const detailAbortRef = useRef<AbortController | null>(null)

  const [inspections, setInspections] = useState<Record<string, ItemInspectionEntry>>({})
  const [verifiedDeltas, setVerifiedDeltas] = useState<ReturnStockDelta[] | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [modalNotice, setModalNotice] = useState<NoticeState | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined
        setListState((current) => ({ ...current, loading: true, error: '' }))
        setStockState((current) => ({ ...current, loading: true, error: '' }))
        return Promise.allSettled([
          apiRequest<LoanRequestReport[]>('/loan-requests/baum', { signal: controller.signal }),
          apiRequest<StockItemSnapshot[]>('/items', { signal: controller.signal }),
          apiRequest<StockMovementRecord[]>('/items/movements', { signal: controller.signal }),
        ])
      })
      .then((results) => {
        if (!results || controller.signal.aborted) return
        const [loansRes, itemsRes, movementsRes] = results

        if (loansRes.status === 'fulfilled') {
          setListState({ data: loansRes.value, loading: false, error: '' })
        } else {
          setListState({ data: [], loading: false, error: getErrorText(loansRes.reason) })
        }

        const stockErrors: string[] = []
        const items = itemsRes.status === 'fulfilled' ? itemsRes.value : []
        const movements = movementsRes.status === 'fulfilled' ? movementsRes.value : []
        if (itemsRes.status === 'rejected') {
          stockErrors.push(`Stok barang: ${getErrorText(itemsRes.reason)}`)
        }
        if (movementsRes.status === 'rejected') {
          stockErrors.push(`Riwayat stok: ${getErrorText(movementsRes.reason)}`)
        }
        setStockState({
          items,
          movements,
          loading: false,
          error: stockErrors.join(' · '),
        })
      })
    return () => controller.abort()
  }, [refreshKey])

  const loadDetail = useCallback(
    (requestId: string) => {
      detailAbortRef.current?.abort()
      const controller = new AbortController()
      detailAbortRef.current = controller
      setDetailState((current) => ({
        data: current.data?.id === requestId ? current.data : null,
        loading: true,
        error: '',
      }))
      apiRequest<LoanRequestDetail>(getReviewDetailEndpoint(user.role, requestId), {
        signal: controller.signal,
      })
        .then((detail) => {
          if (controller.signal.aborted) return
          setDetailState({ data: detail, loading: false, error: '' })
          setSelectedSummary(detail)
          setInspections((current) => {
            const base = createInitialInspections(detail)
            for (const key of Object.keys(base)) {
              if (current[key]) base[key] = current[key]
            }
            return base
          })
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return
          setDetailState({ data: null, loading: false, error: getErrorText(error) })
        })
    },
    [user.role],
  )

  useEffect(() => {
    return () => {
      detailAbortRef.current?.abort()
    }
  }, [])

  const closeModal = useCallback(() => {
    if (submitting) return
    detailAbortRef.current?.abort()
    setSelectedSummary(null)
    setDetailState({ data: null, loading: false, error: '' })
    setInspections({})
    setVerifiedDeltas(null)
    setConfirming(false)
    setModalNotice(null)
  }, [submitting])

  useEffect(() => {
    if (!selectedSummary) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeModal()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedSummary, closeModal])

  function openModal(request: LoanRequestReport) {
    setSelectedSummary(request)
    setInspections(createInitialInspections(request))
    setVerifiedDeltas(null)
    setConfirming(false)
    setModalNotice(null)
    loadDetail(request.id)
  }

  function updateInspection(itemId: string, patch: Partial<ItemInspectionEntry>) {
    setInspections((current) => ({
      ...current,
      [itemId]: {
        ...(current[itemId] ?? { itemId, condition: 'BAIK', note: '', checked: false }),
        ...patch,
      },
    }))
    if (confirming) setConfirming(false)
  }

  const buckets = useMemo(() => countReturnBuckets(listState.data), [listState.data])
  const filteredRequests = useMemo(
    () => filterReturnRequests(listState.data, activeTab, searchQuery),
    [listState.data, activeTab, searchQuery],
  )

  const activeReport = detailState.data ?? selectedSummary
  const validationIssues = useMemo(
    () =>
      activeReport && activeReport.status === 'DIKELUARKAN'
        ? validateReturnInspections(activeReport, inspections)
        : [],
    [activeReport, inspections],
  )
  const inspectionSummary = useMemo(
    () =>
      activeReport
        ? summarizeInspectionConditions(activeReport, inspections)
        : { checkedCount: 0, totalCount: 0, issueCount: 0 },
    [activeReport, inspections],
  )
  const itemMap = useMemo(
    () => new Map(stockState.items.map((item) => [item.id, item])),
    [stockState.items],
  )
  const movementTotals = useMemo(
    () => countMovementTotals(stockState.movements),
    [stockState.movements],
  )
  const filteredMovements = useMemo(
    () => filterStockMovements(stockState.movements, itemMap, movementFilter, movementQuery),
    [stockState.movements, itemMap, movementFilter, movementQuery],
  )
  const activeReportMovements = useMemo(
    () =>
      activeReport
        ? filterStockMovements(stockState.movements, itemMap, 'ALL', '', activeReport.id)
        : [],
    [activeReport, stockState.movements, itemMap],
  )
  const projectedDeltas = useMemo(
    () =>
      activeReport && activeReport.status === 'DIKELUARKAN'
        ? computeProjectedReturnStockDeltas(stockState.items, activeReport)
        : [],
    [activeReport, stockState.items],
  )
  const canSubmitReturn = validationIssues.length === 0
  const isFiltered = activeTab !== 'ALL' || searchQuery.trim().length > 0
  const isMovementFiltered = movementFilter !== 'ALL' || movementQuery.trim().length > 0

  async function handleConfirmReturn() {
    if (!activeReport || !canSubmitReturn) return
    const beforeItems = stockState.items
    setSubmitting(true)
    setModalNotice(null)
    try {
      const updated = await apiRequest<LoanRequestReport>(
        `/loan-requests/${encodeURIComponent(activeReport.id)}/return`,
        { method: 'POST' },
      )
      const nextStatus = updated?.status ?? 'SELESAI'
      const [freshItemsRes, freshMovementsRes] = await Promise.allSettled([
        apiRequest<StockItemSnapshot[]>('/items'),
        apiRequest<StockMovementRecord[]>('/items/movements'),
      ])
      if (freshItemsRes.status === 'fulfilled') {
        const deltas = computeActualReturnStockDeltas(
          beforeItems,
          freshItemsRes.value,
          activeReport,
        )
        setVerifiedDeltas(deltas)
        setStockState((current) => ({
          ...current,
          items: freshItemsRes.value,
          movements:
            freshMovementsRes.status === 'fulfilled'
              ? freshMovementsRes.value
              : current.movements,
          error:
            freshMovementsRes.status === 'rejected'
              ? `Riwayat stok: ${getErrorText(freshMovementsRes.reason)}`
              : '',
        }))
      } else if (freshMovementsRes.status === 'fulfilled') {
        setStockState((current) => ({ ...current, movements: freshMovementsRes.value }))
      }

      const restoredUnits = activeReport.barang.reduce((sum, item) => sum + item.jumlah, 0)
      const resourceLabel = activeReport.ruang
        ? `Ruang ${activeReport.ruang.kode} · Lt. ${activeReport.ruang.lantai}`
        : activeReport.laboratorium
          ? `${activeReport.laboratorium.nama} · ${activeReport.laboratorium.kode}`
          : 'Sarana'
      onStatusTransition?.({
        loanId: activeReport.id,
        fromStatus: activeReport.status,
        toStatus: nextStatus,
        resourceLabel,
        keperluan: activeReport.keperluan,
        requesterName: activeReport.peminjam?.namaLengkap ?? null,
        actorRole: user.role,
        actorName: user.namaLengkap,
      })
      const message =
        inspectionSummary.issueCount > 0
          ? `Pengembalian berhasil dicatat via API (${inspectionSummary.issueCount} barang bertanda kondisi khusus). Status berubah menjadi ${nextStatus} dan stok tersedia bertambah +${restoredUnits} unit.`
          : `Pengembalian berhasil dicatat via API. Status berubah menjadi ${nextStatus}, stok tersedia bertambah +${restoredUnits} unit, dan riwayat stok KEMBALI tercatat.`
      setConfirming(false)
      setModalNotice({ tone: 'success', message })
      setPageNotice({ tone: 'success', message })
      setRefreshKey((key) => key + 1)
      loadDetail(activeReport.id)
    } catch (error) {
      setModalNotice({ tone: 'error', message: getErrorText(error) })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">PENGEMBALIAN &amp; PEMERIKSAAN KONDISI · BAUM</p>
          <h1>Halaman pengembalian sarana</h1>
          <p>
            Periksa kelengkapan serta kondisi setiap barang inventaris sebelum mencatat pengembalian
            dan memulihkan stok tersedia.
          </p>
        </div>
        <button
          type="button"
          className="st-button st-button-secondary"
          onClick={() => setRefreshKey((key) => key + 1)}
          disabled={listState.loading}
        >
          {listState.loading ? 'Memuat…' : 'Muat ulang'}
        </button>
      </div>

      <div className="st-role-info-banner" role="note">
        <strong>Aturan pengembalian stok:</strong> Mencatat pengembalian mengubah status dari{' '}
        <strong>DIKELUARKAN</strong> menjadi <strong>SELESAI</strong> dan mengembalikan jumlah
        barang yang dipinjam ke stok tersedia. Wajib isi catatan bila ditemukan barang rusak atau
        hilang/kurang.
      </div>

      <div className="st-return-stats" aria-label="Ringkasan antrean pengembalian">
        <button
          type="button"
          className={`st-stat-card${activeTab === 'DIKELUARKAN' ? ' is-active' : ''}`}
          aria-pressed={activeTab === 'DIKELUARKAN'}
          onClick={() => setActiveTab('DIKELUARKAN')}
        >
          <span className="st-stat-label">Menunggu pengembalian</span>
          <strong className="st-stat-value">
            {listState.loading ? '—' : buckets.pendingReturn}
          </strong>
          <span className="st-stat-hint">Barang masih berada di peminjam</span>
        </button>
        <button
          type="button"
          className={`st-stat-card${activeTab === 'SELESAI' ? ' is-active' : ''}`}
          aria-pressed={activeTab === 'SELESAI'}
          onClick={() => setActiveTab('SELESAI')}
        >
          <span className="st-stat-label">Selesai dikembalikan</span>
          <strong className="st-stat-value">{listState.loading ? '—' : buckets.completed}</strong>
          <span className="st-stat-hint">Stok sudah kembali tersedia</span>
        </button>
      </div>

      <div className="st-tabs" role="tablist" aria-label="Filter status pengembalian">
        {(
          [
            { key: 'DIKELUARKAN', label: 'Menunggu pengembalian', count: buckets.pendingReturn },
            { key: 'SELESAI', label: 'Selesai', count: buckets.completed },
            { key: 'ALL', label: 'Semua', count: buckets.total },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? 'is-active' : ''}
              onClick={() => setActiveTab(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="st-tab-count">{tab.count}</span>
            </button>
          )
        })}
      </div>

      <div className="st-toolbar">
        <label className="st-search">
          Cari pengajuan
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Nama, NIM, unit kerja, ruang/lab, atau barang…"
          />
        </label>
        {isFiltered && (
          <div className="st-filter-summary">
            <span>
              Menampilkan {filteredRequests.length} dari {buckets.total} data pengembalian
            </span>
            <button
              type="button"
              className="st-button st-button-secondary"
              onClick={() => {
                setActiveTab('ALL')
                setSearchQuery('')
              }}
            >
              Reset filter
            </button>
          </div>
        )}
      </div>

      {pageNotice && (
        <div
          className={`st-notice-banner ${pageNotice.tone === 'error' ? 'is-error' : 'is-success'}`}
          role={pageNotice.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{pageNotice.message}</span>
          <button
            type="button"
            className="st-notice-dismiss"
            onClick={() => setPageNotice(null)}
            aria-label="Tutup notifikasi"
          >
            ×
          </button>
        </div>
      )}

      {listState.loading ? (
        <div className="st-empty" role="status">
          Memuat daftar pengembalian…
        </div>
      ) : listState.error ? (
        <div className="st-alert" role="alert">
          <span>{listState.error}</span>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Coba lagi
          </button>
        </div>
      ) : buckets.total === 0 ? (
        <div className="st-empty">
          Belum ada barang yang sedang dipinjam atau selesai dikembalikan.
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="st-empty">
          <span>Tidak ada data yang cocok dengan filter atau kata kunci pencarian.</span>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => {
              setActiveTab('ALL')
              setSearchQuery('')
            }}
          >
            Reset filter
          </button>
        </div>
      ) : (
        <div className="st-table-wrap">
          <table className="st-table st-approval-table">
            <thead>
              <tr>
                <th>Peminjam &amp; ID</th>
                <th>Jadwal</th>
                <th>Sarana &amp; barang</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.map((request) => {
                const statusInfo = STATUS_META[request.status]
                const resourceLabel = request.ruang
                  ? `Ruang ${request.ruang.kode} · Lt. ${request.ruang.lantai}`
                  : request.laboratorium
                    ? `${request.laboratorium.nama} · ${request.laboratorium.kode}`
                    : 'Sarana tidak tercatat'
                const itemSummary =
                  request.barang.length === 0
                    ? 'Tidak ada barang'
                    : request.barang
                        .slice(0, 2)
                        .map((item) => `${item.nama ?? 'Barang'} × ${item.jumlah}`)
                        .join(', ') +
                      (request.barang.length > 2 ? ` (+${request.barang.length - 2} lainnya)` : '')

                return (
                  <tr key={request.id}>
                    <td>
                      <div className="st-cell-primary">
                        {request.peminjam?.namaLengkap ?? 'Nama tidak tersedia'}
                      </div>
                      <div className="st-cell-secondary">
                        {request.peminjam?.nim ?? 'NIM —'}
                        {request.peminjam?.namaFakultas ? ` · ${request.peminjam.namaFakultas}` : ''}
                      </div>
                      <div className="st-cell-meta">ID: {request.id}</div>
                    </td>
                    <td>
                      <div className="st-cell-primary">{formatDateId(request.tanggalMulai)}</div>
                      <div className="st-cell-secondary">{request.durasiHari} hari</div>
                    </td>
                    <td>
                      <div className="st-cell-primary">{resourceLabel}</div>
                      <div className="st-cell-secondary">{itemSummary}</div>
                    </td>
                    <td>
                      <span className={`st-loan-badge is-${statusInfo.tone}`}>
                        <span aria-hidden="true">{statusInfo.icon}</span>
                        <span>{statusInfo.shortLabel}</span>
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={
                          request.status === 'DIKELUARKAN'
                            ? 'st-button'
                            : 'st-button st-button-secondary'
                        }
                        onClick={() => openModal(request)}
                      >
                        {request.status === 'DIKELUARKAN'
                          ? 'Periksa & catat kembali'
                          : 'Lihat detail'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bagian Riwayat Pergerakan Stok (GET /items/movements) */}
      <section className="st-section st-movements-section" aria-labelledby="stock-movements-heading">
        <div className="st-detail-card-head">
          <div>
            <p className="st-kicker">API · GET /items/movements</p>
            <h2 id="stock-movements-heading">Riwayat pergerakan stok barang</h2>
            <p className="st-muted">
              Catatan mutasi barang keluar (serah terima) dan kembali (pengembalian) langsung dari
              database backend.
            </p>
          </div>
          <button
            type="button"
            className="st-button st-button-secondary"
            disabled={stockState.loading}
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            {stockState.loading ? 'Memuat…' : 'Muat ulang stok'}
          </button>
        </div>

        <div className="st-approval-stats st-movements-stats" aria-label="Ringkasan mutasi stok">
          <button
            type="button"
            className={`st-stat-card${movementFilter === 'ALL' ? ' is-active' : ''}`}
            aria-pressed={movementFilter === 'ALL'}
            onClick={() => setMovementFilter('ALL')}
          >
            <span className="st-stat-label">Total mutasi stok</span>
            <strong className="st-stat-value">
              {stockState.loading ? '—' : movementTotals.total}
            </strong>
            <span className="st-stat-hint">Seluruh transaksi keluar &amp; kembali</span>
          </button>
          <button
            type="button"
            className={`st-stat-card${movementFilter === 'KEMBALI' ? ' is-active' : ''}`}
            aria-pressed={movementFilter === 'KEMBALI'}
            onClick={() => setMovementFilter('KEMBALI')}
          >
            <span className="st-stat-label">Barang kembali (+Stok)</span>
            <strong className="st-stat-value">
              {stockState.loading ? '—' : movementTotals.kembaliCount}
            </strong>
            <span className="st-stat-hint">
              +{movementTotals.kembaliUnits} unit kembali tersedia
            </span>
          </button>
          <button
            type="button"
            className={`st-stat-card${movementFilter === 'KELUAR' ? ' is-active' : ''}`}
            aria-pressed={movementFilter === 'KELUAR'}
            onClick={() => setMovementFilter('KELUAR')}
          >
            <span className="st-stat-label">Barang keluar (-Stok)</span>
            <strong className="st-stat-value">
              {stockState.loading ? '—' : movementTotals.keluarCount}
            </strong>
            <span className="st-stat-hint">
              -{movementTotals.keluarUnits} unit diserahkan keluar
            </span>
          </button>
        </div>

        <div className="st-toolbar">
          <label className="st-search">
            Cari riwayat stok
            <input
              type="search"
              value={movementQuery}
              onChange={(event) => setMovementQuery(event.target.value)}
              placeholder="Nama barang, kode, ID pengajuan, atau kondisi…"
            />
          </label>
          {isMovementFiltered && (
            <button
              type="button"
              className="st-button st-button-secondary"
              onClick={() => {
                setMovementFilter('ALL')
                setMovementQuery('')
              }}
            >
              Reset filter
            </button>
          )}
        </div>

        {stockState.error && (
          <div className="st-alert" role="alert">
            <span>{stockState.error}</span>
            <button
              type="button"
              className="st-button st-button-secondary"
              onClick={() => setRefreshKey((key) => key + 1)}
            >
              Coba lagi
            </button>
          </div>
        )}

        {stockState.loading ? (
          <div className="st-empty" role="status">
            Memuat riwayat pergerakan stok…
          </div>
        ) : filteredMovements.length === 0 ? (
          <div className="st-empty">
            {stockState.movements.length === 0
              ? 'Belum ada riwayat pergerakan stok yang tercatat di backend.'
              : 'Tidak ada mutasi stok yang cocok dengan filter atau pencarian.'}
          </div>
        ) : (
          <div className="st-table-wrap">
            <table className="st-table st-movements-table">
              <caption className="st-sr-only">
                Riwayat pergerakan stok barang keluar dan kembali
              </caption>
              <thead>
                <tr>
                  <th scope="col">Jenis</th>
                  <th scope="col">Barang</th>
                  <th scope="col">Perubahan Jumlah</th>
                  <th scope="col">Stok Tersedia Saat Ini</th>
                  <th scope="col">ID Pengajuan</th>
                  <th scope="col">Kondisi</th>
                  <th scope="col">Waktu</th>
                </tr>
              </thead>
              <tbody>
                {filteredMovements.slice(0, 50).map((movement) => {
                  const meta = MOVEMENT_TYPE_META[movement.jenis]
                  const item = itemMap.get(movement.itemId)
                  return (
                    <tr key={movement.id}>
                      <td>
                        <span className={`st-loan-badge is-${meta.tone}`}>
                          <span aria-hidden="true">{meta.icon}</span>
                          <span>{meta.label}</span>
                        </span>
                      </td>
                      <td>
                        <strong>{item?.nama ?? 'Barang'}</strong>
                        <span className="st-muted st-pdf-field-key">
                          {item?.kode ?? movement.itemId.slice(0, 8)}
                        </span>
                      </td>
                      <td>
                        <strong
                          className={
                            movement.jenis === 'KEMBALI' ? 'st-stock-ok' : 'st-stock-delta-out'
                          }
                        >
                          {meta.sign}
                          {movement.jumlah} unit
                        </strong>
                      </td>
                      <td>
                        {item ? `${item.stokTersedia} / ${item.totalStok}` : '—'}
                      </td>
                      <td>
                        <code className="st-notif-loan-id">
                          {movement.loanRequestId.slice(0, 8)}…
                        </code>
                      </td>
                      <td>{movement.kondisi ?? '—'}</td>
                      <td>
                        <time dateTime={movement.createdAt}>
                          {formatDateTimeId(movement.createdAt)}
                        </time>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedSummary && activeReport && (
        <div
          className="st-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <section
            className="st-modal st-review-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="return-modal-title"
          >
            <button
              type="button"
              className="st-modal-close"
              onClick={closeModal}
              aria-label="Tutup"
              disabled={submitting}
            >
              ×
            </button>

            <header className="st-review-header">
              <div>
                <p className="st-kicker">PEMERIKSAAN &amp; PENGEMBALIAN BARANG</p>
                <h2 id="return-modal-title">
                  {activeReport.peminjam?.namaLengkap ?? 'Pengajuan peminjaman'}
                </h2>
                <p className="st-muted">ID pengajuan: {activeReport.id}</p>
              </div>
              <span className={`st-loan-badge is-${STATUS_META[activeReport.status].tone}`}>
                <span aria-hidden="true">{STATUS_META[activeReport.status].icon}</span>
                <span>{STATUS_META[activeReport.status].label}</span>
              </span>
            </header>

            {modalNotice && (
              <div
                className={`st-notice-banner ${modalNotice.tone === 'error' ? 'is-error' : 'is-success'}`}
                role={modalNotice.tone === 'error' ? 'alert' : 'status'}
              >
                <span>{modalNotice.message}</span>
                <button
                  type="button"
                  className="st-notice-dismiss"
                  onClick={() => setModalNotice(null)}
                  aria-label="Tutup notifikasi"
                >
                  ×
                </button>
              </div>
            )}

            {/* Section A: Identitas & Sarana */}
            <div className="st-detail-card">
              <h3>Identitas peminjam &amp; sarana</h3>
              <dl className="st-dl">
                <div>
                  <dt>Nama lengkap</dt>
                  <dd>{activeReport.peminjam?.namaLengkap ?? '—'}</dd>
                </div>
                <div>
                  <dt>NIM</dt>
                  <dd>{activeReport.peminjam?.nim ?? '—'}</dd>
                </div>
                <div>
                  <dt>Unit kerja</dt>
                  <dd>{activeReport.unitKerja || '—'}</dd>
                </div>
                <div>
                  <dt>Penanggung jawab</dt>
                  <dd>{activeReport.penanggungJawab || '—'}</dd>
                </div>
                <div>
                  <dt>Kontak peminjam</dt>
                  <dd>{activeReport.kontakPeminjam || '—'}</dd>
                </div>
                <div>
                  <dt>Jadwal</dt>
                  <dd>
                    {formatDateId(activeReport.tanggalMulai)} ({activeReport.durasiHari} hari)
                  </dd>
                </div>
                <div className="st-dl-full">
                  <dt>{activeReport.ruang ? 'Ruang kelas' : 'Laboratorium'}</dt>
                  <dd>
                    {activeReport.ruang
                      ? `Ruang ${activeReport.ruang.kode} (Lantai ${activeReport.ruang.lantai}, Nomor ${activeReport.ruang.nomor})`
                      : activeReport.laboratorium
                        ? `${activeReport.laboratorium.nama} (${activeReport.laboratorium.kode})`
                        : '—'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Section B: Form Pemeriksaan Kondisi Barang (DIKELUARKAN) */}
            {activeReport.status === 'DIKELUARKAN' ? (
              <div className="st-decision-box">
                <div className="st-verify-header">
                  <h3>Pemeriksaan kondisi barang</h3>
                  <div className="st-row-actions">
                    <span
                      className={`st-checklist-pill ${canSubmitReturn ? 'is-ok' : 'is-missing'}`}
                      role="status"
                    >
                      <span aria-hidden="true">{canSubmitReturn ? '✓' : '●'}</span>
                      <span>
                        {inspectionSummary.checkedCount}/{inspectionSummary.totalCount} diperiksa
                      </span>
                    </span>
                    {inspectionSummary.issueCount > 0 && (
                      <span className="st-loan-badge is-warning">
                        <span aria-hidden="true">!</span>
                        <span>{inspectionSummary.issueCount} perlu perhatian</span>
                      </span>
                    )}
                  </div>
                </div>

                {activeReport.barang.length === 0 ? (
                  <p className="st-muted">Tidak ada barang tercatat pada pengajuan ini.</p>
                ) : (
                  <div className="st-inspect-list">
                    {activeReport.barang.map((item) => {
                      const entry = inspections[item.itemId] ?? {
                        itemId: item.itemId,
                        condition: 'BAIK' as ItemReturnCondition,
                        note: '',
                        checked: false,
                      }
                      const condMeta = CONDITION_META[entry.condition]
                      const hasIssue = entry.condition !== 'BAIK'
                      const noteId = `return-note-${item.itemId}`
                      const selectId = `return-cond-${item.itemId}`

                      return (
                        <div
                          key={item.itemId}
                          className={`st-inspect-card${entry.checked ? ' is-checked' : ''}${hasIssue ? ' has-issue' : ''}`}
                        >
                          <div className="st-inspect-top">
                            <label className="st-inspect-check">
                              <input
                                type="checkbox"
                                checked={entry.checked}
                                disabled={submitting}
                                onChange={(event) =>
                                  updateInspection(item.itemId, { checked: event.target.checked })
                                }
                              />
                              <span>
                                <strong>
                                  {item.nama ?? 'Barang tidak ditemukan'} × {item.jumlah}
                                </strong>
                                <small>
                                  {item.kode ?? '—'} · {item.kategori ?? '—'}
                                </small>
                              </span>
                            </label>
                            <span className={`st-loan-badge is-${condMeta.tone}`}>
                              <span aria-hidden="true">{condMeta.icon}</span>
                              <span>{condMeta.label}</span>
                            </span>
                          </div>

                          <div className="st-inspect-controls">
                            <div className="st-field">
                              <label htmlFor={selectId}>Kondisi barang</label>
                              <select
                                id={selectId}
                                value={entry.condition}
                                disabled={submitting}
                                onChange={(event) =>
                                  updateInspection(item.itemId, {
                                    condition: event.target.value as ItemReturnCondition,
                                  })
                                }
                              >
                                {CONDITION_OPTIONS.map((option) => (
                                  <option key={option} value={option}>
                                    {CONDITION_META[option].label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="st-field">
                              <label htmlFor={noteId}>
                                Catatan pemeriksaan{' '}
                                {condMeta.requiresNote ? '(wajib)' : '(opsional)'}
                              </label>
                              <input
                                id={noteId}
                                type="text"
                                maxLength={300}
                                value={entry.note}
                                disabled={submitting}
                                placeholder={
                                  condMeta.requiresNote
                                    ? 'Jelaskan kerusakan atau jumlah kurang…'
                                    : 'Tambahkan catatan bila diperlukan'
                                }
                                onChange={(event) =>
                                  updateInspection(item.itemId, { note: event.target.value })
                                }
                              />
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {validationIssues.length > 0 && (
                  <div className="st-alert" role="alert">
                    <div>
                      <strong>Lengkapi pemeriksaan sebelum mencatat pengembalian:</strong>
                      <ul className="st-issue-list">
                        {validationIssues.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                <p className="st-note">
                  Catatan integrasi: pencatatan status <code>SELESAI</code>, pemulihan stok
                  tersedia, dan pencatatan mutasi <code>KEMBALI</code> berjalan langsung melalui{' '}
                  <code>POST /loan-requests/{'{id}'}/return</code>. Penyimpanan detail{' '}
                  <code>kondisi</code> per barang ke server menunggu dukungan payload di backend.
                </p>

                {projectedDeltas.length > 0 && (
                  <div className="st-stock-delta-box" role="region" aria-label="Proyeksi pemulihan stok">
                    <h4>Proyeksi penambahan stok tersedia</h4>
                    <div className="st-table-wrap">
                      <table className="st-table">
                        <thead>
                          <tr>
                            <th>Barang</th>
                            <th>Jumlah Kembali</th>
                            <th>Dipinjam (sebelum → sesudah)</th>
                            <th>Stok Tersedia (sebelum → sesudah)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {projectedDeltas.map((delta) => (
                            <tr key={delta.itemId}>
                              <td>
                                <strong>{delta.nama}</strong>
                                <span className="st-muted st-pdf-field-key">{delta.kode}</span>
                              </td>
                              <td>
                                <strong className="st-stock-ok">+{delta.returnedQty} unit</strong>
                              </td>
                              <td>
                                {delta.beforeBorrowed} → <strong>{delta.afterBorrowed}</strong>
                              </td>
                              <td>
                                {delta.beforeAvailable} →{' '}
                                <strong className="st-stock-ok">
                                  {delta.afterAvailable}
                                </strong>{' '}
                                <span className="st-muted">/ {delta.totalStok}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {confirming ? (
                  <div className="st-confirm-panel">
                    <h4>Konfirmasi pencatatan pengembalian</h4>
                    <p>
                      Status akan berubah dari <strong>DIKELUARKAN</strong> menjadi{' '}
                      <strong>SELESAI</strong> dan jumlah barang yang dipinjam akan dikembalikan ke
                      stok tersedia.
                      {inspectionSummary.issueCount > 0 && (
                        <>
                          {' '}
                          Terdapat <strong>{inspectionSummary.issueCount}</strong> barang dengan
                          catatan kondisi khusus.
                        </>
                      )}
                    </p>
                    <div className="st-row-actions">
                      <button
                        type="button"
                        className="st-button"
                        disabled={submitting}
                        onClick={() => void handleConfirmReturn()}
                      >
                        {submitting ? 'Memproses…' : 'Ya, catat pengembalian'}
                      </button>
                      <button
                        type="button"
                        className="st-button st-button-secondary"
                        disabled={submitting}
                        onClick={() => setConfirming(false)}
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="st-decision-buttons">
                    <button
                      type="button"
                      className="st-button"
                      disabled={!canSubmitReturn || submitting}
                      onClick={() => {
                        setConfirming(true)
                        setModalNotice(null)
                      }}
                    >
                      Catat pengembalian (selesai)
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="st-detail-card">
                <h3>Rincian barang yang telah dikembalikan</h3>
                {verifiedDeltas && verifiedDeltas.length > 0 && (
                  <div
                    className="st-stock-delta-box is-verified"
                    role="status"
                    aria-label="Hasil pemulihan stok dari API"
                  >
                    <h4>✓ Pemulihan stok terkonfirmasi dari API</h4>
                    <div className="st-table-wrap">
                      <table className="st-table">
                        <thead>
                          <tr>
                            <th>Barang</th>
                            <th>Bertambah</th>
                            <th>Dipinjam (sebelum → sesudah)</th>
                            <th>Stok Tersedia (sebelum → sesudah)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {verifiedDeltas.map((delta) => (
                            <tr key={delta.itemId}>
                              <td>
                                <strong>{delta.nama}</strong>
                                <span className="st-muted st-pdf-field-key">{delta.kode}</span>
                              </td>
                              <td>
                                <strong className="st-stock-ok">+{delta.returnedQty} unit</strong>
                              </td>
                              <td>
                                {delta.beforeBorrowed} → <strong>{delta.afterBorrowed}</strong>
                              </td>
                              <td>
                                {delta.beforeAvailable} →{' '}
                                <strong className="st-stock-ok">{delta.afterAvailable}</strong>{' '}
                                <span className="st-muted">/ {delta.totalStok}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                {activeReport.barang.length === 0 ? (
                  <p className="st-muted">Tidak ada barang tercatat pada pengajuan ini.</p>
                ) : (
                  <div className="st-table-wrap">
                    <table className="st-table">
                      <thead>
                        <tr>
                          <th>Kode</th>
                          <th>Nama barang</th>
                          <th>Kategori</th>
                          <th>Jumlah</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeReport.barang.map((item) => (
                          <tr key={item.itemId}>
                            <td className="st-muted">{item.kode ?? '—'}</td>
                            <td>{item.nama ?? 'Barang tidak ditemukan'}</td>
                            <td>{item.kategori ?? '—'}</td>
                            <td>
                              <strong>{item.jumlah}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Riwayat Stok Pengajuan Ini */}
            <div className="st-detail-card">
              <h3>Riwayat pergerakan stok pengajuan ini</h3>
              {stockState.loading ? (
                <p className="st-muted" role="status">
                  Memuat riwayat stok pengajuan…
                </p>
              ) : activeReportMovements.length === 0 ? (
                <p className="st-muted">
                  Belum ada catatan mutasi stok (<code>KELUAR</code> / <code>KEMBALI</code>) untuk
                  pengajuan ini.
                </p>
              ) : (
                <div className="st-table-wrap">
                  <table className="st-table">
                    <thead>
                      <tr>
                        <th>Jenis</th>
                        <th>Barang</th>
                        <th>Jumlah</th>
                        <th>Kondisi</th>
                        <th>Waktu</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeReportMovements.map((movement) => {
                        const meta = MOVEMENT_TYPE_META[movement.jenis]
                        const item = itemMap.get(movement.itemId)
                        return (
                          <tr key={movement.id}>
                            <td>
                              <span className={`st-loan-badge is-${meta.tone}`}>
                                <span aria-hidden="true">{meta.icon}</span>
                                <span>{meta.label}</span>
                              </span>
                            </td>
                            <td>
                              <strong>{item?.nama ?? 'Barang'}</strong>
                              <span className="st-muted st-pdf-field-key">
                                {item?.kode ?? movement.itemId.slice(0, 8)}
                              </span>
                            </td>
                            <td>
                              <strong
                                className={
                                  movement.jenis === 'KEMBALI'
                                    ? 'st-stock-ok'
                                    : 'st-stock-delta-out'
                                }
                              >
                                {meta.sign}
                                {movement.jumlah} unit
                              </strong>
                            </td>
                            <td>{movement.kondisi ?? '—'}</td>
                            <td>
                              <time dateTime={movement.createdAt}>
                                {formatDateTimeId(movement.createdAt)}
                              </time>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Riwayat Status */}
            <div className="st-detail-card">
              <h3>Riwayat status</h3>
              {detailState.loading ? (
                <p className="st-muted" role="status">
                  Memuat riwayat status…
                </p>
              ) : detailState.error ? (
                <div className="st-alert" role="alert">
                  <span>{detailState.error}</span>
                  <button
                    type="button"
                    className="st-button st-button-secondary"
                    onClick={() => loadDetail(activeReport.id)}
                  >
                    Coba lagi
                  </button>
                </div>
              ) : !detailState.data || detailState.data.riwayatStatus.length === 0 ? (
                <p className="st-muted">
                  Belum ada catatan riwayat perubahan status untuk pengajuan ini.
                </p>
              ) : (
                <ol className="st-timeline">
                  {detailState.data.riwayatStatus.map((entry) => {
                    const targetMeta = STATUS_META[entry.toStatus]
                    return (
                      <li key={entry.id} className="st-timeline-item">
                        <div className="st-timeline-top">
                          <span className={`st-loan-badge is-${targetMeta.tone}`}>
                            <span aria-hidden="true">{targetMeta.icon}</span>
                            <span>
                              {entry.fromStatus
                                ? `${STATUS_META[entry.fromStatus].shortLabel} → ${targetMeta.shortLabel}`
                                : `Dibuat (${targetMeta.shortLabel})`}
                            </span>
                          </span>
                          <time dateTime={entry.createdAt}>{formatDateTimeId(entry.createdAt)}</time>
                        </div>
                        <p className="st-timeline-actor">
                          Oleh <strong>{entry.actorName || 'Pengguna sistem'}</strong> (
                          {formatRoleLabel(entry.actorRole)})
                        </p>
                        {entry.reason && <p className="st-timeline-reason">Alasan: {entry.reason}</p>}
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
