import { useMemo, useState } from 'react';
import { getPlatformMeta } from '../config/platforms';
import type { PlatformId } from '../config/platforms';
import type { Collection, SavedItem } from '../db/schema';
import { BulkActionBar } from '../components/BulkActionBar';
import { Icon } from '../components/Icons';
import { ItemCard } from '../components/ItemCard';

interface PlatformPageProps {
  platform: PlatformId;
  items: SavedItem[];
  collections: Collection[];
  defaultSort: 'newest' | 'oldest';
  onOpenDetail: (item: SavedItem) => void;
  onUpdateNickname: (id: string, nickname: string) => Promise<void>;
  onToggleFavourite: (item: SavedItem) => Promise<void>;
  onToggleArchive: (item: SavedItem) => Promise<void>;
  onRefreshMetadata: (item: SavedItem) => Promise<void> | void;
  onDelete: (item: SavedItem) => Promise<void>;
  onBulkUpdate: (ids: string[], patch: Partial<SavedItem>) => Promise<void>;
  onCopyLink: (item: SavedItem) => void;
  onShare: (item: SavedItem) => void;
  onOpenSave: () => void;
}

function getSubreddit(url: string | null): string | null {
  if (!url) return null;
  const match = /\/r\/([a-zA-Z0-9_]+)/.exec(url);
  return match?.[1] ? `r/${match[1]}` : null;
}

function getYouTubeKind(url: string | null): 'video' | 'short' | 'playlist' | 'channel' {
  if (!url) return 'video';
  const lower = url.toLowerCase();
  if (lower.includes('/shorts/')) return 'short';
  if (lower.includes('list=') || lower.includes('/playlist')) return 'playlist';
  if (lower.includes('/@') || lower.includes('/channel/') || lower.includes('/c/')) return 'channel';
  return 'video';
}

