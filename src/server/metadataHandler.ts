import dns from 'node:dns/promises';
import net from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MetadataResult } from '../lib/metadataTypes.js';
import { sanitizeInlineText, stripHtmlTags } from '../lib/sanitize.js';
import { extractYouTubeVideoId, validateHttpUrl } from '../lib/url.js';

export type { MetadataResult };

export interface MetadataHandlerOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  lookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  fetchFn?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = Number(process.env.METADATA_TIMEOUT_MS) || 5000;
const DEFAULT_MAX_BYTES = Number(process.env.METADATA_MAX_BYTES) || 512 * 1024;
const DEFAULT_MAX_REDIRECTS = 3;
const DEFAULT_RATE_MAX = Number(process.env.METADATA_RATE_LIMIT_MAX) || 30;
const DEFAULT_RATE_WINDOW_MS = Number(process.env.METADATA_RATE_LIMIT_WINDOW_MS) || 60_000;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata'
]);

const rateMap = new Map<string, number[]>();

export function resetRateLimiter(): void {
  rateMap.clear();
}

export function checkRateLimit(
  clientIp: string,
  maxRequests = DEFAULT_RATE_MAX,
  windowMs = DEFAULT_RATE_WINDOW_MS,
  now = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  const key = clientIp || 'unknown';
  const cutoff = now - windowMs;
  const recent = (rateMap.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateMap.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  rateMap.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function inCidr4(ipInt: number, base: string, bits: number): boolean {
  const baseInt = ipv4ToInt(base);
  if (baseInt === null) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPublicIpAddress(ip: string): boolean {
  const clean = ip.split('%')[0]?.trim().toLowerCase() ?? '';
  const version = net.isIP(clean);
  if (version === 4) {
    const num = ipv4ToInt(clean);
    if (num === null) return false;
    const blockedRanges: ReadonlyArray<readonly [string, number]> = [
      ['0.0.0.0', 8],
      ['10.0.0.0', 8],
      ['100.64.0.0', 10],
      ['127.0.0.0', 8],
      ['169.254.0.0', 16],
      ['172.16.0.0', 12],
      ['192.0.0.0', 24],
      ['192.0.2.0', 24],
      ['192.168.0.0', 16],
      ['198.18.0.0', 15],
      ['198.51.100.0', 24],
      ['203.0.113.0', 24],
      ['224.0.0.0', 4],
      ['240.0.0.0', 4]
    ];
    return !blockedRanges.some(([base, bits]) => inCidr4(num, base, bits));
  }

  if (version === 6) {
    if (clean === '::' || clean === '::1') return false;
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) {
        return isPublicIpAddress(mapped);
      }
      // Handle hex mapped IPv4 e.g. ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = Number.parseInt(hexParts[0] ?? '', 16);
        const lo = Number.parseInt(hexParts[1] ?? '', 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const ipv4 = `${String((hi >> 8) & 255)}.${String(hi & 255)}.${String((lo >> 8) & 255)}.${String(lo & 255)}`;
          return isPublicIpAddress(ipv4);
        }
      }
      return false;
    }
    const firstHextet = Number.parseInt(clean.split(':')[0] || '0', 16);
    if (!Number.isFinite(firstHextet)) return false;
    // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
    if ((firstHextet & 0xfe00) === 0xfc00) return false;
    if ((firstHextet & 0xffc0) === 0xfe80) return false;
    if ((firstHextet & 0xff00) === 0xff00) return false;
    if (clean.startsWith('2001:db8:')) return false;
    return true;
  }

  return false;
}

export async function assertSafePublicUrl(
  rawUrl: string,
  lookupFn: (hostname: string) => Promise<Array<{ address: string; family: number }>> = (h) =>
    dns.lookup(h, { all: true })
): Promise<URL> {
  const valid = validateHttpUrl(rawUrl);
  if (!valid) {
    throw new Error('Only http and https URLs are allowed.');
  }
  const parsed = new URL(valid);
  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    throw new Error('Internal or reserved hostnames are blocked.');
  }

  if (net.isIP(host)) {
    if (!isPublicIpAddress(host)) {
      throw new Error('Target IP address is private or reserved.');
    }
    return parsed;
  }

  const resolved = await lookupFn(host);
  if (resolved.length === 0) {
    throw new Error('Could not resolve hostname.');
  }
  for (const record of resolved) {
    if (!isPublicIpAddress(record.address)) {
      throw new Error('Resolved IP address is private or reserved.');
    }
  }
  return parsed;
}

