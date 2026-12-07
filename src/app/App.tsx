import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { BRAND } from '../config/brand';
import { db } from '../db/database';
import {
  bulkUpdateItems,
  deleteItemPermanently,
  deletePendingShare,
  emptyTrashPermanently,
  generateUuid,
  getSettings,
  listAllItemsByState,
  listCollections,
  listPendingShares,
  purgeExpiredTrash,
  setLibraryChangeListener,
  updateSavedItem,
  updateSettings
} from '../db/repository';
import type { AppSettings, Collection, PendingShare, SavedItem, SharedFileRef } from '../db/schema';
import { validateSharedFiles } from '../lib/files';
import { isIosSafariBrowser } from '../lib/shortcuts';
import { readClipboardTextOnGesture, readClipboardUrlIfGranted } from '../services/clipboard';
import { enrichItemMetadata, processPendingMetadataQueue } from '../services/metadataClient';
import { ErrorBoundary } from './ErrorBoundary';
import { navigateTo, parseRoute } from './router';
import type { Route } from './router';
import { initPwaRuntime } from './swRegister';
import type { BeforeInstallPromptEvent } from './swRegister';
import { applyTheme, getThemePreference } from './theme';
import type { ThemePreference } from './theme';
import { Icon } from '../components/Icons';
import { MobileNav } from '../components/MobileNav';
import { Sidebar } from '../components/Sidebar';
import {
  OnboardingModal,
  SplashScreen,
  shouldShowOnboarding
} from '../components/SplashAndOnboarding';
import { ToastStack } from '../components/Toast';
import type { ToastMessage } from '../components/Toast';
import { Watermark } from '../components/Watermark';

