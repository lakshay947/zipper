import type { SavedItem } from '../db/schema';

export const TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getLocalDayKey(isoUtc: string, timeZone?: string): string {
  const date = new Date(isoUtc);
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function formatLongLocalDate(dayKey: string): string {
  const [yStr, mStr, dStr] = dayKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const utcMidday = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(utcMidday);
}

export function formatDayHeading(
  dayKey: string,
  now: Date = new Date(),
  timeZone?: string
): string {
  const todayKey = getLocalDayKey(now.toISOString(), timeZone);
  const yesterdayDate = new Date(now.getTime() - MS_PER_DAY);
  const yesterdayKey = getLocalDayKey(yesterdayDate.toISOString(), timeZone);
  const formatted = formatLongLocalDate(dayKey);

  if (dayKey === todayKey) return `TODAY — ${formatted}`;
  if (dayKey === yesterdayKey) return `YESTERDAY — ${formatted}`;
  return formatted;
}

export function formatExactLocalDateTime(isoUtc: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone
  }).format(new Date(isoUtc));
}

export interface DayGroup {
  dayKey: string;
  heading: string;
  items: SavedItem[];
}

export function groupItemsByLocalDay(
  items: readonly SavedItem[],
  sortOrder: 'newest' | 'oldest' = 'newest',
  now: Date = new Date(),
  timeZone?: string
): DayGroup[] {
  const sorted = [...items].sort((a, b) =>
    sortOrder === 'newest'
      ? b.savedAt.localeCompare(a.savedAt)
      : a.savedAt.localeCompare(b.savedAt)
  );

  const groupsMap = new Map<string, SavedItem[]>();
  for (const item of sorted) {
    const key = getLocalDayKey(item.savedAt, timeZone);
    const list = groupsMap.get(key);
    if (list) {
      list.push(item);
    } else {
      groupsMap.set(key, [item]);
    }
  }

  const out: DayGroup[] = [];
  for (const [dayKey, dayItems] of groupsMap.entries()) {
    out.push({
      dayKey,
      heading: formatDayHeading(dayKey, now, timeZone),
      items: dayItems
    });
  }
  return out;
}

export function collectSavedDayKeys(
  items: readonly SavedItem[],
  timeZone?: string
): Set<string> {
  const set = new Set<string>();
  for (const item of items) {
    set.add(getLocalDayKey(item.savedAt, timeZone));
  }
  return set;
}

export function daysRemainingInTrash(
  deletedAtIso: string | null,
  nowMs: number = Date.now()
): number {
  if (!deletedAtIso) return TRASH_RETENTION_DAYS;
  const deletedMs = Date.parse(deletedAtIso);
  if (!Number.isFinite(deletedMs)) return TRASH_RETENTION_DAYS;
  const expiresMs = deletedMs + TRASH_RETENTION_DAYS * MS_PER_DAY;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / MS_PER_DAY));
}
