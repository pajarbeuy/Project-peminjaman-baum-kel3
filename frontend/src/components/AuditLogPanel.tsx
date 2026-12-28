import { useEffect, useMemo, useState } from 'react'
import { apiRequest } from '../services/api'
import {
  STATUS_META,
  formatDateId,
  formatDateTimeId,
  formatRoleLabel,
  type LoanRequestStatus,
} from '../utils/loanApproval'
import {
  AUDIT_ACTOR_ROLE_OPTIONS,
  AUDIT_LOG_LIMIT_OPTIONS,
  buildAuditLogsEndpoint,
  validateAuditDateRange,
  type AuditLogEntry,
  type AuditLogMeta,
  type AuditLogResponse,
} from '../utils/auditLog'

type PanelUser = {
  namaLengkap: string
  role: string
}

type AuditState = {
  items: AuditLogEntry[]
  meta: AuditLogMeta
  loading: boolean
  error: string
}

const STATUS_OPTIONS: readonly LoanRequestStatus[] = [
  'DRAFT',
  'DIAJUKAN',
  'DIVERIFIKASI_TU',
  'DIPROSES_BAUM',
  'DISETUJUI',
  'DIKELUARKAN',
  'SELESAI',
  'DITOLAK',
]

function getErrorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Gagal memuat audit log.'
}

