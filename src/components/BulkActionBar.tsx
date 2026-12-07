import { CORE_PLATFORMS } from '../config/platforms';
import type { PlatformId } from '../config/platforms';
import type { Collection } from '../db/schema';
import { Icon } from './Icons';

interface BulkActionBarProps {
  selectedCount: number;
  totalCount: number;
  collections: Collection[];
  onSelectAll: () => void;
  onClearSelection: () => void;
  onMoveCollection: (collectionId: string | null) => void;
  onMovePlatform: (platform: PlatformId) => void;
  onFavouriteAll: () => void;
  onArchiveAll: () => void;
  onDeleteAll: () => void;
}

export function BulkActionBar({
  selectedCount,
  totalCount,
  collections,
  onSelectAll,
  onClearSelection,
  onMoveCollection,
  onMovePlatform,
  onFavouriteAll,
  onArchiveAll,
  onDeleteAll
}: BulkActionBarProps) {
  return (
    <div className="bulk-bar" role="region" aria-label="Bulk selection actions">
      <strong>{selectedCount} selected</strong>
      <button
        type="button"
        className="btn"
        style={{ minHeight: '36px' }}
        onClick={selectedCount === totalCount ? onClearSelection : onSelectAll}
      >
        {selectedCount === totalCount ? 'Clear' : `Select all (${String(totalCount)})`}
      </button>

      {selectedCount > 0 && (
        <>
          <select
            aria-label="Add selected to collection"
            className="select"
            style={{ width: 'auto', minHeight: '36px' }}
            defaultValue=""
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__none__') onMoveCollection(null);
              else if (val) onMoveCollection(val);
              e.target.value = '';
            }}
          >
            <option value="" disabled>
              Collection...
            </option>
            <option value="__none__">Remove from collection</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Move selected category"
            className="select"
            style={{ width: 'auto', minHeight: '36px' }}
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                onMovePlatform(e.target.value as PlatformId);
                e.target.value = '';
              }
            }}
          >
            <option value="" disabled>
              Move category...
            </option>
            {CORE_PLATFORMS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn"
            style={{ minHeight: '36px' }}
            onClick={onFavouriteAll}
          >
            <Icon name="star" size={14} />
            <span>Favourite</span>
          </button>

          <button
            type="button"
            className="btn"
            style={{ minHeight: '36px' }}
            onClick={onArchiveAll}
          >
            <Icon name="archive" size={14} />
            <span>Archive</span>
          </button>

          <button
            type="button"
            className="btn"
            style={{ minHeight: '36px' }}
            onClick={onDeleteAll}
          >
            <Icon name="trash" size={14} />
            <span>Delete</span>
          </button>
        </>
      )}
    </div>
  );
}
