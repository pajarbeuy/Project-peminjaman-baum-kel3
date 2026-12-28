import { useEffect, useRef, useState } from 'react'
import { STATUS_META, formatDateTimeId } from '../utils/loanApproval'
import {
  getNotificationTargetPage,
  getNotificationTypeMeta,
  type NotificationItem,
  type NotificationTargetPage,
} from '../utils/notifications'

function BellIcon() {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
      <path d="M9.5 17a2.5 2.5 0 0 0 5 0" />
    </svg>
  )
}

export default function NotificationBell({
  role,
  items,
  unreadCount,
  loading,
  error,
  onOpenDropdown,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onOpenCenter,
  onNavigateTarget,
}: {
  role: string
  items: NotificationItem[]
  unreadCount: number
  loading: boolean
  error: string
  onOpenDropdown: () => void
  onRefresh: () => void
  onMarkRead: (id: string) => void
  onMarkAllRead: () => void
  onOpenCenter: () => void
  onNavigateTarget: (target: NotificationTargetPage) => void
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const latestItems = items.slice(0, 8)
  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount)

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function handleToggle() {
    const nextOpen = !open
    setOpen(nextOpen)
    if (nextOpen) onOpenDropdown()
  }

  function handleSelectItem(item: NotificationItem) {
    if (!item.read) onMarkRead(item.id)
    setOpen(false)
    onNavigateTarget(getNotificationTargetPage(role, item.toStatus))
  }

  return (
    <div className="st-bell-wrap" ref={containerRef}>
      <button
        type="button"
        className={`st-bell-btn${unreadCount > 0 ? ' has-unread' : ''}`}
        aria-label={
          unreadCount > 0
            ? `Buka notifikasi, ${unreadCount} belum dibaca`
            : 'Buka notifikasi, semua sudah dibaca'
        }
        aria-expanded={open}
        aria-haspopup="true"
        onClick={handleToggle}
      >
        <BellIcon />
        {unreadCount > 0 && (
          <span className="st-bell-badge" aria-hidden="true">
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <section
          className="st-bell-dropdown"
          role="region"
          aria-label="Daftar notifikasi terbaru"
        >
          <div className="st-bell-header">
            <div className="st-bell-header-title">
              <strong>Notifikasi</strong>
              <span className={`st-checklist-pill${unreadCount > 0 ? ' is-ok' : ''}`}>
                {unreadCount > 0 ? `${unreadCount} baru` : 'Semua dibaca'}
              </span>
            </div>
            <div className="st-bell-header-actions">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="st-link-button st-bell-action-link"
                  onClick={onMarkAllRead}
                >
                  Tandai semua
                </button>
              )}
              <button
                type="button"
                className="st-bell-close"
                aria-label="Tutup daftar notifikasi"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          <div className="st-bell-body">
            {loading && latestItems.length === 0 ? (
              <p className="st-bell-empty" role="status">
                Memuat notifikasi…
              </p>
            ) : error && latestItems.length === 0 ? (
              <p className="st-bell-error" role="alert">
                {error}
              </p>
            ) : latestItems.length === 0 ? (
              <p className="st-bell-empty">
                Belum ada notifikasi dari server. Perubahan status pengajuan akan muncul di sini.
              </p>
            ) : (
              <ul className="st-bell-list">
                {latestItems.map((item) => {
                  const typeInfo = getNotificationTypeMeta(item.type)
                  return (
                    <li
                      key={item.id}
                      className={`st-bell-item${item.read ? '' : ' is-unread'}`}
                    >
                      <button
                        type="button"
                        className="st-bell-item-btn"
                        onClick={() => handleSelectItem(item)}
                      >
                        <span
                          className={`st-notif-icon-circle is-${item.tone}`}
                          aria-hidden="true"
                        >
                          {item.icon}
                        </span>
                        <span className="st-bell-item-copy">
                          <span className="st-bell-item-top">
                            <strong>{item.title}</strong>
                            {!item.read && <span className="st-notif-new-pill">Baru</span>}
                          </span>
                          <span className="st-bell-item-msg">{item.message}</span>
                          <span className="st-bell-item-meta">
                            <span>{typeInfo.shortLabel}</span>
                            <span>·</span>
                            <span>{STATUS_META[item.toStatus].shortLabel}</span>
                            {item.needsAcknowledge && (
                              <>
                                <span>·</span>
                                <span>Perlu diketahui</span>
                              </>
                            )}
                            <span>·</span>
                            <time dateTime={item.createdAt}>
                              {formatDateTimeId(item.createdAt)}
                            </time>
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="st-bell-footer">
            <button
              type="button"
              className="st-button st-button-secondary st-bell-footer-btn"
              onClick={onRefresh}
              disabled={loading}
            >
              {loading ? 'Memuat…' : 'Muat ulang'}
            </button>
            <button
              type="button"
              className="st-button st-bell-footer-btn"
              onClick={() => {
                setOpen(false)
                onOpenCenter()
              }}
            >
              Lihat tabel notifikasi
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
