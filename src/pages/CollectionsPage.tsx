import { useMemo, useState } from 'react';
import type { IconName } from '../config/platforms';
import { navigateTo } from '../app/router';
import {
  createCollection,
  deleteCollectionWithPolicy,
  updateCollection
} from '../db/repository';
import type { Collection, SavedItem } from '../db/schema';
import { BulkActionBar } from '../components/BulkActionBar';
import { Icon } from '../components/Icons';
import { ItemCard } from '../components/ItemCard';

interface CollectionsPageProps {
  collectionId?: string;
  items: SavedItem[];
  collections: Collection[];
  onRefresh: () => Promise<void>;
  onOpenDetail: (item: SavedItem) => void;
  onUpdateNickname: (id: string, nickname: string) => Promise<void>;
  onToggleFavourite: (item: SavedItem) => Promise<void>;
  onToggleArchive: (item: SavedItem) => Promise<void>;
  onRefreshMetadata: (item: SavedItem) => Promise<void> | void;
  onDeleteItem: (item: SavedItem) => Promise<void>;
  onBulkUpdate: (ids: string[], patch: Partial<SavedItem>) => Promise<void>;
  onCopyLink: (item: SavedItem) => void;
  onShare: (item: SavedItem) => void;
}

const COLLECTION_ICONS: readonly IconName[] = [
  'collections',
  'star',
  'article',
  'globe',
  'youtube',
  'other'
];

const MONOCHROME_SHADES = [
  { label: 'Pure White', value: '#FFFFFF' },
  { label: 'Light Grey', value: '#B0B0B0' },
  { label: 'Mid Grey', value: '#737373' },
  { label: 'Charcoal', value: '#383838' }
];

