// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../src/config/brand';

const ROOT = process.cwd();

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const norm = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (norm[0] ?? 0) + 0.7152 * (norm[1] ?? 0) + 0.0722 * (norm[2] ?? 0);
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hexToRgb(hex1));
  const l2 = relativeLuminance(hexToRgb(hex2));
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

function parseCssVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})/g)) {
    if (m[1] && m[2]) vars[m[1]] = m[2].toUpperCase();
  }
  return vars;
}

describe('WCAG 2.2 AA contrast, PWA manifest, CSP, and watermark invariants', () => {
  it('Enforces >= 4.5:1 text contrast and >= 3:1 watermark contrast in both Black and White themes', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/styles/tokens.css'), 'utf8');
    const [blackSection = '', whiteSection = ''] = css.split(':root[data-theme="white"]');
    const black = parseCssVars(blackSection);
    const white = parseCssVars(whiteSection);

    expect(black['--bg']).toBe('#000000');
    expect(black['--surface']).toBe('#0A0A0A');
    expect(white['--bg']).toBe('#FFFFFF');
    expect(white['--surface']).toBe('#F5F5F5');

    for (const theme of [black, white]) {
      const val = (k: string): string => {
        const v = theme[k];
        if (!v) throw new Error(`Missing CSS token ${k}`);
        return v;
      };
      expect(contrastRatio(val('--text'), val('--bg'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(val('--text'), val('--surface'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(val('--text-muted'), val('--bg'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(val('--text-muted'), val('--surface'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(val('--text-subtle'), val('--surface'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(val('--text-subtle'), val('--bg'))).toBeGreaterThanOrEqual(3.0);
      expect(contrastRatio(val('--btn-primary-fg'), val('--btn-primary-bg'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(val('--danger-fg'), val('--danger'))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('Verifies all manifest icons, splash images, and HTML assets exist on disk', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public/manifest.webmanifest'), 'utf8')
    ) as {
      id: string;
      start_url: string;
      scope: string;
      display: string;
      share_target: { action: string; method: string; enctype: string };
      icons: Array<{ src: string; purpose?: string }>;
      shortcuts: Array<{ url: string; icons?: Array<{ src: string }> }>;
    };

    expect(manifest.id).toBe('/');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.share_target.action).toBe('/share-target');
    expect(manifest.share_target.method).toBe('POST');
    expect(manifest.share_target.enctype).toBe('multipart/form-data');
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);

    for (const icon of manifest.icons) {
      expect(fs.existsSync(path.join(ROOT, 'public', icon.src.replace(/^\//, '')))).toBe(true);
    }

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(indexHtml).toContain('http-equiv="Content-Security-Policy"');
    expect(indexHtml).toContain("script-src 'self'");
    expect(indexHtml).toContain("object-src 'none'");
    expect(indexHtml).toContain('prefers-color-scheme: dark');
    expect(indexHtml).toContain('prefers-color-scheme: light');
    expect(indexHtml).toContain('<meta name="author" content="KRYPTONITE 6" />');

    for (const m of indexHtml.matchAll(/href="\/((?:icons|splash)\/[^"]+)"/g)) {
      if (m[1]) {
        expect(fs.existsSync(path.join(ROOT, 'public', m[1]))).toBe(true);
      }
    }
    expect(fs.existsSync(path.join(ROOT, 'assets/logo-source.png'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/logo.webp'))).toBe(true);
  });

  it('Enforces single-source KRYPTONITE 6 branding across config, package.json, offline.html, and README', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      author?: string;
    };
    const offlineHtml = fs.readFileSync(path.join(ROOT, 'public/offline.html'), 'utf8');
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

    expect(BRAND.credit).toBe('Made by KRYPTONITE 6');
    expect(pkg.author).toBe('KRYPTONITE 6');
    expect(offlineHtml).toContain(BRAND.credit);
    expect(readme).toContain(BRAND.credit);
  });
});
