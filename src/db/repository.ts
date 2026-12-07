import type { PlatformId } from '../config/platforms';
import {
  detectPlatform,
  extractDomain,
  extractYouTubeVideoId,
  inferContentType,
  normalizeUrl,
  validateHttpUrl
} from '../lib/url';
import { sanitizeInlineText, sanitizeMultilineText } from '../lib/sanitize';
import type { ValidatedFileEntry } from '../lib/files';
import { db, type ZipperDatabase } from './database';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type Collection,
  type PendingShare,
  type SavedItem,
  type SaveSource,
  type SharedFileRef
} from './schema';

const PENDING_TTL_MS = 24 * 60 * 60 * 1000;
const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export interface LibraryChangeEvent {
  deletedBlobIds?: string[];
}

type LibraryChangeListener = (event?: LibraryChangeEvent) => void;

let libraryChangeListener: LibraryChangeListener | null = null;

export function setLibraryChangeListener(listener: LibraryChangeListener | null): void {
  libraryChangeListener = listener;
}

function notifyLibraryChanged(database: ZipperDatabase, event?: LibraryChangeEvent): void {
  if (database === db) {
    libraryChangeListener?.(event);
  }
}

export class StorageQuotaError extends Error {
  constructor(message = 'Device storage quota exceeded. Free up space or delete old items.') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

function isQuotaError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'QuotaExceededError' ||
      err.message.toLowerCase().includes('quota'))
  );
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface CreateItemInput {
  url: string | null;
  title?: string;
  nickname?: string;
  note?: string;
  tags?: string[];
  platform?: PlatformId;
  platformOverridden?: boolean;
  collectionId?: string | null;
  sharedText?: string | null;
  sharedFiles?: SharedFileRef[];
  source: SaveSource;
  stripTrackingParams?: boolean;
  enableExtraPlatforms?: boolean;
}