export function PlatformPage({
  platform,
  items,
  collections,
  defaultSort,
  onOpenDetail,
  onUpdateNickname,
  onToggleFavourite,
  onToggleArchive,
  onRefreshMetadata,
  onDelete,
  onBulkUpdate,
  onCopyLink,
  onShare,
  onOpenSave
}: PlatformPageProps) {
  const meta = getPlatformMeta(platform);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>(defaultSort);
  const [subFilter, setSubFilter] = useState<string>('all');
  const [inPageQuery, setInPageQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const collectionMap = useMemo(
    () => new Map(collections.map((c) => [c.id, c])),
    [collections]
  );

  const platformItems = useMemo(() => {
    const base = items.filter((item) => {
      if (item.platform === platform) return true;
      if (platform === 'other') {
        const itemMeta = getPlatformMeta(item.platform);
        return Boolean(itemMeta.extraOnly && !itemMeta.promoted);
      }
      return false;
    });
    return base.sort((a, b) =>
      sortOrder === 'newest'
        ? b.savedAt.localeCompare(a.savedAt)
        : a.savedAt.localeCompare(b.savedAt)
    );
  }, [items, platform, sortOrder]);

  const filterOptions = useMemo(() => {
    if (platform === 'youtube') {
      return [
        { key: 'all', label: 'All' },
        { key: 'video', label: 'Videos' },
        { key: 'short', label: 'Shorts' },
        { key: 'playlist', label: 'Playlists' },
        { key: 'channel', label: 'Channels' }
      ];
    }
    if (platform === 'instagram') {
      return [
        { key: 'all', label: 'All' },
        { key: 'reel', label: 'Reels' },
        { key: 'post', label: 'Posts' },
        { key: 'profile', label: 'Profiles' }
      ];
    }
    if (platform === 'facebook') {
      return [
        { key: 'all', label: 'All' },
        { key: 'video', label: 'Videos' },
        { key: 'post', label: 'Posts' },
        { key: 'link', label: 'Links' }
      ];
    }
    if (platform === 'reddit') {
      const subs = Array.from(
        new Set(
          platformItems
            .map((i) => getSubreddit(i.url))
            .filter((s): s is string => s !== null)
        )
      ).slice(0, 8);
      return [
        { key: 'all', label: 'All' },
        ...subs.map((s) => ({ key: s, label: s }))
      ];
    }
    if (platform === 'x' || platform === 'linkedin') {
      return [
        { key: 'all', label: 'All' },
        { key: 'post', label: 'Posts' },
        { key: 'profile', label: 'Profiles' },
        { key: 'article', label: 'Articles' }
      ];
    }
    if (platform === 'other') {
      return [
        { key: 'all', label: 'All' },
        { key: 'note', label: 'Notes' },
        { key: 'file', label: 'Files' },
        { key: 'link', label: 'Links' }
      ];
    }
    return [
      { key: 'all', label: 'All' },
      { key: 'fav', label: 'Favourites' },
      { key: 'note', label: 'Has Note' }
    ];
  }, [platform, platformItems]);

  const visibleItems = useMemo(() => {
    const q = inPageQuery.trim().toLowerCase();
    return platformItems.filter((i) => {
      if (q) {
        const hay = `${i.nickname} ${i.title} ${i.note} ${i.url ?? ''} ${i.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (subFilter === 'all') return true;
      if (platform === 'youtube') return getYouTubeKind(i.url) === subFilter;
      if (platform === 'reddit') return getSubreddit(i.url) === subFilter;
      if (subFilter === 'fav') return i.isFavourite;
      if (subFilter === 'note' && platform !== 'other') return i.note.trim().length > 0;
      return i.contentType === subFilter;
    });
  }, [inPageQuery, platform, platformItems, subFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedArray = Array.from(selectedIds);
  const gridClass = platform === 'pinterest' ? 'masonry-grid' : 'item-grid';

  return (
    <section aria-labelledby="platform-heading">
      <header className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="badge" style={{ padding: '8px' }}>
            <Icon name={meta.icon} size={20} />
          </div>
          <div>
            <h1 id="platform-heading" className="page-title">
              {meta.label}
            </h1>
            <p className="page-subtitle">
              {visibleItems.length} saved item{visibleItems.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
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
        <div className="filter-chips" role="group" aria-label={`${meta.label} filters`}>
          {filterOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className="chip-btn"
              aria-pressed={subFilter === opt.key}
              onClick={() => {
                setSubFilter(opt.key);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="input"
          style={{ maxWidth: '280px' }}
          aria-label={`Search within ${meta.label}`}
          placeholder={`Search ${meta.shortLabel}...`}
          value={inPageQuery}
          onChange={(e) => {
            setInPageQuery(e.target.value);
          }}
        />
      </div>

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedArray.length}
          totalCount={visibleItems.length}
          collections={collections}
          onSelectAll={() => {
            setSelectedIds(new Set(visibleItems.map((i) => i.id)));
          }}
          onClearSelection={() => {
            setSelectedIds(new Set());
          }}
          onMoveCollection={(colId) => {
            void onBulkUpdate(selectedArray, { collectionId: colId });
            setSelectedIds(new Set());
          }}
          onMovePlatform={(target) => {
            void onBulkUpdate(selectedArray, { platform: target, platformOverridden: true });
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

      {visibleItems.length === 0 ? (
        <div className="empty-state">
          <Icon name={meta.icon} size={24} />
          <h2>No {meta.label} items yet</h2>
          <p>
            Share or save links from {meta.label} and ZIPPER will organize them here automatically.
          </p>
          <button type="button" className="btn btn--primary" onClick={onOpenSave}>
            <Icon name="plus" size={16} />
            <span>Save to {meta.label}</span>
          </button>
        </div>
      ) : (
        <div className={gridClass}>
          {visibleItems.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              headingLevel="h2"
              collection={item.collectionId ? collectionMap.get(item.collectionId) : undefined}
              selectable={selectMode}
              selected={selectedIds.has(item.id)}
              onToggleSelect={toggleSelect}
              onOpenDetail={onOpenDetail}
              onUpdateNickname={(id, nickname) => {
                void onUpdateNickname(id, nickname);
              }}
              onToggleFavourite={(it) => {
                void onToggleFavourite(it);
              }}
              onRefreshMetadata={(it) => {
                void onRefreshMetadata(it);
              }}
              onToggleArchive={(it) => {
                void onToggleArchive(it);
              }}
              onDelete={(it) => {
                void onDelete(it);
              }}
              onCopyLink={onCopyLink}
              onShare={onShare}
            />
          ))}
        </div>
      )}
    </section>
  );
}
