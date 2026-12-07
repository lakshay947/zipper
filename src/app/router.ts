import type { PlatformId } from '../config/platforms';

export type Route =
  | { name: 'home' }
  | { name: 'all' }
  | { name: 'platform'; platform: PlatformId }
  | { name: 'collections'; collectionId?: string }
  | { name: 'favourites' }
  | { name: 'archive' }
  | { name: 'trash' }
  | { name: 'settings' }
  | { name: 'privacy' }
  | {
      name: 'save';
      pendingId?: string;
      shareError?: string;
      url?: string;
      title?: string;
      text?: string;
    };

export function parseRoute(pathname: string, search: string): Route {
  const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(search);

  if (cleanPath === '/all') return { name: 'all' };
  if (cleanPath.startsWith('/platform/')) {
    const platform = cleanPath.slice('/platform/'.length) as PlatformId;
    return { name: 'platform', platform };
  }
  if (cleanPath === '/collections') return { name: 'collections' };
  if (cleanPath.startsWith('/collections/')) {
    const collectionId = decodeURIComponent(cleanPath.slice('/collections/'.length));
    return { name: 'collections', collectionId };
  }
  if (cleanPath === '/favourites') return { name: 'favourites' };
  if (cleanPath === '/archive') return { name: 'archive' };
  if (cleanPath === '/trash') return { name: 'trash' };
  if (cleanPath === '/settings') return { name: 'settings' };
  if (cleanPath === '/privacy') return { name: 'privacy' };
  if (cleanPath === '/save') {
    return {
      name: 'save',
      pendingId: params.get('pending') ?? undefined,
      shareError: params.get('shareError') ?? undefined,
      url: params.get('url') ?? undefined,
      title: params.get('title') ?? undefined,
      text: params.get('text') ?? undefined
    };
  }
  return { name: 'home' };
}

export function routeToPath(route: Route): string {
  switch (route.name) {
    case 'home':
      return '/';
    case 'all':
      return '/all';
    case 'platform':
      return `/platform/${route.platform}`;
    case 'collections':
      return route.collectionId
        ? `/collections/${encodeURIComponent(route.collectionId)}`
        : '/collections';
    case 'favourites':
      return '/favourites';
    case 'archive':
      return '/archive';
    case 'trash':
      return '/trash';
    case 'settings':
      return '/settings';
    case 'privacy':
      return '/privacy';
    case 'save': {
      const sp = new URLSearchParams();
      if (route.pendingId) sp.set('pending', route.pendingId);
      if (route.shareError) sp.set('shareError', route.shareError);
      if (route.url) sp.set('url', route.url);
      if (route.title) sp.set('title', route.title);
      if (route.text) sp.set('text', route.text);
      const q = sp.toString();
      return q ? `/save?${q}` : '/save';
    }
  }
}

export function navigateTo(route: Route, replace = false): void {
  const path = routeToPath(route);
  if (replace) {
    window.history.replaceState(null, '', path);
  } else {
    window.history.pushState(null, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
