export interface MetadataResult {
  title: string | null;
  description: string | null;
  thumbnailUrl: string | null;
  faviconUrl: string | null;
  channelOrAuthor: string | null;
  isArticle: boolean;
  readingTimeMinutes: number | null;
  status: 'ok' | 'partial' | 'failed';
}
