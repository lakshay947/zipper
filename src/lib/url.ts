import { PLATFORM_REGISTRY } from '../config/platforms.js';
import type { PlatformId, PlatformRule } from '../config/platforms.js';
import { sanitizeMultilineText } from './sanitize.js';

export type ContentType =
  | 'video'
  | 'post'
  | 'reel'
  | 'article'
  | 'image'
  | 'profile'
  | 'note'
  | 'file'
  | 'link';

const URL_CANDIDATE_RE = /(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;

const TRACKING_PARAMS = new Set([
  'fbclid',
  'igshid',
  'igsh',
  'si',
  'feature',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref_src',
  'ref_url',
  'spm',
  '_hsenc',
  '_hsmi',
  'pp'
]);

function trimTrailingPunctuation(raw: string): string {
  let value = raw.trim();
  while (value.length > 0) {
    const last = value.charAt(value.length - 1);
    if (last === '.' || last === ',' || last === '!' || last === '?' || last === ';' || last === ':' || last === "'" || last === '"' || last === ']') {
      value = value.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const opens = (value.match(/\(/g) ?? []).length;
      const closes = (value.match(/\)/g) ?? []).length;
      if (closes > opens) {
        value = value.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return value;
}

export function validateHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (/^www\./i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  // Explicitly block dangerous schemes even before parsing
  if (/^(?:javascript|data|vbscript|file):/i.test(candidate)) {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      // Allow localhost only when strictly http/https in local tests if explicitly formed
      if (parsed.hostname !== 'localhost') {
        return null;
      }
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface SharePayloadInput {
  url?: string;
  text?: string;
  title?: string;
}

export interface ExtractedShareUrls {
  urls: string[];
  primaryUrl: string | null;
  sharedText: string | null;
}

function collectFromField(raw: string | undefined, seen: Set<string>, out: string[]): void {
  if (!raw) return;
  const trimmed = raw.trim();
  if (!trimmed) return;

  // If the entire field is a single valid URL (without spaces), prefer validating directly first
  if (!/\s/.test(trimmed)) {
    const direct = validateHttpUrl(trimTrailingPunctuation(trimmed));
    if (direct && !seen.has(direct)) {
      seen.add(direct);
      out.push(direct);
      return;
    }
  }

  const matches = trimmed.match(URL_CANDIDATE_RE);
  if (!matches) return;

  for (const match of matches) {
    const cleaned = trimTrailingPunctuation(match);
    const valid = validateHttpUrl(cleaned);
    if (valid && !seen.has(valid)) {
      seen.add(valid);
      out.push(valid);
    }
  }
}

export function extractShareUrls(fields: SharePayloadInput): ExtractedShareUrls {
  const urls: string[] = [];
  const seen = new Set<string>();

  collectFromField(fields.url, seen, urls);
  collectFromField(fields.text, seen, urls);
  collectFromField(fields.title, seen, urls);

  const rawText = sanitizeMultilineText(fields.text ?? '', 8000);
  return {
    urls,
    primaryUrl: urls[0] ?? null,
    sharedText: rawText || null
  };
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const valid = validateHttpUrl(rawUrl);
  if (!valid) return null;
  try {
    const u = new URL(valid);
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
      return seg && /^[a-zA-Z0-9_-]{6,20}$/.test(seg) ? seg : null;
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = u.pathname.replace(/^\/+/, '').split('/');
      if (
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeUrl(rawUrl: string, stripTracking = true): string | null {
  const valid = validateHttpUrl(rawUrl);
  if (!valid) return null;

  let target = new URL(valid);
  target.protocol = target.protocol.toLowerCase();
  target.hostname = target.hostname.toLowerCase();

  if (
    (target.protocol === 'http:' && target.port === '80') ||
    (target.protocol === 'https:' && target.port === '443')
  ) {
    target.port = '';
  }

  // Canonicalize youtu.be/<id> -> https://www.youtube.com/watch?v=<id>
  if (target.hostname === 'youtu.be' || target.hostname.endsWith('.youtu.be')) {
    const videoId = extractYouTubeVideoId(target.toString());
    if (videoId) {
      const next = new URL('https://www.youtube.com/watch');
      next.searchParams.set('v', videoId);
      target.searchParams.forEach((val, key) => {
        if (key !== 'v') {
          next.searchParams.append(key, val);
        }
      });
      target = next;
    }
  }

  if (stripTracking) {
    const toDelete: string[] = [];
    target.searchParams.forEach((_, key) => {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
        toDelete.push(key);
      }
    });
    for (const key of toDelete) {
      target.searchParams.delete(key);
    }
  }

  target.searchParams.sort();

  if (target.pathname.length > 1 && target.pathname.endsWith('/')) {
    target.pathname = target.pathname.replace(/\/+$/, '') || '/';
  }

  if (target.hash === '#') {
    target.hash = '';
  }

  return target.toString();
}

export function extractDomain(rawUrl: string | null): string {
  if (!rawUrl) return 'local';
  const valid = validateHttpUrl(rawUrl);
  if (!valid) return 'local';
  return new URL(valid).hostname.toLowerCase().replace(/^www\./, '');
}

function hostMatchesRule(host: string, rule: PlatformRule): boolean {
  for (const domain of rule.domains) {
    if (host === domain || host.endsWith(`.${domain}`)) {
      return true;
    }
  }
  if (rule.domainPrefixes) {
    for (const prefix of rule.domainPrefixes) {
      if (host.startsWith(prefix) || new RegExp(`(^|\\.)${prefix.replace('.', '\\.')}`).test(host)) {
        return true;
      }
    }
  }
  return false;
}

export interface DetectPlatformOptions {
  hasFiles?: boolean;
  hasTextOnly?: boolean;
  isArticle?: boolean;
  enableExtraPlatforms?: boolean;
}

export function detectPlatform(
  rawUrl: string | null,
  options: DetectPlatformOptions = {}
): PlatformId {
  if (!rawUrl) {
    return 'other';
  }

  const valid = validateHttpUrl(rawUrl);
  if (!valid) return 'other';

  const host = new URL(valid).hostname.toLowerCase();

  for (const rule of PLATFORM_REGISTRY) {
    if (rule.domains.length === 0 && !rule.domainPrefixes?.length) continue;
    if (rule.extraOnly && !options.enableExtraPlatforms) continue;
    if (hostMatchesRule(host, rule)) {
      return rule.id;
    }
  }

  return options.isArticle ? 'articles' : 'websites';
}

export function inferContentType(
  rawUrl: string | null,
  platform: PlatformId,
  hasFiles = false
): ContentType {
  if (!rawUrl) {
    return hasFiles ? 'file' : 'note';
  }
  const valid = validateHttpUrl(rawUrl);
  if (!valid) return 'link';

  const u = new URL(valid);
  const path = u.pathname.toLowerCase();

  if (platform === 'youtube') {
    return 'video';
  }
  if (platform === 'instagram') {
    if (path.startsWith('/reel/') || path.startsWith('/reels/')) return 'reel';
    if (path.startsWith('/p/')) return 'post';
    if (/^\/[^/]+\/?$/.test(path) && path !== '/') return 'profile';
    return 'post';
  }
  if (platform === 'facebook') {
    if (path.includes('/reel') || path.includes('/videos') || u.hostname.includes('fb.watch')) {
      return 'video';
    }
    return 'post';
  }
  if (platform === 'x') {
    if (path.includes('/status/')) return 'post';
    if (/^\/[^/]+\/?$/.test(path) && path !== '/') return 'profile';
    return 'post';
  }
  if (platform === 'reddit') {
    return 'post';
  }
  if (platform === 'linkedin') {
    if (path.startsWith('/in/') || path.startsWith('/company/')) return 'profile';
    if (path.startsWith('/pulse/')) return 'article';
    return 'post';
  }
  if (platform === 'pinterest') {
    return 'image';
  }
  if (platform === 'articles') {
    return 'article';
  }
  return 'link';
}
