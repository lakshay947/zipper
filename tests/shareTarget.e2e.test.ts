// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  Object.assign(globalThis, { self: globalThis });
});
import 'fake-indexeddb/auto';
import { Route, Router } from 'workbox-routing';
import { ZipperDatabase } from '../src/db/database';
import {
  createSavedItem,
  deletePendingShare,
  findDuplicateByUrl,
  getPendingShare,
  purgeExpiredPendingShares
} from '../src/db/repository';
import { handleShareTargetRequest } from '../src/lib/shareTargetHandler';
import { extractShareUrls } from '../src/lib/url';

const openedDbs: ZipperDatabase[] = [];

function makeTestDb(): ZipperDatabase {
  const db = new ZipperDatabase(`zipper-test-${Math.random().toString(36).slice(2)}`);
  openedDbs.push(db);
  return db;
}

function getPendingIdFromResponse(res: Response): string {
  const location = res.headers.get('Location') ?? '';
  const pendingId = new URL(`https://zipper.app${location}`).searchParams.get('pending');
  if (!pendingId) {
    throw new Error(`Missing pending id in redirect location: ${location}`);
  }
  return pendingId;
}

afterEach(async () => {
  while (openedDbs.length > 0) {
    const d = openedDbs.pop();
    if (d) {
      d.close();
      await d.delete();
    }
  }
});

describe('Simulated POST /share-target E2E flow', () => {
  it('Handles YouTube share in text field -> IndexedDB -> 303 redirect -> SavedItem + duplicate check', async () => {
    const testDb = makeTestDb();
    const form = new FormData();
    form.set('title', 'Cool Video');
    form.set('text', 'Watch this https://youtu.be/dQw4w9WgXcQ?si=abc123!');
    form.set('url', '');

    const req = new Request('https://zipper.app/share-target', {
      method: 'POST',
      body: form
    });
    const res = await handleShareTargetRequest(req, testDb);

    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toMatch(/^\/save\?pending=/);

    const pendingId = getPendingIdFromResponse(res);
    const pending = await getPendingShare(pendingId, testDb);
    expect(pending).not.toBeNull();
    expect(pending?.title).toBe('Cool Video');

    const extracted = extractShareUrls({
      url: pending?.url,
      text: pending?.text,
      title: pending?.title
    });
    expect(extracted.primaryUrl).toBe('https://youtu.be/dQw4w9WgXcQ?si=abc123');

    const item = await createSavedItem(
      {
        url: extracted.primaryUrl,
        title: pending?.title,
        sharedText: extracted.sharedText,
        source: 'share'
      },
      testDb
    );
    await deletePendingShare(pendingId, false, testDb);

    expect(item.platform).toBe('youtube');
    expect(item.normalizedUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(item.thumbnailUrl).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(item.metadataStatus).toBe('pending');

    const dup = await findDuplicateByUrl(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&utm_source=test',
      true,
      testDb
    );
    expect(dup?.id).toBe(item.id);
  });

  it('Handles file share -> stores blob -> attaches to SavedItem', async () => {
    const testDb = makeTestDb();
    const form = new FormData();
    form.set('title', 'Receipt');
    form.append('files', new File(['%PDF-1.4 content'], 'receipt.pdf', { type: 'application/pdf' }));

    const res = await handleShareTargetRequest(
      new Request('https://zipper.app/share-target', { method: 'POST', body: form }),
      testDb
    );
    expect(res.status).toBe(303);

    const pendingId = getPendingIdFromResponse(res);
    const pending = await getPendingShare(pendingId, testDb);
    expect(pending?.fileRefs).toHaveLength(1);
    expect(pending?.fileRefs[0]?.name).toBe('receipt.pdf');

    const item = await createSavedItem(
      {
        url: null,
        title: pending?.title,
        sharedFiles: pending?.fileRefs,
        source: 'share'
      },
      testDb
    );
    expect(item.platform).toBe('other');
    expect(item.contentType).toBe('file');
    expect(item.sharedFiles).toHaveLength(1);

    const firstFile = item.sharedFiles[0];
    if (!firstFile) throw new Error('Expected stored file reference');
    const storedBlob = await testDb.fileBlobs.get(firstFile.blobId);
    expect(storedBlob?.name).toBe('receipt.pdf');
  });

  it('Surfaces unsupported file error visibly without discarding text', async () => {
    const testDb = makeTestDb();
    const form = new FormData();
    form.set('title', 'Mixed share');
    form.set('text', 'https://reddit.com/r/typescript');
    form.append('files', new File(['bad'], 'script.exe', { type: 'application/x-msdownload' }));

    const res = await handleShareTargetRequest(
      new Request('https://zipper.app/share-target', { method: 'POST', body: form }),
      testDb
    );
    const pendingId = getPendingIdFromResponse(res);
    const pending = await getPendingShare(pendingId, testDb);
    expect(pending?.errors).toHaveLength(1);
    expect(pending?.errors[0]).toContain('Unsupported file type');
    expect(pending?.text).toBe('https://reddit.com/r/typescript');
  });

  it('Expires unsaved pending shares after 24 hours and cleans orphan blobs', async () => {
    const testDb = makeTestDb();
    const form = new FormData();
    form.set('title', 'Old share');
    form.append('files', new File(['hello'], 'note.txt', { type: 'text/plain' }));

    const res = await handleShareTargetRequest(
      new Request('https://zipper.app/share-target', { method: 'POST', body: form }),
      testDb
    );
    const pendingId = getPendingIdFromResponse(res);
    const pending = await getPendingShare(pendingId, testDb);
    const blobId = pending?.fileRefs[0]?.blobId;
    if (!blobId) throw new Error('Expected stored pending file blob');

    await testDb.pendingShares.update(pendingId, {
      expiresAt: new Date(Date.now() - 1000).toISOString()
    });

    const purged = await purgeExpiredPendingShares(testDb);
    expect(purged).toBe(1);
    expect(await getPendingShare(pendingId, testDb)).toBeNull();
    expect(await testDb.fileBlobs.get(blobId)).toBeUndefined();
  });

  it('Matches POST /share-target through Workbox Router when method POST is explicitly passed', async () => {
    const testDb = makeTestDb();
    const router = new Router();
    router.registerRoute(
      new Route(
        ({ url }) => url.pathname === '/share-target',
        ({ request }) => handleShareTargetRequest(request, testDb),
        'POST'
      )
    );

    const form = new FormData();
    form.set('title', 'Router Test');
    form.set('url', 'https://example.com/post');
    const req = new Request('https://zipper.app/share-target', { method: 'POST', body: form });
    const event = { request: req } as unknown as ExtendableEvent;
    const match = router.findMatchingRoute({
      event,
      request: req,
      sameOrigin: true,
      url: new URL(req.url)
    });

    expect(match.route).toBeDefined();
    const res = await match.route?.handler.handle({
      event,
      request: req,
      url: new URL(req.url),
      params: match.params
    });
    expect(res?.status).toBe(303);
    expect(res?.headers.get('Location')).toMatch(/^\/save\?pending=/);
  });
});
