import type { PlatformId } from '../config/platforms';
import { db, type ZipperDatabase } from '../db/database';
import {
  createCollection,
  createSavedItem,
  findDuplicateByUrl,
  updateSavedItem
} from '../db/repository';
import type { Collection, SavedItem } from '../db/schema';
import { sanitizeInlineText, sanitizeMultilineText, stripHtmlTags } from './sanitize';
import { normalizeUrl, validateHttpUrl } from './url';

export interface ZipperBackupPayload {
  format: 'zipper-backup';
  version: number;
  exportedAt: string;
  collections: Collection[];
  items: SavedItem[];
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function exportAsJson(items: readonly SavedItem[], collections: readonly Collection[]): string {
  const payload: ZipperBackupPayload = {
    format: 'zipper-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    collections: [...collections],
    items: [...items]
  };
  return JSON.stringify(payload, null, 2);
}

export function exportAsCsv(items: readonly SavedItem[]): string {
  const headers = [
    'id',
    'url',
    'title',
    'nickname',
    'platform',
    'contentType',
    'tags',
    'note',
    'collectionId',
    'isFavourite',
    'isArchived',
    'savedAt'
  ];
  const lines = [headers.join(',')];
  for (const item of items) {
    lines.push(
      [
        item.id,
        item.url ?? '',
        item.title,
        item.nickname,
        item.platform,
        item.contentType,
        item.tags.join(';'),
        item.note,
        item.collectionId ?? '',
        String(item.isFavourite),
        String(item.isArchived),
        item.savedAt
      ]
        .map((cell) => escapeCsvCell(cell))
        .join(',')
    );
  }
  return lines.join('\r\n');
}

export function exportAsNetscapeHtml(
  items: readonly SavedItem[],
  collections: readonly Collection[]
): string {
  const byCollection = new Map<string, SavedItem[]>();
  const uncollected: SavedItem[] = [];

  for (const item of items) {
    if (!item.url || item.deletedAt !== null) continue;
    if (item.collectionId) {
      const list = byCollection.get(item.collectionId) ?? [];
      list.push(item);
      byCollection.set(item.collectionId, list);
    } else {
      uncollected.push(item);
    }
  }

  const lines: string[] = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>ZIPPER Bookmarks</TITLE>',
    '<H1>ZIPPER Bookmarks</H1>',
    '<DL><p>'
  ];

  const emitItem = (item: SavedItem, indent: string) => {
    if (!item.url) return;
    const addDate = Math.floor(Date.parse(item.savedAt) / 1000) || Math.floor(Date.now() / 1000);
    const label = escapeHtmlAttr(item.nickname || item.title || item.domain);
    const href = escapeHtmlAttr(item.url);
    const tagsAttr = item.tags.length > 0 ? ` TAGS="${escapeHtmlAttr(item.tags.join(','))}"` : '';
    lines.push(`${indent}<DT><A HREF="${href}" ADD_DATE="${String(addDate)}"${tagsAttr}>${label}</A>`);
    if (item.note) {
      lines.push(`${indent}<DD>${escapeHtmlAttr(item.note)}`);
    }
  };

  for (const col of collections) {
    const colItems = byCollection.get(col.id);
    if (!colItems || colItems.length === 0) continue;
    lines.push(`  <DT><H3>${escapeHtmlAttr(col.name)}</H3>`);
    lines.push('  <DL><p>');
    for (const item of colItems) {
      emitItem(item, '    ');
    }
    lines.push('  </DL><p>');
  }

  for (const item of uncollected) {
    emitItem(item, '  ');
  }

  lines.push('</DL><p>');
  return lines.join('\n');
}

export interface ParsedImportEntry {
  url: string | null;
  normalizedUrl: string | null;
  title: string;
  nickname: string;
  note: string;
  tags: string[];
  collectionName?: string;
  platform?: PlatformId;
  isFavourite?: boolean;
  isArchived?: boolean;
  savedAt?: string;
}

