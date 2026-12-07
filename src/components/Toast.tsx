import { Icon } from './Icons';

export interface ToastMessage {
  id: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className="toast">
          <span>{toast.text}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                className="btn"
                style={{ minHeight: '36px', padding: '0 12px' }}
                onClick={() => {
                  toast.onAction?.();
                  onDismiss(toast.id);
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              style={{ minWidth: '36px', minHeight: '36px' }}
              aria-label="Dismiss notification"
              onClick={() => {
                onDismiss(toast.id);
              }}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
