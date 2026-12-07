import { db, type ZipperDatabase } from '../db/database';
import { updateSavedItem } from '../db/repository';
import type { SavedItem } from '../db/schema';
import type { MetadataResult } from '../lib/metadataTypes';

const MAX_AUTO_RETRIES = 3;
const BASE_BACKOFF_MS = 10_000;
const retryTimers = new Map<string, number>();

interface SyncRegistration extends ServiceWorkerRegistration {
  sync?: { register: (tag: string) => Promise<void> };
}

function scheduleBackgroundSync(): void {
  if (typeof navigator === 'undefined') return;
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!sw) return;
  void sw.ready
    .then((reg) => {
      const syncReg = reg as SyncRegistration;
      if (syncReg.sync && typeof syncReg.sync.register === 'function') {
        return syncReg.sync.register('zipper-metadata-retry');
      }
      return undefined;
    })
    .catch(() => {
      // Background Sync API unavailable in Safari/Firefox; online & focus fallback handles retries.
    });
}

export async function enrichItemMetadata(
  item: SavedItem,
  options: {
    forceRefresh?: boolean;
    onUpdated?: (updated: SavedItem) => void;
    database?: ZipperDatabase;
  } = {}
): Promise<SavedItem> {
  const database = options.database ?? db;
  if (!item.url) {
    return item;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    scheduleBackgroundSync();
    return item;
  }

  try {
    const res = await fetch('/api/metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: item.url })
    });

    if (!res.ok) {
      throw new Error(`HTTP ${String(res.status)}`);
    }

    const meta = (await res.json()) as MetadataResult;
    const shouldReplaceTitle =
      Boolean(meta.title) &&
      (options.forceRefresh || !item.title || item.title === item.domain);

    const shouldPromoteArticle =
      !item.platformOverridden &&
      item.platform === 'websites' &&
      meta.isArticle;

    const updated = await updateSavedItem(
      item.id,
      {
        title: shouldReplaceTitle && meta.title ? meta.title : item.title,
        description: meta.description ?? item.description,
        thumbnailUrl: meta.thumbnailUrl ?? item.thumbnailUrl,
        faviconUrl: meta.faviconUrl ?? item.faviconUrl,
        channelOrAuthor: meta.channelOrAuthor ?? item.channelOrAuthor,
        readingTimeMinutes: meta.readingTimeMinutes ?? item.readingTimeMinutes,
        platform: shouldPromoteArticle ? 'articles' : item.platform,
        contentType: shouldPromoteArticle ? 'article' : item.contentType,
        metadataStatus: meta.status,
        metadataRetryCount: 0
      },
      database
    );

    const finalItem = updated ?? item;
    options.onUpdated?.(finalItem);
    return finalItem;
  } catch {
    const nextRetryCount = item.metadataRetryCount + 1;
    const exhausted = nextRetryCount >= MAX_AUTO_RETRIES;
    const updated = await updateSavedItem(
      item.id,
      {
        metadataRetryCount: nextRetryCount,
        metadataStatus: exhausted ? 'failed' : 'pending'
      },
      database
    );
    const finalItem = updated ?? item;
    options.onUpdated?.(finalItem);

    if (!exhausted && typeof window !== 'undefined') {
      scheduleBackgroundSync();
      const existingTimer = retryTimers.get(item.id);
      if (existingTimer) window.clearTimeout(existingTimer);
      const delay = BASE_BACKOFF_MS * 3 ** (nextRetryCount - 1);
      const timer = window.setTimeout(() => {
        retryTimers.delete(item.id);
        void enrichItemMetadata(finalItem, options);
      }, delay);
      retryTimers.set(item.id, timer);
    }

    return finalItem;
  }
}

export async function processPendingMetadataQueue(
  onUpdated?: (updated: SavedItem) => void,
  database: ZipperDatabase = db
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const pending = await database.items
    .where('metadataStatus')
    .equals('pending')
    .filter((i) => i.deletedAt === null && i.url !== null)
    .limit(10)
    .toArray();

  for (const item of pending) {
    await enrichItemMetadata(item, { onUpdated, database });
  }
}
