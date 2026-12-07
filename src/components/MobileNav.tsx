import { useState } from 'react';
import { CORE_PLATFORMS } from '../config/platforms';
import { navigateTo } from '../app/router';
import type { Route } from '../app/router';
import { Icon } from './Icons';

interface MobileNavProps {
  route: Route;
  onOpenSearch: () => void;
  onOpenSave: () => void;
}

export function MobileNav({ route, onOpenSearch, onOpenSave }: MobileNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const go = (next: Route) => {
    setMoreOpen(false);
    navigateTo(next);
  };

  const isMoreActive =
    route.name === 'platform' ||
    route.name === 'favourites' ||
    route.name === 'archive' ||
    route.name === 'trash' ||
    route.name === 'settings' ||
    route.name === 'privacy';

  return (
    <>
      <button
        type="button"
        className="mobile-fab"
        aria-label="Save Link"
        onClick={onOpenSave}
      >
        <Icon name="plus" size={18} />
        <span>Save</span>
      </button>

      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        <button
          type="button"
          className={route.name === 'home' ? 'mobile-tab mobile-tab--active' : 'mobile-tab'}
          aria-current={route.name === 'home' ? 'page' : undefined}
          onClick={() => {
            go({ name: 'home' });
          }}
        >
          <Icon name="home" size={20} />
          <span>Home</span>
        </button>

        <button
          type="button"
          className={route.name === 'all' ? 'mobile-tab mobile-tab--active' : 'mobile-tab'}
          aria-current={route.name === 'all' ? 'page' : undefined}
          onClick={() => {
            go({ name: 'all' });
          }}
        >
          <Icon name="all" size={20} />
          <span>All Saved</span>
        </button>

        <button
          type="button"
          className={route.name === 'collections' ? 'mobile-tab mobile-tab--active' : 'mobile-tab'}
          aria-current={route.name === 'collections' ? 'page' : undefined}
          onClick={() => {
            go({ name: 'collections' });
          }}
        >
          <Icon name="collections" size={20} />
          <span>Collections</span>
        </button>

        <button
          type="button"
          className="mobile-tab"
          onClick={() => {
            setMoreOpen(false);
            onOpenSearch();
          }}
        >
          <Icon name="search" size={20} />
          <span>Search</span>
        </button>

        <button
          type="button"
          className={isMoreActive || moreOpen ? 'mobile-tab mobile-tab--active' : 'mobile-tab'}
          aria-expanded={moreOpen}
          onClick={() => {
            setMoreOpen((prev) => !prev);
          }}
        >
          <Icon name="more" size={20} />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div
          className="overlay-backdrop overlay-backdrop--sheet"
          role="dialog"
          aria-modal="true"
          aria-label="More sections"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="modal-panel">
            <div className="page-header" style={{ marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '18px' }}>All Sections</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close sections menu"
                onClick={() => {
                  setMoreOpen(false);
                }}
              >
                <Icon name="close" size={20} />
              </button>
            </div>

            <div className="nav-group-label">Platforms</div>
            <div className="sheet-grid">
              {CORE_PLATFORMS.map((p) => {
                const active = route.name === 'platform' && route.platform === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={active ? 'nav-item nav-item--active' : 'nav-item'}
                    onClick={() => {
                      go({ name: 'platform', platform: p.id });
                    }}
                  >
                    <Icon name={p.icon} size={18} />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="nav-group-label" style={{ marginTop: '16px' }}>
              Organize & System
            </div>
            <div className="sheet-grid">
              <button
                type="button"
                className={route.name === 'favourites' ? 'nav-item nav-item--active' : 'nav-item'}
                onClick={() => {
                  go({ name: 'favourites' });
                }}
              >
                <Icon name="star" size={18} />
                <span>Favourites</span>
              </button>
              <button
                type="button"
                className={route.name === 'archive' ? 'nav-item nav-item--active' : 'nav-item'}
                onClick={() => {
                  go({ name: 'archive' });
                }}
              >
                <Icon name="archive" size={18} />
                <span>Archive</span>
              </button>
              <button
                type="button"
                className={route.name === 'trash' ? 'nav-item nav-item--active' : 'nav-item'}
                onClick={() => {
                  go({ name: 'trash' });
                }}
              >
                <Icon name="trash" size={18} />
                <span>Recently Deleted</span>
              </button>
              <button
                type="button"
                className={route.name === 'settings' ? 'nav-item nav-item--active' : 'nav-item'}
                onClick={() => {
                  go({ name: 'settings' });
                }}
              >
                <Icon name="settings" size={18} />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