export default function AuditLogPanel({ user }: { user: PanelUser }) {
  const isTu = user.role === 'TU'
  const [statusFilter, setStatusFilter] = useState<LoanRequestStatus | ''>('')
  const [actorRoleFilter, setActorRoleFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [refreshKey, setRefreshKey] = useState(0)

  const [state, setState] = useState<AuditState>({
    items: [],
    meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
    loading: true,
    error: '',
  })

  const dateRangeError = useMemo(
    () => validateAuditDateRange(dateFrom, dateTo),
    [dateFrom, dateTo],
  )

  const endpoint = useMemo(
    () =>
      buildAuditLogsEndpoint({
        status: statusFilter,
        actorRole: actorRoleFilter,
        dateFrom,
        dateTo,
        page,
        limit,
      }),
    [statusFilter, actorRoleFilter, dateFrom, dateTo, page, limit],
  )

  useEffect(() => {
    if (dateRangeError) return
    const controller = new AbortController()
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return undefined
        setState((current) => ({ ...current, loading: true, error: '' }))
        return apiRequest<AuditLogResponse>(endpoint, { signal: controller.signal })
      })
      .then((res) => {
        if (!res || controller.signal.aborted) return
        const items = Array.isArray(res.items) ? res.items : []
        const meta: AuditLogMeta = res.meta ?? {
          page,
          limit,
          total: items.length,
          totalPages: 1,
        }
        setState({ items, meta, loading: false, error: '' })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState((current) => ({
          ...current,
          items: [],
          loading: false,
          error: getErrorText(error),
        }))
      })
    return () => controller.abort()
  }, [endpoint, dateRangeError, limit, page, refreshKey])

  const isFiltered = Boolean(statusFilter || actorRoleFilter || dateFrom || dateTo)

  function handleResetFilters() {
    setStatusFilter('')
    setActorRoleFilter('')
    setDateFrom('')
    setDateTo('')
    setPage(1)
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">AUDIT LOG · READ-ONLY</p>
          <h1>Riwayat perubahan status (Audit Log)</h1>
          <p>
            {isTu
              ? 'Jejak perubahan status pengajuan mahasiswa pada fakultas Anda (tanpa DRAFT).'
              : 'Jejak perubahan status seluruh pengajuan beserta aktor, peran, alasan, dan waktu.'}
          </p>
        </div>
        <button
          type="button"
          className="st-button st-button-secondary"
          disabled={state.loading || Boolean(dateRangeError)}
          onClick={() => setRefreshKey((key) => key + 1)}
        >
          {state.loading ? 'Memuat…' : 'Muat ulang'}
        </button>
      </div>

      <div className="st-toolbar st-findings-toolbar">
        <label className="st-search st-findings-select">
          Status tujuan
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as LoanRequestStatus | '')
              setPage(1)
            }}
          >
            <option value="">Semua status</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {STATUS_META[status].label}
              </option>
            ))}
          </select>
        </label>

        <label className="st-search st-findings-select">
          Peran pelaku
          <select
            value={actorRoleFilter}
            onChange={(event) => {
              setActorRoleFilter(event.target.value)
              setPage(1)
            }}
          >
            <option value="">Semua peran</option>
            {AUDIT_ACTOR_ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="st-search st-findings-date">
          Dari tanggal
          <input
            type="date"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value)
              setPage(1)
            }}
          />
        </label>

        <label className="st-search st-findings-date">
          Sampai tanggal
          <input
            type="date"
            value={dateTo}
            onChange={(event) => {
              setDateTo(event.target.value)
              setPage(1)
            }}
          />
        </label>

        <label className="st-search st-findings-select">
          Baris per halaman
          <select
            value={limit}
            onChange={(event) => {
              setLimit(Number(event.target.value))
              setPage(1)
            }}
          >
            {AUDIT_LOG_LIMIT_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt} baris
              </option>
            ))}
          </select>
        </label>

        {isFiltered && (
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={handleResetFilters}
          >
            Reset filter
          </button>
        )}
      </div>

      {dateRangeError && (
        <div className="st-alert" role="alert">
          <span>{dateRangeError}</span>
        </div>
      )}

      {!dateRangeError && state.error && (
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
      )}

      {state.loading ? (
        <div className="st-empty" role="status">
          Memuat audit log dari server…
        </div>
      ) : state.items.length === 0 ? (
        <div className="st-empty">
          Belum ada catatan audit log yang sesuai dengan filter saat ini.
        </div>
      ) : (
        <>
          <div className="st-table-wrap">
            <table className="st-table st-notif-table">
              <caption className="st-sr-only">
                Tabel riwayat audit log perubahan status peminjaman
              </caption>
              <thead>
                <tr>
                  <th scope="col">Waktu</th>
                  <th scope="col">Perubahan Status</th>
                  <th scope="col">Pelaku &amp; Peran</th>
                  <th scope="col">Pengajuan</th>
                  <th scope="col">Alasan / Catatan</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((entry) => {
                  const toMeta = STATUS_META[entry.toStatus] ?? STATUS_META.DIAJUKAN
                  const fromMeta = entry.fromStatus ? STATUS_META[entry.fromStatus] : null
                  return (
                    <tr key={entry.id}>
                      <td>
                        <time dateTime={entry.createdAt}>{formatDateTimeId(entry.createdAt)}</time>
                      </td>
                      <td>
                        <div className="st-notif-transition">
                          {fromMeta && (
                            <>
                              <span className={`st-loan-badge is-${fromMeta.tone}`}>
                                <span aria-hidden="true">{fromMeta.icon}</span>
                                <span>{fromMeta.shortLabel}</span>
                              </span>
                              <span className="st-notif-arrow" aria-label="berubah menjadi">
                                →
                              </span>
                            </>
                          )}
                          <span className={`st-loan-badge is-${toMeta.tone}`}>
                            <span aria-hidden="true">{toMeta.icon}</span>
                            <span>{toMeta.shortLabel}</span>
                          </span>
                        </div>
                      </td>
                      <td>
                        <strong className="st-tu-name">{entry.actorName || 'Pengguna sistem'}</strong>
                        <span className="st-notif-actor">{formatRoleLabel(entry.actorRole)}</span>
                      </td>
                      <td>
                        {entry.pengajuan ? (
                          <div className="st-notif-cell-resource">
                            <strong>{entry.pengajuan.unitKerja || '—'}</strong>
                            <span className="st-muted">
                              {formatDateId(entry.pengajuan.tanggalMulai)} ({entry.pengajuan.durasiHari} hari)
                            </span>
                            <small className="st-muted st-notif-loan-id">
                              ID: {entry.loanRequestId.slice(0, 8)}…
                            </small>
                          </div>
                        ) : (
                          <code className="st-notif-loan-id">{entry.loanRequestId.slice(0, 8)}…</code>
                        )}
                      </td>
                      <td>{entry.reason ? entry.reason : <span className="st-muted">—</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="st-toolbar" aria-label="Navigasi halaman audit log">
            <span className="st-muted">
              Halaman <strong>{state.meta.page}</strong> dari{' '}
              <strong>{Math.max(1, state.meta.totalPages)}</strong> · Total{' '}
              <strong>{state.meta.total}</strong> catatan
            </span>
            <div className="st-row-actions">
              <button
                type="button"
                className="st-button st-button-secondary"
                disabled={state.meta.page <= 1 || state.loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                ← Sebelumnya
              </button>
              <button
                type="button"
                className="st-button st-button-secondary"
                disabled={state.meta.page >= state.meta.totalPages || state.loading}
                onClick={() =>
                  setPage((current) => Math.min(Math.max(1, state.meta.totalPages), current + 1))
                }
              >
                Berikutnya →
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
