// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SyncTombstone } from '../src/db/schema';
import { enablePinLock, verifyPin } from '../src/services/appLock';
import { mergeRecordsLww } from '../src/services/syncClient';

// Provide minimal localStorage mock in node environment for PIN lock helper
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k)
  },
  configurable: true
});

describe('Optional LWW Sync & PIN App Lock', () => {
  it('Resolves conflicts with Last-Write-Wins on updatedAt and respects tombstones', () => {
    const local = [
      { id: '1', updatedAt: '2026-12-04T10:00:00.000Z', title: 'Local Older' },
      { id: '2', updatedAt: '2026-12-04T12:00:00.000Z', title: 'Local Newer' },
      { id: '3', updatedAt: '2026-12-04T09:00:00.000Z', title: 'To Delete' }
    ];
    const remote = [
      { id: '1', updatedAt: '2026-12-04T11:00:00.000Z', title: 'Remote Newer' },
      { id: '2', updatedAt: '2026-12-04T08:00:00.000Z', title: 'Remote Older' },
      { id: '4', updatedAt: '2026-12-04T10:00:00.000Z', title: 'Remote Only' }
    ];
    const tombstones: SyncTombstone[] = [
      {
        id: '3',
        table: 'items',
        deletedAt: '2026-12-04T10:00:00.000Z',
        updatedAt: '2026-12-04T10:00:00.000Z'
      }
    ];

    const plan = mergeRecordsLww(local, remote, tombstones);
    expect(plan.toPutLocal.map((r) => r.id)).toEqual(['1', '4']);
    expect(plan.toPushRemote.map((r) => r.id)).toEqual(['2']);
    expect(plan.toDeleteLocalIds).toEqual(['3']);
  });

  it('Hashes and verifies salted PINs without storing plaintext PIN', async () => {
    const cfg = await enablePinLock('4829');
    expect(cfg.pinHash).not.toContain('4829');
    expect(await verifyPin('4829', cfg)).toBe(true);
    expect(await verifyPin('0000', cfg)).toBe(false);
  });
});
