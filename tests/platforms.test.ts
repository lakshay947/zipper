import { describe, expect, it } from 'vitest';
import { detectPlatform, inferContentType } from '../src/lib/url';

describe('Platform registry detection', () => {
  it('Matches core domains, subdomains, and short links', () => {
    expect(detectPlatform('https://m.youtube.com/watch?v=123')).toBe('youtube');
    expect(detectPlatform('https://music.youtube.com/watch?v=123')).toBe('youtube');
    expect(detectPlatform('https://youtu.be/abc123XYZ?si=1')).toBe('youtube');
    expect(detectPlatform('https://fb.watch/xyz/')).toBe('facebook');
    expect(detectPlatform('https://m.facebook.com/story.php?id=1')).toBe('facebook');
    expect(detectPlatform('https://twitter.com/user/status/1')).toBe('x');
    expect(detectPlatform('https://t.co/abc')).toBe('x');
    expect(detectPlatform('https://lnkd.in/abc')).toBe('linkedin');
    expect(detectPlatform('https://in.pinterest.com/pin/123/')).toBe('pinterest');
    expect(detectPlatform('https://pinterest.co.uk/pin/123/')).toBe('pinterest');
    expect(detectPlatform('https://pin.it/abc')).toBe('pinterest');
  });

  it('Fixture 6: Instagram reel link', () => {
    const url = 'https://www.instagram.com/reel/Cx9AbCdEfGh/?igsh=123';
    const platform = detectPlatform(url);
    expect(platform).toBe('instagram');
    expect(inferContentType(url, platform)).toBe('reel');
  });

  it('Fixture 7: Reddit redd.it link', () => {
    const url = 'https://redd.it/1abcde';
    const platform = detectPlatform(url);
    expect(platform).toBe('reddit');
    expect(inferContentType(url, platform)).toBe('post');
  });

  it('Classifies unknown domains as websites or articles and no-URL as other', () => {
    expect(detectPlatform('https://example.org/docs')).toBe('websites');
    expect(detectPlatform('https://example.org/post', { isArticle: true })).toBe(
      'articles'
    );
    expect(detectPlatform(null, { hasTextOnly: true })).toBe('other');
    expect(detectPlatform(null, { hasFiles: true })).toBe('other');
  });

  it('Respects optional extra platforms flag', () => {
    expect(detectPlatform('https://github.com/org/repo', { enableExtraPlatforms: false })).toBe(
      'websites'
    );
    expect(detectPlatform('https://github.com/org/repo', { enableExtraPlatforms: true })).toBe(
      'github'
    );
    expect(detectPlatform('https://open.spotify.com/track/1', { enableExtraPlatforms: true })).toBe(
      'spotify'
    );
  });
});
