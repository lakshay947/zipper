import { navigateTo } from '../app/router';
import { Icon } from '../components/Icons';

export function PrivacyPage() {
  return (
    <section aria-labelledby="privacy-heading">
      <header className="page-header">
        <div>
          <button
            type="button"
            className="btn"
            style={{ marginBottom: '10px', minHeight: '36px' }}
            onClick={() => {
              navigateTo({ name: 'settings' });
            }}
          >
            <span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}>
              <Icon name="chevron" size={16} />
            </span>
            <span>Back to Settings</span>
          </button>
          <h1 id="privacy-heading" className="page-title">
            Privacy Notice
          </h1>
          <p className="page-subtitle">Plain-language summary of how ZIPPER handles your data</p>
        </div>
      </header>

      <div className="surface-card form-stack">
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '16px' }}>Local-first storage</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Your saved links, nicknames, notes, tags, collections, and shared files are stored
            locally on your device inside IndexedDB. ZIPPER works completely offline without an
            account.
          </p>
        </div>

        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '16px' }}>Link preview metadata</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            When you are online and save an HTTP/HTTPS URL, ZIPPER sends that URL to its own{' '}
            <code>/api/metadata</code> endpoint so the server can read public page titles,
            descriptions, oEmbed details, and thumbnail links without exposing your browser directly
            or blocking saving. Instagram and Facebook links are never scraped behind logins.
          </p>
        </div>

        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '16px' }}>Zero tracking or ads</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            ZIPPER contains no third-party analytics SDKs, advertising beacons, or tracking cookies.
            When stripping tracking parameters is enabled, ZIPPER removes parameters such as{' '}
            <code>utm_*</code>, <code>fbclid</code>, <code>igshid</code>, and <code>si</code> when
            matching duplicates.
          </p>
        </div>

        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '16px' }}>Your backups</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            You can export your full library at any time as ZIPPER JSON, CSV, or Netscape Bookmarks
            HTML from Settings.
          </p>
        </div>
      </div>
    </section>
  );
}
