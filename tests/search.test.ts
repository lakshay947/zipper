import { describe, expect, it } from 'vitest';
import type { SavedItem } from '../src/db/schema';
import { highlightMatches, LibrarySearchIndex } from '../src/services/searchIndex';

function makeSearchItem(partial: Partial<SavedItem> & { id: string }): SavedItem {
  return {
    url: 'https://example.com',
    normalizedUrl: 'https://example.com',
    title: 'Untitled',
    nickname: '',
    note: '',
    tags: [],
    platform: 'websites',
    platformOverridden: false,
    contentType: 'link',
    domain: 'example.com',
    faviconUrl: null,
    thumbnailUrl: null,
    channelOrAuthor: null,
    description: null,
    readingTimeMinutes: null,
    collectionId: null,
    sharedText: null,
    sharedFiles: [],
    savedAt: '2026-12-04T10:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
    isFavourite: false,
    isArchived: false,
    deletedAt: null,
    metadataStatus: 'ok',
    metadataRetryCount: 0,
    source: 'paste',
    ...partial
  };
}

describe('Client-side MiniSearch ranking & filtering', () => {
  it('Ranks nickname matches higher than title, tags, note, and url', () => {
    const idx = new LibrarySearchIndex([
      makeSearchItem({
        id: 'url-match',
        title: 'General page',
        url: 'https://example.com/design-system'
      }),
      makeSearchItem({
        id: 'title-match',
        title: 'Design tokens reference'
      }),
      makeSearchItem({
        id: 'nick-match',
        nickname: 'Design System',
        title: 'External site'
      })
    ]);

    const hits = idx.search('design');
    expect(hits.map((h) => h.item.id)).toEqual([
      'nick-match',
      'title-match',
      'url-match'
    ]);
  });

  it('Supports fuzzy matching and excludes archived unless requested', () => {
    const idx = new LibrarySearchIndex([
      makeSearchItem({ id: 'active', title: 'TypeScript Handbook' }),
      makeSearchItem({
        id: 'archived',
        title: 'TypeScript Patterns',
        isArchived: true
      })
    ]);

    const defaultHits = idx.search('Typescrpt');
    expect(defaultHits.map((h) => h.item.id)).toEqual(['active']);

    const withArchived = idx.search('Typescrpt', { includeArchived: true });
    expect(withArchived.map((h) => h.item.id)).toEqual(['active', 'archived']);
  });

  it('Filters by platform, favourites, tags, and has-note', () => {
    const idx = new LibrarySearchIndex([
      makeSearchItem({
        id: '1',
        platform: 'youtube',
        isFavourite: true,
        tags: ['rust'],
        note: 'Watch later'
      }),
      makeSearchItem({
        id: '2',
        platform: 'youtube',
        isFavourite: false,
        tags: ['go']
      })
    ]);

    expect(
      idx.search('', { platform: 'youtube', favouritesOnly: true, tag: 'rust', hasNoteOnly: true })
        .map((h) => h.item.id)
    ).toEqual(['1']);
  });

  it('Splits highlighted text segments cleanly without HTML injection', () => {
    const segments = highlightMatches('ZIPPER Design Tokens', ['design']);
    expect(segments).toEqual([
      { text: 'ZIPPER ', hit: false },
      { text: 'Design', hit: true },
      { text: ' Tokens', hit: false }
    ]);
  });
});
