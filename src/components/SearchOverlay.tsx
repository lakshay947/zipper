import { useEffect, useMemo, useRef, useState } from 'react';
import { CORE_PLATFORMS, getPlatformMeta } from '../config/platforms';
import type { PlatformId } from '../config/platforms';
import type { Collection, SavedItem } from '../db/schema';
import type { ContentType } from '../lib/url';
import {
  LibrarySearchIndex,
  highlightMatches,
  type SearchFilters
} from '../services/searchIndex';
import { Icon } from './Icons';

interface SearchOverlayProps {
  open: boolean;
  items: SavedItem[];
  collections: Collection[];
  recentSearches: string[];
  onSaveRecentSearch: (query: string) => void;
  onClearRecentSearches: () => void;
  onSelectItem: (item: SavedItem) => void;
  onOpenSave: () => void;
  onClose: () => void;
}

function HighlightedText({ text, terms }: { text: string; terms: string[] }) {
  const parts = highlightMatches(text, terms);
  return (
    <>
      {parts.map((seg, i) =>
        seg.hit ? (
          <mark key={`${String(i)}-${seg.text}`} className="search-mark">
            {seg.text}
          </mark>
        ) : (
          <span key={`${String(i)}-${seg.text}`}>{seg.text}</span>
        )
      )}
    </>
  );
}

