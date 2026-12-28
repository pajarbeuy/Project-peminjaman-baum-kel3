import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, apiDownload, apiRequest } from '../services/api'
import {
  DOCUMENT_KIND_LABELS,
  STATUS_META,
  formatDateId,
  formatDateTimeId,
  formatFileSize,
  formatRoleLabel,
  getDocumentDownloadEndpoint,
  getReviewDetailEndpoint,
  sanitizeLoanDocumentList,
  type LoanDocumentMeta,
  type LoanRequestDetail,
  type LoanRequestReport,
} from '../utils/loanApproval'
import {
  INITIAL_HANDOVER_CHECKLIST,
  countHandoverBuckets,
  filterHandoverRequests,
  getMissingHandoverChecks,
  isHandoverChecklistComplete,
  type HandoverChecklistState,
  type HandoverFilterTab,
} from '../utils/handover'
import type { ManualStatusTransitionPayload } from '../utils/notifications'
import {
  buildApprovalLetterFileMeta,
  evaluateNfr02aLatency,
  isSuratPdfEligible,
} from '../utils/approvalLetterService'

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

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba lagi.'
}

export default function HandoverPanel({
  user,
  onStatusTransition,
}: {
  user: PanelUser
  onStatusTransition?: (payload: ManualStatusTransitionPayload) => void
}) {
  const [refreshKey, setRefreshKey] = useState(0)
  const [listState, setListState] = useState<ListState>({ data: [], loading: true, error: '' })
  const [activeTab, setActiveTab] = useState<HandoverFilterTab>('DISETUJUI')
  const [searchQuery, setSearchQuery] = useState('')
  const [pageNotice, setPageNotice] = useState<NoticeState | null>(null)

  const [selectedSummary, setSelectedSummary] = useState<LoanRequestReport | null>(null)
  const [detailState, setDetailState] = useState<DetailState>({ data: null, loading: false, error: '' })
  const detailAbortRef = useRef<AbortController | null>(null)

  const [checklist, setChecklist] = useState<HandoverChecklistState>(INITIAL_HANDOVER_CHECKLIST)
  const [returnConfirmed, setReturnConfirmed] = useState(false)
  const [confirmMode, setConfirmMode] = useState<'handover' | 'return' | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [modalNotice, setModalNotice] = useState<NoticeState | null>(null)

  const [docBusyId, setDocBusyId] = useState<string | null>(null)
  const [docError, setDocError] = useState('')
  const [suratPdfBusy, setSuratPdfBusy] = useState(false)
  const [suratPdfNotice, setSuratPdfNotice] = useState<NoticeState | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined
        setListState((current) => ({ ...current, loading: true, error: '' }))
        return apiRequest<LoanRequestReport[]>('/loan-requests/baum', { signal: controller.signal })
      })
      .then((data) => {
        if (!data || controller.signal.aborted) return
        setListState({ data, loading: false, error: '' })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setListState({ data: [], loading: false, error: getErrorText(error) })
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
          const sanitizedDetail: LoanRequestDetail = {
            ...detail,
            dokumen: sanitizeLoanDocumentList(detail.dokumen),
          }
          setDetailState({ data: sanitizedDetail, loading: false, error: '' })
          setSelectedSummary(sanitizedDetail)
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
    setChecklist(INITIAL_HANDOVER_CHECKLIST)
    setReturnConfirmed(false)
    setConfirmMode(null)
    setModalNotice(null)
    setDocError('')
    setSuratPdfBusy(false)
    setSuratPdfNotice(null)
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
    setChecklist(INITIAL_HANDOVER_CHECKLIST)
    setReturnConfirmed(false)
    setConfirmMode(null)
    setModalNotice(null)
    setDocError('')
    setSuratPdfBusy(false)
    setSuratPdfNotice(null)
    loadDetail(request.id)
  }

  const buckets = useMemo(() => countHandoverBuckets(listState.data), [listState.data])
  const filteredRequests = useMemo(
    () => filterHandoverRequests(listState.data, activeTab, searchQuery),
    [listState.data, activeTab, searchQuery],
  )

  const activeReport = detailState.data ?? selectedSummary
  const checklistComplete = isHandoverChecklistComplete(checklist)
  const missingChecks = getMissingHandoverChecks(checklist)
  const verifiedCount = 3 - missingChecks.length
  const isFiltered = activeTab !== 'ALL' || searchQuery.trim().length > 0

  async function handleDocumentAction(doc: LoanDocumentMeta, mode: 'preview' | 'download') {
    if (!activeReport) return
    setDocBusyId(doc.id)
    setDocError('')
    try {
      const endpoint = getDocumentDownloadEndpoint(user.role, activeReport.id, doc.id)
      const file = await apiDownload(endpoint, doc.namaAsli)
      const objectUrl = URL.createObjectURL(file.blob)
      if (mode === 'preview') {
        const opened = window.open(objectUrl, '_blank', 'noopener,noreferrer')
        if (!opened) {
          const link = document.createElement('a')
          link.href = objectUrl
          link.download = file.filename
          document.body.appendChild(link)
          link.click()
          link.remove()
          URL.revokeObjectURL(objectUrl)
        } else {
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
        }
      } else {
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = file.filename
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(objectUrl)
      }
    } catch (error) {
      setDocError(getErrorText(error))
    } finally {
      setDocBusyId(null)
    }
  }

  async function handleSuratPdfAction(mode: 'preview' | 'download') {
    if (!activeReport || !isSuratPdfEligible(activeReport.status)) return
    const meta = buildApprovalLetterFileMeta(activeReport.id, activeReport.tanggalMulai)
    setSuratPdfBusy(true)
    setSuratPdfNotice(null)
    const startedAt = performance.now()
    try {
      let endpointUsed = meta.primaryEndpoint
      let file
      try {
        file = await apiDownload(meta.primaryEndpoint, meta.suggestedFilename)
      } catch (primaryError) {
        if (
          primaryError instanceof ApiError
          && (primaryError.status === 404 || primaryError.status === 405)
        ) {
          endpointUsed = meta.fallbackEndpoint
          file = await apiDownload(meta.fallbackEndpoint, meta.suggestedFilename)
        } else {
          throw primaryError
        }
      }
      const elapsedMs = Math.max(1, Math.round(performance.now() - startedAt))
      const nfr = evaluateNfr02aLatency(elapsedMs)
      const objectUrl = URL.createObjectURL(file.blob)
      if (mode === 'preview') {
        const opened = window.open(objectUrl, '_blank', 'noopener,noreferrer')
        if (!opened) {
          const link = document.createElement('a')
          link.href = objectUrl
          link.download = file.filename
          document.body.appendChild(link)
          link.click()
          link.remove()
          URL.revokeObjectURL(objectUrl)
          setSuratPdfNotice({
            tone: 'success',
            message: `Surat persetujuan PDF berhasil diunduh (${file.filename}) via ${endpointUsed} · ${nfr.label}.`,
          })
        } else {
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
          setSuratPdfNotice({
            tone: 'success',
            message: `Surat persetujuan PDF berhasil dibuka (${file.filename}) via ${endpointUsed} · ${nfr.label}.`,
          })
        }
      } else {
        const link = document.createElement('a')
        link.href = objectUrl
        link.download = file.filename
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(objectUrl)
        setSuratPdfNotice({
          tone: 'success',
          message: `Surat persetujuan PDF berhasil diunduh (${file.filename}) via ${endpointUsed} · ${nfr.label}.`,
        })
      }
    } catch (error) {
      setSuratPdfNotice({
        tone: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Surat persetujuan PDF belum dapat diambil dari server.',
      })
    } finally {
      setSuratPdfBusy(false)
    }
  }

  async function handleExecute(mode: 'handover' | 'return') {
    if (!activeReport) return
    if (mode === 'handover' && !checklistComplete) return
    if (mode === 'return' && !returnConfirmed) return

    const endpoint =
      mode === 'handover'
        ? `/loan-requests/${encodeURIComponent(activeReport.id)}/handover`
        : `/loan-requests/${encodeURIComponent(activeReport.id)}/return`
    const successMessage =
      mode === 'handover'
        ? 'Serah terima berhasil dicatat. Status berubah menjadi Barang dikeluarkan dan stok operasional diperbarui.'
        : 'Pengembalian berhasil dicatat. Status berubah menjadi Selesai dan stok telah dikembalikan.'

    setSubmitting(true)
    setModalNotice(null)
    try {
      const updated = await apiRequest<LoanRequestReport>(endpoint, { method: 'POST' })
      const resourceLabel = activeReport.ruang
        ? `Ruang ${activeReport.ruang.kode} · Lt. ${activeReport.ruang.lantai}`
        : activeReport.laboratorium
          ? `${activeReport.laboratorium.nama} · ${activeReport.laboratorium.kode}`
          : 'Sarana'
      onStatusTransition?.({
        loanId: activeReport.id,
        fromStatus: activeReport.status,
        toStatus: updated?.status ?? (mode === 'handover' ? 'DIKELUARKAN' : 'SELESAI'),
        resourceLabel,
        keperluan: activeReport.keperluan,
        requesterName: activeReport.peminjam?.namaLengkap ?? null,
        actorRole: user.role,
        actorName: user.namaLengkap,
      })
      setConfirmMode(null)
      setChecklist(INITIAL_HANDOVER_CHECKLIST)
      setReturnConfirmed(false)
      setModalNotice({ tone: 'success', message: successMessage })
      setPageNotice({ tone: 'success', message: successMessage })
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
          <p className="st-kicker">SERAH TERIMA &amp; PENGEMBALIAN · BAUM</p>
          <h1>Halaman serah terima sarana</h1>
          <p>
            Verifikasi surat persetujuan PDF, identitas peminjam, dan rincian barang sebelum
            mencatat serah terima keluar atau pengembalian.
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
        <strong>Aturan stok operasional:</strong> Pengajuan berstatus <strong>DISETUJUI</strong>{' '}
        belum mengurangi stok fisik. Stok barang baru tercatat keluar saat staf BAUM mencatat serah
        terima (<strong>DIKELUARKAN</strong>), dan dikembalikan ke stok tersedia saat pengembalian
        dicatat (<strong>SELESAI</strong>).
      </div>

      <div className="st-handover-stats" aria-label="Ringkasan antrean serah terima">
        <button
          type="button"
          className={`st-stat-card${activeTab === 'DISETUJUI' ? ' is-active' : ''}`}
          aria-pressed={activeTab === 'DISETUJUI'}
          onClick={() => setActiveTab('DISETUJUI')}
        >
          <span className="st-stat-label">Siap serah terima</span>
          <strong className="st-stat-value">{listState.loading ? '—' : buckets.readyForHandover}</strong>
          <span className="st-stat-hint">Menunggu verifikasi PDF &amp; identitas</span>
        </button>
        <button
          type="button"
          className={`st-stat-card${activeTab === 'DIKELUARKAN' ? ' is-active' : ''}`}
          aria-pressed={activeTab === 'DIKELUARKAN'}
          onClick={() => setActiveTab('DIKELUARKAN')}
        >
          <span className="st-stat-label">Sedang dipinjam</span>
          <strong className="st-stat-value">{listState.loading ? '—' : buckets.checkedOut}</strong>
          <span className="st-stat-hint">Menunggu pencatatan pengembalian</span>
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

      <div className="st-tabs" role="tablist" aria-label="Filter status serah terima">
        {(
          [
            { key: 'ALL', label: 'Semua', count: buckets.total },
            { key: 'DISETUJUI', label: 'Siap serah terima', count: buckets.readyForHandover },
            { key: 'DIKELUARKAN', label: 'Sedang dipinjam', count: buckets.checkedOut },
            { key: 'SELESAI', label: 'Selesai', count: buckets.completed },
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
              Menampilkan {filteredRequests.length} dari {buckets.total} data serah terima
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
          Memuat daftar serah terima…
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
          Belum ada pengajuan yang siap serah terima, sedang dipinjam, atau selesai.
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
                const actionLabel =
                  request.status === 'DISETUJUI'
                    ? 'Verifikasi & serah terima'
                    : request.status === 'DIKELUARKAN'
                      ? 'Catat pengembalian'
                      : 'Lihat detail'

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
                          request.status === 'SELESAI'
                            ? 'st-button st-button-secondary'
                            : 'st-button'
                        }
                        onClick={() => openModal(request)}
                      >
                        {actionLabel}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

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
            aria-labelledby="handover-modal-title"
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
                <p className="st-kicker">VERIFIKASI &amp; PENCATATAN SERAH TERIMA</p>
                <h2 id="handover-modal-title">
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

            {/* Section A: Identitas & Dokumen Privat */}
            <div className="st-detail-card">
              <h3>Identitas peminjam &amp; dokumen verifikasi</h3>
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
                  <dt>Fakultas / prodi</dt>
                  <dd>
                    {activeReport.peminjam?.namaFakultas ?? '—'}
                    {activeReport.peminjam?.namaProgram
                      ? ` · ${activeReport.peminjam.namaProgram}`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt>Status akun</dt>
                  <dd>
                    {activeReport.peminjam ? (
                      <span
                        className={`st-checklist-pill ${activeReport.peminjam.akunAktif ? 'is-ok' : 'is-missing'}`}
                      >
                        <span aria-hidden="true">
                          {activeReport.peminjam.akunAktif ? '✓' : '✕'}
                        </span>
                        <span>{activeReport.peminjam.akunAktif ? 'Aktif' : 'Tidak aktif'}</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </dd>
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
              </dl>

              <div className="st-handover-docs">
                <h4>Dokumen pendukung privat</h4>
                {docError && (
                  <div className="st-alert" role="alert">
                    <span>{docError}</span>
                  </div>
                )}
                {activeReport.dokumen.length === 0 ? (
                  <p className="st-muted">Belum ada berkas terunggah pada pengajuan ini.</p>
                ) : (
                  <ul className="st-private-doc-list">
                    {activeReport.dokumen.map((doc) => {
                      const isBusy = docBusyId === doc.id
                      const canPreview =
                        doc.mimeType === 'application/pdf' ||
                        doc.mimeType === 'image/jpeg' ||
                        doc.mimeType === 'image/png'
                      return (
                        <li key={doc.id} className="st-private-doc-row">
                          <div className="st-private-doc-meta">
                            <strong>{DOCUMENT_KIND_LABELS[doc.jenis] ?? doc.jenis}</strong>
                            <span>{doc.namaAsli}</span>
                            <small>
                              {doc.mimeType} · {formatFileSize(doc.ukuran)}
                            </small>
                          </div>
                          <div className="st-row-actions">
                            {canPreview && (
                              <button
                                type="button"
                                className="st-button st-button-secondary"
                                disabled={isBusy}
                                onClick={() => void handleDocumentAction(doc, 'preview')}
                              >
                                {isBusy ? 'Memuat…' : 'Pratinjau'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="st-button st-button-secondary"
                              disabled={isBusy}
                              onClick={() => void handleDocumentAction(doc, 'download')}
                            >
                              {isBusy ? 'Mengunduh…' : 'Unduh'}
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>

            {/* Section B: Sarana & Barang */}
            <div className="st-detail-card">
              <h3>Sarana &amp; rincian barang</h3>
              <dl className="st-dl st-handover-meta-dl">
                <div>
                  <dt>{activeReport.ruang ? 'Ruang kelas' : 'Laboratorium'}</dt>
                  <dd>
                    {activeReport.ruang
                      ? `Ruang ${activeReport.ruang.kode} (Lantai ${activeReport.ruang.lantai}, Nomor ${activeReport.ruang.nomor})`
                      : activeReport.laboratorium
                        ? `${activeReport.laboratorium.nama} (${activeReport.laboratorium.kode})`
                        : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Jadwal peminjaman</dt>
                  <dd>
                    {formatDateId(activeReport.tanggalMulai)} ({activeReport.durasiHari} hari)
                  </dd>
                </div>
              </dl>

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

            {/* Section C: Checklist Serah Terima (DISETUJUI) */}
            {activeReport.status === 'DISETUJUI' && (
              <div className="st-decision-box">
                <div className="st-verify-header">
                  <h3>Pencatatan serah terima (barang keluar)</h3>
                  <span
                    className={`st-checklist-pill ${checklistComplete ? 'is-ok' : 'is-missing'}`}
                    role="status"
                  >
                    <span aria-hidden="true">{checklistComplete ? '✓' : '●'}</span>
                    <span>{verifiedCount}/3 terverifikasi</span>
                  </span>
                </div>

                <fieldset className="st-verify-fieldset" disabled={submitting}>
                  <legend className="st-verify-legend">
                    Checklist verifikasi wajib sebelum barang diserahkan
                  </legend>
                  <div className="st-verify-check-list">
                    <div className="st-verify-check-item-wrap">
                      <label
                        className={`st-verify-check-item${checklist.approvalLetterVerified ? ' is-checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checklist.approvalLetterVerified}
                          onChange={(event) =>
                            setChecklist((current) => ({
                              ...current,
                              approvalLetterVerified: event.target.checked,
                            }))
                          }
                        />
                        <span>
                          <strong>Surat persetujuan PDF telah diverifikasi</strong>
                          <small>
                            Unduh atau pratinjau surat persetujuan PDF resmi dari sistem (
                            <code>GET /loan-requests/&#123;id&#125;/surat-pdf</code>), lalu cocokkan
                            dengan ID pengajuan <code>{activeReport.id}</code> dan jadwal kegiatan.
                          </small>
                        </span>
                      </label>
                      <div className="st-row-actions" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="st-button st-button-secondary"
                          disabled={suratPdfBusy || submitting}
                          onClick={() => void handleSuratPdfAction('preview')}
                        >
                          {suratPdfBusy ? 'Memuat…' : 'Pratinjau surat PDF'}
                        </button>
                        <button
                          type="button"
                          className="st-button st-button-secondary"
                          disabled={suratPdfBusy || submitting}
                          onClick={() => void handleSuratPdfAction('download')}
                        >
                          {suratPdfBusy ? 'Mengunduh…' : 'Unduh surat PDF'}
                        </button>
                      </div>
                      {suratPdfNotice && (
                        <div
                          className={`st-notice-banner ${suratPdfNotice.tone === 'error' ? 'is-error' : 'is-success'}`}
                          role={suratPdfNotice.tone === 'error' ? 'alert' : 'status'}
                          style={{ marginTop: 8 }}
                        >
                          <span>{suratPdfNotice.message}</span>
                          <button
                            type="button"
                            className="st-notice-dismiss"
                            aria-label="Tutup notifikasi surat PDF"
                            onClick={() => setSuratPdfNotice(null)}
                          >
                            ×
                          </button>
                        </div>
                      )}
                    </div>

                    <label
                      className={`st-verify-check-item${checklist.identityVerified ? ' is-checked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checklist.identityVerified}
                        onChange={(event) =>
                          setChecklist((current) => ({
                            ...current,
                            identityVerified: event.target.checked,
                          }))
                        }
                      />
                      <span>
                        <strong>Identitas peminjam / KTM telah diverifikasi</strong>
                        <small>
                          Pastikan identitas fisik peminjam sesuai dengan data akun ({activeReport.peminjam?.nim ?? 'NIM —'})
                          dan pratinjau KTM privat di atas.
                        </small>
                      </span>
                    </label>

                    <label
                      className={`st-verify-check-item${checklist.itemsChecked ? ' is-checked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checklist.itemsChecked}
                        onChange={(event) =>
                          setChecklist((current) => ({
                            ...current,
                            itemsChecked: event.target.checked,
                          }))
                        }
                      />
                      <span>
                        <strong>Daftar dan jumlah seluruh barang inventaris telah diperiksa</strong>
                        <small>
                          Seluruh barang sesuai tabel di atas dalam kondisi siap diserahkan.
                        </small>
                      </span>
                    </label>
                  </div>
                </fieldset>

                {!checklistComplete && (
                  <p className="st-verify-progress" role="status">
                    Lengkapi terlebih dahulu: {missingChecks.join(', ')}.
                  </p>
                )}

                {confirmMode === 'handover' ? (
                  <div className="st-confirm-panel">
                    <h4>Konfirmasi pencatatan serah terima</h4>
                    <p>
                      Status akan berubah dari <strong>DISETUJUI</strong> menjadi{' '}
                      <strong>DIKELUARKAN</strong> dan jumlah barang dipinjam akan bertambah secara
                      transaksional di stok operasional.
                    </p>
                    <div className="st-row-actions">
                      <button
                        type="button"
                        className="st-button"
                        disabled={submitting}
                        onClick={() => void handleExecute('handover')}
                      >
                        {submitting ? 'Memproses…' : 'Ya, catat serah terima'}
                      </button>
                      <button
                        type="button"
                        className="st-button st-button-secondary"
                        disabled={submitting}
                        onClick={() => setConfirmMode(null)}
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
                      disabled={!checklistComplete || submitting}
                      onClick={() => {
                        setConfirmMode('handover')
                        setModalNotice(null)
                      }}
                    >
                      Catat serah-terima (barang keluar)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Section D: Pencatatan Pengembalian (DIKELUARKAN) */}
            {activeReport.status === 'DIKELUARKAN' && (
              <div className="st-decision-box">
                <h3>Pencatatan pengembalian barang</h3>
                <fieldset className="st-verify-fieldset" disabled={submitting}>
                  <legend className="st-verify-legend">Konfirmasi pemeriksaan barang kembali</legend>
                  <label
                    className={`st-verify-check-item${returnConfirmed ? ' is-checked' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={returnConfirmed}
                      onChange={(event) => setReturnConfirmed(event.target.checked)}
                    />
                    <span>
                      <strong>
                        Seluruh barang inventaris telah diperiksa dan diterima kembali oleh staf
                        BAUM
                      </strong>
                      <small>
                        Jumlah barang sesuai daftar peminjaman dan siap dikembalikan ke stok
                        tersedia.
                      </small>
                    </span>
                  </label>
                </fieldset>

                {confirmMode === 'return' ? (
                  <div className="st-confirm-panel">
                    <h4>Konfirmasi pengembalian barang</h4>
                    <p>
                      Status akan berubah dari <strong>DIKELUARKAN</strong> menjadi{' '}
                      <strong>SELESAI</strong> dan jumlah stok barang yang dipinjam akan
                      dikembalikan ke stok tersedia.
                    </p>
                    <div className="st-row-actions">
                      <button
                        type="button"
                        className="st-button"
                        disabled={submitting}
                        onClick={() => void handleExecute('return')}
                      >
                        {submitting ? 'Memproses…' : 'Ya, catat pengembalian'}
                      </button>
                      <button
                        type="button"
                        className="st-button st-button-secondary"
                        disabled={submitting}
                        onClick={() => setConfirmMode(null)}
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
                      disabled={!returnConfirmed || submitting}
                      onClick={() => {
                        setConfirmMode('return')
                        setModalNotice(null)
                      }}
                    >
                      Catat pengembalian (selesai)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Section E: Riwayat Status */}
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
