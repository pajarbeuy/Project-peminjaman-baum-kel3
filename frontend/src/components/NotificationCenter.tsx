import { useMemo, useState } from 'react'
import { STATUS_META, formatDateTimeId, type LoanRequestStatus } from '../utils/loanApproval'
import {
  countNotificationStats,
  filterNotifications,
  getNotificationScopeLabel,
  getNotificationTargetPage,
  getNotificationTypeMeta,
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
  busyId,
  lastCheckedAt,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onAcknowledge,
  onNavigateTarget,
}: {
  role: string
  items: NotificationItem[]
  loading: boolean
  error: string
  busyId: string | null
  lastCheckedAt: string | null
  onRefresh: () => void
  onMarkRead: (id: string) => void
  onMarkAllRead: () => void
  onAcknowledge: (id: string) => void
  onNavigateTarget: (target: NotificationTargetPage) => void
}) {
  const isKabiro = role === 'KABIRO'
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
      hint: 'Dimuat dari database server',
    },
    {
      key: 'UNREAD',
      label: 'Belum dibaca',
      value: stats.unread,
      hint: 'Perlu perhatian Anda',
    },
    isKabiro
      ? {
        key: 'UNACKNOWLEDGED',
        label: 'Belum diketahui',
        value: stats.unacknowledged,
        hint: 'Menunggu konfirmasi Kabiro',
      }
      : {
        key: 'READ',
        label: 'Sudah dibaca',
        value: stats.read,
        hint: 'Tersimpan di server',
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
    ...(isKabiro
      ? [{ key: 'UNACKNOWLEDGED' as const, label: 'Belum diketahui', count: stats.unacknowledged }]
      : []),
    { key: 'ACTION_REQUIRED', label: 'Perlu tindakan', count: stats.actionRequired },
  ]

  return (
    <section className="st-page">
      <div className="st-heading st-approval-heading">
        <div>
          <p className="st-kicker">PUSAT NOTIFIKASI · DATABASE</p>
          <h1>Daftar &amp; tabel notifikasi</h1>
          <p>{getNotificationScopeLabel(role)}</p>
        </div>
        <div className="st-row-actions">
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? 'Memuat…' : 'Muat ulang'}
          </button>
          <button
            type="button"
            className="st-button st-button-secondary"
            onClick={onMarkAllRead}
            disabled={stats.unread === 0 || busyId === 'ALL'}
          >
            {busyId === 'ALL' ? 'Menyimpan…' : 'Tandai semua dibaca'}
          </button>
        </div>
      </div>

      <div className="st-notif-info-banner" role="note">
        <div>
          <strong>Terhubung ke API notifikasi database (<code>/api/v1/notifications</code>)</strong>
          <p>
            Badge jumlah belum dibaca diperbarui ringan di latar belakang (header{' '}
            <code>x-background-poll: true</code>) sehingga tidak memperpanjang batas idle sesi 10
            menit.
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
            placeholder="Judul, pesan, unit kerja, ID pengajuan, atau aktor…"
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
          Memuat notifikasi dari server…
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="st-empty">
          {items.length === 0
            ? 'Belum ada notifikasi yang tercatat di server untuk akun Anda.'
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
                <th scope="col">Ikon &amp; Jenis</th>
                <th scope="col">Notifikasi</th>
                <th scope="col">Unit &amp; Keperluan</th>
                <th scope="col">Status</th>
                <th scope="col">Aktor &amp; Waktu</th>
                <th scope="col">Status Baca</th>
                <th scope="col">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const typeInfo = getNotificationTypeMeta(item.type)
                const toMeta = STATUS_META[item.toStatus]
                const targetPage = getNotificationTargetPage(role, item.toStatus)
                const needsAction = isActionRequiredForRole(role, item.toStatus)
                const isItemBusy = busyId === item.id || busyId === 'ALL'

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
                      <span className={`st-notif-trigger-tag is-${typeInfo.tone}`}>
                        {typeInfo.shortLabel}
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
                          {item.needsAcknowledge && (
                            <span className="st-notif-action-pill">Perlu diketahui</span>
                          )}
                        </div>
                        <p className="st-notif-cell-msg">{item.message}</p>
                      </div>
                    </td>

                    <td>
                      <div className="st-notif-cell-resource">
                        <strong>{item.unitKerja}</strong>
                        <span className="st-keperluan-clamp st-muted">{item.keperluan}</span>
                        {item.loanId && (
                          <small className="st-muted st-notif-loan-id">
                            ID: {item.loanId.slice(0, 8)}…
                          </small>
                        )}
                      </div>
                    </td>

                    <td>
                      <span className={`st-loan-badge is-${toMeta.tone}`}>
                        <span aria-hidden="true">{toMeta.icon}</span>
                        <span>{toMeta.shortLabel}</span>
                      </span>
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
                      <div className="st-status-stack">
                        <span
                          className={`st-notif-read-pill ${item.read ? 'is-read' : 'is-unread'}`}
                        >
                          <span aria-hidden="true">{item.read ? '✓' : '●'}</span>
                          <span>{item.read ? 'Dibaca' : 'Belum dibaca'}</span>
                        </span>
                        {isKabiro && item.type === 'KEPUTUSAN_AKHIR_DIKETAHUI' && (
                          <span
                            className={`st-notif-read-pill ${
                              item.acknowledged ? 'is-read' : 'is-unread'
                            }`}
                          >
                            <span aria-hidden="true">{item.acknowledged ? '✓' : '!'}</span>
                            <span>{item.acknowledged ? 'Diketahui' : 'Belum diketahui'}</span>
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <div className="st-notif-table-actions">
                        <button
                          type="button"
                          className="st-button st-button-secondary"
                          onClick={() => {
                            if (!item.read) onMarkRead(item.id)
                            onNavigateTarget(targetPage)
                          }}
                        >
                          Buka
                        </button>
                        {item.needsAcknowledge && (
                          <button
                            type="button"
                            className="st-button"
                            disabled={isItemBusy}
                            onClick={() => onAcknowledge(item.id)}
                          >
                            {busyId === item.id ? 'Menyimpan…' : 'Tandai Diketahui'}
                          </button>
                        )}
                        {!item.read && !item.needsAcknowledge && (
                          <button
                            type="button"
                            className="st-link-button st-notif-mark-btn"
                            disabled={isItemBusy}
                            onClick={() => onMarkRead(item.id)}
                          >
                            Tandai dibaca
                          </button>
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
    </section>
  )
}
