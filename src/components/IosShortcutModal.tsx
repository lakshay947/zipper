import { buildAppleShortcutDeepLinkTemplate } from '../lib/shortcuts';
import { Icon } from './Icons';

interface IosShortcutModalProps {
  open: boolean;
  onClose: () => void;
  onCopied: (msg: string) => void;
}

export function IosShortcutModal({ open, onClose, onCopied }: IosShortcutModalProps) {
  if (!open) return null;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://zipper.app';
  const recipeUrl = buildAppleShortcutDeepLinkTemplate(origin);

  return (
    <div
      className="overlay-backdrop overlay-backdrop--sheet"
      role="dialog"
      aria-modal="true"
      aria-label="iOS Apple Shortcut Setup"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="page-header" style={{ marginBottom: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '18px' }}>iOS Apple Shortcut Recipe</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close iOS Shortcut guide"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="banner" style={{ marginBottom: '12px' }} role="note">
          <span>
            <strong>Important:</strong> This is an Apple Shortcut deep link, not a native iOS Share
            Extension. iOS Safari does not allow PWAs to register in the system Share Sheet.
          </span>
        </div>

        <ol style={{ margin: '0 0 14px', paddingLeft: '20px', fontSize: '14px', lineHeight: 1.6 }}>
          <li>Open the Apple Shortcuts app on iPhone or iPad and tap <strong>+</strong>.</li>
          <li>Name the Shortcut <strong>Save to ZIPPER</strong> and enable <strong>Show in Share Sheet</strong> (types: URLs, Safari web pages, Text).</li>
          <li>Add the <strong>URL</strong> action and set it to open:</li>
        </ol>

        <div
          className="surface-card"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            wordBreak: 'break-all',
            background: 'var(--bg)',
            marginBottom: '12px'
          }}
        >
          {recipeUrl}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const clip = navigator.clipboard as Clipboard | undefined;
              if (clip) {
                void clip.writeText(recipeUrl).then(() => {
                  onCopied('Copied Apple Shortcut URL recipe.');
                });
              }
            }}
          >
            <Icon name="copy" size={16} />
            <span>Copy URL Template</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
