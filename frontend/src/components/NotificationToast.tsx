import { STATUS_META } from '../utils/loanApproval'
import { getNotificationTypeMeta, type NotificationItem } from '../utils/notifications'

export default function NotificationToast({
  toasts,
  onDismiss,
  onOpenCenter,
}: {
  toasts: NotificationItem[]
  onDismiss: (id: string) => void
  onOpenCenter: () => void
}) {
  if (toasts.length === 0) return null

  return (
    <div
      className="st-toast-stack"
      role="status"
      aria-live="polite"
      aria-atomic="false"
      aria-label="Pemberitahuan perubahan status"
    >
      {toasts.map((toast) => {
        const typeInfo = getNotificationTypeMeta(toast.type)
        const toMeta = STATUS_META[toast.toStatus]
        return (
          <article key={toast.id} className={`st-toast-card is-${toast.tone}`}>
            <span className={`st-notif-icon-circle is-${toast.tone}`} aria-hidden="true">
              {toast.icon}
            </span>
            <div className="st-toast-body">
              <div className="st-toast-meta">
                <span className="st-toast-trigger">{typeInfo.label}</span>
                <span className={`st-loan-badge is-${toMeta.tone}`}>
                  <span aria-hidden="true">{toMeta.icon}</span>
                  <span>{toMeta.shortLabel}</span>
                </span>
              </div>
              <strong className="st-toast-title">{toast.title}</strong>
              <p className="st-toast-msg">{toast.message}</p>
              <button
                type="button"
                className="st-link-button st-toast-link"
                onClick={() => {
                  onDismiss(toast.id)
                  onOpenCenter()
                }}
              >
                Lihat tabel notifikasi →
              </button>
            </div>
            <button
              type="button"
              className="st-toast-close"
              aria-label="Tutup pemberitahuan"
              onClick={() => onDismiss(toast.id)}
            >
              ×
            </button>
          </article>
        )
      })}
    </div>
  )
}
