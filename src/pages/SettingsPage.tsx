import { Suspense, lazy, useEffect, useState } from 'react';
import { navigateTo } from '../app/router';
import type { ThemePreference } from '../app/theme';
import { BRAND } from '../config/brand';
import { ENV } from '../config/env';
import { db } from '../db/database';
import { updateSettings } from '../db/repository';
import type { AppSettings, Collection, SavedItem } from '../db/schema';
import { formatBytes } from '../lib/files';
import {
  buildDesktopBookmarklet,
  isIosSafariBrowser
} from '../lib/shortcuts';
import {
  commitImport,
  exportAsCsv,
  exportAsJson,
  exportAsNetscapeHtml,
  previewImport,
  type ImportPreview
} from '../lib/transfer';
import { Icon } from '../components/Icons';
import { Watermark } from '../components/Watermark';

const CloudSyncSection =
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
    ? lazy(() =>
        import('../components/CloudSyncSection').then((m) => ({
          default: m.CloudSyncSection
        }))
      )
    : null;

const AppLockSettings = lazy(() =>
  import('../components/AppLockSettings').then((m) => ({
    default: m.AppLockSettings
  }))
);

interface SettingsPageProps {
  themePref: ThemePreference;
  settings: AppSettings;
  allItems: SavedItem[];
  collections: Collection[];
  onChangeTheme: (pref: ThemePreference) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onOpenShortcuts: () => void;
  onOpenIosShortcut: () => void;
}