async function readBodyCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const txt = await res.text();
    return txt.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    const remaining = maxBytes - total;
    if (value.byteLength > remaining) {
      chunks.push(value.slice(0, remaining));
      total += remaining;
      await reader.cancel();
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

async function fetchWithSsrfGuard(
  targetUrl: string,
  options: Required<
    Pick<MetadataHandlerOptions, 'timeoutMs' | 'maxBytes' | 'maxRedirects' | 'lookupFn' | 'fetchFn'>
  >
): Promise<{ finalUrl: URL; contentType: string; body: string }> {
  let current = await assertSafePublicUrl(targetUrl, options.lookupFn);

  for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, options.timeoutMs);

    let res: Response;
    try {
      res = await options.fetchFn(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'ZIPPER-MetadataBot/1.0 (+https://zipper.app)',
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5'
        }
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc || hop === options.maxRedirects) {
        throw new Error('Too many redirects.');
      }
      const nextUrl = new URL(loc, current).toString();
      current = await assertSafePublicUrl(nextUrl, options.lookupFn);
      continue;
    }

    if (!res.ok) {
      throw new Error(`Upstream returned HTTP ${String(res.status)}`);
    }

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const body = await readBodyCapped(res, options.maxBytes);
    return { finalUrl: current, contentType, body };
  }

  throw new Error('Redirect limit exceeded.');
}

function getOEmbedEndpoint(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  const encoded = encodeURIComponent(url.toString());
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
    return `https://www.youtube.com/oembed?url=${encoded}&format=json`;
  }
  if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it') {
    return `https://www.reddit.com/oembed?url=${encoded}`;
  }
  if (host.startsWith('pinterest.') || /\.pinterest\./.test(host) || host === 'pin.it') {
    return `https://www.pinterest.com/oembed.json?url=${encoded}`;
  }
  if (host === 'x.com' || host === 'twitter.com' || host.endsWith('.twitter.com')) {
    return `https://publish.twitter.com/oembed?url=${encoded}&omit_script=true`;
  }
  return null;
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(tag)) !== null) {
    const key = match[1]?.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    if (key) attrs[key] = value;
  }
  return attrs;
}

function resolveSafeAssetUrl(raw: string | null | undefined, baseUrl: URL): string | null {
  if (!raw) return null;
  try {
    const resolved = new URL(raw.trim(), baseUrl).toString();
    return validateHttpUrl(resolved);
  } catch {
    return null;
  }
}

