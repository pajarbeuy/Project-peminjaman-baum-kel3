import { useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../services/api'
import {
  STATUS_META,
  WORKFLOW_STEPS,
  formatDateId,
  formatDateTimeId,
} from '../utils/loanApproval'
import {
  buildStudentNotifications,
  filterStudentLoans,
  getLoanLockMessage,
  getNotificationKey,
  getStudentStageGuidance,
  getStudentStorageKey,
  isApprovalLetterAvailable,
  isLoanEditableByStudent,
  readStoredNotificationKeys,
  resolveStudentResourceLabel,
  saveStoredNotificationKeys,
  type StudentLoanRequest,
  type StudentResourceLookup,
} from '../utils/studentLoanHistory'

type StudentUser = {
  namaLengkap: string
  role: string
}

type RoomLite = {
  id: string
  kode: string
  lantai: number
}

type LabLite = {
  id: string
  kode: string
  nama: string
}

type HistoryState = {
  loans: StudentLoanRequest[]
  rooms: RoomLite[]
  labs: LabLite[]
  loading: boolean
  error: string
}

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Terjadi kesalahan. Silakan coba lagi.'
}

export default function StudentLoanHistory({
  user,
  onNewLoan,
  onEditLoan,
  onOpenLetter,
  onUnreadCountChange,
}: {
  user: StudentUser
  onNewLoan: () => void
  onEditLoan?: (loan: StudentLoanRequest) => void
  onOpenLetter?: (loan: StudentLoanRequest, resourceLabel: string) => void
  onUnreadCountChange?: (count: number) => void
}) {
  const storageKey = useMemo(() => getStudentStorageKey(user.namaLengkap), [user.namaLengkap])
  const [readKeys, setReadKeys] = useState<Set<string>>(() => readStoredNotificationKeys(storageKey))
  const [refreshKey, setRefreshKey] = useState(0)
  const [state, setState] = useState<HistoryState>({
    loans: [],
    rooms: [],
    labs: [],
    loading: true,
    error: '',
  })
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [showNotifications, setShowNotifications] = useState(true)
  const [selectedLoan, setSelectedLoan] = useState<StudentLoanRequest | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined
        setState((current) => ({ ...current, loading: true, error: '' }))
        return Promise.all([
          apiRequest<StudentLoanRequest[]>('/loan-requests/mine', { signal: controller.signal }),
          apiRequest<RoomLite[]>('/rooms', { signal: controller.signal }).catch(() => [] as RoomLite[]),
          apiRequest<LabLite[]>('/labs', { signal: controller.signal }).catch(() => [] as LabLite[]),
        ])
      })
      .then((result) => {
        if (!result || controller.signal.aborted) return
        const [loans, rooms, labs] = result
        setState({ loans, rooms, labs, loading: false, error: '' })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState((current) => ({ ...current, loading: false, error: getErrorText(error) }))
      })
    return () => controller.abort()
  }, [refreshKey])

  const resourceLookup = useMemo<StudentResourceLookup>(
    () => ({
      rooms: new Map(state.rooms.map((room) => [room.id, { kode: room.kode, lantai: room.lantai }])),
      labs: new Map(state.labs.map((lab) => [lab.id, { nama: lab.nama, kode: lab.kode }])),
    }),
    [state.rooms, state.labs],
  )

  const notifications = useMemo(
    () => buildStudentNotifications(state.loans, readKeys, resourceLookup),
    [state.loans, readKeys, resourceLookup],
  )

  const unreadCount = useMemo(
    () => notifications.filter((entry) => entry.unread).length,
    [notifications],
  )

  const unreadLoanKeySet = useMemo(
    () => new Set(notifications.filter((entry) => entry.unread).map((entry) => entry.key)),
    [notifications],
  )

  useEffect(() => {
    onUnreadCountChange?.(unreadCount)
  }, [unreadCount, onUnreadCountChange])

  useEffect(() => {
    if (!selectedLoan) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedLoan(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedLoan])

  function markAsRead(key: string) {
    setReadKeys((current) => {
      if (current.has(key)) return current
      const next = new Set(current)
      next.add(key)
      saveStoredNotificationKeys(storageKey, next)
      return next
    })
  }

  function markAllAsRead() {
    if (notifications.length === 0) return
    setReadKeys((current) => {
      const next = new Set(current)
      for (const notif of notifications) next.add(notif.key)
      saveStoredNotificationKeys(storageKey, next)
      return next
    })
  }

  function openLoanDetail(loan: StudentLoanRequest) {
    const key = getNotificationKey(loan.id, loan.status)
    if (unreadLoanKeySet.has(key)) {
      markAsRead(key)
    }
    setSelectedLoan(loan)
  }

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      ALL: state.loans.length,
      IN_PROGRESS: 0,
      APPROVED_ACTIVE: 0,
      DRAFT: 0,
      DIAJUKAN: 0,
      DIVERIFIKASI_TU: 0,
      DIPROSES_BAUM: 0,
      DISETUJUI: 0,
      DIKELUARKAN: 0,
      SELESAI: 0,
      DITOLAK: 0,
    }
    for (const loan of state.loans) {
      map[loan.status] = (map[loan.status] ?? 0) + 1
      if (
        loan.status === 'DIAJUKAN' ||
        loan.status === 'DIVERIFIKASI_TU' ||
        loan.status === 'DIPROSES_BAUM'
      ) {
        map.IN_PROGRESS += 1
      }
      if (loan.status === 'DISETUJUI' || loan.status === 'DIKELUARKAN') {
        map.APPROVED_ACTIVE += 1
      }
    }
    return map
  }, [state.loans])

  const filterTabs = useMemo(
    () => [
      { key: 'ALL', label: 'Semua', count: counts.ALL },
      { key: 'DRAFT', label: 'Draft', count: counts.DRAFT },
      { key: 'DIAJUKAN', label: 'Menunggu TU', count: counts.DIAJUKAN },
      { key: 'DIVERIFIKASI_TU', label: 'Diverifikasi TU', count: counts.DIVERIFIKASI_TU },
      { key: 'DIPROSES_BAUM', label: 'Diproses BAUM', count: counts.DIPROSES_BAUM },
      { key: 'DISETUJUI', label: 'Disetujui', count: counts.DISETUJUI },
      { key: 'DIKELUARKAN', label: 'Dikeluarkan', count: counts.DIKELUARKAN },
      { key: 'SELESAI', label: 'Selesai', count: counts.SELESAI },
      { key: 'DITOLAK', label: 'Ditolak', count: counts.DITOLAK },
    ],
    [counts],
  )

  const statCards = useMemo(
    () => [
      {
        key: 'IN_PROGRESS',
        label: 'Sedang diproses',
        value: counts.IN_PROGRESS,
        hint: 'Menunggu TU / BAUM',
      },
      {
        key: 'APPROVED_ACTIVE',
        label: 'Disetujui / berjalan',
        value: counts.APPROVED_ACTIVE,
        hint: `${counts.DISETUJUI} disetujui · ${counts.DIKELUARKAN} keluar`,
      },
      {
        key: 'SELESAI',
        label: 'Selesai',
        value: counts.SELESAI,
        hint: 'Sudah dikembalikan',
      },
      {
        key: 'DITOLAK',
        label: 'Ditolak',
        value: counts.DITOLAK,
        hint: 'Periksa alasan di detail',
      },
    ],
    [counts],
  )

  const filteredLoans = useMemo(
    () => filterStudentLoans(state.loans, statusFilter, searchQuery, resourceLookup),
    [state.loans, statusFilter, searchQuery, resourceLookup],
  )

  const isFiltered = statusFilter !== 'ALL' || searchQuery.trim().length > 0

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">RIWAYAT &amp; NOTIFIKASI</p>
          <h1>Riwayat peminjaman saya</h1>
          <p>
            Pantau status pengajuan sarana Anda dan lihat notifikasi saat pengajuan diproses atau
            disetujui oleh TU maupun BAUM.
          </p>
        </div>
        <div className="st-row-actions">
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={state.loading}
          >
            {state.loading ? 'Memuat…' : 'Muat ulang'}
          </button>
          <button type="button" className="st-button" onClick={onNewLoan}>
            Ajukan peminjaman
          </button>
        </div>
      </div>

      {/* Panel Notifikasi */}
      <section className="st-notif-panel" aria-labelledby="student-notif-heading">
        <div className="st-notif-header">
          <div className="st-notif-title-wrap">
            <h2 id="student-notif-heading">Notifikasi pemrosesan &amp; persetujuan</h2>
            <span
              className={`st-checklist-pill ${unreadCount > 0 ? 'is-ok' : ''}`}
              role="status"
            >
              <span aria-hidden="true">{unreadCount > 0 ? '●' : '✓'}</span>
              <span>{unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua dibaca'}</span>
            </span>
          </div>
          <div className="st-row-actions">
            {unreadCount > 0 && (
              <button
                type="button"
                className="st-button st-button-secondary"
                onClick={markAllAsRead}
              >
                Tandai semua dibaca
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                className="st-button st-button-secondary"
                aria-expanded={showNotifications}
                onClick={() => setShowNotifications((visible) => !visible)}
              >
                {showNotifications ? 'Sembunyikan' : 'Tampilkan'}
              </button>
            )}
          </div>
        </div>

        {state.loading ? (
          <p className="st-muted" role="status">
            Memeriksa pembaruan status pengajuan…
          </p>
        ) : state.error ? (
          <p className="st-form-error" role="alert">
            Notifikasi belum dapat dimuat karena data pengajuan gagal diambil.
          </p>
        ) : notifications.length === 0 ? (
          <p className="st-muted">
            Belum ada notifikasi dari TU atau BAUM. Notifikasi akan muncul otomatis saat pengajuan
            Anda mulai diverifikasi, diproses, disetujui, atau ditolak.
          </p>
        ) : showNotifications ? (
          <ul className="st-notif-list">
            {notifications.map((notif) => {
              const targetLoan = state.loans.find((loan) => loan.id === notif.loanId)
              return (
                <li
                  key={notif.key}
                  className={`st-notif-item${notif.unread ? ' is-unread' : ''}`}
                >
                  <div className="st-notif-body">
                    <div className="st-notif-meta">
                      <span className={`st-loan-badge is-${notif.tone}`}>
                        <span aria-hidden="true">{notif.icon}</span>
                        <span>{STATUS_META[notif.status].shortLabel}</span>
                      </span>
                      <span className="st-notif-actor">{notif.actorLabel}</span>
                      {notif.unread && <span className="st-notif-new-pill">Baru</span>}
                      <time dateTime={notif.createdAt}>{formatDateTimeId(notif.createdAt)}</time>
                    </div>
                    <strong className="st-notif-title">{notif.title}</strong>
                    <p className="st-notif-message">{notif.message}</p>
                  </div>
                  <div className="st-notif-actions">
                    {targetLoan && (
                      <button
                        type="button"
                        className="st-button st-button-secondary"
                        onClick={() => openLoanDetail(targetLoan)}
                      >
                        Lihat detail
                      </button>
                    )}
                    {notif.unread && (
                      <button
                        type="button"
                        className="st-link-button st-notif-mark-btn"
                        onClick={() => markAsRead(notif.key)}
                      >
                        Tandai dibaca
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : null}

        <p className="st-note st-notif-note">
          Notifikasi ditampilkan berdasarkan pembaruan status terbaru dari pengajuan Anda. Klik
          &ldquo;Muat ulang&rdquo; untuk memeriksa pembaruan terbaru dari TU atau BAUM.
        </p>
      </section>

      {/* Kartu Ringkasan KPI */}
      <div className="st-approval-stats" aria-label="Ringkasan riwayat peminjaman">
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
              <strong className="st-stat-value">{state.loading ? '—' : card.value}</strong>
              <span className="st-stat-hint">{card.hint}</span>
            </button>
          )
        })}
      </div>

      {/* Tab Filter Status */}
      <div className="st-tabs" role="tablist" aria-label="Filter status riwayat peminjaman">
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

      {/* Pencarian */}
      <div className="st-toolbar">
        <label className="st-search">
          Cari riwayat
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Keperluan, unit kerja, ruang/lab, atau status…"
          />
        </label>
        {isFiltered && (
          <div className="st-filter-summary">
            <span>
              Menampilkan {filteredLoans.length} dari {state.loans.length} pengajuan
            </span>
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

      {/* Tabel Riwayat */}
      {state.loading ? (
        <div className="st-empty" role="status">
          Memuat riwayat peminjaman Anda…
        </div>
      ) : state.error ? (
        <div className="st-alert" role="alert">
          <span>{state.error}</span>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Coba lagi
          </button>
        </div>
      ) : state.loans.length === 0 ? (
        <div className="st-empty">
          <span>Anda belum memiliki riwayat pengajuan peminjaman.</span>
          <button type="button" className="st-button" onClick={onNewLoan}>
            Ajukan peminjaman pertama
          </button>
        </div>
      ) : filteredLoans.length === 0 ? (
        <div className="st-empty">
          <span>Tidak ada riwayat yang cocok dengan filter atau kata kunci pencarian.</span>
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
                <th>Jadwal</th>
                <th>Keperluan &amp; unit</th>
                <th>Sarana</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredLoans.map((loan) => {
                const statusInfo = STATUS_META[loan.status]
                const isUnread = unreadLoanKeySet.has(getNotificationKey(loan.id, loan.status))
                const resourceLabel = resolveStudentResourceLabel(loan, resourceLookup)

                return (
                  <tr key={loan.id}>
                    <td>
                      <div className="st-cell-primary">{formatDateId(loan.tanggalMulai)}</div>
                      <div className="st-cell-secondary">{loan.durasiHari} hari</div>
                    </td>
                    <td>
                      <div className="st-cell-primary st-keperluan-clamp">{loan.keperluan}</div>
                      <div className="st-cell-secondary">{loan.unitKerja}</div>
                      <div className="st-cell-meta">PJ: {loan.penanggungJawab}</div>
                    </td>
                    <td>
                      <div className="st-cell-primary">{resourceLabel}</div>
                      <div className="st-cell-meta">Diajukan {formatDateTimeId(loan.createdAt)}</div>
                    </td>
                    <td>
                      <div className="st-status-stack">
                        <span className={`st-loan-badge is-${statusInfo.tone}`}>
                          <span aria-hidden="true">{statusInfo.icon}</span>
                          <span>{statusInfo.shortLabel}</span>
                        </span>
                        {isUnread && <span className="st-notif-new-pill">Baru</span>}
                      </div>
                    </td>
                    <td>
                      <div className="st-row-actions">
                        <button
                          type="button"
                          className="st-button st-button-secondary"
                          onClick={() => openLoanDetail(loan)}
                        >
                          Lihat detail
                        </button>
                        {onOpenLetter && isApprovalLetterAvailable(loan.status) && (
                          <button
                            type="button"
                            className="st-button"
                            onClick={() => onOpenLetter(loan, resourceLabel)}
                          >
                            Unduh surat
                          </button>
                        )}
                        {onEditLoan && (
                          isLoanEditableByStudent(loan.status) ? (
                            <button
                              type="button"
                              className="st-button"
                              onClick={() => onEditLoan(loan)}
                            >
                              Ubah
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="st-button st-button-secondary"
                              title="Pengajuan terkunci setelah verifikasi"
                              onClick={() => onEditLoan(loan)}
                            >
                              🔒 Terkunci
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Detail Pengajuan */}
      {selectedLoan && (
        <div
          className="st-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedLoan(null)
          }}
        >
          <section
            className="st-modal st-review-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-loan-detail-title"
          >
            <button
              type="button"
              className="st-modal-close"
              onClick={() => setSelectedLoan(null)}
              aria-label="Tutup"
            >
              ×
            </button>

            <header className="st-review-header">
              <div>
                <p className="st-kicker">DETAIL PENGAJUAN SAYA</p>
                <h2 id="student-loan-detail-title">
                  {resolveStudentResourceLabel(selectedLoan, resourceLookup)}
                </h2>
                <p className="st-muted">ID pengajuan: {selectedLoan.id}</p>
              </div>
              <span className={`st-loan-badge is-${STATUS_META[selectedLoan.status].tone}`}>
                <span aria-hidden="true">{STATUS_META[selectedLoan.status].icon}</span>
                <span>{STATUS_META[selectedLoan.status].label}</span>
              </span>
            </header>

            {selectedLoan.status === 'DITOLAK' ? (
              <div className="st-alert st-rejection-banner" role="alert">
                <div>
                  <strong>✕ Pengajuan ditolak</strong>
                  <p>
                    Alasan: {selectedLoan.rejectionReason?.trim() || 'Tidak ada alasan tercatat.'}
                  </p>
                </div>
              </div>
            ) : selectedLoan.status === 'DRAFT' ? (
              <div className="st-role-info-banner" role="note">
                <strong>✎ Status Draft:</strong> Pengajuan ini belum dikirim ke TU Fakultas.
              </div>
            ) : (
              <ol className="st-stepper" aria-label="Progres status pengajuan">
                {WORKFLOW_STEPS.map((step, index) => {
                  const currentStepIndex = STATUS_META[selectedLoan.status].stepIndex
                  const isDone = currentStepIndex > index || selectedLoan.status === 'SELESAI'
                  const isCurrent = currentStepIndex === index && selectedLoan.status !== 'SELESAI'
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

            <div className="st-role-info-banner" role="note">
              <strong>Informasi tahap saat ini:</strong>{' '}
              {getStudentStageGuidance(selectedLoan.status)}
            </div>

            <div className="st-detail-card">
              <h3>Informasi peminjaman</h3>
              <dl className="st-dl">
                <div>
                  <dt>Tanggal mulai</dt>
                  <dd>{formatDateId(selectedLoan.tanggalMulai)}</dd>
                </div>
                <div>
                  <dt>Durasi</dt>
                  <dd>{selectedLoan.durasiHari} hari</dd>
                </div>
                <div>
                  <dt>Sarana</dt>
                  <dd>{resolveStudentResourceLabel(selectedLoan, resourceLookup)}</dd>
                </div>
                <div>
                  <dt>Dibuat pada</dt>
                  <dd>{formatDateTimeId(selectedLoan.createdAt)}</dd>
                </div>
                <div>
                  <dt>Unit kerja</dt>
                  <dd>{selectedLoan.unitKerja || '—'}</dd>
                </div>
                <div>
                  <dt>Penanggung jawab</dt>
                  <dd>{selectedLoan.penanggungJawab || '—'}</dd>
                </div>
                <div>
                  <dt>Kontak peminjam</dt>
                  <dd>{selectedLoan.kontakPeminjam || '—'}</dd>
                </div>
                <div className="st-dl-full">
                  <dt>Keperluan</dt>
                  <dd className="st-prewrap">{selectedLoan.keperluan || '—'}</dd>
                </div>
              </dl>
            </div>

            {!isLoanEditableByStudent(selectedLoan.status) && (
              <div className="st-lock-banner" role="status">
                <div className="st-lock-banner-copy">
                  <strong>🔒 Pengajuan terkunci setelah verifikasi</strong>
                  <p>{getLoanLockMessage(selectedLoan.status)}</p>
                </div>
                <div className="st-row-actions">
                  <button
                    type="button"
                    className="st-button"
                    onClick={() => {
                      setSelectedLoan(null)
                      onNewLoan()
                    }}
                  >
                    Buat pengajuan baru
                  </button>
                </div>
              </div>
            )}

            <p className="st-note">
              Rincian daftar barang, berkas yang diunggah, dan riwayat aktor per tahap belum
              disertakan pada endpoint <code>GET /loan-requests/mine</code>. Untuk pengajuan
              berstatus <strong>DISETUJUI</strong> atau setelahnya, surat persetujuan PDF dapat
              diunduh melalui tombol di bawah (<code>GET /loan-requests/&#123;id&#125;/surat-pdf</code>).
            </p>

            {((isLoanEditableByStudent(selectedLoan.status) && onEditLoan) ||
              (isApprovalLetterAvailable(selectedLoan.status) && onOpenLetter)) && (
              <div className="st-modal-footer-actions">
                {isApprovalLetterAvailable(selectedLoan.status) && onOpenLetter && (
                  <button
                    type="button"
                    className="st-button"
                    onClick={() => {
                      const target = selectedLoan
                      const label = resolveStudentResourceLabel(target, resourceLookup)
                      setSelectedLoan(null)
                      onOpenLetter(target, label)
                    }}
                  >
                    Unduh surat persetujuan
                  </button>
                )}
                {isLoanEditableByStudent(selectedLoan.status) && onEditLoan && (
                  <button
                    type="button"
                    className="st-button"
                    onClick={() => {
                      const target = selectedLoan
                      setSelectedLoan(null)
                      onEditLoan(target)
                    }}
                  >
                    Ubah pengajuan
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
