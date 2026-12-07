import { Icon } from './Icons';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: ReadonlyArray<{ keys: string; description: string }> = [
  { keys: 'Ctrl/Cmd + K', description: 'Open global Search overlay' },
  { keys: '/', description: 'Focus Search from anywhere' },
  { keys: 'Ctrl/Cmd + Shift + S  or  N', description: 'Open Quick Save modal' },
  { keys: 'Ctrl/Cmd + V (on Home)', description: 'Paste clipboard link or text directly to Save' },
  { keys: 'Arrow Up / Arrow Down', description: 'Move between items in All Saved and Search' },
  { keys: '?', description: 'Show or hide this keyboard shortcuts sheet' },
  { keys: 'Esc', description: 'Close active overlay, modal, or detail sheet' }
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="overlay-backdrop overlay-backdrop--sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="page-header" style={{ marginBottom: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '18px' }}>Keyboard Shortcuts</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close shortcuts"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="form-stack" style={{ gap: '10px' }}>
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                paddingBottom: '8px',
                borderBottom: '1px solid var(--border)'
              }}
            >
              <span style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
                {s.description}
              </span>
              <span className="kbd">{s.keys}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