export function parseHtmlMetadata(html: string, baseUrl: URL): MetadataResult {
  const metas = new Map<string, string>();
  const metaRe = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = metaRe.exec(html)) !== null) {
    const attrs = parseAttributes(m[0]);
    const key = (attrs.property ?? attrs.name ?? '').toLowerCase();
    const content = attrs.content;
    if (key && content && !metas.has(key)) {
      metas.set(key, sanitizeInlineText(stripHtmlTags(content), 500));
    }
  }

  let jsonLdTitle: string | null = null;
  let jsonLdDesc: string | null = null;
  let jsonLdAuthor: string | null = null;
  let jsonLdImage: string | null = null;
  let jsonLdArticle = false;
  let wordCount: number | null = null;

  const ldRe = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRe.exec(html)) !== null) {
    const rawJson = ldMatch[1]?.trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const obj = node as Record<string, unknown>;
        const rawType = obj['@type'];
        const typeVal = Array.isArray(rawType)
          ? rawType.filter((t): t is string => typeof t === 'string').join(' ').toLowerCase()
          : typeof rawType === 'string'
            ? rawType.toLowerCase()
            : '';
        if (typeVal.includes('article') || typeVal.includes('posting')) {
          jsonLdArticle = true;
        }
        if (!jsonLdTitle && typeof obj.headline === 'string') {
          jsonLdTitle = sanitizeInlineText(stripHtmlTags(obj.headline), 300);
        } else if (!jsonLdTitle && typeof obj.name === 'string') {
          jsonLdTitle = sanitizeInlineText(stripHtmlTags(obj.name), 300);
        }
        if (!jsonLdDesc && typeof obj.description === 'string') {
          jsonLdDesc = sanitizeInlineText(stripHtmlTags(obj.description), 500);
        }
        if (!jsonLdAuthor && obj.author && typeof obj.author === 'object') {
          const authObj = obj.author as Record<string, unknown>;
          if (typeof authObj.name === 'string') {
            jsonLdAuthor = sanitizeInlineText(stripHtmlTags(authObj.name), 120);
          }
        }
        if (!jsonLdImage && typeof obj.image === 'string') {
          jsonLdImage = resolveSafeAssetUrl(obj.image, baseUrl);
        } else if (!jsonLdImage && obj.image && typeof obj.image === 'object') {
          const imgObj = obj.image as Record<string, unknown>;
          if (typeof imgObj.url === 'string') {
            jsonLdImage = resolveSafeAssetUrl(imgObj.url, baseUrl);
          }
        }
        if (typeof obj.wordCount === 'number' && obj.wordCount > 0) {
          wordCount = Math.max(1, Math.round(obj.wordCount / 220));
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks cleanly.
    }
  }

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const tagTitle = titleMatch?.[1]
    ? sanitizeInlineText(stripHtmlTags(titleMatch[1]), 300)
    : null;

  let faviconUrl: string | null = null;
  const linkRe = /<link\b[^>]*>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRe.exec(html)) !== null) {
    const attrs = parseAttributes(linkMatch[0]);
    const rel = (attrs.rel ?? '').toLowerCase();
    if (
      rel === 'icon' ||
      rel === 'shortcut icon' ||
      rel === 'apple-touch-icon'
    ) {
      const resolved = resolveSafeAssetUrl(attrs.href, baseUrl);
      if (resolved) {
        faviconUrl = resolved;
        break;
      }
    }
  }
  if (!faviconUrl) {
    faviconUrl = `${baseUrl.origin}/favicon.ico`;
  }

  const title =
    metas.get('og:title') ||
    metas.get('twitter:title') ||
    jsonLdTitle ||
    tagTitle ||
    null;

  const description =
    metas.get('og:description') ||
    metas.get('twitter:description') ||
    metas.get('description') ||
    jsonLdDesc ||
    null;

  const thumbnailUrl =
    resolveSafeAssetUrl(
      metas.get('og:image') ?? metas.get('twitter:image') ?? metas.get('twitter:image:src'),
      baseUrl
    ) ?? jsonLdImage;

  const channelOrAuthor =
    metas.get('author') ||
    metas.get('article:author') ||
    metas.get('og:site_name') ||
    jsonLdAuthor ||
    null;

  const ogType = (metas.get('og:type') ?? '').toLowerCase();
  const hasArticleTag = /<article\b/i.test(html);
  const hasPublishMeta = metas.has('article:published_time') || metas.has('date');
  const isArticle =
    ogType === 'article' || jsonLdArticle || (hasArticleTag && hasPublishMeta);

  let readingTimeMinutes = wordCount;
  if (readingTimeMinutes === null && isArticle) {
    const articleMatch = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html);
    if (articleMatch?.[1]) {
      const words = stripHtmlTags(articleMatch[1]).trim().split(/\s+/).filter(Boolean).length;
      if (words >= 80) {
        readingTimeMinutes = Math.max(1, Math.round(words / 220));
      }
    }
  }

  const hasAny = Boolean(title || description || thumbnailUrl);
  const status: MetadataResult['status'] = title
    ? 'ok'
    : hasAny
      ? 'partial'
      : 'failed';

  return {
    title,
    description,
    thumbnailUrl,
    faviconUrl,
    channelOrAuthor,
    isArticle,
    readingTimeMinutes,
    status
  };
}

