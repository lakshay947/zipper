import { Workbox } from 'workbox-window';
import { SHARE_CHANNEL_NAME } from '../lib/shareTargetHandler';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface SwBridgeCallbacks {
  onUpdateAvailable: (applyUpdate: () => void) => void;
  onPendingShareReceived: (pendingId: string) => void;
  onInstallPromptReady: (evt: BeforeInstallPromptEvent) => void;
}

export function initPwaRuntime(callbacks: SwBridgeCallbacks): () => void {
  const cleanups: Array<() => void> = [];

  const swContainer = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (swContainer && import.meta.env.PROD) {
    const wb = new Workbox('/sw.js');
    wb.addEventListener('waiting', () => {
      callbacks.onUpdateAvailable(() => {
        wb.addEventListener('controlling', () => {
          window.location.reload();
        });
        wb.messageSkipWaiting();
      });
    });
    void wb.register().catch(() => {
      // Service worker registration can fail in private browsing or unsecure HTTP contexts.
    });
  }

  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(SHARE_CHANNEL_NAME);
    const onMessage = (event: MessageEvent<{ type?: string; id?: string }>) => {
      if (event.data.type === 'pending-share' && event.data.id) {
        callbacks.onPendingShareReceived(event.data.id);
      }
    };
    channel.addEventListener('message', onMessage);
    cleanups.push(() => {
      channel.removeEventListener('message', onMessage);
      channel.close();
    });
  }

  const onInstallPrompt = (e: Event) => {
    e.preventDefault();
    callbacks.onInstallPromptReady(e as BeforeInstallPromptEvent);
  };
  window.addEventListener('beforeinstallprompt', onInstallPrompt);
  cleanups.push(() => {
    window.removeEventListener('beforeinstallprompt', onInstallPrompt);
  });

  const storageApi = navigator.storage as StorageManager | undefined;
  if (storageApi && typeof storageApi.persist === 'function') {
    void storageApi.persist().catch(() => false);
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
