import { BRAND } from '../config/brand';
import { CORE_PLATFORMS } from '../config/platforms';
import type { IconName } from '../config/platforms';
import { navigateTo } from '../app/router';
import type { Route } from '../app/router';
import { Icon } from './Icons';
import { Watermark } from './Watermark';

interface SidebarProps {
  route: Route;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

interface NavEntry {
  label: string;
  icon: IconName;
  route: Route;
  isActive: (r: Route) => boolean;
}

const LIBRARY_ENTRIES: NavEntry[] = [
  {
    label: 'Home',
    icon: 'home',
    route: { name: 'home' },
    isActive: (r) => r.name === 'home'
  },
  {
    label: 'All Saved',
    icon: 'all',
    route: { name: 'all' },
    isActive: (r) => r.name === 'all'
  }
];

const ORGANIZE_ENTRIES: NavEntry[] = [
  {
    label: 'Collections',
    icon: 'collections',
    route: { name: 'collections' },
    isActive: (r) => r.name === 'collections'
  },
  {
    label: 'Favourites',
    icon: 'star',
    route: { name: 'favourites' },
    isActive: (r) => r.name === 'favourites'
  },
  {
    label: 'Archive',
    icon: 'archive',
    route: { name: 'archive' },
    isActive: (r) => r.name === 'archive'
  },
  {
    label: 'Recently Deleted',
    icon: 'trash',
    route: { name: 'trash' },
    isActive: (r) => r.name === 'trash'
  }
];

const SYSTEM_ENTRIES: NavEntry[] = [
  {
    label: 'Settings',
    icon: 'settings',
    route: { name: 'settings' },
    isActive: (r) => r.name === 'settings' || r.name === 'privacy'
  }
];

export function Sidebar({ route, collapsed, onToggleCollapse }: SidebarProps) {
  const renderEntry = (entry: NavEntry) => {
    const active = entry.isActive(route);
    return (
      <button
        key={entry.label}
        type="button"
        className={active ? 'nav-item nav-item--active' : 'nav-item'}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? entry.label : undefined}
        onClick={() => {
          navigateTo(entry.route);
        }}
      >
        <Icon name={entry.icon} size={18} />
        <span className="nav-item-label">{entry.label}</span>
      </button>
    );
  };

  return (
    <aside
      className={collapsed ? 'sidebar sidebar--collapsed' : 'sidebar'}
      aria-label="Primary navigation"
    >
      <div className="sidebar-header">
        <button
          type="button"
          className="brand-lockup"
          aria-label="ZIPPER Home"
          onClick={() => {
            navigateTo({ name: 'home' });
          }}
        >
          <img src="/logo.webp" alt="ZIPPER logo" className="brand-logo" width={32} height={32} />
          <span className="brand-name">{BRAND.name}</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
        >
          <span
            style={{
              display: 'inline-flex',
              transform: collapsed ? 'rotate(0deg)' : 'rotate(180deg)'
            }}
          >
            <Icon name="chevron" size={18} />
          </span>
        </button>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-group">
          <div className="nav-group-label">Library</div>
          {LIBRARY_ENTRIES.map(renderEntry)}
        </div>

        <div className="nav-group">
          <div className="nav-group-label">Platforms</div>
          {CORE_PLATFORMS.map((p) =>
            renderEntry({
              label: p.label,
              icon: p.icon,
              route: { name: 'platform', platform: p.id },
              isActive: (r) => r.name === 'platform' && r.platform === p.id
            })
          )}
        </div>

        <div className="nav-group">
          <div className="nav-group-label">Organize</div>
          {ORGANIZE_ENTRIES.map(renderEntry)}
        </div>

        <div className="nav-group">
          <div className="nav-group-label">System</div>
          {SYSTEM_ENTRIES.map(renderEntry)}
        </div>
      </nav>

      {!collapsed && (
        <div className="sidebar-footer">
          <Watermark />
        </div>
      )}
    </aside>
  );
}
