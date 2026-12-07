import { describe, expect, it } from 'vitest';
import { validateSharedFiles } from '../src/lib/files';
import {
  extractShareUrls,
  extractYouTubeVideoId,
  normalizeUrl,
  validateHttpUrl
} from '../src/lib/url';

describe('URL extraction, security, and normalization', () => {
  it('Fixture 1: URL only inside text field', () => {
    const res = extractShareUrls({
      title: '',
      text: 'https://example.com/article?utm_source=x',
      url: ''
    });
    expect(res.primaryUrl).toBe('https://example.com/article?utm_source=x');
    expect(normalizeUrl(res.primaryUrl ?? '')).toBe('https://example.com/article');
  });

  it('Fixture 2: Title + text containing a URL with trailing punctuation', () => {
    const res = extractShareUrls({
      title: 'Great post',
      text: 'Check this out: https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share!',
      url: ''
    });
    expect(res.primaryUrl).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share'
    );
    expect(res.sharedText).toContain('Check this out:');
    expect(normalizeUrl(res.primaryUrl ?? '')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
  });

  it('Fixture 3: Several URLs including bare www. without scheme', () => {
    const res = extractShareUrls({
      text: 'Compare https://a.com/1 and www.b.com/2.'
    });
    expect(res.urls).toEqual(['https://a.com/1', 'https://www.b.com/2']);
    expect(res.primaryUrl).toBe('https://a.com/1');
  });

  it('Fixture 4: Text with no URL', () => {
    const res = extractShareUrls({
      title: 'Idea',
      text: 'Buy archival paper tomorrow'
    });
    expect(res.urls).toEqual([]);
    expect(res.primaryUrl).toBeNull();
    expect(res.sharedText).toBe('Buy archival paper tomorrow');
  });

  it('Fixture 5: youtu.be with ?si= tracking param resolves canonically', () => {
    const raw = 'https://youtu.be/abc123XYZ?si=trackingToken&t=42';
    expect(extractYouTubeVideoId(raw)).toBe('abc123XYZ');
    expect(normalizeUrl(raw)).toBe(
      'https://www.youtube.com/watch?t=42&v=abc123XYZ'
    );
  });

  it('Rejects dangerous non-HTTP(S) URL schemes', () => {
    expect(validateHttpUrl('javascript:alert(1)')).toBeNull();
    expect(validateHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(validateHttpUrl('vbscript:msgbox(1)')).toBeNull();
    expect(validateHttpUrl('file:///etc/passwd')).toBeNull();
  });

  it('Preserves balanced Wikipedia parentheses while trimming enclosing punctuation', () => {
    const res = extractShareUrls({
      text: '(Read https://en.wikipedia.org/wiki/URL_(disambiguation))'
    });
    expect(res.primaryUrl).toBe(
      'https://en.wikipedia.org/wiki/URL_(disambiguation)'
    );
  });

  it('Fixture 8: Validates allowed shared files and rejects unsupported types', () => {
    const pdf = new File(['%PDF-1.4'], 'receipt.pdf', { type: 'application/pdf' });
    const bad = new File(['MZ'], 'payload.exe', { type: 'application/x-msdownload' });
    const res = validateSharedFiles([pdf, bad]);
    expect(res.valid).toHaveLength(1);
    expect(res.valid[0]?.name).toBe('receipt.pdf');
    expect(res.errors).toHaveLength(1);
  });
});