function downloadFile(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function SettingsPage({
  themePref,
  settings,
  allItems,
  collections,
  onChangeTheme,
  onRefresh,
  onNotify,
  onOpenShortcuts,
  onOpenIosShortcut
}: SettingsPageProps) {
  const [storageInfo, setStorageInfo] = useState<{
    usage: number;
    quota: number;
    persisted: boolean;
  } | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [dupPolicy, setDupPolicy] = useState<'skip' | 'update' | 'keep-both'>('skip');
  const [selfTestResults, setSelfTestResults] = useState<string[] | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://zipper.app';
  const bookmarklet = buildDesktopBookmarklet(origin);
  const showIosWarning = isIosSafariBrowser();

  useEffect(() => {
    const storageApi = navigator.storage as StorageManager | undefined;
    if (!storageApi) return;
    void (async () => {
      try {
        const est =
          typeof storageApi.estimate === 'function' ? await storageApi.estimate() : {};
        const persisted =
          typeof storageApi.persisted === 'function' ? await storageApi.persisted() : false;
        setStorageInfo({
          usage: est.usage ?? 0,
          quota: est.quota ?? 0,
          persisted
        });
      } catch {
        // Ignore restricted storage estimate environments.
      }
    })();
  }, []);

  const updateSetting = async (patch: Partial<Omit<AppSettings, 'id'>>) => {
    await updateSettings(patch);
    await onRefresh();
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    try {
      const preview = await previewImport(text, file.name, db);
      setImportPreview(preview);
    } catch {
      onNotify('Unable to parse import file. Supported formats: ZIPPER JSON, CSV, Netscape HTML.');
    }
  };

  const runSelfTest = async () => {
    const results: string[] = [];
    try {
      const res = await fetch('/manifest.webmanifest');
      if (res.ok) {
        const manifest = (await res.json()) as {
          share_target?: { action?: string; method?: string };
        };
        if (
          manifest.share_target?.action === '/share-target' &&
          manifest.share_target.method === 'POST'
        ) {
          results.push('Manifest: OK (share_target POST /share-target declared)');
        } else {
          results.push('Manifest: WARNING (share_target missing or malformed)');
        }
      } else {
        results.push(`Manifest: FAILED (HTTP ${String(res.status)})`);
      }
    } catch {
      results.push('Manifest: FAILED (network error)');
    }

    const swApi = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    if (swApi) {
      const regs = await swApi.getRegistrations();
      if (regs.some((r) => Boolean(r.active))) {
        results.push('Service Worker: OK (active controller registered)');
      } else {
        results.push('Service Worker: INACTIVE (expected in dev mode; active in production build)');
      }
    } else {
      results.push('Service Worker: UNSUPPORTED in this browser');
    }

    try {
      const count = await db.items.count();
      results.push(`IndexedDB (${db.name}): OK (${String(count)} items stored)`);
    } catch {
      results.push('IndexedDB: FAILED');
    }

    setSelfTestResults(results);
  };

  return (
    <section aria-labelledby="settings-heading">
      <header className="page-header">
        <div>
          <h1 id="settings-heading" className="page-title">
            Settings
          </h1>
          <p className="page-subtitle">Appearance, saving workflow, data backup, and share setup</p>
        </div>
      </header>

      <div className="form-stack">
        {/* Appearance */}
        <div className="surface-card form-stack">
          <h2 style={{ margin: 0, fontSize: '16px' }}>Appearance</h2>

          <div className="toolbar-row" style={{ marginBottom: 0 }}>
            <div>
              <div style={{ fontWeight: 600 }}>Theme</div>
              <div className="item-submeta">Strictly Black (#000000) or White (#FFFFFF)</div>
            </div>
            <div className="segmented" role="group" aria-label="Theme selection">
              {(['system', 'black', 'white'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={themePref === mode}
                  onClick={() => {
                    onChangeTheme(mode);
                    void updateSetting({ theme: mode });
                  }}
                >
                  {mode.charAt(0).toUpperCase() + mode.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="toolbar-row" style={{ marginBottom: 0 }}>
            <div>
              <div style={{ fontWeight: 600 }}>Card Density</div>
              <div className="item-submeta">Compact hides descriptions on card grids</div>
            </div>
            <div className="segmented" role="group" aria-label="Card density">
              {(['comfortable', 'compact'] as const).map((density) => (
                <button
                  key={density}
                  type="button"
                  aria-pressed={settings.density === density}
                  onClick={() => {
                    void updateSetting({ density });
                  }}
                >
                  {density.charAt(0).toUpperCase() + density.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="toolbar-row" style={{ marginBottom: 0 }}>
            <div>
              <div style={{ fontWeight: 600 }}>Default Sort</div>
              <div className="item-submeta">Order used in All Saved and Platform pages</div>
            </div>
            <div className="segmented" role="group" aria-label="Default sort">
              {(['newest', 'oldest'] as const).map((sort) => (
                <button
                  key={sort}
                  type="button"
                  aria-pressed={settings.defaultSort === sort}
                  onClick={() => {
                    void updateSetting({ defaultSort: sort });
                  }}
                >
                  {sort === 'newest' ? 'Newest' : 'Oldest'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Saving Behavior */}
        <div className="surface-card form-stack">
          <h2 style={{ margin: 0, fontSize: '16px' }}>Saving</h2>

          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <div>
              <div style={{ fontWeight: 600 }}>Quick Save mode</div>
              <div className="item-submeta">Share auto-saves immediately with an Undo toast</div>
            </div>
            <input
              id="setting-quick-save"
              name="quickSaveMode"
              type="checkbox"
              checked={settings.quickSaveMode}
              onChange={(e) => {
                void updateSetting({ quickSaveMode: e.target.checked });
              }}
            />
          </label>

          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <div>
              <div style={{ fontWeight: 600 }}>Strip tracking parameters</div>
              <div className="item-submeta">
                Remove utm_*, fbclid, igshid, si, and feature when detecting duplicates
              </div>
            </div>
            <input
              id="setting-strip-tracking"
              name="stripTrackingParams"
              type="checkbox"
              checked={settings.stripTrackingParams}
              onChange={(e) => {
                void updateSetting({ stripTrackingParams: e.target.checked });
              }}
            />
          </label>

          <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <div>
              <div style={{ fontWeight: 600 }}>Auto-detect clipboard prompt</div>
              <div className="item-submeta">
                Offer one-tap clipboard URL save when focusing Home (requires permission)
              </div>
            </div>
            <input
              id="setting-clipboard-prompt"
              name="autoDetectClipboard"
              type="checkbox"
              checked={settings.autoDetectClipboard}
              onChange={(e) => {
                void updateSetting({ autoDetectClipboard: e.target.checked });
              }}
            />
          </label>

          <div className="field">
            <label className="field-label" htmlFor="default-col-select">
              Default Collection
            </label>
            <select
              id="default-col-select"
              className="select"
              value={settings.defaultCollectionId ?? ''}
              onChange={(e) => {
                void updateSetting({ defaultCollectionId: e.target.value || null });
              }}
            >
              <option value="">None</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Data Export / Import / Storage */}
        <div className="surface-card form-stack">
          <h2 style={{ margin: 0, fontSize: '16px' }}>Data & Storage</h2>

          {storageInfo && (
            <div className="banner" style={{ marginBottom: 0 }}>
              <span>
                Storage used: <strong>{formatBytes(storageInfo.usage)}</strong>
                {storageInfo.quota > 0 ? ` of ${formatBytes(storageInfo.quota)}` : ''} · Persistent:{' '}
                <strong>{storageInfo.persisted ? 'Yes' : 'No'}</strong>
              </span>
              {!storageInfo.persisted && (
                <button
                  type="button"
                  className="btn"
                  style={{ minHeight: '36px' }}
                  onClick={() => {
                    const storageApi = navigator.storage as StorageManager | undefined;
                    if (storageApi && typeof storageApi.persist === 'function') {
                      void storageApi.persist().then((granted) => {
                        setStorageInfo((prev) =>
                          prev ? { ...prev, persisted: granted } : prev
                        );
                        onNotify(
                          granted
                            ? 'Persistent storage granted.'
                            : 'Browser declined persistent storage.'
                        );
                      });
                    }
                  }}
                >
                  Request Persistence
                </button>
              )}
            </div>
          )}

          {showIosWarning && (
            <div className="banner" style={{ marginBottom: 0 }} role="note">
              <span>
                iOS Safari may evict website storage after 7 days without use unless you add ZIPPER
                to your Home Screen (Share button → Add to Home Screen).
              </span>
            </div>
          )}

          <div>
            <div className="field-label" style={{ marginBottom: '8px' }}>
              Export Library
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  downloadFile(
                    exportAsJson(allItems, collections),
                    `zipper-backup-${new Date().toISOString().slice(0, 10)}.json`,
                    'application/json'
                  );
                }}
              >
                Export JSON Backup
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  downloadFile(
                    exportAsCsv(allItems),
                    `zipper-export-${new Date().toISOString().slice(0, 10)}.csv`,
                    'text/csv'
                  );
                }}
              >
                Export CSV
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  downloadFile(
                    exportAsNetscapeHtml(allItems, collections),
                    `zipper-bookmarks-${new Date().toISOString().slice(0, 10)}.html`,
                    'text/html'
                  );
                }}
              >
                Export Bookmarks HTML
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void caches.delete('zipper-thumbnails-v1').then(() => {
                    onNotify('Cleared cached thumbnails.');
                  });
                }}
              >
                Clear Thumbnail Cache
              </button>
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="import-file-input">
              Import (ZIPPER JSON, CSV, or Browser Bookmarks HTML)
            </label>
            <input
              id="import-file-input"
              type="file"
              accept=".json,.csv,.html,.htm,application/json,text/csv,text/html"
              onChange={(e) => {
                void handleImportFile(e.target.files?.[0]);
              }}
            />
          </div>

          {importPreview && (
            <div className="surface-card" style={{ background: 'var(--bg)' }}>
              <div style={{ fontWeight: 600, marginBottom: '6px' }}>Import Preview</div>
              <div className="item-submeta" style={{ marginBottom: '10px' }}>
                Valid items: {importPreview.entries.length} · Duplicates detected:{' '}
                {importPreview.duplicateIndexes.length} · Rejected invalid URLs:{' '}
                {importPreview.invalidCount}
              </div>

              <div className="field" style={{ marginBottom: '10px' }}>
                <label className="field-label" htmlFor="dup-policy-select">
                  Duplicate Handling
                </label>
                <select
                  id="dup-policy-select"
                  className="select"
                  value={dupPolicy}
                  onChange={(e) => {
                    setDupPolicy(e.target.value as 'skip' | 'update' | 'keep-both');
                  }}
                >
                  <option value="skip">Skip duplicates</option>
                  <option value="update">Update notes & tags on existing items</option>
                  <option value="keep-both">Import anyway</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setImportPreview(null);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => {
                    void commitImport(importPreview, dupPolicy, db).then((summary) => {
                      setImportPreview(null);
                      void onRefresh();
                      onNotify(
                        `Imported ${String(summary.created)} new, updated ${String(summary.updated)}, skipped ${String(summary.skipped)}.`
                      );
                    });
                  }}
                >
                  Commit Import
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Share Setup & Self-Test */}
        <div className="surface-card form-stack">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: '16px' }}>Share Setup</h2>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void runSelfTest();
              }}
            >
              <Icon name="check" size={16} />
              <span>Run Share Self-Test</span>
            </button>
          </div>

          {selfTestResults && (
            <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
              {selfTestResults.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}

          <div>
            <strong>Android (Chrome / Samsung Internet):</strong> Install ZIPPER via browser menu
            (&ldquo;Install app&rdquo;) over HTTPS so ZIPPER appears in Android&apos;s Share menu.
          </div>

          <div>
            <strong>iPhone &amp; iPad (Apple Shortcut — not a native Share Extension):</strong> iOS
            PWAs cannot register as native Share Sheet receivers.{' '}
            <button
              type="button"
              className="btn"
              style={{ minHeight: '36px', marginLeft: '6px' }}
              onClick={onOpenIosShortcut}
            >
              Open iOS Shortcut Recipe
            </button>
          </div>

          <div>
            <strong>Keyboard Shortcuts:</strong> Press <span className="kbd">?</span> anywhere on
            desktop or{' '}
            <button
              type="button"
              className="btn"
              style={{ minHeight: '36px', marginLeft: '6px' }}
              onClick={onOpenShortcuts}
            >
              View Shortcuts
            </button>
          </div>

          <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Future native integrations: browser extension (context menu + popup opening{' '}
            <code>/save?url=</code>) and iOS Capacitor/Swift Share Extension writing to App Group
            storage are documented in README.
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div>
              <strong>Desktop Bookmarklet:</strong> Create a browser bookmark and set its URL to the
              copied bookmarklet code:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
              <code
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '12px',
                  padding: '6px 10px',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {bookmarklet}
              </code>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const clip = navigator.clipboard as Clipboard | undefined;
                  if (clip) {
                    void clip.writeText(bookmarklet).then(() => {
                      onNotify('Bookmarklet code copied.');
                    });
                  }
                }}
              >
                Copy Bookmarklet
              </button>
            </div>
          </div>
        </div>

        {ENV.extraPlatformsFlag && (
          <div className="surface-card form-stack">
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
              <div>
                <div style={{ fontWeight: 600 }}>Extra Platform Detection</div>
                <div className="item-submeta">
                  Tag TikTok, Threads, Telegram, Spotify, GitHub, Medium, Substack, and Google Maps
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.enableExtraPlatforms}
                onChange={(e) => {
                  void updateSetting({ enableExtraPlatforms: e.target.checked });
                }}
              />
            </label>
          </div>
        )}

        {/* Optional Cloud Sync (0 bytes when unconfigured) */}
        {CloudSyncSection && (
          <Suspense fallback={null}>
            <CloudSyncSection onSynced={onRefresh} onNotify={onNotify} />
          </Suspense>
        )}

        {/* Optional Local App Lock */}
        <Suspense fallback={null}>
          <AppLockSettings onNotify={onNotify} />
        </Suspense>

        {/* Privacy */}
        <div className="surface-card form-stack">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <h2 style={{ margin: 0, fontSize: '16px' }}>Privacy</h2>
            <button
              type="button"
              className="btn"
              onClick={() => {
                navigateTo({ name: 'privacy' });
              }}
            >
              Read Privacy Notice
            </button>
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>
            ZIPPER includes zero ads, trackers, or third-party analytics scripts. When you save a
            link online, only that URL is sent to ZIPPER&apos;s <code>/api/metadata</code> endpoint
            to fetch its title and preview image.
          </p>
        </div>

        {/* About */}
        <div className="surface-card">
          <h2 style={{ margin: '0 0 8px', fontSize: '16px' }}>About {BRAND.name}</h2>
          <p style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--text-muted)' }}>
            Version {BRAND.version} — Offline-first personal digital library.
          </p>
          <Watermark />
        </div>
      </div>
    </section>
  );
}
