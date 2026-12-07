import { ENV } from '../config/env';
import type { PlatformId, IconName } from '../config/platforms';
import { db, type ZipperDatabase } from '../db/database';
import type { Collection, SavedItem, SyncTombstone } from '../db/schema';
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

function headers(token?: string): Record<string, string> {
  const out: Record<string, string> = {
    apikey: ENV.supabaseAnonKey,
    'Content-Type': 'application/json'
  };
  if (token) {
    out.Authorization = `Bearer ${token}`;
  }
  return out;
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
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    user?: { id?: string; email?: string };
    error_description?: string;
    msg?: string;
  };
  if (!res.ok || !data.access_token || !data.user?.id) {
    throw new Error(data.error_description || data.msg || 'Sign in failed.');
  }
  const session: CloudSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? '',
    userId: data.user.id,
    email: data.user.email ?? email,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000
  };
  storeSession(session);
  return session;
}

export async function signUpWithPassword(
  email: string,
  password: string
): Promise<{ session: CloudSession | null; confirmationRequired: boolean }> {
  const res = await fetch(`${ENV.supabaseUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password })
  });
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    user?: { id?: string; email?: string };
    error_description?: string;
    msg?: string;
  };
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || 'Sign up failed.');
  }
  if (!data.access_token || !data.user?.id) {
    return { session: null, confirmationRequired: true };
  }
  const session: CloudSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? '',
    userId: data.user.id,
    email: data.user.email ?? email,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000
  };
  storeSession(session);
  return { session, confirmationRequired: false };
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
    sharedFiles: [],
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

export async function syncWithCloud(
  session: CloudSession,
  database: ZipperDatabase = db
): Promise<{ pulled: number; pushed: number }> {
  const hdrs = headers(session.accessToken);
  const [itemsRes, colsRes, tombsRes] = await Promise.all([
    fetch(`${ENV.supabaseUrl}/rest/v1/items?select=*`, { headers: hdrs }),
    fetch(`${ENV.supabaseUrl}/rest/v1/collections?select=*`, { headers: hdrs }),
    fetch(`${ENV.supabaseUrl}/rest/v1/sync_tombstones?select=*`, { headers: hdrs })
  ]);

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

  await database.transaction('rw', database.items, database.collections, async () => {
    for (const c of colPlan.toPutLocal) await database.collections.put(c);
    for (const id of colPlan.toDeleteLocalIds) await database.collections.delete(id);
    for (const it of itemPlan.toPutLocal) await database.items.put(it);
    for (const id of itemPlan.toDeleteLocalIds) await database.items.delete(id);
  });

  if (colPlan.toPushRemote.length > 0) {
    await fetch(`${ENV.supabaseUrl}/rest/v1/collections`, {
      method: 'POST',
      headers: { ...hdrs, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(
        colPlan.toPushRemote.map((c) => ({
          id: c.id,
          user_id: session.userId,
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
  }

  if (itemPlan.toPushRemote.length > 0) {
    await fetch(`${ENV.supabaseUrl}/rest/v1/items`, {
      method: 'POST',
      headers: { ...hdrs, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(itemPlan.toPushRemote.map((i) => toRemoteItem(i, session.userId)))
    });
  }

  if (localTombs.length > 0) {
    await fetch(`${ENV.supabaseUrl}/rest/v1/sync_tombstones`, {
      method: 'POST',
      headers: { ...hdrs, Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(
        localTombs.map((t) => ({
          id: t.id,
          user_id: session.userId,
          table_name: t.table,
          deleted_at: t.deletedAt,
          updated_at: t.updatedAt
        }))
      )
    });
  }

  try {
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  } catch {
    // Ignore storage restriction.
  }

  return {
    pulled: itemPlan.toPutLocal.length + colPlan.toPutLocal.length,
    pushed: itemPlan.toPushRemote.length + colPlan.toPushRemote.length
  };
}

export async function deleteCloudData(session: CloudSession): Promise<void> {
  const hdrs = headers(session.accessToken);
  const uid = encodeURIComponent(session.userId);
  await Promise.all([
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
  await signOutCloud(session);
}
