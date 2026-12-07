---
name: bloat-check
description: Audit dependency count, gzipped bundle budgets, icon count, and dead or unused code against Section 1A.
---

# Zero-Bloat Audit

1. Check `package.json` runtime `dependencies` count is `<= 12` with no banned packages (UI kits, animation/charting libs, moment, lodash, jQuery, Tailwind runtime).
2. Run `npm run build` and the bundle budget checker: assert initial JS `<= 150 KB` gzipped, total CSS `<= 20 KB` gzipped, and every lazy chunk `<= 40 KB` gzipped.
3. Confirm inline SVG icon set has `<= 30` icons, no web fonts are loaded, and optional features add `0` bytes when disabled.
4. Scan `src/` for unused files/exports, `console.log`, commented-out code, demo data, or `TODO` markers.
5. Fail the check if any budget or hygiene threshold is exceeded.
