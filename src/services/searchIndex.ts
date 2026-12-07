import MiniSearch from 'minisearch';
import type { PlatformId } from '../config/platforms';
import type { SavedItem } from '../db/schema';
import { getLocalDayKey } from '../lib/dates';
import type { ContentType } from '../lib/url';

export interface SearchFilters {
  platform?: PlatformId | 'all';
  collectionId?: string;
  dateFrom?: string;
  dateTo?: string;
  favouritesOnly?: boolean;
  recentlyAddedDays?: number | null;
  tag?: string;
  contentType?: ContentType | 'all';
  hasNoteOnly?: boolean;
  includeArchived?: boolean;
}

interface SearchDoc {
  id: string;
  nickname: string;
  title: string;
  tags: string;
  note: string;
  url: string;
  platform: string;
  domain: string;
  channelOrAuthor: string;
}

export interface SearchHit {
  item: SavedItem;
  score: number;
  terms: string[];
}

export interface HighlightSegment {
  text: string;
  hit: boolean;
}

export function highlightMatches(text: string, terms: readonly string[]): HighlightSegment[] {
  if (!text || terms.length === 0) {
    return [{ text, hit: false }];
  }
  const cleanTerms = Array.from(
    new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2))
  ).sort((a, b) => b.length - a.length);

  if (cleanTerms.length === 0) {
    return [{ text, hit: false }];
  }

  const escaped = cleanTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(re);
  const lowerSet = new Set(cleanTerms.map((t) => t.toLowerCase()));

  return parts
    .filter((p) => p.length > 0)
    .map((part) => ({
      text: part,
      hit:
        lowerSet.has(part.toLowerCase()) ||
        cleanTerms.some((t) => part.toLowerCase().includes(t.toLowerCase()))
    }));
}

export function matchesFilters(
  item: SavedItem,
  filters: SearchFilters,
  nowMs: number = Date.now()
): boolean {
  if (item.deletedAt !== null) return false;
  if (!filters.includeArchived && item.isArchived) return false;
  if (filters.platform && filters.platform !== 'all' && item.platform !== filters.platform) {
    return false;
  }
  if (
    filters.collectionId &&
    filters.collectionId !== 'all' &&
    item.collectionId !== filters.collectionId
  ) {
    return false;
  }
  if (filters.favouritesOnly && !item.isFavourite) return false;
  if (filters.hasNoteOnly && item.note.trim().length === 0) return false;
  if (filters.tag && filters.tag !== 'all' && !item.tags.includes(filters.tag)) {
    return false;
  }
  if (
    filters.contentType &&
    filters.contentType !== 'all' &&
    item.contentType !== filters.contentType
  ) {
    return false;
  }
  if (filters.recentlyAddedDays && filters.recentlyAddedDays > 0) {
    const cutoff = nowMs - filters.recentlyAddedDays * 24 * 60 * 60 * 1000;
    if (Date.parse(item.savedAt) < cutoff) return false;
  }
  if (filters.dateFrom || filters.dateTo) {
    const day = getLocalDayKey(item.savedAt);
    if (filters.dateFrom && day < filters.dateFrom) return false;
    if (filters.dateTo && day > filters.dateTo) return false;
  }
  return true;
}

export class LibrarySearchIndex {
  private mini: MiniSearch<SearchDoc>;
  private itemsById = new Map<string, SavedItem>();

  constructor(items: readonly SavedItem[] = []) {
    this.mini = new MiniSearch<SearchDoc>({
      fields: [
        'nickname',
        'title',
        'tags',
        'note',
        'channelOrAuthor',
        'platform',
        'domain',
        'url'
      ],
      storeFields: ['id'],
      searchOptions: {
        prefix: true,
        fuzzy: 0.2,
        combineWith: 'AND',
        boost: {
          nickname: 5,
          title: 3.5,
          tags: 2.5,
          note: 1.8,
          channelOrAuthor: 1.4,
          platform: 1.2,
          domain: 1.1,
          url: 1
        }
      }
    });
    this.rebuild(items);
  }

  rebuild(items: readonly SavedItem[]): void {
    this.mini.removeAll();
    this.itemsById.clear();
    const docs: SearchDoc[] = [];

    for (const item of items) {
      if (item.deletedAt !== null) continue;
      this.itemsById.set(item.id, item);
      docs.push({
        id: item.id,
        nickname: item.nickname,
        title: item.title,
        tags: item.tags.join(' '),
        note: item.note,
        url: item.url ?? '',
        platform: item.platform,
        domain: item.domain,
        channelOrAuthor: item.channelOrAuthor ?? ''
      });
    }

    this.mini.addAll(docs);
  }

  search(
    query: string,
    filters: SearchFilters = {},
    nowMs: number = Date.now()
  ): SearchHit[] {
    const trimmed = query.trim();

    if (!trimmed) {
      const results: SearchHit[] = [];
      for (const item of this.itemsById.values()) {
        if (matchesFilters(item, filters, nowMs)) {
          results.push({ item, score: 0, terms: [] });
        }
      }
      return results.sort((a, b) => b.item.savedAt.localeCompare(a.item.savedAt));
    }

    let raw = this.mini.search(trimmed);
    if (raw.length === 0 && trimmed.includes(' ')) {
      raw = this.mini.search(trimmed, { combineWith: 'OR' });
    }

    const queryTokens = trimmed.split(/\s+/).filter(Boolean);
    const out: SearchHit[] = [];
    for (const hit of raw) {
      const item = this.itemsById.get(String(hit.id));
      if (!item || !matchesFilters(item, filters, nowMs)) continue;
      out.push({
        item,
        score: hit.score,
        terms: Array.from(new Set([...hit.terms, ...queryTokens]))
      });
    }
    return out;
  }
}
