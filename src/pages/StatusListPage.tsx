import { useState } from 'react';
import { getPlatformMeta } from '../config/platforms';
import type { Collection, SavedItem } from '../db/schema';
import { daysRemainingInTrash } from '../lib/dates';
import { BulkActionBar } from '../components/BulkActionBar';
import { Icon } from '../components/Icons';
import { ItemCard } from '../components/ItemCard';

interface StatusListPageProps {
  mode: 'favourites' | 'archive' | 'trash';
  items: SavedItem[];
  collections: Collection[];
  onOpenDetail: (item: SavedItem) => void;
  onUpdateNickname: (id: string, nickname: string) => Promise<void>;
  onToggleFavourite: (item: SavedItem) => Promise<void>;
  onToggleArchive: (item: SavedItem) => Promise<void>;
  onRefreshMetadata: (item: SavedItem) => Promise<void> | void;
  onSoftDelete: (item: SavedItem) => Promise<void>;
  onRestore: (item: SavedItem) => Promise<void>;
  onDeleteForever: (item: SavedItem) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
  onBulkUpdate: (ids: string[], patch: Partial<SavedItem>) => Promise<void>;
  onCopyLink: (item: SavedItem) => void;
  onShare: (item: SavedItem) => void;
}

export function StatusListPage({
  mode,
  items,
  collections,
  onOpenDetail,
  onUpdateNickname,
  onToggleFavourite,
  onToggleArchive,
  onRefreshMetadata,
  onSoftDelete,
  onRestore,
  onDeleteForever,
  onEmptyTrash,
  onBulkUpdate,
  onCopyLink,
  onShare
}: StatusListPageProps) {
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<SavedItem | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);

  const heading =
    mode === 'favourites'
      ? 'Favourites'
      : mode === 'archive'
        ? 'Archive'
        : 'Recently Deleted';

  const subtitle =
    mode === 'favourites'
      ? 'Starred items across all platforms'
      : mode === 'archive'
        ? 'Hidden from All Saved, searchable on request'
        : 'Items stay here for 30 days before automatic permanent removal';

  const colMap = new Map(collections.map((c) => [c.id, c]));
  const selectedArray = Array.from(selectedIds);

  return (
    <section aria-labelledby="status-list-heading">
      <header className="page-header">
        <div>
          <h1 id="status-list-heading" className="page-title">
            {heading}
          </h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {mode !== 'trash' && items.length > 0 && (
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
          )}
          {mode === 'trash' && items.length > 0 && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setConfirmEmptyTrash(true);
              }}
            >
              <Icon name="trash" size={16} />
              <span>Empty Trash</span>
            </button>
          )}
        </div>
      </header>

      {selectMode && mode !== 'trash' && (
        <BulkActionBar
          selectedCount={selectedArray.length}
          totalCount={items.length}
          collections={collections}
          onSelectAll={() => {
            setSelectedIds(new Set(items.map((i) => i.id)));
          }}
          onClearSelection={() => {
            setSelectedIds(new Set());
          }}
          onMoveCollection={(colId) => {
            void onBulkUpdate(selectedArray, { collectionId: colId });
            setSelectedIds(new Set());
          }}
          onMovePlatform={(platform) => {
            void onBulkUpdate(selectedArray, { platform, platformOverridden: true });
            setSelectedIds(new Set());
          }}
          onFavouriteAll={() => {
            void onBulkUpdate(selectedArray, { isFavourite: true });
            setSelectedIds(new Set());
          }}
          onArchiveAll={() => {
            void onBulkUpdate(selectedArray, { isArchived: mode !== 'archive' });
            setSelectedIds(new Set());
          }}
          onDeleteAll={() => {
            void onBulkUpdate(selectedArray, { deletedAt: new Date().toISOString() });
            setSelectedIds(new Set());
          }}
        />
      )}

      {items.length === 0 ? (
        <div className="empty-state">
          <Icon
            name={mode === 'favourites' ? 'star' : mode === 'archive' ? 'archive' : 'trash'}
            size={24}
          />
          <h2>
            {mode === 'favourites'
              ? 'No favourites yet'
              : mode === 'archive'
                ? 'Archive is empty'
                : 'Recently Deleted is empty'}
          </h2>
          <p>{subtitle}</p>
        </div>
      ) : mode === 'trash' ? (
        <div className="form-stack">
          {items.map((item) => {
            const meta = getPlatformMeta(item.platform);
            const daysLeft = daysRemainingInTrash(item.deletedAt);
            const primaryTitle = item.nickname || item.title || item.domain;
            return (
              <div key={item.id} className="surface-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                <div>
                  <div className="badge" style={{ marginBottom: '6px' }}>
                    <Icon name={meta.icon} size={13} />
                    <span>{meta.label}</span>
                    <span>· {daysLeft} day{daysLeft === 1 ? '' : 's'} left</span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{primaryTitle}</div>
                  <div className="item-submeta">{item.domain}</div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      void onRestore(item);
                    }}
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setConfirmDeleteItem(item);
                    }}
                  >
                    Delete Permanently
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="item-grid">
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              headingLevel="h2"
              collection={item.collectionId ? colMap.get(item.collectionId) : undefined}
              selectable={selectMode}
              selected={selectedIds.has(item.id)}
              onToggleSelect={(id) => {
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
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
                void onSoftDelete(it);
              }}
              onCopyLink={onCopyLink}
              onShare={onShare}
            />
          ))}
        </div>
      )}

      {confirmDeleteItem && (
        <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Confirm permanent deletion">
          <div className="modal-panel">
            <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>Delete permanently?</h2>
            <p style={{ margin: '0 0 16px', fontSize: '14px', color: 'var(--text-muted)' }}>
              "{confirmDeleteItem.nickname || confirmDeleteItem.title}" and any attached files will
              be removed permanently. This cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setConfirmDeleteItem(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--danger-final"
                onClick={() => {
                  const target = confirmDeleteItem;
                  setConfirmDeleteItem(null);
                  void onDeleteForever(target);
                }}
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmEmptyTrash && (
        <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Confirm empty trash">
          <div className="modal-panel">
            <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>Empty Recently Deleted?</h2>
            <p style={{ margin: '0 0 16px', fontSize: '14px', color: 'var(--text-muted)' }}>
              Permanently delete all {items.length} item(s) in Recently Deleted? This cannot be
              undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setConfirmEmptyTrash(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--danger-final"
                onClick={() => {
                  setConfirmEmptyTrash(false);
                  void onEmptyTrash();
                }}
              >
                Empty Trash
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
