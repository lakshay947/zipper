import { ENV } from '../config/env';
import type { IconName, PlatformId } from '../config/platforms';
import { db, type ZipperDatabase } from '../db/database';
import type { Collection, SavedItem, SharedFileRef, SyncTombstone } from '../db/schema';
import type { ContentType } from '../lib/url';

export interface CloudSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  expiresAt: number;
}

const SESSION_KEY = 'zipper-cloud-session';
const LAST_SYNC_KEY = 'zipper-last-sync';
const UPLOADED_BLOBS_PREFIX = 'zipper-uploaded-blobs:';
const DELETED_BLOBS_PREFIX = 'zipper-deleted-blobs:';
const STORAGE_BUCKET = 'zipper-files';
const TOKEN_REFRESH_BUFFER_MS = 60_000;

let inFlightSync: Promise<{ pulled: number; pushed: number }> | null = null;
let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let lastAutoPullTimestamp = 0;

export function getStoredCloudSession(): CloudSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CloudSession;
  } catch {
    return null;
  }
}

function storeSession(session: CloudSession | null): void {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage restriction.
  }
}

export function getLastSyncTimestamp(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

function readIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

function writeIdSet(key: string, values: Set<string>): void {
  try {
    if (values.size === 0) {
      localStorage.removeItem(key);
      return;
    }
    const trimmed = Array.from(values).slice(-2000);
    localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // Ignore storage restriction.
  }
}

export function enqueueDeletedBlobIds(blobIds: readonly string[]): void {
  if (blobIds.length === 0) return;
  const session = getStoredCloudSession();
  if (!session) return;
  const key = `${DELETED_BLOBS_PREFIX}${session.userId}`;
  const pending = readIdSet(key);
  for (const id of blobIds) {
    if (id) pending.add(id);
  }
  writeIdSet(key, pending);
}

function headers(token?: string, contentType = 'application/json'): Record<string, string> {
  const out: Record<string, string> = {
    apikey: ENV.supabaseAnonKey
  };
  if (contentType) {
    out['Content-Type'] = contentType;
  }
  if (token) {
    out.Authorization = `Bearer ${token}`;
  }
  return out;
}

interface AuthResponsePayload {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  identities?: unknown[];
  user?: { id?: string; email?: string; identities?: unknown[] };
  error_description?: string;
  msg?: string;
  message?: string;
  error?: string;
  error_code?: string;
}

function extractAuthError(data: AuthResponsePayload, fallback: string): string {
  return data.error_description || data.msg || data.message || data.error || fallback;
}

function buildSessionFromPayload(
  data: AuthResponsePayload,
  fallbackEmail: string
): CloudSession | null {
  if (!data.access_token || !data.user?.id) {
    return null;
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? '',
    userId: data.user.id,
    email: data.user.email ?? fallbackEmail,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000
  };
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<CloudSession> {
  const res = await fetch(`${ENV.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password })
  });
  const data = (await res.json()) as AuthResponsePayload;
  const session = buildSessionFromPayload(data, email);
  if (!res.ok || !session) {
    throw new Error(extractAuthError(data, 'Sign in failed.'));
  }
  storeSession(session);
  return session;
}

export async function signUpWithPassword(
  email: string,
  password: string
): Promise<{
  session: CloudSession | null;
  confirmationRequired: boolean;
  alreadyExists?: boolean;
}> {
  const res = await fetch(`${ENV.supabaseUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password })
  });
  const data = (await res.json()) as AuthResponsePayload;
  if (!res.ok) {
    throw new Error(extractAuthError(data, 'Sign up failed.'));
  }
  const session = buildSessionFromPayload(data, email);
  if (!session) {
    const identities = data.user?.identities ?? data.identities;
    if (Array.isArray(identities) && identities.length === 0) {
      return { session: null, confirmationRequired: false, alreadyExists: true };
    }
    return { session: null, confirmationRequired: true };
  }
  storeSession(session);
  return { session, confirmationRequired: false };
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  const res = await fetch(`${ENV.supabaseUrl}/auth/v1/resend`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ type: 'signup', email })
  });
  const data = (await res.json().catch(() => ({}))) as AuthResponsePayload;
  if (!res.ok) {
    throw new Error(extractAuthError(data, 'Could not resend confirmation email.'));
  }
}