const HomePage = lazy(() =>
  import('../pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const SavePage = lazy(() =>
  import('../pages/SavePage').then((m) => ({ default: m.SavePage }))
);
const AllSavedPage = lazy(() =>
  import('../pages/AllSavedPage').then((m) => ({ default: m.AllSavedPage }))
);
const PlatformPage = lazy(() =>
  import('../pages/PlatformPage').then((m) => ({ default: m.PlatformPage }))
);
const CollectionsPage = lazy(() =>
  import('../pages/CollectionsPage').then((m) => ({ default: m.CollectionsPage }))
);
const StatusListPage = lazy(() =>
  import('../pages/StatusListPage').then((m) => ({ default: m.StatusListPage }))
);
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const PrivacyPage = lazy(() =>
  import('../pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage }))
);
const SaveFlowLazy = lazy(() =>
  import('../components/SaveFlow').then((m) => ({ default: m.SaveFlow }))
);
const ItemDetailSheet = lazy(() =>
  import('../components/ItemDetailSheet').then((m) => ({ default: m.ItemDetailSheet }))
);
const SearchOverlay = lazy(() =>
  import('../components/SearchOverlay').then((m) => ({ default: m.SearchOverlay }))
);
const ShortcutsModal = lazy(() =>
  import('../components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal }))
);
const IosShortcutModal = lazy(() =>
  import('../components/IosShortcutModal').then((m) => ({ default: m.IosShortcutModal }))
);
const AppLockGate = lazy(() =>
  import('../components/AppLockGate').then((m) => ({ default: m.AppLockGate }))
);

function hasActiveAppLock(): boolean {
  try {
    return Boolean(localStorage.getItem('zipper-applock'));
  } catch {
    return false;
  }
}

interface LibrarySnapshot {
  activeItems: SavedItem[];
  archivedItems: SavedItem[];
  trashedItems: SavedItem[];
  savedThisWeek: number;
  collections: Collection[];
  pendingInbox: PendingShare[];
  settings: AppSettings;
}

interface QuickSaveSeed {
  url?: string;
  text?: string;
  files?: SharedFileRef[];
  errors?: string[];
}

export function App() {
  const [route, setRoute] = useState<Route>(() =>
    parseRoute(window.location.pathname, window.location.search)
  );
  const [collapsed, setCollapsed] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [locked, setLocked] = useState<boolean>(() => hasActiveAppLock());
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>(() => getThemePreference());
  const [quickSaveOpen, setQuickSaveOpen] = useState(false);
  const [quickSaveSeed, setQuickSaveSeed] = useState<QuickSaveSeed>({});
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [iosShortcutOpen, setIosShortcutOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<SavedItem | null>(null);
  const [draggingOver, setDraggingOver] = useState(false);
  const [clipboardOfferUrl, setClipboardOfferUrl] = useState<string | null>(null);
  const [dismissedClipboardUrl, setDismissedClipboardUrl] = useState<string | null>(null);
  const [iosBannerDismissed, setIosBannerDismissed] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const dragDepthRef = useRef(0);
  const [snapshot, setSnapshot] = useState<LibrarySnapshot>({
    activeItems: [],
    archivedItems: [],
    trashedItems: [],
    savedThisWeek: 0,
    collections: [],
    pendingInbox: [],
    settings: {
      id: 'user',
      theme: 'system',
      density: 'comfortable',
      defaultSort: 'newest',
      quickSaveMode: false,
      defaultCollectionId: null,
      autoDetectClipboard: false,
      stripTrackingParams: true,
      enableExtraPlatforms: false,
      analyticsOptIn: false,
      recentSearches: []
    }
  });

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${String(Date.now())}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const fetchSnapshot = useCallback(async (): Promise<LibrarySnapshot> => {
    await purgeExpiredTrash();
    const [byState, cols, pending, loadedSettings] = await Promise.all([
      listAllItemsByState(),
      listCollections(),
      listPendingShares(),
      getSettings()
    ]);

    const activeSorted = [...byState.active].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    const weekCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const savedThisWeek = activeSorted.filter((i) => i.savedAt >= weekCutoff).length;

    return {
      activeItems: activeSorted,
      archivedItems: [...byState.archived].sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
      trashedItems: [...byState.trashed].sort((a, b) =>
        (b.deletedAt ?? b.updatedAt).localeCompare(a.deletedAt ?? a.updatedAt)
      ),
      savedThisWeek,
      collections: cols,
      pendingInbox: pending,
      settings: loadedSettings
    };
  }, []);

  const refreshLibrary = useCallback(async () => {
    const snap = await fetchSnapshot();
    setSnapshot(snap);
  }, [fetchSnapshot]);

  const openQuickSave = useCallback((seed: QuickSaveSeed = {}) => {
    setQuickSaveSeed(seed);
    setQuickSaveOpen(true);
  }, []);

  useEffect(() => {
    applyTheme(themePref);
  }, [themePref]);

  useEffect(() => {
    let active = true;
    void fetchSnapshot().then((snap) => {
      if (active) setSnapshot(snap);
    });
    return () => {
      active = false;
    };
  }, [fetchSnapshot, route]);

  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        openQuickSave();
        return;
      }
      if (!inInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '/') {
          e.preventDefault();
          setSearchOpen(true);
          return;
        }
        if (e.key.toLowerCase() === 'n') {
          e.preventDefault();
          openQuickSave();
          return;
        }
        if (e.key === '?') {
          e.preventDefault();
          setShortcutsOpen((prev) => !prev);
          return;
        }
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setQuickSaveOpen(false);
        setShortcutsOpen(false);
        setIosShortcutOpen(false);
        setDetailItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openQuickSave]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (route.name !== 'home' || quickSaveOpen || searchOpen || detailItem) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const txt = e.clipboardData?.getData('text/plain').trim() ?? '';
      if (txt) {
        e.preventDefault();
        openQuickSave({ text: txt });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('paste', onPaste);
    };
  }, [detailItem, openQuickSave, quickSaveOpen, route.name, searchOpen]);

  useEffect(() => {
    const cleanup = initPwaRuntime({
      onUpdateAvailable: (applyUpdate) => {
        pushToast({
          text: 'An app update is ready.',
          actionLabel: 'Reload',
          onAction: applyUpdate
        });
      },
      onPendingShareReceived: (pendingId) => {
        void refreshLibrary();
        navigateTo({ name: 'save', pendingId });
      },
      onInstallPromptReady: (evt) => {
        setInstallPrompt(evt);
      }
    });

    const checkClipboardOnFocus = () => {
      if (!snapshot.settings.autoDetectClipboard) return;
      void readClipboardUrlIfGranted().then((url) => {
        if (url && url !== dismissedClipboardUrl) {
          setClipboardOfferUrl(url);
        }
      });
    };

    const onFocus = () => {
      void refreshLibrary();
      checkClipboardOnFocus();
      void processPendingMetadataQueue(() => {
        void refreshLibrary();
      });
    };
    const onOnline = () => {
      void processPendingMetadataQueue(() => {
        void refreshLibrary();
      });
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);

    let syncChannel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      syncChannel = new BroadcastChannel('zipper-sync');
      syncChannel.addEventListener('message', onOnline);
    }

    void processPendingMetadataQueue(() => {
      void refreshLibrary();
    });

    return () => {
      cleanup();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      if (syncChannel) {
        syncChannel.removeEventListener('message', onOnline);
        syncChannel.close();
      }
    };
  }, [
    dismissedClipboardUrl,
    pushToast,
    refreshLibrary,
    snapshot.settings.autoDetectClipboard
  ]);

  useEffect(() => {
    if (!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)) {
      return;
    }
    let cancelled = false;
    const runSyncPull = (minIntervalMs = 0) => {
      void import('../services/syncClient')
        .then((m) =>
          m.syncIfAuthenticated({
            minIntervalMs,
            onPulled: refreshLibrary
          })
        )
        .catch(() => {});
    };

    runSyncPull(0);
    setLibraryChangeListener((evt) => {
      if (cancelled) return;
      void import('../services/syncClient')
        .then((m) => {
          m.scheduleAutoSync({
            deletedBlobIds: evt?.deletedBlobIds,
            onPulled: refreshLibrary
          });
        })
        .catch(() => {});
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runSyncPull(15_000);
      }
    };
    const onFocusSync = () => {
      runSyncPull(15_000);
    };
    const onOnlineSync = () => {
      runSyncPull(0);
    };

    window.addEventListener('focus', onFocusSync);
    window.addEventListener('online', onOnlineSync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      setLibraryChangeListener(null);
      window.removeEventListener('focus', onFocusSync);
      window.removeEventListener('online', onOnlineSync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshLibrary]);

  const handleSplashDone = useCallback(() => {
    setShowSplash(false);
    if (shouldShowOnboarding()) {
      setShowOnboarding(true);
    }
  }, []);

  const handlePasteLink = useCallback(async () => {
    const text = await readClipboardTextOnGesture();
    if (text) {
      openQuickSave({ text });
      return;
    }
    openQuickSave({});
    pushToast({ text: 'Paste your link or text into Quick Save.' });
  }, [openQuickSave, pushToast]);

  const handleDropData = useCallback(
    async (dataTransfer: DataTransfer) => {
      const files = Array.from(dataTransfer.files);
      const uriList = dataTransfer.getData('text/uri-list').trim();
      const plainText = dataTransfer.getData('text/plain').trim();

      const fileRefs: SharedFileRef[] = [];
      let errors: string[] = [];

      if (files.length > 0) {
        const validation = validateSharedFiles(files);
        errors = validation.errors;
        const now = new Date().toISOString();
        for (const entry of validation.valid) {
          const blobId = generateUuid();
          await db.fileBlobs.put({
            id: blobId,
            blob: entry.file,
            name: entry.name,
            mimeType: entry.mimeType,
            size: entry.size,
            createdAt: now
          });
          fileRefs.push({
            blobId,
            name: entry.name,
            mimeType: entry.mimeType,
            size: entry.size
          });
        }
      }

      const textSeed = uriList || plainText;
      if (fileRefs.length > 0 || errors.length > 0 || textSeed) {
        openQuickSave({
          url: uriList || undefined,
          text: !uriList ? plainText || undefined : undefined,
          files: fileRefs,
          errors
        });
      }
    },
    [openQuickSave]
  );

  const handleItemsSaved = useCallback(
    (savedItems: SavedItem[], options: { quickSaved: boolean }) => {
      setQuickSaveOpen(false);
      setQuickSaveSeed({});
      void refreshLibrary();

      for (const item of savedItems) {
        if (item.url && item.metadataStatus === 'pending') {
          void enrichItemMetadata(item, {
            onUpdated: () => {
              void refreshLibrary();
            }
          });
        }
      }

      const first = savedItems[0];
      const label =
        savedItems.length > 1
          ? `Saved ${String(savedItems.length)} items`
          : `Saved "${first?.nickname || first?.title || 'item'}"`;

      pushToast({
        text: options.quickSaved ? `Quick Saved: ${label}` : label,
        actionLabel: 'Undo',
        onAction: () => {
          void (async () => {
            for (const item of savedItems) {
              await deleteItemPermanently(item.id, db);
            }
            await refreshLibrary();
          })();
        }
      });

      if (route.name === 'save') {
        navigateTo({ name: 'home' }, true);
      }
    },
    [pushToast, refreshLibrary, route.name]
  );

  const handleCopyLink = useCallback(
    (it: SavedItem) => {
      const clip = navigator.clipboard as Clipboard | undefined;
      if (it.url && clip) {
        void clip.writeText(it.url).then(() => {
          pushToast({ text: 'Link copied to clipboard.' });
        });
      }
    },
    [pushToast]
  );

  const handleShareItem = useCallback(
    (it: SavedItem) => {
      const clip = navigator.clipboard as Clipboard | undefined;
      if (typeof navigator.share === 'function' && it.url) {
        void navigator.share({ title: it.nickname || it.title, url: it.url }).catch(() => {});
      } else if (it.url && clip) {
        void clip.writeText(it.url).then(() => {
          pushToast({ text: 'Link copied to clipboard.' });
        });
      }
    },
    [pushToast]
  );

  const handleSoftDelete = useCallback(
    async (it: SavedItem) => {
      await updateSavedItem(it.id, { deletedAt: new Date().toISOString() });
      await refreshLibrary();
      pushToast({
        text: `Moved "${it.nickname || it.title}" to Recently Deleted`,
        actionLabel: 'Undo',
        onAction: () => {
          void updateSavedItem(it.id, { deletedAt: null }).then(() => refreshLibrary());
        }
      });
    },
    [pushToast, refreshLibrary]
  );

  const handleUpdateNickname = useCallback(
    async (id: string, nickname: string) => {
      await updateSavedItem(id, { nickname });
      await refreshLibrary();
    },
    [refreshLibrary]
  );

  const handleToggleFavourite = useCallback(
    async (it: SavedItem) => {
      await updateSavedItem(it.id, { isFavourite: !it.isFavourite });
      await refreshLibrary();
    },
    [refreshLibrary]
  );

  const handleToggleArchive = useCallback(
    async (it: SavedItem) => {
      const next = !it.isArchived;
      await updateSavedItem(it.id, { isArchived: next });
      await refreshLibrary();
      pushToast({
        text: next ? 'Archived item' : 'Restored from Archive',
        actionLabel: 'Undo',
        onAction: () => {
          void updateSavedItem(it.id, { isArchived: !next }).then(() => refreshLibrary());
        }
      });
    },
    [pushToast, refreshLibrary]
  );

  const handleRefreshMetadata = useCallback(
    async (it: SavedItem) => {
      await enrichItemMetadata(it, {
        forceRefresh: true,
        onUpdated: () => {
          void refreshLibrary();
        }
      });
    },
    [refreshLibrary]
  );

  const handleBulkUpdate = useCallback(
    async (ids: string[], patch: Partial<SavedItem>) => {
      await bulkUpdateItems(ids, patch);
      await refreshLibrary();
      pushToast({ text: `Updated ${String(ids.length)} item(s).` });
    },
    [pushToast, refreshLibrary]
  );

  const renderPage = () => {
    const compactCards = snapshot.settings.density === 'compact';

    if (route.name === 'save') {
      return (
        <Suspense fallback={<div className="surface-card">Loading save view...</div>}>
          <SavePage
            pendingId={route.pendingId}
            shareError={route.shareError}
            url={route.url}
            title={route.title}
            text={route.text}
            onSaved={handleItemsSaved}
          />
        </Suspense>
      );
    }

    if (route.name === 'all') {
      return (
        <Suspense fallback={<div className="surface-card">Loading timeline...</div>}>
          <AllSavedPage
            items={snapshot.activeItems}
            collections={snapshot.collections}
            defaultSort={snapshot.settings.defaultSort}
            onOpenDetail={setDetailItem}
            onBulkUpdate={handleBulkUpdate}
            onDelete={handleSoftDelete}
            onToggleFavourite={handleToggleFavourite}
            onOpenSave={() => {
              openQuickSave();
            }}
          />
        </Suspense>
      );
    }

    if (route.name === 'platform') {
      return (
        <Suspense fallback={<div className="surface-card">Loading platform...</div>}>
          <PlatformPage
            platform={route.platform}
            items={snapshot.activeItems}
            collections={snapshot.collections}
            defaultSort={snapshot.settings.defaultSort}
            onOpenDetail={setDetailItem}
            onUpdateNickname={handleUpdateNickname}
            onToggleFavourite={handleToggleFavourite}
            onToggleArchive={handleToggleArchive}
            onRefreshMetadata={handleRefreshMetadata}
            onDelete={handleSoftDelete}
            onBulkUpdate={handleBulkUpdate}
            onCopyLink={handleCopyLink}
            onShare={handleShareItem}
            onOpenSave={() => {
              openQuickSave();
            }}
          />
        </Suspense>
      );
    }

    if (route.name === 'collections') {
      return (
        <Suspense fallback={<div className="surface-card">Loading collections...</div>}>
          <CollectionsPage
            collectionId={route.collectionId}
            items={snapshot.activeItems}
            collections={snapshot.collections}
            onRefresh={refreshLibrary}
            onOpenDetail={setDetailItem}
            onUpdateNickname={handleUpdateNickname}
            onToggleFavourite={handleToggleFavourite}
            onToggleArchive={handleToggleArchive}
            onRefreshMetadata={handleRefreshMetadata}
            onDeleteItem={handleSoftDelete}
            onBulkUpdate={handleBulkUpdate}
            onCopyLink={handleCopyLink}
            onShare={handleShareItem}
          />
        </Suspense>
      );
    }

    if (route.name === 'favourites' || route.name === 'archive' || route.name === 'trash') {
      const listItems =
        route.name === 'favourites'
          ? snapshot.activeItems.filter((i) => i.isFavourite)
          : route.name === 'archive'
            ? snapshot.archivedItems
            : snapshot.trashedItems;
      return (
        <Suspense fallback={<div className="surface-card">Loading list...</div>}>
          <StatusListPage
            mode={route.name}
            items={listItems}
            collections={snapshot.collections}
            onOpenDetail={setDetailItem}
            onUpdateNickname={handleUpdateNickname}
            onToggleFavourite={handleToggleFavourite}
            onToggleArchive={handleToggleArchive}
            onRefreshMetadata={handleRefreshMetadata}
            onSoftDelete={handleSoftDelete}
            onRestore={async (it) => {
              await updateSavedItem(it.id, { deletedAt: null, isArchived: false });
              await refreshLibrary();
              pushToast({ text: `Restored "${it.nickname || it.title}"` });
            }}
            onDeleteForever={async (it) => {
              await deleteItemPermanently(it.id);
              await refreshLibrary();
              pushToast({ text: 'Deleted permanently.' });
            }}
            onEmptyTrash={async () => {
              await emptyTrashPermanently();
              await refreshLibrary();
              pushToast({ text: 'Emptied Recently Deleted.' });
            }}
            onBulkUpdate={handleBulkUpdate}
            onCopyLink={handleCopyLink}
            onShare={handleShareItem}
          />
        </Suspense>
      );
    }

    if (route.name === 'settings') {
      return (
        <Suspense fallback={<div className="surface-card">Loading settings...</div>}>
          <SettingsPage
            themePref={themePref}
            settings={snapshot.settings}
            allItems={[...snapshot.activeItems, ...snapshot.archivedItems]}
            collections={snapshot.collections}
            onChangeTheme={setThemePref}
            onRefresh={refreshLibrary}
            onNotify={(msg) => {
              pushToast({ text: msg });
            }}
            onOpenShortcuts={() => {
              setShortcutsOpen(true);
            }}
            onOpenIosShortcut={() => {
              setIosShortcutOpen(true);
            }}
          />
        </Suspense>
      );
    }

    if (route.name === 'privacy') {
      return (
        <Suspense fallback={<div className="surface-card">Loading privacy notice...</div>}>
          <PrivacyPage />
        </Suspense>
      );
    }

    const showIosInstallBanner = isIosSafariBrowser() && !iosBannerDismissed;

    return (
      <Suspense fallback={<div className="surface-card">Loading dashboard...</div>}>
        {clipboardOfferUrl && (
          <div className="banner" role="status">
            <span>
              <strong>Clipboard link ready:</strong> {clipboardOfferUrl}
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '36px' }}
                onClick={() => {
                  setDismissedClipboardUrl(clipboardOfferUrl);
                  setClipboardOfferUrl(null);
                }}
              >
                Ignore
              </button>
              <button
                type="button"
                className="btn btn--primary"
                style={{ minHeight: '36px' }}
                onClick={() => {
                  const target = clipboardOfferUrl;
                  setClipboardOfferUrl(null);
                  openQuickSave({ url: target });
                }}
              >
                Save Link
              </button>
            </div>
          </div>
        )}

        {showIosInstallBanner && (
          <div className="banner" role="note">
            <span>
              Add ZIPPER to your iPhone/iPad Home Screen (Safari Share → Add to Home Screen) to
              keep offline data safer from Safari eviction.
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '36px' }}
                onClick={() => {
                  setIosShortcutOpen(true);
                }}
              >
                iOS Shortcut
              </button>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '36px' }}
                onClick={() => {
                  setIosBannerDismissed(true);
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {installPrompt && !installDismissed && (
          <div className="banner" role="status">
            <span>Install ZIPPER for offline access and system Share support.</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '36px' }}
                onClick={() => {
                  setInstallDismissed(true);
                }}
              >
                Not now
              </button>
              <button
                type="button"
                className="btn btn--primary"
                style={{ minHeight: '36px' }}
                onClick={() => {
                  void installPrompt.prompt().then(() => {
                    setInstallPrompt(null);
                  });
                }}
              >
                Install
              </button>
            </div>
          </div>
        )}

        <HomePage
          activeItems={snapshot.activeItems}
          savedThisWeek={snapshot.savedThisWeek}
          collections={snapshot.collections}
          pendingInbox={snapshot.pendingInbox}
          compactCards={compactCards}
          onDismissPending={(id) => {
            void deletePendingShare(id, true).then(() => refreshLibrary());
          }}
          onOpenSave={() => {
            openQuickSave();
          }}
          onPasteLink={() => {
            void handlePasteLink();
          }}
          onOpenDetail={setDetailItem}
          onUpdateNickname={(id, nickname) => {
            void handleUpdateNickname(id, nickname);
          }}
          onToggleFavourite={(it) => {
            void handleToggleFavourite(it);
          }}
          onRefreshMetadata={(it) => {
            void handleRefreshMetadata(it);
          }}
          onToggleArchive={(it) => {
            void handleToggleArchive(it);
          }}
          onDelete={(it) => {
            void handleSoftDelete(it);
          }}
          onCopyLink={handleCopyLink}
          onShare={handleShareItem}
        />
      </Suspense>
    );
  };

  return (
    <ErrorBoundary>
      {showSplash && <SplashScreen onDone={handleSplashDone} />}
      {!showSplash && locked && (
        <Suspense fallback={null}>
          <AppLockGate
            onUnlocked={() => {
              setLocked(false);
            }}
          />
        </Suspense>
      )}
      {!showSplash && !locked && showOnboarding && (
        <OnboardingModal
          onComplete={() => {
            setShowOnboarding(false);
          }}
        />
      )}

      <div
        className="app-shell"
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepthRef.current += 1;
          setDraggingOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDraggingOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setDraggingOver(false);
          void handleDropData(e.dataTransfer);
        }}
      >
        {draggingOver && (
          <div className="drop-overlay" aria-hidden="true">
            <Icon name="plus" size={28} />
            <strong>Drop link, text, or file to save into ZIPPER</strong>
          </div>
        )}

        <Sidebar
          route={route}
          collapsed={collapsed}
          onToggleCollapse={() => {
            setCollapsed((c) => !c);
          }}
        />

        <div className="main-column">
          <header className="mobile-topbar">
            <button
              type="button"
              className="brand-lockup"
              onClick={() => {
                navigateTo({ name: 'home' });
              }}
            >
              <img src="/logo.webp" alt="ZIPPER logo" className="brand-logo" width={32} height={32} />
              <span className="brand-name">{BRAND.name}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Settings"
              onClick={() => {
                navigateTo({ name: 'settings' });
              }}
            >
              <Icon name="settings" size={20} />
            </button>
          </header>

          <header className="topbar">
            <button
              type="button"
              className="topbar-search-trigger"
              onClick={() => {
                setSearchOpen(true);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Icon name="search" size={16} />
                <span>Search saved items, tags, notes...</span>
              </span>
              <span className="kbd" aria-hidden="true">Ctrl+K</span>
            </button>

            <div className="topbar-actions">
              <button
                type="button"
                className="btn"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
                onClick={() => {
                  setShortcutsOpen(true);
                }}
              >
                <span className="kbd">?</span>
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  openQuickSave();
                }}
              >
                <Icon name="plus" size={16} />
                <span>Save</span>
              </button>
            </div>
          </header>

          <main className="page-content">{renderPage()}</main>

          <div className="mobile-watermark-wrap">
            <Watermark />
          </div>
        </div>

        <MobileNav
          route={route}
          onOpenSearch={() => {
            setSearchOpen(true);
          }}
          onOpenSave={() => {
            openQuickSave();
          }}
        />

        {quickSaveOpen && (
          <div
            className="overlay-backdrop overlay-backdrop--sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Quick Save"
            onClick={(e) => {
              if (e.target === e.currentTarget) setQuickSaveOpen(false);
            }}
          >
            <div className="modal-panel">
              <div className="page-header" style={{ marginBottom: '12px' }}>
                <h2 style={{ margin: 0, fontSize: '18px' }}>Quick Save</h2>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close Quick Save"
                  onClick={() => {
                    setQuickSaveOpen(false);
                  }}
                >
                  <Icon name="close" size={20} />
                </button>
              </div>
              <Suspense fallback={<div>Loading...</div>}>
                <SaveFlowLazy
                  isModal
                  initialUrl={quickSaveSeed.url}
                  initialText={quickSaveSeed.text}
                  initialFiles={quickSaveSeed.files}
                  initialErrors={quickSaveSeed.errors}
                  source="quick-save"
                  onSaved={handleItemsSaved}
                  onOpenExisting={() => {
                    setQuickSaveOpen(false);
                    navigateTo({ name: 'all' });
                  }}
                  onCancel={() => {
                    setQuickSaveOpen(false);
                  }}
                />
              </Suspense>
            </div>
          </div>
        )}

        {searchOpen && (
          <Suspense fallback={null}>
            <SearchOverlay
              open={searchOpen}
              items={[...snapshot.activeItems, ...snapshot.archivedItems]}
              collections={snapshot.collections}
              recentSearches={snapshot.settings.recentSearches}
              onSaveRecentSearch={(q) => {
                const next = [
                  q,
                  ...snapshot.settings.recentSearches.filter((x) => x !== q)
                ].slice(0, 8);
                void updateSettings({ recentSearches: next }).then(() => refreshLibrary());
              }}
              onClearRecentSearches={() => {
                void updateSettings({ recentSearches: [] }).then(() => refreshLibrary());
              }}
              onSelectItem={setDetailItem}
              onOpenSave={() => {
                openQuickSave();
              }}
              onClose={() => {
                setSearchOpen(false);
              }}
            />
          </Suspense>
        )}

        {shortcutsOpen && (
          <Suspense fallback={null}>
            <ShortcutsModal
              open={shortcutsOpen}
              onClose={() => {
                setShortcutsOpen(false);
              }}
            />
          </Suspense>
        )}

        {iosShortcutOpen && (
          <Suspense fallback={null}>
            <IosShortcutModal
              open={iosShortcutOpen}
              onClose={() => {
                setIosShortcutOpen(false);
              }}
              onCopied={(msg) => {
                pushToast({ text: msg });
              }}
            />
          </Suspense>
        )}

        {detailItem && (
          <Suspense fallback={null}>
            <ItemDetailSheet
              item={detailItem}
              collections={snapshot.collections}
              onClose={() => {
                setDetailItem(null);
              }}
              onUpdate={async (id, patch) => {
                await updateSavedItem(id, patch);
                await refreshLibrary();
              }}
              onRefreshMetadata={handleRefreshMetadata}
              onDelete={handleSoftDelete}
            />
          </Suspense>
        )}

        <ToastStack
          toasts={toasts}
          onDismiss={(id) => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
          }}
        />
      </div>
    </ErrorBoundary>
  );
}
