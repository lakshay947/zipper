// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { ZipperDatabase } from '../src/db/database';
import { createCollection, createSavedItem, listAllActiveItems } from '../src/db/repository';
import {
  commitImport,
  exportAsCsv,
  exportAsJson,
  exportAsNetscapeHtml,
  parseImportContent,
  previewImport
} from '../src/lib/transfer';

const dbs: ZipperDatabase[] = [];
function makeDb(): ZipperDatabase {
  const d = new ZipperDatabase(`zipper-transfer-${Math.random().toString(36).slice(2)}`);
  dbs.push(d);
  return d;
}

afterEach(async () => {
  while (dbs.length > 0) {
    const d = dbs.pop();
    if (d) {
      d.close();
      await d.delete();
    }
  }
});

describe('Export & Import round-trip and security', () => {
  it('Exports JSON, CSV, and Netscape HTML and rejects javascript: URLs on import', async () => {
    const testDb = makeDb();
    const col = await createCollection(
      { name: 'Reading', icon: 'article', colour: '#FFFFFF' },
      testDb
    );
    const item = await createSavedItem(
      {
        url: 'https://example.com/post?utm_source=x',
        title: 'Great Post',
        nickname: 'My Read',
        note: 'Key quote, with comma',
        tags: ['reading', 'web'],
        collectionId: col.id,
        source: 'paste'
      },
      testDb
    );

    const json = exportAsJson([item], [col]);
    const csv = exportAsCsv([item]);
    const html = exportAsNetscapeHtml([item], [col]);

    expect(csv).toContain('"Key quote, with comma"');
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>');
    expect(html).toContain('H3>Reading</H3>');

    const htmlWithBad = `${html}\n<DT><A HREF="javascript:alert(1)">Evil</A>`;
    const parsedHtml = parseImportContent(htmlWithBad, 'bookmarks.html');
    expect(parsedHtml.entries).toHaveLength(1);
    expect(parsedHtml.invalidCount).toBe(1);

    const preview = await previewImport(json, 'backup.json', testDb);
    expect(preview.entries).toHaveLength(1);
    expect(preview.duplicateIndexes).toEqual([0]);

    const skipped = await commitImport(preview, 'skip', testDb);
    expect(skipped).toEqual({ created: 0, updated: 0, skipped: 1 });

    const kept = await commitImport(preview, 'keep-both', testDb);
    expect(kept.created).toBe(1);
    expect(await listAllActiveItems(testDb)).toHaveLength(2);
  });
});
