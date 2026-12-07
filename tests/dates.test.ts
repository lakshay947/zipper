import { describe, expect, it } from 'vitest';
import type { SavedItem } from '../src/db/schema';
import {
  daysRemainingInTrash,
  formatDayHeading,
  getLocalDayKey,
  groupItemsByLocalDay
} from '../src/lib/dates';

function makeItem(id: string, savedAt: string): SavedItem {
  return {
    id,
    url: 'https://example.com',
    normalizedUrl: 'https://example.com',
    title: `Item ${id}`,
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
    savedAt,
    updatedAt: savedAt,
    isFavourite: false,
    isArchived: false,
    deletedAt: null,
    metadataStatus: 'ok',
    metadataRetryCount: 0,
    source: 'paste'
  };
}

describe('Local-timezone date grouping and trash retention', () => {
  it('Handles UTC midnight boundary correctly in Asia/Kolkata (+05:30)', () => {
    // 2026-12-03T19:00:00Z is 2026-12-04 00:30:00 in Asia/Kolkata
    const iso = '2026-12-03T19:00:00.000Z';
    expect(getLocalDayKey(iso, 'UTC')).toBe('2026-12-03');
    expect(getLocalDayKey(iso, 'Asia/Kolkata')).toBe('2026-12-04');
  });

  it('Handles negative UTC offset midnight boundary in America/New_York', () => {
    // 2026-12-04T03:30:00Z is 2026-12-03 22:30:00 EST
    const iso = '2026-12-04T03:30:00.000Z';
    expect(getLocalDayKey(iso, 'UTC')).toBe('2026-12-04');
    expect(getLocalDayKey(iso, 'America/New_York')).toBe('2026-12-03');
  });

  it('Formats TODAY, YESTERDAY, and older local date headings', () => {
    const now = new Date('2026-12-04T10:00:00.000Z');
    expect(formatDayHeading('2026-12-04', now, 'UTC')).toBe('TODAY — 4 December 2026');
    expect(formatDayHeading('2026-12-03', now, 'UTC')).toBe('YESTERDAY — 3 December 2026');
    expect(formatDayHeading('2026-12-02', now, 'UTC')).toBe('2 December 2026');
  });

  it('Groups and sorts items by local day newest-first and oldest-first', () => {
    const now = new Date('2026-12-04T15:00:00.000Z');
    const items = [
      makeItem('1', '2026-12-02T12:00:00.000Z'),
      makeItem('2', '2026-12-04T09:00:00.000Z'),
      makeItem('3', '2026-12-03T20:00:00.000Z') // 2026-12-04 01:30 in IST!
    ];

    const istGroups = groupItemsByLocalDay(items, 'newest', now, 'Asia/Kolkata');
    expect(istGroups).toHaveLength(2);
    expect(istGroups[0]?.heading).toBe('TODAY — 4 December 2026');
    expect(istGroups[0]?.items.map((i) => i.id)).toEqual(['2', '3']);
    expect(istGroups[1]?.heading).toBe('2 December 2026');

    const oldest = groupItemsByLocalDay(items, 'oldest', now, 'UTC');
    expect(oldest[0]?.dayKey).toBe('2026-12-02');
  });

  it('Calculates remaining retention days in Recently Deleted', () => {
    const nowMs = Date.parse('2026-12-10T00:00:00.000Z');
    expect(daysRemainingInTrash('2026-12-09T00:00:00.000Z', nowMs)).toBe(29);
    expect(daysRemainingInTrash('2026-11-10T00:00:00.000Z', nowMs)).toBe(0);
  });
});
