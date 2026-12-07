/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import type { WorkboxPlugin } from 'workbox-core';
import { handleShareTargetRequest } from './lib/shareTargetHandler';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

interface SyncEventLike extends ExtendableEvent {
  tag: string;
}

clientsClaim();
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Intercept Web Share Target POST before SPA navigation handling
registerRoute(
  ({ url }) => url.pathname === '/share-target',
  async ({ request }) => handleShareTargetRequest(request),
  'POST'
);

// Runtime cache for external HTTPS thumbnails with bounded expiry
const cacheOkOrOpaquePlugin: WorkboxPlugin = {
  cacheWillUpdate: ({ response }) =>
    Promise.resolve(response.status === 200 || response.status === 0 ? response : null)
};

registerRoute(
  ({ request, url }) =>
    request.destination === 'image' &&
    url.origin !== self.location.origin &&
    url.protocol === 'https:',
  new CacheFirst({
    cacheName: 'zipper-thumbnails-v1',
    plugins: [
      cacheOkOrOpaquePlugin,
      new ExpirationPlugin({
        maxEntries: 150,
        maxAgeSeconds: 14 * 24 * 60 * 60,
        purgeOnQuotaError: true
      })
    ]
  })
);

// App-shell navigation with offline fallback
const appShellHandler = createHandlerBoundToURL('/index.html');
const navRoute = new NavigationRoute(
  async (options) => {
    try {
      return await appShellHandler(options);
    } catch {
      const offline = await caches.match('/offline.html');
      return offline ?? Response.error();
    }
  },
  {
    denylist: [/^\/api\//, /^\/share-target$/]
  }
);
registerRoute(navRoute);

self.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | null;
  if (data?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

self.addEventListener('sync', (event) => {
  const syncEvt = event as SyncEventLike;
  if (syncEvt.tag === 'zipper-metadata-retry') {
    syncEvt.waitUntil(
      Promise.resolve().then(() => {
        if (typeof BroadcastChannel !== 'undefined') {
          const channel = new BroadcastChannel('zipper-sync');
          channel.postMessage({ type: 'retry-metadata' });
          channel.close();
        }
      })
    );
  }
});
