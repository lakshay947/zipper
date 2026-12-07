import { afterEach, describe, expect, it } from 'vitest';
import {
  assertSafePublicUrl,
  checkRateLimit,
  extractMetadataForUrl,
  isPublicIpAddress,
  parseHtmlMetadata,
  resetRateLimiter
} from '../src/server/metadataHandler';

afterEach(() => {
  resetRateLimiter();
});

describe('SSRF protection & IP validation', () => {
  it('Blocks private, loopback, link-local, and metadata IP addresses', () => {
    expect(isPublicIpAddress('127.0.0.1')).toBe(false);
    expect(isPublicIpAddress('10.0.0.5')).toBe(false);
    expect(isPublicIpAddress('172.16.4.2')).toBe(false);
    expect(isPublicIpAddress('192.168.1.1')).toBe(false);
    expect(isPublicIpAddress('169.254.169.254')).toBe(false);
    expect(isPublicIpAddress('0.0.0.1')).toBe(false);
    expect(isPublicIpAddress('::1')).toBe(false);
    expect(isPublicIpAddress('fc00::1')).toBe(false);
    expect(isPublicIpAddress('fe80::1')).toBe(false);
    expect(isPublicIpAddress('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicIpAddress('93.184.216.34')).toBe(true);
    expect(isPublicIpAddress('2606:4700:4700::1111')).toBe(true);
  });

  it('Blocks internal hostnames, credentialed URLs, and non-http schemes', async () => {
    await expect(assertSafePublicUrl('http://localhost/admin')).rejects.toThrow();
    await expect(assertSafePublicUrl('http://metadata.google.internal/')).rejects.toThrow();
    await expect(assertSafePublicUrl('https://user:pass@example.com/')).rejects.toThrow();
    await expect(assertSafePublicUrl('file:///etc/passwd')).rejects.toThrow();
  });

  it('Blocks DNS resolution pointing to private IP', async () => {
    await expect(
      assertSafePublicUrl('https://rebind.example.com/', () =>
        Promise.resolve([{ address: '127.0.0.1', family: 4 }])
      )
    ).rejects.toThrow(/private/i);
  });

  it('Blocks redirects to private IPs or > 3 hops', async () => {
    const publicLookup = () => Promise.resolve([{ address: '93.184.216.34', family: 4 }]);
    const redirectFetch: typeof fetch = () =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' }
        })
      );

    await expect(
      extractMetadataForUrl('https://example.com/go', {
        lookupFn: publicLookup,
        fetchFn: redirectFetch
      })
    ).rejects.toThrow();
  });
});

describe('Rate limiting & HTML/oEmbed metadata parsing', () => {
  it('Enforces per-IP sliding window rate limit', () => {
    const now = 1_000_000;
    expect(checkRateLimit('1.2.3.4', 2, 60_000, now).allowed).toBe(true);
    expect(checkRateLimit('1.2.3.4', 2, 60_000, now + 10).allowed).toBe(true);
    const blocked = checkRateLimit('1.2.3.4', 2, 60_000, now + 20);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('Parses Open Graph, JSON-LD, article reading time, and sanitizes XSS tags', () => {
    const html = `
      <html>
        <head>
          <title>Fallback Title</title>
          <meta property="og:title" content="&lt;script&gt;alert(1)&lt;/script&gt;Deep Dive" />
          <meta property="og:type" content="article" />
          <meta property="og:image" content="/cover.webp" />
          <meta name="author" content="Ada Lovelace" />
          <link rel="icon" href="javascript:alert(1)" />
          <link rel="shortcut icon" href="/favicon.svg" />
          <script type="application/ld+json">
            {"@type":"Article","wordCount":660,"description":"Clean summary"}
          </script>
        </head>
        <body><article><p>Article body</p></article></body>
      </html>
    `;
    const meta = parseHtmlMetadata(html, new URL('https://example.com/post'));
    expect(meta.title).toBe('alert(1) Deep Dive');
    expect(meta.thumbnailUrl).toBe('https://example.com/cover.webp');
    expect(meta.faviconUrl).toBe('https://example.com/favicon.svg');
    expect(meta.isArticle).toBe(true);
    expect(meta.readingTimeMinutes).toBe(3);
    expect(meta.channelOrAuthor).toBe('Ada Lovelace');
    expect(meta.status).toBe('ok');
  });

  it('Returns clean fallback without login scraping for Instagram/Facebook', async () => {
    const res = await extractMetadataForUrl('https://www.instagram.com/reel/Cx9AbCdEfGh/', {
      lookupFn: () => Promise.resolve([{ address: '157.240.1.174', family: 4 }]),
      fetchFn: () => {
        throw new Error('Should not scrape Instagram');
      }
    });
    expect(res.status).toBe('partial');
    expect(res.title).toBeNull();
  });

  it('Uses YouTube oEmbed and preserves i.ytimg.com thumbnail fallback', async () => {
    const res = await extractMetadataForUrl('https://youtu.be/dQw4w9WgXcQ', {
      lookupFn: () => Promise.resolve([{ address: '142.250.72.14', family: 4 }]),
      fetchFn: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              title: 'Official Video',
              author_name: 'Channel Name'
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        )
    });
    expect(res.status).toBe('ok');
    expect(res.title).toBe('Official Video');
    expect(res.channelOrAuthor).toBe('Channel Name');
    expect(res.thumbnailUrl).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
  });
});
