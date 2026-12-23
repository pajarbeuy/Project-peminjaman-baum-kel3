import { useMemo, useState } from 'react'
import { STATUS_META, formatDateTimeId, type LoanRequestStatus } from '../utils/loanApproval'
import {
  TRIGGER_META,
  countNotificationStats,
  filterNotifications,
  getNotificationScopeLabel,
  getNotificationTargetPage,
  isActionRequiredForRole,
  type NotificationFilter,
  type NotificationItem,
  type NotificationTargetPage,
} from '../utils/notifications'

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

export default function NotificationCenter({
  role,
  items,
  loading,
  error,
  lastCheckedAt,
  onRefresh,
  onToggleRead,
  onMarkAllRead,
  onClearRead,
  onNavigateTarget,
}: {
  role: string
  items: NotificationItem[]
  loading: boolean
  error: string
  lastCheckedAt: string | null
  onRefresh: () => void
  onToggleRead: (id: string) => void
  onMarkAllRead: () => void
  onClearRead: () => void
  onNavigateTarget: (target: NotificationTargetPage) => void
}) {
  const [filter, setFilter] = useState<NotificationFilter>('ALL')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  const stats = useMemo(() => countNotificationStats(items, role), [items, role])
  const filteredItems = useMemo(
    () => filterNotifications(items, role, filter, statusFilter, searchQuery),
    [items, role, filter, statusFilter, searchQuery],
  )
  const isFiltered = filter !== 'ALL' || statusFilter !== 'ALL' || searchQuery.trim().length > 0

  const statCards: Array<{ key: NotificationFilter; label: string; value: number; hint: string }> = [
    {
      key: 'ALL',
      label: 'Total notifikasi',
      value: stats.total,
      hint: 'Tersimpan di browser ini',
    },
    {
      key: 'UNREAD',
      label: 'Belum dibaca',
      value: stats.unread,
      hint: 'Perlu perhatian Anda',
    },
    {
      key: 'STATUS_CHANGED',
      label: 'Perubahan status',
      value: stats.statusChanged,
      hint: 'Dipicu otomatis / aksi',
    },
    {
      key: 'ACTION_REQUIRED',
      label: 'Perlu tindakan',
      value: stats.actionRequired,
      hint: 'Sesuai kewenangan role',
    },
  ]

  const filterTabs: Array<{ key: NotificationFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'Semua', count: stats.total },
    { key: 'UNREAD', label: 'Belum dibaca', count: stats.unread },
    { key: 'READ', label: 'Sudah dibaca', count: stats.read },
    { key: 'STATUS_CHANGED', label: 'Status berubah', count: stats.statusChanged },
    { key: 'ACTION_REQUIRED', label: 'Perlu tindakan', count: stats.actionRequired },
  ]

  function handleClearReadClick() {
    if (stats.read === 0) return
    if (!window.confirm(`Hapus ${stats.read} notifikasi yang sudah dibaca dari daftar lokal?`)) {
      return
    }
    onClearRead()
  }

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">PUSAT NOTIFIKASI</p>
          <h1>Tabel notifikasi &amp; pemicu status</h1>
          <p>{getNotificationScopeLabel(role)}</p>
        </div>
        <div className="st-row-actions">
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? 'Memeriksa…' : 'Cek perubahan'}
          </button>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={onMarkAllRead}
            disabled={stats.unread === 0}
          >
            Tandai semua dibaca
          </button>
          <button
            type="button"
            className="st-button st-button-danger"
            onClick={handleClearReadClick}
            disabled={stats.read === 0}
          >
            Hapus yang dibaca
          </button>
        </div>
      </div>

      <div className="st-notif-info-banner" role="note">
        <div>
          <strong>Pemicu otomatis aktif (frontend)</strong>
          <p>
            Sistem memeriksa perubahan status setiap 30 detik dan langsung mencatat notifikasi saat
            aksi dijalankan. Karena tabel notifikasi database belum tersedia di backend, riwayat
            notifikasi ini disimpan secara lokal pada browser Anda.
          </p>
        </div>
        {lastCheckedAt && (
          <span className="st-notif-sync-time">
            Terakhir dicek: <time dateTime={lastCheckedAt}>{formatDateTimeId(lastCheckedAt)}</time>
          </span>
        )}
      </div>

      {error && (
        <div className="st-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="st-button st-button-secondary" onClick={onRefresh}>
            Coba lagi
          </button>
        </div>
      )}

      <div className="st-approval-stats" aria-label="Ringkasan notifikasi">
        {statCards.map((card) => {
          const isActive = filter === card.key
          return (
            <button
              key={card.key}
              type="button"
              className={`st-stat-card${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              onClick={() => setFilter(card.key)}
            >
              <span className="st-stat-label">{card.label}</span>
              <strong className="st-stat-value">{card.value}</strong>
              <span className="st-stat-hint">{card.hint}</span>
            </button>
          )
        })}
      </div>

      <div className="st-tabs" role="tablist" aria-label="Filter daftar notifikasi">
        {filterTabs.map((tab) => {
          const isActive = filter === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? 'is-active' : ''}
              onClick={() => setFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="st-tab-count">{tab.count}</span>
            </button>
          )
        })}
      </div>

      <div className="st-toolbar">
        <label className="st-search">
          Cari notifikasi
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Judul, pesan, sarana, ID pengajuan, atau aktor…"
          />
        </label>
        <label className="st-search st-notif-status-select">
          Filter status pengajuan
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="ALL">Semua status</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {STATUS_META[status].label}
              </option>
            ))}
          </select>
        </label>
        {isFiltered && (
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={() => {
              setFilter('ALL')
              setStatusFilter('ALL')
              setSearchQuery('')
            }}
          >
            Reset filter
          </button>
        )}
      </div>

      {loading && items.length === 0 ? (
        <div className="st-empty" role="status">
          Memuat dan memeriksa notifikasi…
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="st-empty">
          {items.length === 0
            ? 'Belum ada notifikasi yang tercatat. Notifikasi akan otomatis muncul saat ada pengajuan baru atau perubahan status.'
            : 'Tidak ada notifikasi yang sesuai dengan filter atau kata kunci pencarian.'}
        </div>
      ) : (
        <div className="st-table-wrap st-notif-table-wrap">
          <table className="st-table st-notif-table">
            <caption className="st-sr-only">
              Tabel notifikasi perubahan status peminjaman sarana dan prasarana
            </caption>
            <thead>
              <tr>
                <th scope="col">Ikon &amp; Pemicu</th>
                <th scope="col">Notifikasi</th>
                <th scope="col">Sarana &amp; Keperluan</th>
                <th scope="col">Perubahan Status</th>
                <th scope="col">Aktor &amp; Waktu</th>
                <th scope="col">Status Baca</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const triggerInfo = TRIGGER_META[item.triggerType]
                const toMeta = STATUS_META[item.toStatus]
                const fromMeta = item.fromStatus ? STATUS_META[item.fromStatus] : null
                const targetPage = getNotificationTargetPage(role, item.toStatus)
                const needsAction = isActionRequiredForRole(role, item.toStatus)

                return (
                  <tr
                    key={item.id}
                    className={item.read ? 'is-read' : 'is-unread'}
                  >
                    <td className="st-notif-icon-cell">
                      <span
                        className={`st-notif-icon-circle is-${item.tone}`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                      <span className={`st-notif-trigger-tag is-${triggerInfo.tone}`}>
                        {triggerInfo.shortLabel}
                      </span>
                    </td>

                    <td>
                      <div className="st-notif-cell-main">
                        <div className="st-notif-cell-title">
                          <strong>{item.title}</strong>
                          {!item.read && <span className="st-notif-new-pill">Baru</span>}
                          {needsAction && (
                            <span className="st-notif-action-pill">Perlu tindakan</span>
                          )}
                        </div>
                        <p className="st-notif-cell-msg">{item.message}</p>
                        {item.requesterName && role !== 'MAHASISWA' && (
                          <span className="st-muted st-notif-cell-sub">
                            Peminjam: {item.requesterName}
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <div className="st-notif-cell-resource">
                        <strong>{item.resourceLabel}</strong>
                        <span className="st-keperluan-clamp st-muted">{item.keperluan}</span>
                        <small className="st-muted st-notif-loan-id">ID: {item.loanId.slice(0, 8)}…</small>
                      </div>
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
                      <div className="st-notif-cell-actor">
                        <span className="st-notif-actor">{item.actorLabel}</span>
                        <time className="st-muted" dateTime={item.createdAt}>
                          {formatDateTimeId(item.createdAt)}
                        </time>
                      </div>
                    </td>

                    <td>
                      <span
                        className={`st-notif-read-pill ${item.read ? 'is-read' : 'is-unread'}`}
                      >
                        <span aria-hidden="true">{item.read ? '✓' : '●'}</span>
                        <span>{item.read ? 'Dibaca' : 'Belum dibaca'}</span>
                      </span>
                    </td>

                    <td>
                      <div className="st-notif-table-actions">
                        <button
                          type="button"
                          className="st-button st-button-secondary"
                          onClick={() => {
                            if (!item.read) onToggleRead(item.id)
                            onNavigateTarget(targetPage)
                          }}
                        >
                          Buka
                        </button>
                        <button
                          type="button"
                          className="st-link-button st-notif-mark-btn"
                          onClick={() => onToggleRead(item.id)}
                        >
                          {item.read ? 'Tandai baru' : 'Tandai dibaca'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