export function SearchOverlay({
  open,
  items,
  collections,
  recentSearches,
  onSaveRecentSearch,
  onClearRecentSearches,
  onSelectItem,
  onOpenSave,
  onClose
}: SearchOverlayProps) {
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<SearchFilters>({
    platform: 'all',
    collectionId: 'all',
    contentType: 'all',
    tag: 'all',
    favouritesOnly: false,
    hasNoteOnly: false,
    includeArchived: false,
    recentlyAddedDays: null,
    dateFrom: '',
    dateTo: ''
  });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput);
    }, 60);
    return () => {
      window.clearTimeout(timer);
    };
  }, [queryInput]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
    }
  }, [open]);

  const index = useMemo(() => new LibrarySearchIndex(items), [items]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.deletedAt === null) {
        for (const t of item.tags) set.add(t);
      }
    }
    return Array.from(set).sort();
  }, [items]);

  const hits = useMemo(
    () => index.search(debouncedQuery, filters),
    [debouncedQuery, filters, index]
  );

  if (!open) return null;

  const hasActiveFilter =
    (filters.platform && filters.platform !== 'all') ||
    (filters.collectionId && filters.collectionId !== 'all') ||
    (filters.contentType && filters.contentType !== 'all') ||
    (filters.tag && filters.tag !== 'all') ||
    Boolean(filters.favouritesOnly) ||
    Boolean(filters.hasNoteOnly) ||
    Boolean(filters.includeArchived) ||
    Boolean(filters.recentlyAddedDays) ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo);

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: '680px' }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (queryInput.trim()) onSaveRecentSearch(queryInput.trim());
          }}
          style={{ display: 'flex', gap: '8px', alignItems: 'center' }}
        >
          <div style={{ position: 'relative', flex: 1 }}>
            <input
              ref={inputRef}
              type="search"
              className="input"
              aria-label="Search saved items"
              placeholder="Search nickname, title, URL, tags, notes..."
              value={queryInput}
              onChange={(e) => {
                setQueryInput(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') onClose();
                if (e.key === 'ArrowDown') {
                  const firstResult = resultsRef.current?.querySelector<HTMLElement>('button');
                  if (firstResult) {
                    e.preventDefault();
                    firstResult.focus();
                  }
                }
              }}
            />
          </div>
          <button
            type="button"
            className="btn"
            aria-expanded={filtersOpen}
            onClick={() => {
              setFiltersOpen((f) => !f);
            }}
          >
            <Icon name="filter" size={16} />
            <span>Filters</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close search"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </form>

        {filtersOpen && (
          <div className="surface-card" style={{ marginTop: '12px' }}>
            <div className="field-row">
              <div className="field">
                <label className="field-label" htmlFor="sf-platform">
                  Platform
                </label>
                <select
                  id="sf-platform"
                  className="select"
                  value={filters.platform ?? 'all'}
                  onChange={(e) => {
                    setFilters((f) => ({
                      ...f,
                      platform: e.target.value as PlatformId | 'all'
                    }));
                  }}
                >
                  <option value="all">All Platforms</option>
                  {CORE_PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="sf-collection">
                  Collection
                </label>
                <select
                  id="sf-collection"
                  className="select"
                  value={filters.collectionId ?? 'all'}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, collectionId: e.target.value }));
                  }}
                >
                  <option value="all">All Collections</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="sf-tag">
                  Tag
                </label>
                <select
                  id="sf-tag"
                  className="select"
                  value={filters.tag ?? 'all'}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, tag: e.target.value }));
                  }}
                >
                  <option value="all">Any Tag</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      #{t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="sf-type">
                  Content Type
                </label>
                <select
                  id="sf-type"
                  className="select"
                  value={filters.contentType ?? 'all'}
                  onChange={(e) => {
                    setFilters((f) => ({
                      ...f,
                      contentType: e.target.value as ContentType | 'all'
                    }));
                  }}
                >
                  <option value="all">All Types</option>
                  {(['video', 'post', 'reel', 'article', 'image', 'profile', 'note', 'file', 'link'] as const).map(
                    (ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="sf-from">
                  From Date
                </label>
                <input
                  id="sf-from"
                  type="date"
                  className="input"
                  value={filters.dateFrom ?? ''}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, dateFrom: e.target.value }));
                  }}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="sf-to">
                  To Date
                </label>
                <input
                  id="sf-to"
                  type="date"
                  className="input"
                  value={filters.dateTo ?? ''}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, dateTo: e.target.value }));
                  }}
                />
              </div>
            </div>

            <div className="filter-chips" style={{ marginTop: '10px' }}>
              <button
                type="button"
                className="chip-btn"
                aria-pressed={Boolean(filters.favouritesOnly)}
                onClick={() => {
                  setFilters((f) => ({ ...f, favouritesOnly: !f.favouritesOnly }));
                }}
              >
                Favourites only
              </button>
              <button
                type="button"
                className="chip-btn"
                aria-pressed={Boolean(filters.hasNoteOnly)}
                onClick={() => {
                  setFilters((f) => ({ ...f, hasNoteOnly: !f.hasNoteOnly }));
                }}
              >
                Has note
              </button>
              <button
                type="button"
                className="chip-btn"
                aria-pressed={filters.recentlyAddedDays === 7}
                onClick={() => {
                  setFilters((f) => ({
                    ...f,
                    recentlyAddedDays: f.recentlyAddedDays === 7 ? null : 7
                  }));
                }}
              >
                Last 7 days
              </button>
              <button
                type="button"
                className="chip-btn"
                aria-pressed={Boolean(filters.includeArchived)}
                onClick={() => {
                  setFilters((f) => ({ ...f, includeArchived: !f.includeArchived }));
                }}
              >
                Include Archived
              </button>
            </div>
          </div>
        )}

        {!queryInput.trim() && recentSearches.length > 0 && (
          <div style={{ marginTop: '12px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '6px'
              }}
            >
              <span className="field-label">Recent Searches</span>
              <button
                type="button"
                className="btn"
                style={{ minHeight: '30px', padding: '0 10px', fontSize: '12px' }}
                onClick={onClearRecentSearches}
              >
                Clear
              </button>
            </div>
            <div className="filter-chips">
              {recentSearches.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    setQueryInput(q);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          ref={resultsRef}
          style={{ marginTop: '14px', maxHeight: '380px', overflowY: 'auto' }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const buttons = Array.from(
              resultsRef.current?.querySelectorAll<HTMLElement>('button') ?? []
            );
            const idx = buttons.indexOf(document.activeElement as HTMLElement);
            if (idx === -1) return;
            e.preventDefault();
            if (e.key === 'ArrowUp' && idx === 0) {
              inputRef.current?.focus();
              return;
            }
            const nextBtn = buttons[e.key === 'ArrowDown' ? idx + 1 : idx - 1];
            nextBtn?.focus();
          }}
        >
          {hits.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 16px' }}>
              <Icon name="search" size={22} />
              <h2 style={{ fontSize: '16px' }}>No matching items</h2>
              <p>
                {hasActiveFilter
                  ? 'Try clearing active filters or including Archived items.'
                  : 'Try another keyword, nickname, domain, or tag.'}
              </p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {hasActiveFilter && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setFilters({ includeArchived: true });
                    }}
                  >
                    Search Archived too
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => {
                    onClose();
                    onOpenSave();
                  }}
                >
                  Save a new item
                </button>
              </div>
            </div>
          ) : (
            <div className="form-stack" style={{ gap: '8px' }}>
              {hits.slice(0, 40).map(({ item, terms }) => {
                const meta = getPlatformMeta(item.platform);
                const primary = item.nickname || item.title || item.domain;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="preview-strip"
                    style={{ textAlign: 'left', width: '100%' }}
                    onClick={() => {
                      if (queryInput.trim()) onSaveRecentSearch(queryInput.trim());
                      onClose();
                      onSelectItem(item);
                    }}
                  >
                    <Icon name={meta.icon} size={18} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '14px' }}>
                        <HighlightedText text={primary} terms={terms} />
                      </div>
                      {item.nickname && (
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          <HighlightedText text={item.title} terms={terms} />
                        </div>
                      )}
                      {item.note && (
                        <div
                          style={{
                            fontSize: '12px',
                            color: 'var(--text-subtle)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <HighlightedText text={item.note} terms={terms} />
                        </div>
                      )}
                    </div>
                    <span className="badge">{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