export async function createSavedItem(
  input: CreateItemInput,
  database: ZipperDatabase = db
): Promise<SavedItem> {
  const now = new Date().toISOString();
  const validUrl = input.url ? validateHttpUrl(input.url) : null;
  const normalizedUrl = validUrl
    ? normalizeUrl(validUrl, input.stripTrackingParams ?? true)
    : null;
  const domain = extractDomain(validUrl);
  const hasFiles = (input.sharedFiles?.length ?? 0) > 0;
  const detectedPlatform =
    input.platform ??
    detectPlatform(validUrl, {
      hasFiles,
      hasTextOnly: !validUrl && !hasFiles,
      enableExtraPlatforms: input.enableExtraPlatforms
    });
  const contentType = inferContentType(validUrl, detectedPlatform, hasFiles);

  let thumbnailUrl: string | null = null;
  if (validUrl && detectedPlatform === 'youtube') {
    const ytId = extractYouTubeVideoId(validUrl);
    if (ytId) {
      thumbnailUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    }
  }

  const rawTitle = sanitizeInlineText(input.title ?? '', 300);
  const firstFile = input.sharedFiles?.[0];
  const fallbackTitle =
    rawTitle ||
    firstFile?.name ||
    (validUrl ? domain : sanitizeInlineText(input.sharedText ?? '', 80) || 'Saved Note');

  const cleanTags = Array.from(
    new Set(
      (input.tags ?? [])
        .map((t) => sanitizeInlineText(t, 40).toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 20);

  const item: SavedItem = {
    id: generateUuid(),
    url: validUrl,
    normalizedUrl,
    title: fallbackTitle,
    nickname: sanitizeInlineText(input.nickname ?? '', 200),
    note: sanitizeMultilineText(input.note ?? '', 5000),
    tags: cleanTags,
    platform: detectedPlatform,
    platformOverridden: Boolean(input.platformOverridden),
    contentType,
    domain,
    faviconUrl: null,
    thumbnailUrl,
    channelOrAuthor: null,
    description: null,
    readingTimeMinutes: null,
    collectionId: input.collectionId ?? null,
    sharedText: input.sharedText ? sanitizeMultilineText(input.sharedText, 8000) : null,
    sharedFiles: input.sharedFiles ?? [],
    savedAt: now,
    updatedAt: now,
    isFavourite: false,
    isArchived: false,
    deletedAt: null,
    metadataStatus: validUrl ? 'pending' : 'ok',
    metadataRetryCount: 0,
    source: input.source,
    isHidden: false
  };

  try {
    await database.transaction('rw', database.items, database.collections, async () => {
      await database.items.put(item);
      if (item.collectionId) {
        await database.collections.update(item.collectionId, {
          lastUsedAt: now,
          updatedAt: now
        });
      }
    });
    notifyLibraryChanged(database);
    return item;
  } catch (err) {
    if (isQuotaError(err)) throw new StorageQuotaError();
    throw err;
  }
}

export async function findDuplicateByUrl(
  rawUrl: string,
  stripTracking = true,
  database: ZipperDatabase = db
): Promise<SavedItem | null> {
  const normalized = normalizeUrl(rawUrl, stripTracking);
  if (!normalized) return null;
  const candidates = await database.items
    .where('normalizedUrl')
    .equals(normalized)
    .toArray();
  return candidates.find((item) => item.deletedAt === null) ?? null;
}

export async function updateSavedItem(
  id: string,
  patch: Partial<SavedItem>,
  database: ZipperDatabase = db
): Promise<SavedItem | null> {
  const now = new Date().toISOString();
  await database.items.update(id, { ...patch, updatedAt: now });
  notifyLibraryChanged(database);
  return (await database.items.get(id)) ?? null;
}

export async function deleteItemPermanently(
  id: string,
  database: ZipperDatabase = db
): Promise<void> {
  const existing = await database.items.get(id);
  const now = new Date().toISOString();
  await database.transaction(
    'rw',
    database.items,
    database.fileBlobs,
    database.syncTombstones,
    async () => {
      if (existing) {
        for (const f of existing.sharedFiles) {
          await database.fileBlobs.delete(f.blobId);
        }
        await database.syncTombstones.put({
          id,
          table: 'items',
          deletedAt: now,
          updatedAt: now
        });
      }
      await database.items.delete(id);
    }
  );
  notifyLibraryChanged(database, {
    deletedBlobIds: existing?.sharedFiles.map((f) => f.blobId)
  });
}

export async function storePendingShare(
  payload: {
    id?: string;
    title: string;
    text: string;
    url: string;
    files: ValidatedFileEntry[];
    errors: string[];
  },
  database: ZipperDatabase = db
): Promise<PendingShare> {
  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + PENDING_TTL_MS).toISOString();
  const id = payload.id ?? generateUuid();
  const fileRefs: SharedFileRef[] = [];

  try {
    await database.transaction('rw', database.pendingShares, database.fileBlobs, async () => {
      for (const entry of payload.files) {
        const blobId = generateUuid();
        await database.fileBlobs.put({
          id: blobId,
          blob: entry.file,
          name: entry.name,
          mimeType: entry.mimeType,
          size: entry.size,
          createdAt
        });
        fileRefs.push({
          blobId,
          name: entry.name,
          mimeType: entry.mimeType,
          size: entry.size
        });
      }

      const pending: PendingShare = {
        id,
        title: sanitizeInlineText(payload.title, 300),
        text: sanitizeMultilineText(payload.text, 8000),
        url: sanitizeInlineText(payload.url, 2048),
        fileRefs,
        errors: payload.errors,
        createdAt,
        expiresAt
      };
      await database.pendingShares.put(pending);
    });
    const stored = await database.pendingShares.get(id);
    if (!stored) {
      throw new Error('Failed to verify pending share persistence.');
    }
    return stored;
  } catch (err) {
    if (isQuotaError(err)) throw new StorageQuotaError();
    throw err;
  }
}

export async function getPendingShare(
  id: string,
  database: ZipperDatabase = db
): Promise<PendingShare | null> {
  return (await database.pendingShares.get(id)) ?? null;
}

export async function listPendingShares(
  database: ZipperDatabase = db
): Promise<PendingShare[]> {
  await purgeExpiredPendingShares(database);
  return database.pendingShares.orderBy('createdAt').reverse().toArray();
}

export async function deletePendingShare(
  id: string,
  releaseOrphanBlobs = true,
  database: ZipperDatabase = db
): Promise<void> {
  const existing = await database.pendingShares.get(id);
  await database.pendingShares.delete(id);
  if (!existing || !releaseOrphanBlobs || existing.fileRefs.length === 0) return;

  const allItems = await database.items.toArray();
  const usedBlobIds = new Set<string>();
  for (const item of allItems) {
    for (const ref of item.sharedFiles) {
      usedBlobIds.add(ref.blobId);
    }
  }
  for (const ref of existing.fileRefs) {
    if (!usedBlobIds.has(ref.blobId)) {
      await database.fileBlobs.delete(ref.blobId);
    }
  }
}

export async function purgeExpiredPendingShares(
  database: ZipperDatabase = db
): Promise<number> {
  const nowIso = new Date().toISOString();
  const expired = await database.pendingShares
    .where('expiresAt')
    .below(nowIso)
    .toArray();
  for (const entry of expired) {
    await deletePendingShare(entry.id, true, database);
  }
  return expired.length;
}

export async function purgeExpiredTrash(database: ZipperDatabase = db): Promise<number> {
  const cutoffIso = new Date(Date.now() - TRASH_RETENTION_MS).toISOString();
  const allDeleted = await database.items
    .filter((item) => item.deletedAt !== null && item.deletedAt < cutoffIso)
    .toArray();
  for (const item of allDeleted) {
    await deleteItemPermanently(item.id, database);
  }
  return allDeleted.length;
}

export async function listAllActiveItems(
  database: ZipperDatabase = db
): Promise<SavedItem[]> {
  return database.items
    .filter((item) => item.deletedAt === null && !item.isArchived)
    .toArray();
}

export async function listAllTags(database: ZipperDatabase = db): Promise<string[]> {
  const items = await database.items.filter((i) => i.deletedAt === null).toArray();
  const tagSet = new Set<string>();
  for (const item of items) {
    for (const tag of item.tags) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).sort();
}

export async function listCollections(
  database: ZipperDatabase = db
): Promise<Collection[]> {
  const cols = await database.collections
    .filter((c) => c.deletedAt === null)
    .toArray();
  return cols.sort((a, b) => a.order - b.order);
}

export async function getSettings(database: ZipperDatabase = db): Promise<AppSettings> {
  const stored = await database.settings.get('user');
  return stored ? { ...DEFAULT_SETTINGS, ...stored } : DEFAULT_SETTINGS;
}

export async function updateSettings(
  patch: Partial<Omit<AppSettings, 'id'>>,
  database: ZipperDatabase = db
): Promise<AppSettings> {
  const current = await getSettings(database);
  const next: AppSettings = { ...current, ...patch, id: 'user' };
  await database.settings.put(next);
  return next;
}

export async function createCollection(
  input: { name: string; icon: Collection['icon']; colour: string; isPrivate?: boolean },
  database: ZipperDatabase = db
): Promise<Collection> {
  const existing = await listCollections(database);
  const now = new Date().toISOString();
  const maxOrder = existing.reduce((max, c) => Math.max(max, c.order), -1);
  const collection: Collection = {
    id: generateUuid(),
    name: sanitizeInlineText(input.name, 80) || 'Untitled Collection',
    icon: input.icon,
    colour: input.colour,
    order: maxOrder + 1,
    isPrivate: Boolean(input.isPrivate),
    createdAt: now,
    lastUsedAt: now,
    updatedAt: now,
    deletedAt: null
  };
  await database.collections.put(collection);
  notifyLibraryChanged(database);
  return collection;
}

export async function updateCollection(
  id: string,
  patch: Partial<Pick<Collection, 'name' | 'icon' | 'colour' | 'order' | 'isPrivate'>>,
  database: ZipperDatabase = db
): Promise<void> {
  const now = new Date().toISOString();
  const nextPatch = { ...patch, updatedAt: now };
  if (typeof nextPatch.name === 'string') {
    nextPatch.name = sanitizeInlineText(nextPatch.name, 80) || 'Untitled Collection';
  }
  await database.collections.update(id, nextPatch);
  notifyLibraryChanged(database);
}

export async function deleteCollectionWithPolicy(
  id: string,
  policy: { mode: 'keep' | 'move' | 'trash'; targetCollectionId?: string },
  database: ZipperDatabase = db
): Promise<void> {
  const now = new Date().toISOString();
  await database.transaction(
    'rw',
    database.collections,
    database.items,
    database.syncTombstones,
    async () => {
      const affected = await database.items.where('collectionId').equals(id).toArray();
      for (const item of affected) {
        if (policy.mode === 'keep') {
          await database.items.update(item.id, { collectionId: null, updatedAt: now });
        } else if (policy.mode === 'move') {
          await database.items.update(item.id, {
            collectionId: policy.targetCollectionId ?? null,
            updatedAt: now
          });
        } else {
          await database.items.update(item.id, {
            collectionId: null,
            deletedAt: now,
            updatedAt: now
          });
        }
      }
      await database.collections.update(id, { deletedAt: now, updatedAt: now });
      await database.syncTombstones.put({
        id,
        table: 'collections',
        deletedAt: now,
        updatedAt: now
      });
    }
  );
  notifyLibraryChanged(database);
}

export async function bulkUpdateItems(
  ids: readonly string[],
  patch: Partial<SavedItem>,
  database: ZipperDatabase = db
): Promise<void> {
  const now = new Date().toISOString();
  await database.transaction('rw', database.items, async () => {
    for (const id of ids) {
      await database.items.update(id, { ...patch, updatedAt: now });
    }
  });
  notifyLibraryChanged(database);
}

export async function emptyTrashPermanently(database: ZipperDatabase = db): Promise<void> {
  const trashed = await database.items.filter((i) => i.deletedAt !== null).toArray();
  for (const item of trashed) {
    await deleteItemPermanently(item.id, database);
  }
}

export async function listAllItemsByState(database: ZipperDatabase = db): Promise<{
  active: SavedItem[];
  archived: SavedItem[];
  trashed: SavedItem[];
}> {
  const all = await database.items.toArray();
  const active: SavedItem[] = [];
  const archived: SavedItem[] = [];
  const trashed: SavedItem[] = [];
  for (const item of all) {
    if (item.deletedAt !== null) {
      trashed.push(item);
    } else if (item.isArchived) {
      archived.push(item);
    } else {
      active.push(item);
    }
  }
  return { active, archived, trashed };
}