export interface ImportPreview {
  entries: ParsedImportEntry[];
  duplicateIndexes: number[];
  invalidCount: number;
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText.charAt(i);
    if (inQuotes) {
      if (ch === '"' && csvText.charAt(i + 1) === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && csvText.charAt(i + 1) === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export function parseImportContent(
  rawText: string,
  fileName = ''
): { entries: ParsedImportEntry[]; invalidCount: number } {
  const trimmed = rawText.trim();
  const entries: ParsedImportEntry[] = [];
  let invalidCount = 0;

  if (trimmed.startsWith('{') || trimmed.startsWith('[') || fileName.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const rawItems = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : [];
    const colMap = new Map<string, string>();
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { collections?: unknown }).collections)
    ) {
      for (const c of (parsed as { collections: Array<{ id?: string; name?: string }> }).collections) {
        if (typeof c.id === 'string' && typeof c.name === 'string') {
          colMap.set(c.id, sanitizeInlineText(c.name, 80));
        }
      }
    }

    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') {
        invalidCount += 1;
        continue;
      }
      const obj = raw as Record<string, unknown>;
      const rawUrl = typeof obj.url === 'string' ? obj.url : '';
      const validUrl = rawUrl ? validateHttpUrl(rawUrl) : null;
      if (rawUrl && !validUrl) {
        invalidCount += 1;
        continue;
      }
      const note = sanitizeMultilineText(obj.note ?? '', 5000);
      if (!validUrl && !note) {
        invalidCount += 1;
        continue;
      }
      entries.push({
        url: validUrl,
        normalizedUrl: validUrl ? normalizeUrl(validUrl) : null,
        title: sanitizeInlineText(obj.title ?? '', 300),
        nickname: sanitizeInlineText(obj.nickname ?? '', 200),
        note,
        tags: Array.isArray(obj.tags)
          ? obj.tags.filter((t): t is string => typeof t === 'string').slice(0, 20)
          : [],
        collectionName:
          typeof obj.collectionId === 'string' ? colMap.get(obj.collectionId) : undefined,
        isFavourite: Boolean(obj.isFavourite),
        isArchived: Boolean(obj.isArchived),
        savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : undefined
      });
    }
    return { entries, invalidCount };
  }

  if (/NETSCAPE-Bookmark-file-1|<a\s+href=/i.test(trimmed) || fileName.toLowerCase().endsWith('.html')) {
    const linkRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(trimmed)) !== null) {
      const attrsRaw = m[1] ?? '';
      const label = sanitizeInlineText(stripHtmlTags(m[2] ?? ''), 300);
      const hrefMatch = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrsRaw);
      const tagsMatch = /tags\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrsRaw);
      const rawHref = hrefMatch?.[1] ?? hrefMatch?.[2] ?? '';
      const validUrl = validateHttpUrl(rawHref);
      if (!validUrl) {
        invalidCount += 1;
        continue;
      }
      const tagsRaw = tagsMatch?.[1] ?? tagsMatch?.[2] ?? '';
      const tags = tagsRaw
        .split(',')
        .map((t) => sanitizeInlineText(t, 40).toLowerCase())
        .filter(Boolean);
      entries.push({
        url: validUrl,
        normalizedUrl: normalizeUrl(validUrl),
        title: label || validUrl,
        nickname: '',
        note: '',
        tags
      });
    }
    return { entries, invalidCount };
  }

  // CSV fallback
  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) {
    return { entries, invalidCount };
  }
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const idxOf = (name: string) => header.indexOf(name);
  const urlCol = idxOf('url');
  const titleCol = idxOf('title');
  const nickCol = idxOf('nickname');
  const noteCol = idxOf('note');
  const tagsCol = idxOf('tags');

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i] ?? [];
    const rawUrl = urlCol >= 0 ? (r[urlCol] ?? '').trim() : '';
    const validUrl = rawUrl ? validateHttpUrl(rawUrl) : null;
    if (rawUrl && !validUrl) {
      invalidCount += 1;
      continue;
    }
    const note = noteCol >= 0 ? sanitizeMultilineText(r[noteCol] ?? '', 5000) : '';
    if (!validUrl && !note) {
      invalidCount += 1;
      continue;
    }
    const rawTags = tagsCol >= 0 ? (r[tagsCol] ?? '') : '';
    entries.push({
      url: validUrl,
      normalizedUrl: validUrl ? normalizeUrl(validUrl) : null,
      title: titleCol >= 0 ? sanitizeInlineText(r[titleCol] ?? '', 300) : '',
      nickname: nickCol >= 0 ? sanitizeInlineText(r[nickCol] ?? '', 200) : '',
      note,
      tags: rawTags
        .split(/[;,]/)
        .map((t) => sanitizeInlineText(t, 40).toLowerCase())
        .filter(Boolean)
    });
  }

  return { entries, invalidCount };
}

export async function previewImport(
  rawText: string,
  fileName = '',
  database: ZipperDatabase = db
): Promise<ImportPreview> {
  const { entries, invalidCount } = parseImportContent(rawText, fileName);
  const duplicateIndexes: number[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry?.url) {
      const existing = await findDuplicateByUrl(entry.url, true, database);
      if (existing) duplicateIndexes.push(i);
    }
  }

  return { entries, duplicateIndexes, invalidCount };
}

export async function commitImport(
  preview: ImportPreview,
  duplicatePolicy: 'skip' | 'update' | 'keep-both',
  database: ZipperDatabase = db
): Promise<{ created: number; updated: number; skipped: number }> {
  const dupSet = new Set(preview.duplicateIndexes);
  const existingCols = await database.collections.filter((c) => c.deletedAt === null).toArray();
  const colByName = new Map(existingCols.map((c) => [c.name.toLowerCase(), c.id]));

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (let i = 0; i < preview.entries.length; i += 1) {
    const entry = preview.entries[i];
    if (!entry) continue;

    if (dupSet.has(i) && entry.url) {
      if (duplicatePolicy === 'skip') {
        skipped += 1;
        continue;
      }
      if (duplicatePolicy === 'update') {
        const existing = await findDuplicateByUrl(entry.url, true, database);
        if (existing) {
          await updateSavedItem(
            existing.id,
            {
              nickname: entry.nickname || existing.nickname,
              note: entry.note || existing.note,
              tags: Array.from(new Set([...existing.tags, ...entry.tags]))
            },
            database
          );
          updated += 1;
          continue;
        }
      }
    }

    let collectionId: string | null = null;
    if (entry.collectionName) {
      const key = entry.collectionName.toLowerCase();
      const foundId = colByName.get(key);
      if (foundId) {
        collectionId = foundId;
      } else {
        const createdCol = await createCollection(
          { name: entry.collectionName, icon: 'collections', colour: '#FFFFFF' },
          database
        );
        colByName.set(key, createdCol.id);
        collectionId = createdCol.id;
      }
    }

    const saved = await createSavedItem(
      {
        url: entry.url,
        title: entry.title || undefined,
        nickname: entry.nickname,
        note: entry.note,
        tags: entry.tags,
        collectionId,
        source: 'import'
      },
      database
    );
    if (entry.isFavourite || entry.isArchived) {
      await updateSavedItem(
        saved.id,
        {
          isFavourite: Boolean(entry.isFavourite),
          isArchived: Boolean(entry.isArchived)
        },
        database
      );
    }
    created += 1;
  }

  return { created, updated, skipped };
}