export async function extractMetadataForUrl(
  rawUrl: string,
  opts: MetadataHandlerOptions = {}
): Promise<MetadataResult> {
  const guardOpts = {
    timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxBytes: opts.maxBytes ?? DEFAULT_MAX_BYTES,
    maxRedirects: opts.maxRedirects ?? DEFAULT_MAX_REDIRECTS,
    lookupFn: opts.lookupFn ?? ((h: string) => dns.lookup(h, { all: true })),
    fetchFn: opts.fetchFn ?? fetch
  };

  const target = await assertSafePublicUrl(rawUrl, guardOpts.lookupFn);
  const host = target.hostname.toLowerCase();

  // Do not scrape login-walled Instagram or Facebook pages
  const isAuthWallPlatform =
    host === 'instagram.com' ||
    host.endsWith('.instagram.com') ||
    host === 'facebook.com' ||
    host.endsWith('.facebook.com') ||
    host === 'fb.watch' ||
    host === 'fb.com';

  // 1. Platform oEmbed first
  const oembedUrl = getOEmbedEndpoint(target);
  let oembedData: Partial<MetadataResult> = {};
  if (oembedUrl) {
    try {
      const res = await fetchWithSsrfGuard(oembedUrl, guardOpts);
      if (res.contentType.includes('application/json')) {
        const json = JSON.parse(res.body) as Record<string, unknown>;
        oembedData = {
          title:
            typeof json.title === 'string'
              ? sanitizeInlineText(stripHtmlTags(json.title), 300)
              : null,
          channelOrAuthor:
            typeof json.author_name === 'string'
              ? sanitizeInlineText(stripHtmlTags(json.author_name), 120)
              : null,
          thumbnailUrl:
            typeof json.thumbnail_url === 'string'
              ? validateHttpUrl(json.thumbnail_url)
              : null,
          description:
            typeof json.html === 'string' && !json.title
              ? sanitizeInlineText(stripHtmlTags(json.html), 300)
              : null
        };
      }
    } catch {
      // Fallback to page HTML or YouTube thumbnail below.
    }
  }

  const ytId = extractYouTubeVideoId(target.toString());
  const ytThumbFallback = ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null;

  if (oembedData.title) {
    return {
      title: oembedData.title,
      description: oembedData.description ?? null,
      thumbnailUrl: oembedData.thumbnailUrl ?? ytThumbFallback,
      faviconUrl: `${target.origin}/favicon.ico`,
      channelOrAuthor: oembedData.channelOrAuthor ?? null,
      isArticle: false,
      readingTimeMinutes: null,
      status: 'ok'
    };
  }

  if (isAuthWallPlatform) {
    return {
      title: null,
      description: null,
      thumbnailUrl: null,
      faviconUrl: null,
      channelOrAuthor: null,
      isArticle: false,
      readingTimeMinutes: null,
      status: 'partial'
    };
  }

  // 2-4. Open Graph / Twitter / JSON-LD / <title> & favicon
  try {
    const page = await fetchWithSsrfGuard(target.toString(), guardOpts);
    if (!page.contentType.includes('text/html') && !page.contentType.includes('application/xhtml')) {
      return {
        title: null,
        description: null,
        thumbnailUrl: ytThumbFallback,
        faviconUrl: `${page.finalUrl.origin}/favicon.ico`,
        channelOrAuthor: null,
        isArticle: false,
        readingTimeMinutes: null,
        status: 'partial'
      };
    }

    const htmlMeta = parseHtmlMetadata(page.body, page.finalUrl);
    return {
      ...htmlMeta,
      thumbnailUrl: htmlMeta.thumbnailUrl ?? ytThumbFallback
    };
  } catch {
    if (ytThumbFallback) {
      return {
        title: null,
        description: null,
        thumbnailUrl: ytThumbFallback,
        faviconUrl: `${target.origin}/favicon.ico`,
        channelOrAuthor: null,
        isArticle: false,
        readingTimeMinutes: null,
        status: 'partial'
      };
    }
    throw new Error('Metadata fetch failed.');
  }
}

export function getClientIpFromNodeReq(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0]?.trim() || 'unknown';
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export async function handleNodeMetadataRequest(
  req: IncomingMessage,
  res: ServerResponse,
  opts: MetadataHandlerOptions = {}
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  const clientIp = getClientIpFromNodeReq(req);
  const limit = checkRateLimit(
    clientIp,
    opts.rateLimitMax ?? DEFAULT_RATE_MAX,
    opts.rateLimitWindowMs ?? DEFAULT_RATE_WINDOW_MS
  );
  if (!limit.allowed) {
    res.statusCode = 429;
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    res.end(JSON.stringify({ error: 'Rate limit exceeded. Try again shortly.' }));
    return;
  }

  let bodyText = '';
  for await (const chunk of req) {
    bodyText += typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8');
    if (bodyText.length > 8192) {
      res.statusCode = 413;
      res.end(JSON.stringify({ error: 'Request payload too large.' }));
      return;
    }
  }

  let targetUrl = '';
  try {
    const parsed = JSON.parse(bodyText) as { url?: unknown };
    if (typeof parsed.url === 'string') {
      targetUrl = parsed.url;
    }
  } catch {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Invalid JSON request body.' }));
    return;
  }

  if (!targetUrl) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Missing url parameter.' }));
    return;
  }

  try {
    const metadata = await extractMetadataForUrl(targetUrl, opts);
    res.statusCode = 200;
    res.end(JSON.stringify(metadata));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch metadata.';
    const isBlocked =
      message.includes('private') ||
      message.includes('reserved') ||
      message.includes('Internal') ||
      message.includes('Only http');
    res.statusCode = isBlocked ? 400 : 502;
    res.end(JSON.stringify({ error: message }));
  }
}