export function CollectionsPage({
  collectionId,
  items,
  collections,
  onRefresh,
  onOpenDetail,
  onUpdateNickname,
  onToggleFavourite,
  onToggleArchive,
  onRefreshMetadata,
  onDeleteItem,
  onBulkUpdate,
  onCopyLink,
  onShare
}: CollectionsPageProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [iconDraft, setIconDraft] = useState<IconName>('collections');
  const [shadeDraft, setShadeDraft] = useState('#FFFFFF');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Collection | null>(null);
  const [deleteMode, setDeleteMode] = useState<'keep' | 'move' | 'trash'>('keep');
  const [moveTargetId, setMoveTargetId] = useState('');
  const [inSearch, setInSearch] = useState('');
  const [addExistingOpen, setAddExistingOpen] = useState(false);
  const [pickerIds, setPickerIds] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const countsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (item.collectionId) {
        map.set(item.collectionId, (map.get(item.collectionId) ?? 0) + 1);
      }
    }
    return map;
  }, [items]);

  const activeCollection = useMemo(
    () => (collectionId ? collections.find((c) => c.id === collectionId) : undefined),
    [collectionId, collections]
  );

  const handleCreate = async () => {
    if (!nameDraft.trim()) return;
    await createCollection({
      name: nameDraft.trim(),
      icon: iconDraft,
      colour: shadeDraft
    });
    setNameDraft('');
    setCreateOpen(false);
    await onRefresh();
  };

  const handleMoveOrder = async (col: Collection, direction: -1 | 1) => {
    const idx = collections.findIndex((c) => c.id === col.id);
    const swap = collections[idx + direction];
    if (!swap) return;
    await updateCollection(col.id, { order: swap.order });
    await updateCollection(swap.id, { order: col.order });
    await onRefresh();
  };

  if (activeCollection) {
    const colItems = items.filter((i) => i.collectionId === activeCollection.id);
    const query = inSearch.trim().toLowerCase();
    const filteredColItems = query
      ? colItems.filter(
          (i) =>
            i.nickname.toLowerCase().includes(query) ||
            i.title.toLowerCase().includes(query) ||
            i.note.toLowerCase().includes(query) ||
            (i.url ?? '').toLowerCase().includes(query) ||
            i.tags.some((t) => t.toLowerCase().includes(query))
        )
      : colItems;

    const uncollectedOrOther = items.filter((i) => i.collectionId !== activeCollection.id);
    const selectedArray = Array.from(selectedIds);

    return (
      <section aria-labelledby="collection-detail-heading">
        <header className="page-header">
          <div>
            <button
              type="button"
              className="btn"
              style={{ marginBottom: '10px', minHeight: '36px' }}
              onClick={() => {
                navigateTo({ name: 'collections' });
              }}
            >
              <span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}>
                <Icon name="chevron" size={16} />
              </span>
              <span>All Collections</span>
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span
                className="collection-swatch"
                style={{ background: activeCollection.colour }}
                aria-hidden="true"
              />
              <Icon name={activeCollection.icon} size={22} />
              <h1 id="collection-detail-heading" className="page-title">
                {activeCollection.name}
              </h1>
            </div>
            <p className="page-subtitle">
              {filteredColItems.length} item{filteredColItems.length === 1 ? '' : 's'}
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPickerIds(new Set());
                setAddExistingOpen(true);
              }}
            >
              <Icon name="plus" size={16} />
              <span>Add items</span>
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
            aria-label="Search inside collection"
            placeholder={`Search inside ${activeCollection.name}...`}
            value={inSearch}
            onChange={(e) => {
              setInSearch(e.target.value);
            }}
          />
        </div>

        {selectMode && (
          <BulkActionBar
            selectedCount={selectedArray.length}
            totalCount={filteredColItems.length}
            collections={collections}
            onSelectAll={() => {
              setSelectedIds(new Set(filteredColItems.map((i) => i.id)));
            }}
            onClearSelection={() => {
              setSelectedIds(new Set());
            }}
            onMoveCollection={(targetCol) => {
              void onBulkUpdate(selectedArray, { collectionId: targetCol });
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

        {filteredColItems.length === 0 ? (
          <div className="empty-state">
            <Icon name={activeCollection.icon} size={24} />
            <h2>No items in this collection</h2>
            <p>Add saved items from your library or assign them during saving.</p>
          </div>
        ) : (
          <div className="item-grid">
            {filteredColItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                headingLevel="h2"
                collection={activeCollection}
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
                  void onDeleteItem(it);
                }}
                onCopyLink={onCopyLink}
                onShare={onShare}
              />
            ))}
          </div>
        )}

        {addExistingOpen && (
          <div
            className="overlay-backdrop overlay-backdrop--sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Add existing items to collection"
            onClick={(e) => {
              if (e.target === e.currentTarget) setAddExistingOpen(false);
            }}
          >
            <div className="modal-panel">
              <div className="page-header" style={{ marginBottom: '12px' }}>
                <h2 style={{ margin: 0, fontSize: '18px' }}>
                  Add to {activeCollection.name}
                </h2>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close"
                  onClick={() => {
                    setAddExistingOpen(false);
                  }}
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
              {uncollectedOrOther.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>
                  All active library items are already inside this collection.
                </p>
              ) : (
                <div className="form-stack" style={{ maxHeight: '320px', overflowY: 'auto' }}>
                  {uncollectedOrOther.map((item) => (
                    <label
                      key={item.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '8px',
                        border: '1px solid var(--border)',
                        borderRadius: '8px'
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={pickerIds.has(item.id)}
                        onChange={() => {
                          setPickerIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          });
                        }}
                      />
                      <span style={{ fontSize: '14px' }}>
                        {item.nickname || item.title || item.domain}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setAddExistingOpen(false);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={pickerIds.size === 0}
                  onClick={() => {
                    void onBulkUpdate(Array.from(pickerIds), {
                      collectionId: activeCollection.id
                    }).then(() => {
                      setAddExistingOpen(false);
                    });
                  }}
                >
                  Add {pickerIds.size} item{pickerIds.size === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="collections-heading">
      <header className="page-header">
        <div>
          <h1 id="collections-heading" className="page-title">
            Collections
          </h1>
          <p className="page-subtitle">
            {collections.length} collection{collections.length === 1 ? '' : 's'}
          </p>
        </div>

        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            setCreateOpen(true);
          }}
        >
          <Icon name="plus" size={16} />
          <span>New Collection</span>
        </button>
      </header>

      {collections.length === 0 ? (
        <div className="empty-state">
          <Icon name="collections" size={24} />
          <h2>No collections yet</h2>
          <p>Group items across platforms into curated collections without losing platform tags.</p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setCreateOpen(true);
            }}
          >
            <Icon name="plus" size={16} />
            <span>Create Collection</span>
          </button>
        </div>
      ) : (
        <div className="collections-grid">
          {collections.map((col, index) => (
            <article key={col.id} className="surface-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <button
                  type="button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    fontWeight: 700,
                    fontSize: '16px',
                    textAlign: 'left',
                    flex: 1,
                    minHeight: '44px'
                  }}
                  onClick={() => {
                    navigateTo({ name: 'collections', collectionId: col.id });
                  }}
                >
                  <span
                    className="collection-swatch"
                    style={{ background: col.colour }}
                    aria-hidden="true"
                  />
                  <Icon name={col.icon} size={18} />
                  <span>{col.name}</span>
                </button>
                <span className="badge">{countsMap.get(col.id) ?? 0}</span>
              </div>

              {renamingId === col.id && (
                <form
                  className="item-inline-edit"
                  style={{ marginTop: '8px' }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void updateCollection(col.id, { name: renameText }).then(() => {
                      setRenamingId(null);
                      return onRefresh();
                    });
                  }}
                >
                  <input
                    className="input"
                    value={renameText}
                    aria-label="Rename collection"
                    autoFocus
                    onChange={(e) => {
                      setRenameText(e.target.value);
                    }}
                  />
                  <button type="submit" className="icon-btn" aria-label="Save name">
                    <Icon name="check" size={16} />
                  </button>
                </form>
              )}

              <div className="item-actions" style={{ marginTop: '12px' }}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${col.name} earlier`}
                  disabled={index === 0}
                  onClick={() => {
                    void handleMoveOrder(col, -1);
                  }}
                >
                  <span style={{ display: 'inline-flex', transform: 'rotate(-90deg)' }}>
                    <Icon name="chevron" size={16} />
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${col.name} later`}
                  disabled={index === collections.length - 1}
                  onClick={() => {
                    void handleMoveOrder(col, 1);
                  }}
                >
                  <span style={{ display: 'inline-flex', transform: 'rotate(90deg)' }}>
                    <Icon name="chevron" size={16} />
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Rename ${col.name}`}
                  onClick={() => {
                    setRenamingId(col.id);
                    setRenameText(col.name);
                  }}
                >
                  <Icon name="edit" size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Delete ${col.name}`}
                  onClick={() => {
                    setDeleteTarget(col);
                    setDeleteMode('keep');
                    const other = collections.find((c) => c.id !== col.id);
                    setMoveTargetId(other?.id ?? '');
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {createOpen && (
        <div
          className="overlay-backdrop overlay-backdrop--sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Create collection"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateOpen(false);
          }}
        >
          <div className="modal-panel">
            <div className="page-header" style={{ marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '18px' }}>New Collection</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => {
                  setCreateOpen(false);
                }}
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void handleCreate();
              }}
            >
              <div className="field">
                <label className="field-label" htmlFor="new-col-name">
                  Name
                </label>
                <input
                  id="new-col-name"
                  className="input"
                  required
                  placeholder="e.g. Design References"
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                  }}
                />
              </div>

              <div className="field">
                <span className="field-label">Icon</span>
                <div className="filter-chips">
                  {COLLECTION_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      className="chip-btn"
                      aria-pressed={iconDraft === ic}
                      onClick={() => {
                        setIconDraft(ic);
                      }}
                    >
                      <Icon name={ic} size={16} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <span className="field-label">Monochrome Shade</span>
                <div className="filter-chips">
                  {MONOCHROME_SHADES.map((shade) => (
                    <button
                      key={shade.value}
                      type="button"
                      className="chip-btn"
                      aria-pressed={shadeDraft === shade.value}
                      onClick={() => {
                        setShadeDraft(shade.value);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          className="collection-swatch"
                          style={{ background: shade.value }}
                          aria-hidden="true"
                        />
                        <span>{shade.label}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setCreateOpen(false);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn--primary">
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="overlay-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Delete collection"
        >
          <div className="modal-panel">
            <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>
              Delete "{deleteTarget.name}"?
            </h2>
            <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: '14px' }}>
              Choose what happens to the {countsMap.get(deleteTarget.id) ?? 0} item(s) in this
              collection:
            </p>
            <div className="form-stack">
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="radio"
                  name="del-policy"
                  checked={deleteMode === 'keep'}
                  onChange={() => {
                    setDeleteMode('keep');
                  }}
                />
                <span>Keep items in library (remove collection tag)</span>
              </label>

              {collections.length > 1 && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="radio"
                    name="del-policy"
                    checked={deleteMode === 'move'}
                    onChange={() => {
                      setDeleteMode('move');
                    }}
                  />
                  <span>Move items to another collection</span>
                </label>
              )}

              {deleteMode === 'move' && (
                <select
                  className="select"
                  value={moveTargetId}
                  onChange={(e) => {
                    setMoveTargetId(e.target.value);
                  }}
                >
                  {collections
                    .filter((c) => c.id !== deleteTarget.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="radio"
                  name="del-policy"
                  checked={deleteMode === 'trash'}
                  onChange={() => {
                    setDeleteMode('trash');
                  }}
                />
                <span>Move items to Recently Deleted</span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDeleteTarget(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--danger-final"
                onClick={() => {
                  void deleteCollectionWithPolicy(deleteTarget.id, {
                    mode: deleteMode,
                    targetCollectionId: moveTargetId || undefined
                  }).then(() => {
                    setDeleteTarget(null);
                    return onRefresh();
                  });
                }}
              >
                Delete Collection
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
