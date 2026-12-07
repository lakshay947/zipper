---
trigger: always_on
---
# Zero Bloat Rule
Enforce Section 1A budgets on every change:
- Runtime dependencies <= 12, each justified. No UI kit, animation library, charting library, moment, lodash, jQuery, or Tailwind runtime.
- Bundle limits: initial JS <= 150 KB gzipped, total CSS <= 20 KB gzipped, each lazy route chunk <= 40 KB gzipped.
- Icons: one inline SVG sprite/set of <= 30 icons. System font stack only (no web fonts). Images SVG or WebP only (except PWA PNG icons).
- Zero demo/sample data, lorem ipsum, trackers, promo banners, emoji in UI, commented-out code, `console.log`, or TODOs.
- Optional features (cloud sync, app lock, extra platforms) add 0 bytes when disabled.
