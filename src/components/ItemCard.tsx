import { useState } from 'react';
import { getPlatformMeta } from '../config/platforms';
import type { Collection, SavedItem } from '../db/schema';
import { Icon } from './Icons';

export interface ItemCardProps {
  item: SavedItem;
  collection?: Collection;
  selectable?: boolean;
  selected?: boolean;
  compact?: boolean;
  headingLevel?: 'h2' | 'h3';
  onToggleSelect?: (id: string) => void;
  onOpenDetail?: (item: SavedItem) => void;
  onUpdateNickname?: (id: string, nickname: string) => Promise<void> | void;
  onToggleFavourite?: (item: SavedItem) => void;
  onRefreshMetadata?: (item: SavedItem) => void;
  onToggleArchive?: (item: SavedItem) => void;
  onDelete?: (item: SavedItem) => void;
  onCopyLink?: (item: SavedItem) => void;
  onShare?: (item: SavedItem) => void;
}

export function ItemCard({
  item,
  collection,
  selectable = false,
  selected = false,
  compact = false,
  headingLevel = 'h3',
  onToggleSelect,
  onOpenDetail,
  onUpdateNickname,
  onToggleFavourite,
  onRefreshMetadata,
  onToggleArchive,
  onDelete,
  onCopyLink,
  onShare
}: ItemCardProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [editingNick, setEditingNick] = useState(false);
  const [nickDraft, setNickDraft] = useState(item.nickname);

  const meta = getPlatformMeta(item.platform);
  const primaryTitle = item.nickname || item.title || item.domain;
  const showThumb = Boolean(item.thumbnailUrl && item.thumbnailUrl !== failedSrc);

  const commitNickname = () => {
    setEditingNick(false);
    const trimmed = nickDraft.trim();
    if (trimmed !== item.nickname && onUpdateNickname) {
      void onUpdateNickname(item.id, trimmed);
    }
  };

  return (
    <article
      className={
        selected
          ? 'item-card item-card--selected'
          : compact
            ? 'item-card item-card--compact'
            : 'item-card'
      }
    >
      <div
        className="item-thumb-16x9"
        onClick={() => {
          if (selectable && onToggleSelect) {
            onToggleSelect(item.id);
          } else if (onOpenDetail) {
            onOpenDetail(item);
          }
        }}
        role={onOpenDetail || selectable ? 'button' : undefined}
        tabIndex={onOpenDetail || selectable ? 0 : undefined}
        aria-label={onOpenDetail ? `View details for ${primaryTitle}` : undefined}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (selectable && onToggleSelect) onToggleSelect(item.id);
            else onOpenDetail?.(item);
          }
        }}
      >
        {showThumb && item.thumbnailUrl ? (
          <img
            src={item.thumbnailUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => {
              setFailedSrc(item.thumbnailUrl);
            }}
          />
        ) : (
          <div className="item-fallback-surface">
            <Icon name={meta.icon} size={28} />
            <span className="item-fallback-domain">{item.domain}</span>
          </div>
        )}

        {selectable && (
          <label
            className="item-select-check"
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <input
              type="checkbox"
              checked={selected}
              aria-label={`Select ${primaryTitle}`}
              onChange={() => {
                onToggleSelect?.(item.id);
              }}
            />
          </label>
        )}
      </div>

      <div className="item-card-body">
        <div className="item-meta-row">
          <span className="badge">
            <Icon name={meta.icon} size={13} />
            <span>{meta.monogram ? `${meta.monogram} · ${meta.shortLabel}` : meta.shortLabel}</span>
          </span>
          {collection && (
            <span className="badge" title={`Collection: ${collection.name}`}>
              <span>{collection.name}</span>
            </span>
          )}
          {item.readingTimeMinutes && (
            <span className="item-submeta">{item.readingTimeMinutes} min read</span>
          )}
          {item.metadataStatus === 'pending' && item.url && (
            <span className="item-submeta">Syncing preview...</span>
          )}
        </div>

        {editingNick ? (
          <form
            className="item-inline-edit"
            onSubmit={(e) => {
              e.preventDefault();
              commitNickname();
            }}
          >
            <input
              type="text"
              className="input"
              aria-label="Edit nickname"
              value={nickDraft}
              autoFocus
              onChange={(e) => {
                setNickDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setNickDraft(item.nickname);
                  setEditingNick(false);
                }
              }}
            />
            <button type="submit" className="icon-btn" aria-label="Save nickname">
              <Icon name="check" size={16} />
            </button>
          </form>
        ) : (
          <div className="item-title-block">
            {headingLevel === 'h2' ? (
              <h2
                className="item-primary-title"
                onClick={() => {
                  onOpenDetail?.(item);
                }}
              >
                {primaryTitle}
              </h2>
            ) : (
              <h3
                className="item-primary-title"
                onClick={() => {
                  onOpenDetail?.(item);
                }}
              >
                {primaryTitle}
              </h3>
            )}
            {item.nickname && item.title && (
              <div className="item-original-title" title={item.title}>
                {item.title}
              </div>
            )}
          </div>
        )}

        <div className="item-submeta">
          {item.channelOrAuthor ? `${item.channelOrAuthor} · ${item.domain}` : item.domain}
        </div>

        {item.description && !compact && (
          <p className="item-desc">{item.description}</p>
        )}

        {item.tags.length > 0 && (
          <div className="tag-list">
            {item.tags.slice(0, 4).map((tag) => (
              <span key={tag} className="tag-chip">
                #{tag}
              </span>
            ))}
          </div>
        )}

        <div className="item-actions">
          {item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn"
              aria-label={`Open ${primaryTitle} in new tab`}
              title="Open original"
            >
              <Icon name="external" size={16} />
            </a>
          )}
          {item.url && onCopyLink && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Copy link"
              title="Copy link"
              onClick={() => {
                onCopyLink(item);
              }}
            >
              <Icon name="copy" size={16} />
            </button>
          )}
          {onShare && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Share item"
              title="Share"
              onClick={() => {
                onShare(item);
              }}
            >
              <Icon name="share" size={16} />
            </button>
          )}
          {onUpdateNickname && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Edit nickname"
              title="Edit nickname"
              onClick={() => {
                setNickDraft(item.nickname);
                setEditingNick(true);
              }}
            >
              <Icon name="edit" size={16} />
            </button>
          )}
          {onToggleFavourite && (
            <button
              type="button"
              className="icon-btn"
              aria-label={item.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
              aria-pressed={item.isFavourite}
              title={item.isFavourite ? 'Favourited' : 'Favourite'}
              onClick={() => {
                onToggleFavourite(item);
              }}
            >
              <Icon name="star" size={16} />
            </button>
          )}
          {item.url && onRefreshMetadata && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Refresh metadata"
              title="Refresh metadata"
              onClick={() => {
                onRefreshMetadata(item);
              }}
            >
              <Icon name="refresh" size={16} />
            </button>
          )}
          {onToggleArchive && (
            <button
              type="button"
              className="icon-btn"
              aria-label={item.isArchived ? 'Unarchive' : 'Archive'}
              title={item.isArchived ? 'Unarchive' : 'Archive'}
              onClick={() => {
                onToggleArchive(item);
              }}
            >
              <Icon name="archive" size={16} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Move to Recently Deleted"
              title="Delete"
              onClick={() => {
                onDelete(item);
              }}
            >
              <Icon name="trash" size={16} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
