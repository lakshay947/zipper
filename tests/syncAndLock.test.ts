// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENV } from '../src/config/env';
import { ZipperDatabase } from '../src/db/database';
import { createSavedItem } from '../src/db/repository';
import type { SyncTombstone } from '../src/db/schema';
import { enablePinLock, verifyPin } from '../src/services/appLock';
import {
  ensureValidSession,
  mergeRecordsLww,
  syncWithCloud,
  type CloudSession
} from '../src/services/syncClient';

// Provide minimal localStorage mock in node environment for PIN lock & sync helpers
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k)
  },
  configurable: true
});

const openedDbs: ZipperDatabase[] = [];
function makeTestDb(): ZipperDatabase {
  const db = new ZipperDatabase(`zipper-sync-test-${Math.random().toString(36).slice(2)}`);
  openedDbs.push(db);
  return db;
}

const origUrl = ENV.supabaseUrl;
const origKey = ENV.supabaseAnonKey;

afterEach(async () => {
  ENV.supabaseUrl = origUrl;
  ENV.supabaseAnonKey = origKey;
  store.clear();
  vi.unstubAllGlobals();
  while (openedDbs.length > 0) {
    await openedDbs.pop()?.delete();
  }
});

describe('Optional LWW Sync & PIN App Lock', () => {
  it('Resolves conflicts with Last-Write-Wins on updatedAt and respects tombstones', () => {
    const local = [
      { id: '1', updatedAt: '2026-12-04T10:00:00.000Z', title: 'Local Older' },
      { id: '2', updatedAt: '2026-12-04T12:00:00.000Z', title: 'Local Newer' },
      { id: '3', updatedAt: '2026-12-04T09:00:00.000Z', title: 'To Delete' }
    ];
    const remote = [
      { id: '1', updatedAt: '2026-12-04T11:00:00.000Z', title: 'Remote Newer' },
      { id: '2', updatedAt: '2026-12-04T08:00:00.000Z', title: 'Remote Older' },
      { id: '4', updatedAt: '2026-12-04T10:00:00.000Z', title: 'Remote Only' }
    ];
    const tombstones: SyncTombstone[] = [
      {
        id: '3',
        table: 'items',
        deletedAt: '2026-12-04T10:00:00.000Z',
        updatedAt: '2026-12-04T10:00:00.000Z'
      }
    ];

    const plan = mergeRecordsLww(local, remote, tombstones);
    expect(plan.toPutLocal.map((r) => r.id)).toEqual(['1', '4']);
    expect(plan.toPushRemote.map((r) => r.id)).toEqual(['2']);
    expect(plan.toDeleteLocalIds).toEqual(['3']);
  });

  it('Hashes and verifies salted PINs without storing plaintext PIN', async () => {
    const cfg = await enablePinLock('4829');
    expect(cfg.pinHash).not.toContain('4829');
    expect(await verifyPin('4829', cfg)).toBe(true);
    expect(await verifyPin('0000', cfg)).toBe(false);
  });

  it('Refreshes expiring cloud sessions via grant_type=refresh_token', async () => {
    ENV.supabaseUrl = 'https://example.supabase.co';
    ENV.supabaseAnonKey = 'sb_publishable_test';
    const expired: CloudSession = {
      accessToken: 'old-jwt',
      refreshToken: 'refresh-123',
      userId: 'user-1',
      email: 'user@example.com',
      expiresAt: Date.now() - 10_000
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'fresh-jwt',
          refresh_token: 'refresh-456',
          expires_in: 3600,
          user: { id: 'user-1', email: 'user@example.com' }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const next = await ensureValidSession(expired);
    expect(next.accessToken).toBe('fresh-jwt');
    expect(next.refreshToken).toBe('refresh-456');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.supabase.co/auth/v1/token?grant_type=refresh_token',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('Syncs sharedFiles metadata and uploads/downloads binary fileBlobs via Storage', async () => {
    ENV.supabaseUrl = 'https://example.supabase.co';
    ENV.supabaseAnonKey = 'sb_publishable_test';
    const session: CloudSession = {
      accessToken: 'jwt-ok',
      refreshToken: 'refresh-ok',
      userId: 'user-1',
      email: 'user@example.com',
      expiresAt: Date.now() + 3_600_000
    };

    const testDb = makeTestDb();
    const localBlobId = '11111111-1111-4111-8111-111111111111';
    const remoteBlobId = '22222222-2222-4222-8222-222222222222';
    const localFile = new Blob(['local-data'], { type: 'text/plain' });
    await testDb.fileBlobs.put({
      id: localBlobId,
      blob: localFile,
      name: 'local.txt',
      mimeType: 'text/plain',
      size: 10,
      createdAt: '2026-12-07T00:00:00.000Z'
    });
    await createSavedItem(
      {
        url: null,
        title: 'Local File Item',
        sharedFiles: [{ blobId: localBlobId, name: 'local.txt', mimeType: 'text/plain', size: 10 }],
        source: 'paste'
      },
      testDb
    );

    const remoteItemRow = {
      id: '33333333-3333-4333-8333-333333333333',
      user_id: 'user-1',
      url: null,
      normalized_url: null,
      title: 'Remote Image Item',
      nickname: '',
      note: '',
      tags: [],
      platform: 'files',
      platform_overridden: false,
      content_type: 'file',
      domain: '',
      favicon_url: null,
      thumbnail_url: null,
      channel_or_author: null,
      description: null,
      reading_time_minutes: null,
      collection_id: null,
      shared_text: null,
      shared_files: [{ blobId: remoteBlobId, name: 'pic.png', mimeType: 'image/png', size: 11 }],
      saved_at: '2026-12-07T00:00:00.000Z',
      updated_at: '2026-12-07T00:00:00.000Z',
      is_favourite: false,
      is_archived: false,
      deleted_at: null,
      metadata_status: 'ok',
      source: 'share',
      is_hidden: false
    };

    const uploadedUrls: string[] = [];
    const fetchMock = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      if (url.includes('/rest/v1/items') && method === 'GET') {
        return new Response(JSON.stringify([remoteItemRow]), { status: 200 });
      }
      if (url.includes('/rest/v1/collections') && method === 'GET') {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/rest/v1/sync_tombstones') && method === 'GET') {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes(`/storage/v1/object/zipper-files/user-1/${localBlobId}`) && method === 'POST') {
        uploadedUrls.push(url);
        return new Response(JSON.stringify({ Key: `zipper-files/user-1/${localBlobId}` }), {
          status: 200
        });
      }
      if (
        url.includes(`/storage/v1/object/authenticated/zipper-files/user-1/${remoteBlobId}`) &&
        method === 'GET'
      ) {
        return new Response(new Blob(['remote-bytes'], { type: 'image/png' }), { status: 200 });
      }
      if (url.includes('/rest/v1/items') && method === 'POST') {
        return new Response('', { status: 201 });
      }
      return new Response('Unexpected call', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncWithCloud(session, testDb);
    expect(uploadedUrls).toHaveLength(1);
    expect(result.pushed).toBe(1);
    expect(result.pulled).toBe(2); // 1 remote item + 1 downloaded blob

    const downloadedBlob = await testDb.fileBlobs.get(remoteBlobId);
    expect(downloadedBlob?.name).toBe('pic.png');
    expect(downloadedBlob?.mimeType).toBe('image/png');
  });
});