export async function refreshCloudSession(session: CloudSession): Promise<CloudSession> {
  if (!session.refreshToken) {
    storeSession(null);
    throw new Error('Cloud session expired. Please sign in again.');
  }
  const res = await fetch(`${ENV.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ refresh_token: session.refreshToken })
  });
  const data = (await res.json()) as AuthResponsePayload;
  const refreshed = buildSessionFromPayload(data, session.email);
  if (!res.ok || !refreshed) {
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      storeSession(null);
    }
    throw new Error(
      data.error_description || data.msg || 'Cloud session expired. Please sign in again.'
    );
  }
  storeSession(refreshed);
  return refreshed;
}

export async function ensureValidSession(session: CloudSession): Promise<CloudSession> {
  if (Date.now() < session.expiresAt - TOKEN_REFRESH_BUFFER_MS) {
    return session;
  }
  return refreshCloudSession(session);
}

export async function signOutCloud(session: CloudSession | null): Promise<void> {
  if (session?.accessToken) {
    await fetch(`${ENV.supabaseUrl}/auth/v1/logout`, {
      method: 'POST',
      headers: headers(session.accessToken)
    }).catch(() => {});
  }
  storeSession(null);
}

export function mergeRecordsLww<T extends { id: string; updatedAt: string }>(
  localRecords: readonly T[],
  remoteRecords: readonly T[],
  tombstones: readonly SyncTombstone[]
): {
  toPutLocal: T[];
  toPushRemote: T[];
  toDeleteLocalIds: string[];
} {
  const tombstoneMap = new Map<string, SyncTombstone>();
  for (const t of tombstones) {
    const existing = tombstoneMap.get(t.id);
    if (!existing || t.updatedAt > existing.updatedAt) {
      tombstoneMap.set(t.id, t);
    }
  }

  const localMap = new Map(localRecords.map((r) => [r.id, r]));
  const remoteMap = new Map(remoteRecords.map((r) => [r.id, r]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  const toPutLocal: T[] = [];
  const toPushRemote: T[] = [];
  const toDeleteLocalIds: string[] = [];

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);
    const tomb = tombstoneMap.get(id);

    const latestDataUpdated =
      local && remote
        ? local.updatedAt >= remote.updatedAt
          ? local.updatedAt
          : remote.updatedAt
        : (local?.updatedAt ?? remote?.updatedAt ?? '');

    if (tomb && tomb.updatedAt >= latestDataUpdated) {
      if (local) toDeleteLocalIds.push(id);
      continue;
    }

    if (local && !remote) {
      toPushRemote.push(local);
    } else if (!local && remote) {
      toPutLocal.push(remote);
    } else if (local && remote) {
      if (remote.updatedAt > local.updatedAt) {
        toPutLocal.push(remote);
      } else if (local.updatedAt > remote.updatedAt) {
        toPushRemote.push(local);
      }
    }
  }

  return { toPutLocal, toPushRemote, toDeleteLocalIds };
}

interface RemoteItemRow {
  id: string;
  user_id: string;
  url: string | null;
  normalized_url: string | null;
  title: string;
  nickname: string;
  note: string;
  tags: string[];
  platform: string;
  platform_overridden: boolean;
  content_type: string;
  domain: string;
  favicon_url: string | null;
  thumbnail_url: string | null;
  channel_or_author: string | null;
  description: string | null;
  reading_time_minutes: number | null;
  collection_id: string | null;
  shared_text: string | null;
  shared_files: SharedFileRef[] | null;
  saved_at: string;
  updated_at: string;
  is_favourite: boolean;
  is_archived: boolean;
  deleted_at: string | null;
  metadata_status: string;
  source: string;
  is_hidden: boolean;
}

function toLocalItem(row: RemoteItemRow): SavedItem {
  return {
    id: row.id,
    url: row.url,
    normalizedUrl: row.normalized_url,
    title: row.title,
    nickname: row.nickname,
    note: row.note,
    tags: row.tags,
    platform: row.platform as PlatformId,
    platformOverridden: row.platform_overridden,
    contentType: row.content_type as ContentType,
    domain: row.domain,
    faviconUrl: row.favicon_url,
    thumbnailUrl: row.thumbnail_url,
    channelOrAuthor: row.channel_or_author,
    description: row.description,
    readingTimeMinutes: row.reading_time_minutes,
    collectionId: row.collection_id,
    sharedText: row.shared_text,
    sharedFiles: Array.isArray(row.shared_files) ? row.shared_files : [],
    savedAt: row.saved_at,
    updatedAt: row.updated_at,
    isFavourite: row.is_favourite,
    isArchived: row.is_archived,
    deletedAt: row.deleted_at,
    metadataStatus: row.metadata_status as SavedItem['metadataStatus'],
    metadataRetryCount: 0,
    source: row.source as SavedItem['source'],
    isHidden: row.is_hidden
  };
}

function toRemoteItem(item: SavedItem, userId: string): RemoteItemRow {
  return {
    id: item.id,
    user_id: userId,
    url: item.url,
    normalized_url: item.normalizedUrl,
    title: item.title,
    nickname: item.nickname,
    note: item.note,
    tags: item.tags,
    platform: item.platform,
    platform_overridden: item.platformOverridden,
    content_type: item.contentType,
    domain: item.domain,
    favicon_url: item.faviconUrl,
    thumbnail_url: item.thumbnailUrl,
    channel_or_author: item.channelOrAuthor,
    description: item.description,
    reading_time_minutes: item.readingTimeMinutes,
    collection_id: item.collectionId,
    shared_text: item.sharedText,
    shared_files: item.sharedFiles,
    saved_at: item.savedAt,
    updated_at: item.updatedAt,
    is_favourite: item.isFavourite,
    is_archived: item.isArchived,
    deleted_at: item.deletedAt,
    metadata_status: item.metadataStatus,
    source: item.source,
    is_hidden: Boolean(item.isHidden)
  };
}

interface RemoteCollectionRow {
  id: string;
  user_id: string;
  name: string;
  icon: string;
  colour: string;
  order: number;
  is_private: boolean;
  created_at: string;
  last_used_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function objectPath(userId: string, blobId: string): string {
  return `${encodeURIComponent(userId)}/${encodeURIComponent(blobId)}`;
}

async function uploadMissingBlobs(
  session: CloudSession,
  items: readonly SavedItem[],
  database: ZipperDatabase
): Promise<void> {
  const uploadedKey = `${UPLOADED_BLOBS_PREFIX}${session.userId}`;
  const uploaded = readIdSet(uploadedKey);
  let changed = false;

  for (const item of items) {
    if (item.deletedAt !== null || item.sharedFiles.length === 0) continue;
    for (const ref of item.sharedFiles) {
      if (uploaded.has(ref.blobId)) continue;
      const stored = await database.fileBlobs.get(ref.blobId);
      if (!stored) continue;

      const res = await fetch(
        `${ENV.supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${objectPath(session.userId, ref.blobId)}`,
        {
          method: 'POST',
          headers: {
            ...headers(session.accessToken, ref.mimeType || stored.mimeType || 'application/octet-stream'),
            'x-upsert': 'true'
          },
          body: stored.blob
        }
      );
      if (!res.ok) {
        const msg = await res.text().catch(() => '');
        throw new Error(`Failed to upload file "${ref.name}": ${msg || String(res.status)}`);
      }
      uploaded.add(ref.blobId);
      changed = true;
    }
  }

  if (changed) {
    writeIdSet(uploadedKey, uploaded);
  }
}

async function downloadMissingBlobs(
  session: CloudSession,
  database: ZipperDatabase
): Promise<number> {
  const items = await database.items
    .filter((item) => item.deletedAt === null && item.sharedFiles.length > 0)
    .toArray();
  const uploadedKey = `${UPLOADED_BLOBS_PREFIX}${session.userId}`;
  const uploaded = readIdSet(uploadedKey);
  let downloaded = 0;

  for (const item of items) {
    for (const ref of item.sharedFiles) {
      const existing = await database.fileBlobs.get(ref.blobId);
      if (existing) continue;

      const res = await fetch(
        `${ENV.supabaseUrl}/storage/v1/object/authenticated/${STORAGE_BUCKET}/${objectPath(session.userId, ref.blobId)}`,
        {
          headers: headers(session.accessToken, '')
        }
      );
      if (res.status === 404 || res.status === 400) continue;
      if (!res.ok) continue;

      const blob = await res.blob();
      await database.fileBlobs.put({
        id: ref.blobId,
        blob,
        name: ref.name,
        mimeType: ref.mimeType || blob.type || 'application/octet-stream',
        size: blob.size || ref.size,
        createdAt: item.savedAt
      });
      uploaded.add(ref.blobId);
      downloaded += 1;
    }
  }

  if (downloaded > 0) {
    writeIdSet(uploadedKey, uploaded);
  }
  return downloaded;
}

async function flushDeletedBlobs(session: CloudSession): Promise<void> {
  const key = `${DELETED_BLOBS_PREFIX}${session.userId}`;
  const pending = readIdSet(key);
  if (pending.size === 0) return;

  const remaining = new Set(pending);
  const uploadedKey = `${UPLOADED_BLOBS_PREFIX}${session.userId}`;
  const uploaded = readIdSet(uploadedKey);

  for (const blobId of pending) {
    const res = await fetch(
      `${ENV.supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${objectPath(session.userId, blobId)}`,
      {
        method: 'DELETE',
        headers: headers(session.accessToken, '')
      }
    ).catch(() => null);
    if (res && (res.ok || res.status === 404 || res.status === 400)) {
      remaining.delete(blobId);
      uploaded.delete(blobId);
    }
  }

  writeIdSet(key, remaining);
  writeIdSet(uploadedKey, uploaded);
}

async function fetchRemoteState(session: CloudSession) {
  const hdrs = headers(session.accessToken);
  return Promise.all([
    fetch(`${ENV.supabaseUrl}/rest/v1/items?select=*`, { headers: hdrs }),
    fetch(`${ENV.supabaseUrl}/rest/v1/collections?select=*`, { headers: hdrs }),
    fetch(`${ENV.supabaseUrl}/rest/v1/sync_tombstones?select=*`, { headers: hdrs })
  ]);
}

async function runSyncWithCloud(
  session: CloudSession,
  database: ZipperDatabase = db
): Promise<{ pulled: number; pushed: number }> {
  let activeSession = await ensureValidSession(session);
  let [itemsRes, colsRes, tombsRes] = await fetchRemoteState(activeSession);

  if (itemsRes.status === 401 || colsRes.status === 401 || tombsRes.status === 401) {
    activeSession = await refreshCloudSession(activeSession);
    [itemsRes, colsRes, tombsRes] = await fetchRemoteState(activeSession);
  }

  if (!itemsRes.ok || !colsRes.ok || !tombsRes.ok) {
    throw new Error('Failed to fetch remote cloud data.');
  }

  const remoteItemRows = (await itemsRes.json()) as RemoteItemRow[];
  const remoteColRows = (await colsRes.json()) as RemoteCollectionRow[];
  const remoteTombs = (await tombsRes.json()) as Array<{
    id: string;
    table_name: 'items' | 'collections';
    deleted_at: string;
    updated_at: string;
  }>;

  const [localItems, localCols, localTombs] = await Promise.all([
    database.items.toArray(),
    database.collections.toArray(),
    database.syncTombstones.toArray()
  ]);

  const allTombs: SyncTombstone[] = [
    ...localTombs,
    ...remoteTombs.map((t) => ({
      id: t.id,
      table: t.table_name,
      deletedAt: t.deleted_at,
      updatedAt: t.updated_at
    }))
  ];

  const remoteItems = remoteItemRows.map(toLocalItem);
  const remoteCols: Collection[] = remoteColRows.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon as IconName,
    colour: c.colour,
    order: c.order,
    isPrivate: c.is_private,
    createdAt: c.created_at,
    lastUsedAt: c.last_used_at,
    updatedAt: c.updated_at,
    deletedAt: c.deleted_at
  }));

  const itemPlan = mergeRecordsLww(
    localItems,
    remoteItems,
    allTombs.filter((t) => t.table === 'items')
  );
  const colPlan = mergeRecordsLww(
    localCols,
    remoteCols,
    allTombs.filter((t) => t.table === 'collections')
  );

  await uploadMissingBlobs(activeSession, localItems, database);

  await database.transaction(
    'rw',
    database.items,
    database.collections,
    database.fileBlobs,
    async () => {
      for (const c of colPlan.toPutLocal) await database.collections.put(c);
      for (const id of colPlan.toDeleteLocalIds) await database.collections.delete(id);
      for (const it of itemPlan.toPutLocal) await database.items.put(it);
      for (const id of itemPlan.toDeleteLocalIds) {
        const existing = await database.items.get(id);
        if (existing) {
          for (const ref of existing.sharedFiles) {
            await database.fileBlobs.delete(ref.blobId);
          }
        }
        await database.items.delete(id);
      }
    }
  );

  const downloadedBlobs = await downloadMissingBlobs(activeSession, database);

  const hdrs = headers(activeSession.accessToken);
  if (colPlan.toPushRemote.length > 0) {
    const pushColsRes = await fetch(`${ENV.supabaseUrl}/rest/v1/collections`, {
      method: 'POST',
      headers: { ...hdrs, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(
        colPlan.toPushRemote.map((c) => ({
          id: c.id,
          user_id: activeSession.userId,
          name: c.name,
          icon: c.icon,
          colour: c.colour,
          order: c.order,
          is_private: c.isPrivate,
          created_at: c.createdAt,
          last_used_at: c.lastUsedAt,
          updated_at: c.updatedAt,
          deleted_at: c.deletedAt
        }))
      )
    });
    if (!pushColsRes.ok) {
      throw new Error('Failed to sync collections to cloud.');
    }
  }

  if (itemPlan.toPushRemote.length > 0) {
    const pushItemsRes = await fetch(`${ENV.supabaseUrl}/rest/v1/items`, {
      method: 'POST',
      headers: { ...hdrs, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(itemPlan.toPushRemote.map((i) => toRemoteItem(i, activeSession.userId)))
    });
    if (!pushItemsRes.ok) {
      throw new Error('Failed to sync items to cloud.');
    }
  }

  if (localTombs.length > 0) {
    const pushTombsRes = await fetch(`${ENV.supabaseUrl}/rest/v1/sync_tombstones`, {
      method: 'POST',
      headers: { ...hdrs, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(
        localTombs.map((t) => ({
          id: t.id,
          user_id: activeSession.userId,
          table_name: t.table,
          deleted_at: t.deletedAt,
          updated_at: t.updatedAt
        }))
      )
    });
    if (!pushTombsRes.ok) {
      throw new Error('Failed to sync deletions to cloud.');
    }
  }

  await flushDeletedBlobs(activeSession);

  try {
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  } catch {
    // Ignore storage restriction.
  }

  return {
    pulled: itemPlan.toPutLocal.length + colPlan.toPutLocal.length + downloadedBlobs,
    pushed: itemPlan.toPushRemote.length + colPlan.toPushRemote.length
  };
}

export async function syncWithCloud(
  session: CloudSession,
  database: ZipperDatabase = db
): Promise<{ pulled: number; pushed: number }> {
  if (inFlightSync) {
    return inFlightSync;
  }
  const job = runSyncWithCloud(session, database).finally(() => {
    inFlightSync = null;
  });
  inFlightSync = job;
  return job;
}

export async function syncIfAuthenticated(options?: {
  minIntervalMs?: number;
  onPulled?: () => void | Promise<void>;
}): Promise<{ pulled: number; pushed: number } | null> {
  if (!ENV.supabaseUrl || !ENV.supabaseAnonKey) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const session = getStoredCloudSession();
  if (!session) return null;

  const minInterval = options?.minIntervalMs ?? 0;
  if (minInterval > 0 && Date.now() - lastAutoPullTimestamp < minInterval) {
    return null;
  }

  lastAutoPullTimestamp = Date.now();
  const result = await syncWithCloud(session, db);
  if (result.pulled > 0 && options?.onPulled) {
    await options.onPulled();
  }
  return result;
}

export function scheduleAutoSync(options?: {
  delayMs?: number;
  deletedBlobIds?: string[];
  onPulled?: () => void | Promise<void>;
}): void {
  if (!ENV.supabaseUrl || !ENV.supabaseAnonKey) return;
  if (options?.deletedBlobIds?.length) {
    enqueueDeletedBlobIds(options.deletedBlobIds);
  }
  if (!getStoredCloudSession()) return;

  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
  }
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = null;
    void syncIfAuthenticated({ onPulled: options?.onPulled }).catch(() => {
      // Auto-sync stays quiet on transient offline errors; next online/focus/manual sync retries.
    });
  }, options?.delayMs ?? 1500);
}

export async function deleteCloudData(session: CloudSession): Promise<void> {
  const activeSession = await ensureValidSession(session);
  const hdrs = headers(activeSession.accessToken);
  const uid = encodeURIComponent(activeSession.userId);

  const [itemsDel, colsDel, tombsDel] = await Promise.all([
    fetch(`${ENV.supabaseUrl}/rest/v1/items?user_id=eq.${uid}`, {
      method: 'DELETE',
      headers: hdrs
    }),
    fetch(`${ENV.supabaseUrl}/rest/v1/collections?user_id=eq.${uid}`, {
      method: 'DELETE',
      headers: hdrs
    }),
    fetch(`${ENV.supabaseUrl}/rest/v1/sync_tombstones?user_id=eq.${uid}`, {
      method: 'DELETE',
      headers: hdrs
    })
  ]);

  if (!itemsDel.ok || !colsDel.ok || !tombsDel.ok) {
    throw new Error('Failed to delete cloud database records.');
  }

  const listRes = await fetch(`${ENV.supabaseUrl}/storage/v1/object/list/${STORAGE_BUCKET}`, {
    method: 'POST',
    headers: hdrs,
    body: JSON.stringify({ prefix: `${activeSession.userId}/`, limit: 1000, offset: 0 })
  }).catch(() => null);

  if (listRes?.ok) {
    const entries = (await listRes.json()) as Array<{ name?: string }>;
    const prefixes = entries
      .map((e) => (e.name ? `${activeSession.userId}/${e.name}` : ''))
      .filter(Boolean);
    if (prefixes.length > 0) {
      await fetch(`${ENV.supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}`, {
        method: 'DELETE',
        headers: hdrs,
        body: JSON.stringify({ prefixes })
      }).catch(() => {});
    }
  }

  try {
    localStorage.removeItem(LAST_SYNC_KEY);
    localStorage.removeItem(`${UPLOADED_BLOBS_PREFIX}${activeSession.userId}`);
    localStorage.removeItem(`${DELETED_BLOBS_PREFIX}${activeSession.userId}`);
  } catch {
    // Ignore storage restriction.
  }

  await signOutCloud(activeSession);
}
