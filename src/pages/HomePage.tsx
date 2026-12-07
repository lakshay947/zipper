import { useState } from 'react';
import { navigateTo } from '../app/router';
import { BRAND } from '../config/brand';
import { CORE_PLATFORMS } from '../config/platforms';
import type { Collection, PendingShare, SavedItem } from '../db/schema';
import { Icon } from '../components/Icons';
import { ItemCard } from '../components/ItemCard';

interface HomePageProps {
  activeItems: SavedItem[];
  savedThisWeek: number;
  collections: Collection[];
  pendingInbox: PendingShare[];
  compactCards: boolean;
  onDismissPending: (id: string) => void;
  onOpenSave: () => void;
  onPasteLink: () => void;
  onOpenDetail: (item: SavedItem) => void;
  onUpdateNickname: (id: string, nickname: string) => void;
  onToggleFavourite: (item: SavedItem) => void;
  onRefreshMetadata: (item: SavedItem) => void;
  onToggleArchive: (item: SavedItem) => void;
  onDelete: (item: SavedItem) => void;
  onCopyLink: (item: SavedItem) => void;
  onShare: (item: SavedItem) => void;
}

export function HomePage({
  activeItems,
  savedThisWeek,
  collections,
  pendingInbox,
  compactCards,
  onDismissPending,
  onOpenSave,
  onPasteLink,
  onOpenDetail,
  onUpdateNickname,
  onToggleFavourite,
  onRefreshMetadata,
  onToggleArchive,
  onDelete,
  onCopyLink,
  onShare
}: HomePageProps) {
  const [showAllPlatforms, setShowAllPlatforms] = useState(false);

  const recentItems = activeItems.slice(0, 6);
  const recentCollections = [...collections]
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
    .slice(0, 4);
  const latestPending = pendingInbox[0];
  const collectionMap = new Map(collections.map((c) => [c.id, c]));

  const primaryPlatforms = CORE_PLATFORMS.filter((p) =>
    ['youtube', 'instagram', 'facebook', 'reddit'].includes(p.id)
  );
  const displayedPlatforms = showAllPlatforms ? CORE_PLATFORMS : primaryPlatforms;

  return (
    <>
      {latestPending && (
        <div className="banner" role="status">
          <span>
            <strong>Share Inbox:</strong> {pendingInbox.length} unsaved share
            {pendingInbox.length > 1 ? 's' : ''} kept for 24 hours.
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn"
              style={{ minHeight: '36px' }}
              onClick={() => {
                onDismissPending(latestPending.id);
              }}
            >
              Dismiss
            </button>
            <button
              type="button"
              className="btn btn--primary"
              style={{ minHeight: '36px' }}
              onClick={() => {
                navigateTo({ name: 'save', pendingId: latestPending.id });
              }}
            >
              Resume Save
            </button>
          </div>
        </div>
      )}

      <header className="page-header">
        <div>
          <h1 className="page-title">Library</h1>
          <p className="page-subtitle">{BRAND.tagline}</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button type="button" className="btn" onClick={onPasteLink}>
            <Icon name="copy" size={16} />
            <span>Paste Link</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={onOpenSave}>
            <Icon name="plus" size={18} />
            <span>Save Link</span>
          </button>
        </div>
      </header>

      <section className="stats-grid" aria-label="Library overview">
        <div className="surface-card">
          <div className="stat-label">Total Saved</div>
          <div className="stat-value">{activeItems.length}</div>
        </div>
        <div className="surface-card">
          <div className="stat-label">Saved This Week</div>
          <div className="stat-value">{savedThisWeek}</div>
        </div>
        <div className="surface-card">
          <div className="stat-label">Collections</div>
          <div className="stat-value">{collections.length}</div>
        </div>
      </section>

      <section style={{ marginBottom: '24px' }} aria-label="Platform shortcuts">
        <h2 className="nav-group-label" style={{ paddingLeft: 0, margin: '0 0 8px' }}>
          Platforms
        </h2>
        <div className="shortcuts-row">
          {displayedPlatforms.map((p) => (
            <button
              key={p.id}
              type="button"
              className="pill"
              onClick={() => {
                navigateTo({ name: 'platform', platform: p.id });
              }}
            >
              <Icon name={p.icon} size={16} />
              <span>{p.label}</span>
            </button>
          ))}
          <button
            type="button"
            className="pill"
            aria-expanded={showAllPlatforms}
            onClick={() => {
              setShowAllPlatforms((prev) => !prev);
            }}
          >
            <Icon name="more" size={16} />
            <span>{showAllPlatforms ? 'Less' : 'More'}</span>
          </button>
        </div>
      </section>

      {recentCollections.length > 0 && (
        <section style={{ marginBottom: '24px' }} aria-label="Recent collections">
          <h2 className="nav-group-label" style={{ paddingLeft: 0, margin: '0 0 8px' }}>
            Collections
          </h2>
          <div className="shortcuts-row">
            {recentCollections.map((col) => (
              <button
                key={col.id}
                type="button"
                className="pill"
                onClick={() => {
                  navigateTo({ name: 'collections', collectionId: col.id });
                }}
              >
                <span
                  className="collection-swatch"
                  style={{ background: col.colour }}
                  aria-hidden="true"
                />
                <Icon name={col.icon} size={16} />
                <span>{col.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {recentItems.length === 0 ? (
        <section className="empty-state">
          <Icon name="all" size={24} />
          <h2>Your library is ready</h2>
          <p>
            Save links, videos, posts, articles, images, or notes from any app. Everything is stored
            locally in IndexedDB.
          </p>
          <button type="button" className="btn btn--primary" onClick={onOpenSave}>
            <Icon name="plus" size={18} />
            <span>Save your first item</span>
          </button>
        </section>
      ) : (
        <section aria-label="Recently saved">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '8px'
            }}
          >
            <h2 className="nav-group-label" style={{ paddingLeft: 0, margin: 0 }}>
              Recently Saved
            </h2>
            <button
              type="button"
              className="btn"
              style={{ minHeight: '34px', fontSize: '12px' }}
              onClick={() => {
                navigateTo({ name: 'all' });
              }}
            >
              View All
            </button>
          </div>
          <div className="item-grid">
            {recentItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                collection={item.collectionId ? collectionMap.get(item.collectionId) : undefined}
                compact={compactCards}
                onOpenDetail={onOpenDetail}
                onUpdateNickname={onUpdateNickname}
                onToggleFavourite={onToggleFavourite}
                onRefreshMetadata={onRefreshMetadata}
                onCopyLink={onCopyLink}
                onShare={onShare}
                onToggleArchive={onToggleArchive}
                onDelete={onDelete}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
