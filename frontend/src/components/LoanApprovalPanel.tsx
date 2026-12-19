import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiDownload, apiRequest } from '../services/api'
import {
  DOCUMENT_KIND_LABELS,
  STATUS_META,
  WORKFLOW_STEPS,
  filterLoanRequests,
  formatDateId,
  formatDateTimeId,
  formatFileSize,
  formatRoleLabel,
  getAvailableActions,
  getDocumentDownloadEndpoint,
  getReviewDetailEndpoint,
  getReviewListEndpoint,
  getTuChecklistIssues,
  isActionableForRole,
  type LoanActionDefinition,
  type LoanDocumentMeta,
  type LoanRequestDetail,
  type LoanRequestReport,
} from '../utils/loanApproval'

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

function getHeadingCopy(role: string): { kicker: string; title: string; subtitle: string } {
  if (role === 'TU') {
    return {
      kicker: 'VERIFIKASI FAKULTAS',
      title: 'Verifikasi pengajuan peminjaman',
      subtitle:
        'Periksa identitas peminjam dan kelengkapan berkas mahasiswa dari fakultas Anda sebelum meneruskan ke BAUM.',
    }
  }
  if (role === 'KABAG_UMUM') {
    return {
      kicker: 'PERSETUJUAN AKHIR',
      title: 'Konfirmasi pengajuan peminjaman',
      subtitle:
        'Tinjau laporan pengajuan yang sedang diproses BAUM untuk menetapkan keputusan akhir setuju atau tolak.',
    }
  }
  if (role === 'KABIRO') {
    return {
      kicker: 'PEMANTAUAN',
      title: 'Daftar pengajuan peminjaman',
      subtitle:
        'Mode baca saja untuk memantau dan mengetahui pengajuan yang telah diverifikasi TU serta keputusan yang diambil.',
    }
  }
  return {
    kicker: 'KONFIRMASI BAUM',
    title: 'Konfirmasi pengajuan peminjaman',
    subtitle:
      'Kelola pengajuan terverifikasi TU, catat keputusan, serah-terima barang keluar, dan pengembalian sarana.',
  }
}

