export type CorePlatformId =
  | 'youtube'
  | 'instagram'
  | 'facebook'
  | 'x'
  | 'reddit'
  | 'linkedin'
  | 'pinterest'
  | 'websites'
  | 'articles'
  | 'other';

export type ExtraPlatformId =
  | 'tiktok'
  | 'threads'
  | 'telegram'
  | 'spotify'
  | 'github'
  | 'medium'
  | 'substack'
  | 'maps';

export type PlatformId = CorePlatformId | ExtraPlatformId;

export type IconName =
  | 'home'
  | 'all'
  | 'youtube'
  | 'instagram'
  | 'facebook'
  | 'x'
  | 'reddit'
  | 'linkedin'
  | 'pinterest'
  | 'globe'
  | 'article'
  | 'other'
  | 'collections'
  | 'star'
  | 'archive'
  | 'trash'
  | 'settings'
  | 'search'
  | 'plus'
  | 'more'
  | 'close'
  | 'check'
  | 'copy'
  | 'share'
  | 'edit'
  | 'external'
  | 'calendar'
  | 'filter'
  | 'chevron'
  | 'refresh';

export interface PlatformRule {
  id: PlatformId;
  label: string;
  shortLabel: string;
  icon: IconName;
  monogram?: string;
  domains: readonly string[];
  domainPrefixes?: readonly string[];
  extraOnly?: boolean;
  promoted?: boolean;
}

export const PLATFORM_REGISTRY: readonly PlatformRule[] = [
  {
    id: 'youtube',
    label: 'YouTube',
    shortLabel: 'YouTube',
    icon: 'youtube',
    domains: ['youtube.com', 'youtu.be', 'youtube-nocookie.com']
  },
  {
    id: 'instagram',
    label: 'Instagram',
    shortLabel: 'Instagram',
    icon: 'instagram',
    domains: ['instagram.com', 'instagr.am']
  },
  {
    id: 'facebook',
    label: 'Facebook',
    shortLabel: 'Facebook',
    icon: 'facebook',
    domains: ['facebook.com', 'fb.watch', 'fb.com', 'fb.me']
  },
  {
    id: 'x',
    label: 'X / Twitter',
    shortLabel: 'X',
    icon: 'x',
    domains: ['x.com', 'twitter.com', 't.co', 'mobile.twitter.com']
  },
  {
    id: 'reddit',
    label: 'Reddit',
    shortLabel: 'Reddit',
    icon: 'reddit',
    domains: ['reddit.com', 'redd.it', 'old.reddit.com', 'new.reddit.com']
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    shortLabel: 'LinkedIn',
    icon: 'linkedin',
    domains: ['linkedin.com', 'lnkd.in']
  },
  {
    id: 'pinterest',
    label: 'Pinterest',
    shortLabel: 'Pinterest',
    icon: 'pinterest',
    domains: ['pin.it'],
    domainPrefixes: ['pinterest.']
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    icon: 'other',
    monogram: 'TT',
    domains: ['tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'],
    extraOnly: true
  },
  {
    id: 'threads',
    label: 'Threads',
    shortLabel: 'Threads',
    icon: 'other',
    monogram: 'TH',
    domains: ['threads.net', 'threads.com'],
    extraOnly: true
  },
  {
    id: 'telegram',
    label: 'Telegram',
    shortLabel: 'Telegram',
    icon: 'other',
    monogram: 'TG',
    domains: ['t.me', 'telegram.me', 'telegram.org'],
    extraOnly: true
  },
  {
    id: 'spotify',
    label: 'Spotify',
    shortLabel: 'Spotify',
    icon: 'other',
    monogram: 'SP',
    domains: ['open.spotify.com', 'spotify.com', 'spotify.link'],
    extraOnly: true
  },
  {
    id: 'github',
    label: 'GitHub',
    shortLabel: 'GitHub',
    icon: 'other',
    monogram: 'GH',
    domains: ['github.com', 'gist.github.com'],
    extraOnly: true
  },
  {
    id: 'medium',
    label: 'Medium',
    shortLabel: 'Medium',
    icon: 'article',
    monogram: 'MD',
    domains: ['medium.com'],
    extraOnly: true
  },
  {
    id: 'substack',
    label: 'Substack',
    shortLabel: 'Substack',
    icon: 'article',
    monogram: 'SS',
    domains: ['substack.com'],
    extraOnly: true
  },
  {
    id: 'maps',
    label: 'Google Maps',
    shortLabel: 'Maps',
    icon: 'globe',
    monogram: 'GM',
    domains: ['maps.google.com', 'maps.app.goo.gl', 'goo.gl'],
    extraOnly: true
  },
  {
    id: 'articles',
    label: 'Articles',
    shortLabel: 'Articles',
    icon: 'article',
    domains: []
  },
  {
    id: 'websites',
    label: 'Websites',
    shortLabel: 'Websites',
    icon: 'globe',
    domains: []
  },
  {
    id: 'other',
    label: 'Other',
    shortLabel: 'Other',
    icon: 'other',
    domains: []
  }
];

export const CORE_PLATFORMS: readonly PlatformRule[] = PLATFORM_REGISTRY.filter(
  (p) => !p.extraOnly
);

export const OTHER_PLATFORM_RULE: PlatformRule = {
  id: 'other',
  label: 'Other',
  shortLabel: 'Other',
  icon: 'other',
  domains: []
};

export function getPlatformMeta(id: PlatformId): PlatformRule {
  return PLATFORM_REGISTRY.find((p) => p.id === id) ?? OTHER_PLATFORM_RULE;
}
