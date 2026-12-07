import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  Collection,
  PendingShare,
  SavedItem,
  StoredBlob,
  SyncTombstone
} from './schema';

export const ZIPPER_DB_NAME = 'zipper-db';
export const ZIPPER_DB_VERSION = 2;

export class ZipperDatabase extends Dexie {
  items!: Table<SavedItem, string>;
  collections!: Table<Collection, string>;
  pendingShares!: Table<PendingShare, string>;
  fileBlobs!: Table<StoredBlob, string>;
  settings!: Table<AppSettings, string>;
  syncTombstones!: Table<SyncTombstone, string>;

  constructor(name = ZIPPER_DB_NAME) {
    super(name);

    this.version(1).stores({
      items:
        'id, normalizedUrl, platform, collectionId, savedAt, updatedAt, isFavourite, isArchived, deletedAt, *tags, metadataStatus',
      collections: 'id, order, lastUsedAt, updatedAt, deletedAt',
      pendingShares: 'id, createdAt, expiresAt',
      fileBlobs: 'id, createdAt',
      settings: 'id',
      syncTombstones: 'id, table, updatedAt'
    });

    this.version(2)
      .stores({
        items:
          'id, normalizedUrl, platform, collectionId, savedAt, updatedAt, isFavourite, isArchived, deletedAt, *tags, metadataStatus, [deletedAt+savedAt]',
        collections: 'id, order, lastUsedAt, updatedAt, deletedAt',
        pendingShares: 'id, createdAt, expiresAt',
        fileBlobs: 'id, createdAt',
        settings: 'id',
        syncTombstones: 'id, table, updatedAt'
      })
      .upgrade((tx) =>
        tx
          .table('items')
          .toCollection()
          .modify((item: Partial<SavedItem>) => {
            if (item.readingTimeMinutes === undefined) item.readingTimeMinutes = null;
            if (item.metadataRetryCount === undefined) item.metadataRetryCount = 0;
            if (item.isHidden === undefined) item.isHidden = false;
          })
      );
  }
}

export const db = new ZipperDatabase();