export default function LoanApprovalPanel({ user }: { user: PanelUser }) {
  const listEndpoint = getReviewListEndpoint(user.role)
  const isTu = user.role === 'TU'
  const isReadOnlyRole = user.role === 'KABIRO'
  const heading = getHeadingCopy(user.role)

  const [refreshKey, setRefreshKey] = useState(0)
  const [listState, setListState] = useState<ListState>({ data: [], loading: true, error: '' })
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [pageNotice, setPageNotice] = useState<NoticeState | null>(null)

  const [selectedSummary, setSelectedSummary] = useState<LoanRequestReport | null>(null)
  const [detailState, setDetailState] = useState<DetailState>({ data: null, loading: false, error: '' })
  const detailAbortRef = useRef<AbortController | null>(null)

  const [pendingAction, setPendingAction] = useState<LoanActionDefinition | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectValidationError, setRejectValidationError] = useState('')
  const [submittingAction, setSubmittingAction] = useState(false)
  const [modalNotice, setModalNotice] = useState<NoticeState | null>(null)

  const [docBusyId, setDocBusyId] = useState<string | null>(null)
  const [docError, setDocError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined
        setListState((current) => ({ ...current, loading: true, error: '' }))
        return apiRequest<LoanRequestReport[]>(listEndpoint, { signal: controller.signal })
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
  }, [listEndpoint, refreshKey])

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
      const path = getReviewDetailEndpoint(user.role, requestId)
      apiRequest<LoanRequestDetail>(path, { signal: controller.signal })
        .then((detail) => {
          if (controller.signal.aborted) return
          setDetailState({ data: detail, loading: false, error: '' })
          setSelectedSummary(detail)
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
    if (submittingAction) return
    detailAbortRef.current?.abort()
    setSelectedSummary(null)
    setDetailState({ data: null, loading: false, error: '' })
    setPendingAction(null)
    setRejectReason('')
    setRejectValidationError('')
    setModalNotice(null)
    setDocError('')
  }, [submittingAction])

  useEffect(() => {
    if (!selectedSummary) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeModal()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedSummary, closeModal])

  function openDetail(request: LoanRequestReport) {
    setSelectedSummary(request)
    setPendingAction(null)
    setRejectReason('')
    setRejectValidationError('')
    setModalNotice(null)
    setDocError('')
    loadDetail(request.id)
  }

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      ALL: listState.data.length,
      ACTIONABLE: 0,
      DIAJUKAN: 0,
      DIVERIFIKASI_TU: 0,
      DIPROSES_BAUM: 0,
      DISETUJUI: 0,
      DIKELUARKAN: 0,
      SELESAI: 0,
      DITOLAK: 0,
    }
    for (const item of listState.data) {
      map[item.status] = (map[item.status] ?? 0) + 1
      if (isActionableForRole(user.role, item)) {
        map.ACTIONABLE += 1
      }
    }
    return map
  }, [listState.data, user.role])

  const filterTabs = useMemo(() => {
    const tabs: Array<{ key: string; label: string; count: number }> = [
      { key: 'ALL', label: 'Semua', count: counts.ALL },
    ]
    if (!isReadOnlyRole) {
      tabs.push({ key: 'ACTIONABLE', label: 'Perlu tindakan', count: counts.ACTIONABLE })
    }
    if (isTu) {
      tabs.push({ key: 'DIAJUKAN', label: 'Menunggu TU', count: counts.DIAJUKAN })
    }
    tabs.push(
      { key: 'DIVERIFIKASI_TU', label: 'Diverifikasi TU', count: counts.DIVERIFIKASI_TU },
      { key: 'DIPROSES_BAUM', label: 'Diproses BAUM', count: counts.DIPROSES_BAUM },
      { key: 'DISETUJUI', label: 'Disetujui', count: counts.DISETUJUI },
      { key: 'DIKELUARKAN', label: 'Dikeluarkan', count: counts.DIKELUARKAN },
      { key: 'SELESAI', label: 'Selesai', count: counts.SELESAI },
      { key: 'DITOLAK', label: 'Ditolak', count: counts.DITOLAK },
    )
    return tabs
  }, [counts, isReadOnlyRole, isTu])

  const statCards = useMemo(() => {
    if (isTu) {
      const forwardedCount =
        counts.DIVERIFIKASI_TU +
        counts.DIPROSES_BAUM +
        counts.DISETUJUI +
        counts.DIKELUARKAN +
        counts.SELESAI
      return [
        {
          key: 'DIAJUKAN',
          label: 'Menunggu verifikasi',
          value: counts.DIAJUKAN,
          hint: 'Perlu keputusan TU',
        },
        {
          key: 'DIVERIFIKASI_TU',
          label: 'Diteruskan ke BAUM',
          value: forwardedCount,
          hint: `${counts.DIVERIFIKASI_TU} baru diverifikasi`,
        },
        {
          key: 'DITOLAK',
          label: 'Ditolak',
          value: counts.DITOLAK,
          hint: 'Dengan alasan tertulis',
        },
        {
          key: 'ALL',
          label: 'Total pengajuan',
          value: counts.ALL,
          hint: 'Dalam fakultas Anda',
        },
      ]
    }
    return [
      {
        key: isReadOnlyRole ? 'DIVERIFIKASI_TU' : 'ACTIONABLE',
        label: isReadOnlyRole ? 'Diverifikasi TU' : 'Perlu tindakan',
        value: isReadOnlyRole ? counts.DIVERIFIKASI_TU : counts.ACTIONABLE,
        hint: isReadOnlyRole ? 'Siap ditinjau BAUM' : 'Sesuai kewenangan Anda',
      },
      {
        key: 'DIPROSES_BAUM',
        label: 'Diproses BAUM',
        value: counts.DIPROSES_BAUM,
        hint: 'Menunggu persetujuan',
      },
      {
        key: 'DISETUJUI',
        label: 'Disetujui',
        value: counts.DISETUJUI,
        hint: `${counts.DIKELUARKAN} sedang dikeluarkan`,
      },
      {
        key: 'ALL',
        label: 'Total antrean',
        value: counts.ALL,
        hint: `${counts.SELESAI} selesai · ${counts.DITOLAK} ditolak`,
      },
    ]
  }, [counts, isReadOnlyRole, isTu])

  const filteredRequests = useMemo(
    () => filterLoanRequests(listState.data, user.role, statusFilter, searchQuery),
    [listState.data, user.role, statusFilter, searchQuery],
  )

  const activeReport = detailState.data ?? selectedSummary
  const activeActions = useMemo(
    () => (activeReport ? getAvailableActions(user.role, activeReport) : []),
    [activeReport, user.role],
  )
  const tuIssues = useMemo(
    () =>
      isTu && activeReport && activeReport.status === 'DIAJUKAN'
        ? getTuChecklistIssues(activeReport)
        : [],
    [activeReport, isTu],
  )

  const isFiltered = statusFilter !== 'ALL' || searchQuery.trim().length > 0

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

  async function handleExecuteAction(action: LoanActionDefinition) {
    if (!activeReport) return
    const trimmedReason = rejectReason.trim()
    if (action.requiresReason && !trimmedReason) {
      setRejectValidationError('Alasan penolakan wajib diisi sebelum mengonfirmasi.')
      return
    }
    setRejectValidationError('')
    setSubmittingAction(true)
    setModalNotice(null)
    try {
      await apiRequest<LoanRequestReport>(action.endpoint, {
        method: 'POST',
        ...(action.requiresReason ? { body: JSON.stringify({ alasan: trimmedReason }) } : {}),
      })
      setPendingAction(null)
      setRejectReason('')
      setModalNotice({ tone: 'success', message: action.successMessage })
      setPageNotice({ tone: 'success', message: action.successMessage })
      setRefreshKey((key) => key + 1)
      loadDetail(activeReport.id)
    } catch (error) {
      setModalNotice({ tone: 'error', message: getErrorText(error) })
    } finally {
      setSubmittingAction(false)
    }
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">{heading.kicker}</p>
          <h1>{heading.title}</h1>
          <p>{heading.subtitle}</p>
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

      {isReadOnlyRole && (
        <div className="st-role-info-banner" role="note">
          <strong>Akses pemantauan (baca saja):</strong> Peran Kabiro Umum &amp; Kepegawaian menerima
          informasi dan memantau status pengajuan, namun tidak menampilkan aksi persetujuan atau penolakan.
        </div>
      )}

      <div className="st-approval-stats" aria-label="Ringkasan antrean pengajuan">
        {statCards.map((card) => {
          const isActive = statusFilter === card.key
          return (
            <button
              key={card.key}
              type="button"
              className={`st-stat-card${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              onClick={() => setStatusFilter(card.key)}
            >
              <span className="st-stat-label">{card.label}</span>
              <strong className="st-stat-value">{listState.loading ? '—' : card.value}</strong>
              <span className="st-stat-hint">{card.hint}</span>
            </button>
          )
        })}
      </div>

      <div className="st-tabs" role="tablist" aria-label="Filter status pengajuan">
        {filterTabs.map((tab) => {
          const isActive = statusFilter === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? 'is-active' : ''}
              onClick={() => setStatusFilter(tab.key)}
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
            <span>Menampilkan {filteredRequests.length} dari {listState.data.length} pengajuan</span>
            <button
              type="button"
              className="st-button st-button-secondary"
              onClick={() => {
                setStatusFilter('ALL')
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
          Memuat daftar pengajuan…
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
      ) : listState.data.length === 0 ? (
        <div className="st-empty">
          Belum ada pengajuan yang masuk pada antrean Anda.
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="st-empty">
          <span>Tidak ada pengajuan yang cocok dengan filter atau kata kunci pencarian.</span>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => {
              setStatusFilter('ALL')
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
                <th>Peminjam &amp; unit</th>
                <th>Jadwal</th>
                <th>Sarana &amp; barang</th>
                <th>Berkas</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequests.map((request) => {
                const statusInfo = STATUS_META[request.status]
                const actionable = isActionableForRole(user.role, request)
                const docCount =
                  Number(request.kelengkapanBerkas.suratBidang3) +
                  Number(request.kelengkapanBerkas.biodata) +
                  Number(request.kelengkapanBerkas.ktm)
                const docsComplete = docCount === 3
                const itemSummary =
                  request.barang.length === 0
                    ? 'Tidak ada barang'
                    : request.barang
                        .slice(0, 2)
                        .map((item) => `${item.nama ?? 'Barang'} × ${item.jumlah}`)
                        .join(', ') + (request.barang.length > 2 ? ` (+${request.barang.length - 2} lainnya)` : '')
                const resourceLabel = request.ruang
                  ? `Ruang ${request.ruang.kode} · Lt. ${request.ruang.lantai}`
                  : request.laboratorium
                    ? `${request.laboratorium.nama} · ${request.laboratorium.kode}`
                    : 'Sarana tidak tercatat'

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
                      <div className="st-cell-meta">{request.unitKerja}</div>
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
                      <span className={`st-checklist-pill ${docsComplete ? 'is-ok' : 'is-missing'}`}>
                        <span aria-hidden="true">{docsComplete ? '✓' : '!'}</span>
                        <span>{docsComplete ? '3/3 lengkap' : `${docCount}/3 berkas`}</span>
                      </span>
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
                        className={actionable ? 'st-button' : 'st-button st-button-secondary'}
                        onClick={() => openDetail(request)}
                      >
                        {actionable ? 'Periksa & konfirmasi' : 'Lihat detail'}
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
            aria-labelledby="review-modal-title"
          >
            <button
              type="button"
              className="st-modal-close"
              onClick={closeModal}
              aria-label="Tutup"
              disabled={submittingAction}
            >
              ×
            </button>

            <header className="st-review-header">
              <div>
                <p className="st-kicker">DETAIL PENGAJUAN</p>
                <h2 id="review-modal-title">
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

            {activeReport.status === 'DITOLAK' ? (
              <div className="st-alert st-rejection-banner" role="alert">
                <div>
                  <strong>✕ Pengajuan ditolak</strong>
                  <p>
                    Alasan: {activeReport.rejectionReason?.trim() || 'Tidak ada alasan tercatat.'}
                  </p>
                </div>
              </div>
            ) : (
              <ol className="st-stepper" aria-label="Progres status pengajuan">
                {WORKFLOW_STEPS.map((step, index) => {
                  const currentStepIndex = STATUS_META[activeReport.status].stepIndex
                  const isDone = currentStepIndex > index || activeReport.status === 'SELESAI'
                  const isCurrent = currentStepIndex === index && activeReport.status !== 'SELESAI'
                  return (
                    <li
                      key={step}
                      className={`st-step${isDone ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}`}
                      aria-current={isCurrent ? 'step' : undefined}
                    >
                      <span className="st-step-dot" aria-hidden="true">
                        {isDone ? '✓' : index + 1}
                      </span>
                      <span className="st-step-label">{STATUS_META[step].shortLabel}</span>
                    </li>
                  )
                })}
              </ol>
            )}

            <div className="st-review-grid">
              <div className="st-detail-card">
                <h3>Identitas peminjam &amp; penanggung jawab</h3>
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
                    <dt>Email institusi</dt>
                    <dd>{activeReport.peminjam?.email ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Fakultas</dt>
                    <dd>{activeReport.peminjam?.namaFakultas ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Program studi</dt>
                    <dd>{activeReport.peminjam?.namaProgram ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Status akun</dt>
                    <dd>
                      {activeReport.peminjam ? (
                        <span
                          className={`st-checklist-pill ${activeReport.peminjam.akunAktif ? 'is-ok' : 'is-missing'}`}
                        >
                          <span aria-hidden="true">{activeReport.peminjam.akunAktif ? '✓' : '✕'}</span>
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
              </div>

              <div className="st-detail-card">
                <h3>Jadwal, sarana &amp; keperluan</h3>
                <dl className="st-dl">
                  <div>
                    <dt>Tanggal mulai</dt>
                    <dd>{formatDateId(activeReport.tanggalMulai)}</dd>
                  </div>
                  <div>
                    <dt>Durasi</dt>
                    <dd>{activeReport.durasiHari} hari</dd>
                  </div>
                  <div>
                    <dt>Dibuat pada</dt>
                    <dd>{formatDateTimeId(activeReport.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>{activeReport.ruang ? 'Ruang kelas' : 'Laboratorium'}</dt>
                    <dd>
                      {activeReport.ruang
                        ? `Ruang ${activeReport.ruang.kode} (Lantai ${activeReport.ruang.lantai}, Nomor ${activeReport.ruang.nomor})`
                        : activeReport.laboratorium
                          ? `${activeReport.laboratorium.nama} (${activeReport.laboratorium.kode})${activeReport.laboratorium.pengelola ? ` · Pengelola: ${activeReport.laboratorium.pengelola}` : ''}`
                          : '—'}
                    </dd>
                  </div>
                  <div className="st-dl-full">
                    <dt>Keperluan</dt>
                    <dd className="st-prewrap">{activeReport.keperluan || '—'}</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="st-detail-card">
              <h3>Rincian barang inventaris</h3>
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
              <p className="st-note">
                Catatan stok: Persetujuan (<strong>DISETUJUI</strong>) belum mengurangi stok fisik.
                Perubahan stok operasional dicatat saat serah-terima (<strong>DIKELUARKAN</strong>)
                dan dikembalikan saat pengembalian (<strong>SELESAI</strong>).
              </p>
            </div>

            <div className="st-detail-card">
              <h3>Kelengkapan berkas &amp; dokumen privat</h3>
              <div className="st-checklist-row">
                {(
                  [
                    ['SURAT_BIDANG_3', activeReport.kelengkapanBerkas.suratBidang3],
                    ['BIODATA_ORMAWA', activeReport.kelengkapanBerkas.biodata],
                    ['KTM', activeReport.kelengkapanBerkas.ktm],
                  ] as const
                ).map(([kind, present]) => (
                  <span key={kind} className={`st-checklist-pill ${present ? 'is-ok' : 'is-missing'}`}>
                    <span aria-hidden="true">{present ? '✓' : '✕'}</span>
                    <span>
                      {DOCUMENT_KIND_LABELS[kind]}: {present ? 'Lengkap' : 'Belum tersedia'}
                    </span>
                  </span>
                ))}
              </div>

              {docError && (
                <div className="st-alert" role="alert">
                  <span>{docError}</span>
                </div>
              )}

              {activeReport.dokumen.length === 0 ? (
                <p className="st-muted">Belum ada berkas yang diunggah pada pengajuan ini.</p>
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
                            {doc.mimeType} · {formatFileSize(doc.ukuran)} ·{' '}
                            {formatDateTimeId(doc.createdAt)}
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
              <p className="st-note">
                Dokumen diakses melalui endpoint privat terautentikasi dan tidak menggunakan tautan publik.
              </p>
            </div>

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
                <p className="st-muted">Belum ada catatan riwayat perubahan status untuk pengajuan ini.</p>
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

            {activeActions.length > 0 && (
              <div className="st-decision-box">
                <h3>Keputusan &amp; tindakan</h3>

                {tuIssues.length > 0 && (
                  <div className="st-alert" role="alert">
                    <div>
                      <strong>Verifikasi belum dapat dilanjutkan:</strong>
                      <ul className="st-issue-list">
                        {tuIssues.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {!pendingAction ? (
                  <div className="st-decision-buttons">
                    {activeActions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        className={
                          action.tone === 'danger' ? 'st-button st-button-danger' : 'st-button'
                        }
                        disabled={action.disabled || submittingAction}
                        title={action.disabledReason}
                        onClick={() => {
                          setPendingAction(action)
                          setRejectValidationError('')
                          setModalNotice(null)
                        }}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                ) : pendingAction.requiresReason ? (
                  <form
                    className="st-reject-panel"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void handleExecuteAction(pendingAction)
                    }}
                  >
                    <h4>{pendingAction.confirmTitle}</h4>
                    <p>{pendingAction.confirmDescription}</p>
                    <label htmlFor="reject-reason-input">Alasan penolakan (wajib)</label>
                    <textarea
                      id="reject-reason-input"
                      rows={3}
                      maxLength={1000}
                      value={rejectReason}
                      disabled={submittingAction}
                      placeholder="Tuliskan alasan penolakan yang jelas untuk peminjam…"
                      aria-invalid={rejectValidationError ? 'true' : undefined}
                      aria-describedby={
                        rejectValidationError ? 'reject-reason-error reject-reason-count' : 'reject-reason-count'
                      }
                      onChange={(event) => {
                        setRejectReason(event.target.value)
                        if (rejectValidationError) setRejectValidationError('')
                      }}
                    />
                    <div className="st-reject-meta">
                      {rejectValidationError ? (
                        <span id="reject-reason-error" className="st-form-error" role="alert">
                          {rejectValidationError}
                        </span>
                      ) : (
                        <span />
                      )}
                      <small id="reject-reason-count" className="st-muted">
                        {rejectReason.length}/1000
                      </small>
                    </div>
                    <div className="st-row-actions">
                      <button
                        type="submit"
                        className="st-button st-button-danger-solid"
                        disabled={submittingAction}
                      >
                        {submittingAction ? 'Memproses…' : 'Konfirmasi penolakan'}
                      </button>
                      <button
                        type="button"
                        className="st-button st-button-secondary"
                        disabled={submittingAction}
                        onClick={() => {
                          setPendingAction(null)
                          setRejectValidationError('')
                        }}
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="st-confirm-panel">
                    <h4>{pendingAction.confirmTitle}</h4>
                    <p>{pendingAction.confirmDescription}</p>
                    <div className="st-row-actions">
                      <button
                        type="button"
                        className="st-button"
                        disabled={submittingAction}
                        onClick={() => void handleExecuteAction(pendingAction)}
                      >
                        {submittingAction ? 'Memproses…' : 'Ya, lanjutkan'}
                      </button>
                      <button
                        type="button"
                        className="st-button st-button-secondary"
                        disabled={submittingAction}
                        onClick={() => setPendingAction(null)}
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
