import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { getPlatformMeta } from '../config/platforms';
import type { PlatformId } from '../config/platforms';
import type { Collection, SavedItem } from '../db/schema';
import {
  collectSavedDayKeys,
  getLocalDayKey,
  groupItemsByLocalDay
} from '../lib/dates';
import { BulkActionBar } from '../components/BulkActionBar';
import { CalendarPicker } from '../components/CalendarPicker';
import { Icon } from '../components/Icons';

interface AllSavedPageProps {
  items: SavedItem[];
  collections: Collection[];
  defaultSort: 'newest' | 'oldest';
  onOpenDetail: (item: SavedItem) => void;
  onBulkUpdate: (ids: string[], patch: Partial<SavedItem>) => Promise<void>;
  onDelete: (item: SavedItem) => Promise<void>;
  onToggleFavourite: (item: SavedItem) => Promise<void>;
  onOpenSave: () => void;
}

type VirtualRow =
  | { type: 'header'; dayKey: string; heading: string; count: number }
  | { type: 'item'; dayKey: string; heading: string; item: SavedItem };

export function AllSavedPage({
  items,
  collections,
  defaultSort,
  onOpenDetail,
  onBulkUpdate,
  onDelete,
  onToggleFavourite,
  onOpenSave
}: AllSavedPageProps) {
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>(defaultSort);
  const [inPageQuery, setInPageQuery] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [failedThumbIds, setFailedThumbIds] = useState<Set<string>>(new Set());
  const scrollParentRef = useRef<HTMLDivElement | null>(null);

  const markedDays = useMemo(() => collectSavedDayKeys(items), [items]);

  const filteredItems = useMemo(() => {
    const q = inPageQuery.trim().toLowerCase();
    return items.filter((item) => {
      const day = getLocalDayKey(item.savedAt);
      if (selectedDay && day !== selectedDay) return false;
      if (rangeStart && day < rangeStart) return false;
      if (rangeEnd && day > rangeEnd) return false;
      if (q) {
        const hay = `${item.nickname} ${item.title} ${item.note} ${item.url ?? ''} ${item.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inPageQuery, items, rangeEnd, rangeStart, selectedDay]);

  const groups = useMemo(
    () => groupItemsByLocalDay(filteredItems, sortOrder),
    [filteredItems, sortOrder]
  );

  const rows = useMemo<VirtualRow[]>(() => {
    const out: VirtualRow[] = [];
    for (const g of groups) {
      out.push({
        type: 'header',
        dayKey: g.dayKey,
        heading: g.heading,
        count: g.items.length
      });
      for (const item of g.items) {
        out.push({
          type: 'item',
          dayKey: g.dayKey,
          heading: g.heading,
          item
        });
      }
    }
    return out;
  }, [groups]);

  // TanStack Virtual intentionally manages its own imperative cache; disable compiler memoization check here.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: (index) => (rows[index]?.type === 'header' ? 40 : 88),
    overscan: 8
  });

  const virtualItems = virtualizer.getVirtualItems();
  const topVisibleRow = virtualItems[0] ? rows[virtualItems[0].index] : rows[0];
  const stickyDayHeader = topVisibleRow
    ? {
        heading: topVisibleRow.heading,
        count:
          groups.find((g) => g.dayKey === topVisibleRow.dayKey)?.items.length ?? 0
      }
    : null;

  const jumpToDay = (dayKey: string | null) => {
    setSelectedDay(dayKey);
    if (dayKey) {
      const idx = rows.findIndex((r) => r.dayKey === dayKey);
      if (idx >= 0) {
        virtualizer.scrollToIndex(idx, { align: 'start' });
      }
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedArray = Array.from(selectedIds);

  return (
    <section aria-labelledby="all-saved-heading">
      <header className="page-header">
        <div>
          <h1 id="all-saved-heading" className="page-title">
            All Saved
          </h1>
          <p className="page-subtitle">
            {filteredItems.length} item{filteredItems.length === 1 ? '' : 's'} grouped by local day
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            className="btn"
            aria-pressed={calendarOpen}
            onClick={() => {
              setCalendarOpen((o) => !o);
            }}
          >
            <Icon name="calendar" size={16} />
            <span>{selectedDay ? selectedDay : 'Calendar'}</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => {
              setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'));
            }}
          >
            <Icon name="filter" size={16} />
            <span>{sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}</span>
          </button>

          <button
            type="button"
            className="btn"
            aria-pressed={selectMode}
            onClick={() => {
              setSelectMode((s) => !s);
              setSelectedIds(new Set());
            }}
          >
            <Icon name="check" size={16} />
            <span>{selectMode ? 'Done' : 'Select'}</span>
          </button>
        </div>
      </header>

      <div className="toolbar-row">
        <input
          type="search"
          className="input"
          aria-label="Filter All Saved"
          placeholder="Filter timeline by title, nickname, tag, or URL..."
          value={inPageQuery}
          onChange={(e) => {
            setInPageQuery(e.target.value);
          }}
        />
      </div>

      {calendarOpen && (
        <CalendarPicker
          markedDays={markedDays}
          selectedDay={selectedDay}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          onSelectDay={jumpToDay}
          onChangeRange={(s, e) => {
            setRangeStart(s);
            setRangeEnd(e);
          }}
          onClose={() => {
            setCalendarOpen(false);
          }}
        />
      )}

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedArray.length}
          totalCount={filteredItems.length}
          collections={collections}
          onSelectAll={() => {
            setSelectedIds(new Set(filteredItems.map((i) => i.id)));
          }}
          onClearSelection={() => {
            setSelectedIds(new Set());
          }}
          onMoveCollection={(colId) => {
            void onBulkUpdate(selectedArray, { collectionId: colId });
            setSelectedIds(new Set());
          }}
          onMovePlatform={(platform: PlatformId) => {
            void onBulkUpdate(selectedArray, { platform, platformOverridden: true });
            setSelectedIds(new Set());
          }}
          onFavouriteAll={() => {
            void onBulkUpdate(selectedArray, { isFavourite: true });
            setSelectedIds(new Set());
          }}
          onArchiveAll={() => {
            void onBulkUpdate(selectedArray, { isArchived: true });
            setSelectedIds(new Set());
          }}
          onDeleteAll={() => {
            void onBulkUpdate(selectedArray, { deletedAt: new Date().toISOString() });
            setSelectedIds(new Set());
          }}
        />
      )}

      {rows.length === 0 ? (
        <div className="empty-state">
          <Icon name="all" size={24} />
          <h2>No saved items match</h2>
          <p>Save a link, video, post, note, or file, or clear active date filters.</p>
          <button type="button" className="btn btn--primary" onClick={onOpenSave}>
            <Icon name="plus" size={16} />
            <span>Save Link</span>
          </button>
        </div>
      ) : (
        <div
          ref={scrollParentRef}
          className="virtual-scroll"
          role="list"
          aria-label="Chronological saved items"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const container = scrollParentRef.current;
            if (!container) return;
            const focusables = Array.from(
              container.querySelectorAll<HTMLElement>('[data-row-focus="1"]')
            );
            const idx = focusables.indexOf(document.activeElement as HTMLElement);
            if (idx === -1 && focusables[0]) {
              e.preventDefault();
              focusables[0].focus();
              return;
            }
            const nextIdx = e.key === 'ArrowDown' ? idx + 1 : idx - 1;
            const nextEl = focusables[nextIdx];
            if (nextEl) {
              e.preventDefault();
              nextEl.focus();
            }
          }}
        >
          {stickyDayHeader && (
            <div
              className="day-sticky-header"
              style={{ position: 'sticky', top: 0, zIndex: 5 }}
            >
              <span>{stickyDayHeader.heading}</span>
              <span>{stickyDayHeader.count}</span>
            </div>
          )}

          <div
            style={{
              height: `${String(virtualizer.getTotalSize())}px`,
              width: '100%',
              position: 'relative'
            }}
          >
            {virtualItems.map((vRow) => {
              const row = rows[vRow.index];
              if (!row) return null;

              if (row.type === 'header') {
                // Skip duplicating the topmost active header already pinned in stickyDayHeader
                if (vRow.index === 0) {
                  return null;
                }
                return (
                  <div
                    key={`hdr-${row.dayKey}`}
                    className="day-sticky-header"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${String(vRow.size)}px`,
                      transform: `translateY(${String(vRow.start)}px)`
                    }}
                  >
                    <span>{row.heading}</span>
                    <span>{row.count}</span>
                  </div>
                );
              }

              const { item } = row;
              const meta = getPlatformMeta(item.platform);
              const primaryTitle = item.nickname || item.title || item.domain;
              const showThumb = Boolean(item.thumbnailUrl && !failedThumbIds.has(item.id));
              const isSelected = selectedIds.has(item.id);

              return (
                <div
                  key={item.id}
                  role="listitem"
                  tabIndex={0}
                  data-row-focus="1"
                  className="timeline-row"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${String(vRow.size)}px`,
                    transform: `translateY(${String(vRow.start)}px)`
                  }}
                >
                  {selectMode && (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      aria-label={`Select ${primaryTitle}`}
                      onChange={() => {
                        toggleSelect(item.id);
                      }}
                    />
                  )}

                  <div
                    className="timeline-row-thumb"
                    onClick={() => {
                      if (selectMode) toggleSelect(item.id);
                      else onOpenDetail(item);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {showThumb && item.thumbnailUrl ? (
                      <img
                        src={item.thumbnailUrl}
                        alt=""
                        loading="lazy"
                        onError={() => {
                          setFailedThumbIds((prev) => new Set(prev).add(item.id));
                        }}
                      />
                    ) : (
                      <Icon name={meta.icon} size={20} />
                    )}
                  </div>

                  <div
                    style={{ minWidth: 0, flex: 1, cursor: 'pointer' }}
                    onClick={() => {
                      if (selectMode) toggleSelect(item.id);
                      else onOpenDetail(item);
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '15px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {primaryTitle}
                    </div>
                    {item.nickname && (
                      <div
                        style={{
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {item.title}
                      </div>
                    )}
                    <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                      {meta.shortLabel} · {item.domain}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={item.isFavourite ? 'Unfavourite' : 'Favourite'}
                      aria-pressed={item.isFavourite}
                      onClick={() => {
                        void onToggleFavourite(item);
                      }}
                    >
                      <Icon name="star" size={16} />
                    </button>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="icon-btn"
                        aria-label={`Open ${primaryTitle}`}
                      >
                        <Icon name="external" size={16} />
                      </a>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete ${primaryTitle}`}
                      onClick={() => {
                        void onDelete(item);
                      }}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
