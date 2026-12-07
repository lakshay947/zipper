import type { PlatformId, IconName } from '../config/platforms';
import type { ContentType } from '../lib/url';
import type { ThemePreference } from '../app/theme';

export type MetadataStatus = 'pending' | 'ok' | 'partial' | 'failed';
export type SaveSource = 'share' | 'paste' | 'import' | 'quick-save' | 'bookmarklet';

export interface SharedFileRef {
  blobId: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface SavedItem {
  id: string;
  url: string | null;
  normalizedUrl: string | null;
  title: string;
  nickname: string;
  note: string;
  tags: string[];
  platform: PlatformId;
  platformOverridden: boolean;
  contentType: ContentType;
  domain: string;
  faviconUrl: string | null;
  thumbnailUrl: string | null;
  channelOrAuthor: string | null;
  description: string | null;
  readingTimeMinutes: number | null;
  collectionId: string | null;
  sharedText: string | null;
  sharedFiles: SharedFileRef[];
  savedAt: string;
  updatedAt: string;
  isFavourite: boolean;
  isArchived: boolean;
  deletedAt: string | null;
  metadataStatus: MetadataStatus;
  metadataRetryCount: number;
  source: SaveSource;
  isHidden?: boolean;
}

export interface Collection {
  id: string;
  name: string;
  icon: IconName;
  colour: string;
  order: number;
  isPrivate: boolean;
  createdAt: string;
  lastUsedAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface PendingShare {
  id: string;
  title: string;
  text: string;
  url: string;
  fileRefs: SharedFileRef[];
  errors: string[];
  createdAt: string;
  expiresAt: string;
}

export interface StoredBlob {
  id: string;
  blob: Blob;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface AppSettings {
  id: 'user';
  theme: ThemePreference;
  density: 'compact' | 'comfortable';
  defaultSort: 'newest' | 'oldest';
  quickSaveMode: boolean;
  defaultCollectionId: string | null;
  autoDetectClipboard: boolean;
  stripTrackingParams: boolean;
  enableExtraPlatforms: boolean;
  analyticsOptIn: boolean;
  recentSearches: string[];
}

export interface SyncTombstone {
  id: string;
  table: 'items' | 'collections';
  deletedAt: string;
  updatedAt: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'user',
  theme: 'system',
  density: 'comfortable',
  defaultSort: 'newest',
  quickSaveMode: false,
  defaultCollectionId: null,
  autoDetectClipboard: false,
  stripTrackingParams: true,
  enableExtraPlatforms: false,
  analyticsOptIn: false,
  recentSearches: []
};
