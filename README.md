# ZIPPER — Save anything. Find everything.

ZIPPER is an offline-first, strictly monochrome Progressive Web App for saving links, videos, posts, articles, images, files, and notes from any app into one organized personal digital library.

## Stack & Dependencies

- **Client**: React 19, TypeScript, Vite 7, plain CSS with CSS variables (`#000000` Black / `#FFFFFF` White themes, system font stack, zero UI kit or animation runtime).
- **Storage & Search**: IndexedDB via Dexie (`zipper-db`, v2 schema with migrations), MiniSearch client-side fuzzy search (`nickname > title > tags > note > url`), `@tanstack/react-virtual` for virtualized timeline scrolling.
- **PWA & Share Target**: Workbox (`injectManifest` service worker in `src/sw.ts`) intercepting `POST /share-target` (`multipart/form-data`) into IndexedDB with `303` redirect to `/save?pending=<id>`, plus `GET /save?url=&title=&text=` deep links.
- **Metadata**: Serverless `/api/metadata` handler (`api/metadata.ts` + Vite dev/preview middleware) with SSRF public-IP DNS guard, redirect/size/timeout caps, per-IP rate limiting, oEmbed / Open Graph / Twitter / JSON-LD / `<title>` extraction, and plain fallback cards.
- **Optional Cloud Sync**: Lazy-loaded Supabase REST + Auth (`src/services/syncClient.ts`) gated by `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (0 bytes emitted when unconfigured), using Last-Write-Wins on `updatedAt`, soft-delete tombstones, and Row-Level Security (`supabase/schema.sql`).

### Justified Runtime Dependencies (11 / 12 Budget)

1. `react` — UI component model
2. `react-dom` — Browser DOM renderer
3. `dexie` — Typed IndexedDB storage, schema migrations, and binary blob persistence
4. `minisearch` — Compact client-side fuzzy search with field weighting
5. `@tanstack/react-virtual` — Virtualized scrolling for thousands of saved items in All Saved
6. `workbox-core` — Service worker lifecycle primitives
7. `workbox-precaching` — App-shell precache manifest injection
8. `workbox-routing` — Service worker routing for share-target, navigation, and thumbnails
9. `workbox-strategies` — Cache strategies for precache and runtime thumbnails
10. `workbox-expiration` — Bounded thumbnail cache limits
11. `workbox-window` — Service worker registration and update-available notification hook

## Folder Structure

- `assets/` — Source ZIPPER logo (`logo-source.png`)
- `api/` — Serverless `/api/metadata` and `/api/keepalive` (daily Vercel Cron) entry points
- `public/` — Web App Manifest (`manifest.webmanifest`), `offline.html`, generated PWA/iOS icons and splash images, `theme-init.js`
- `scripts/` — `generate-icons.py` (Pillow icon pipeline) and `check-budgets.mjs` (gzipped bundle & hygiene gate)
- `src/app/` — App shell, History API router, theme manager, PWA SW bridge, error boundary
- `src/config/` — Brand constants (`BRAND.credit`), env flags, config-driven platform registry
- `src/db/` — Dexie schema, migrations, and IndexedDB repository
- `src/lib/` — URL extraction/normalization/duplicate matching, local-timezone day grouping, file validation, export/import, Shortcut/bookmarklet helpers
- `src/services/` — Background metadata queue, MiniSearch index, clipboard helper, optional PIN/WebAuthn lock, optional Supabase sync
- `src/server/` — SSRF-safe metadata handler & Supabase keep-alive handler shared by `api/*` and Vite middleware
- `src/components/` — Monochrome inline SVG icons (`<= 30`), `Watermark`, cards, save flow, search overlay, calendar picker, modals
- `src/pages/` — Route views (`HomePage`, `AllSavedPage`, `PlatformPage`, `CollectionsPage`, `SavePage`, `StatusListPage`, `SettingsPage`, `PrivacyPage`)
- `supabase/` — Optional PostgreSQL schema and RLS policies (`schema.sql`)
- `tests/` — Vitest unit, integration, and simulated `/share-target` E2E tests

## Environment Variables

Copy `.env.example` to `.env` as needed:

- `VITE_SUPABASE_URL` — Optional Supabase project URL (leave blank for local-only mode)
- `VITE_SUPABASE_ANON_KEY` — Optional Supabase publishable/anon key
- `CRON_SECRET` — Optional Bearer secret for `/api/keepalive` (Vercel Cron passes it automatically when set)
- `SUPABASE_SECRET_KEY` — Optional server-only Supabase secret key for `/api/keepalive` (falls back to `VITE_SUPABASE_ANON_KEY` cleanly)
- `VITE_ENABLE_EXTRA_PLATFORMS` — Set `true` to enable optional extra platform badges (TikTok, Threads, Telegram, Spotify, GitHub, Medium, Substack, Google Maps)
- `METADATA_RATE_LIMIT_MAX` — Requests per IP per window (default `30`)
- `METADATA_RATE_LIMIT_WINDOW_MS` — Rate-limit window in ms (default `60000`)
- `METADATA_MAX_BYTES` — Max HTML bytes fetched per preview (default `524288`)
- `METADATA_TIMEOUT_MS` — Upstream fetch timeout in ms (default `5000`)

## Commands

```bash
npm install          # Install dependencies
npm run icons        # Regenerate PWA icons, maskable icon, favicons, and iOS splash screens
npm run dev          # Start Vite dev server with /api/metadata middleware
npm run typecheck    # Run TypeScript strict project checks
npm run lint         # Run ESLint strict checks
npm test             # Run Vitest suite
npm run build        # Build app + SW precache + enforce Section 1A gzipped bundle budgets
ANALYZE=true npm run build  # Also emit Rollup bundle analyzer at coverage/bundle-stats.html
npm run preview      # Preview production PWA + /api/metadata locally
```

## Deploy Instructions

1. Deploy to a host supporting static SPA assets + Node/Edge serverless functions (e.g. **Vercel**, using the included `vercel.json` routing & security header config):
   - Build command: `npm run build`
   - Output directory: `dist`
   - Serverless routes: `/api/metadata` resolves to `api/metadata.ts` and `/api/keepalive` resolves to `api/keepalive.ts` (scheduled daily at `03:00 UTC` via `vercel.json` `crons` to upsert `{ id: 1, payload: null }` into `public.keepalive`).
   - Ensure HTTPS is enabled (required for Service Worker registration and Android Web Share Target); `vercel.json` already routes deep links (`/save`, `/all`, etc.) to `/index.html` while keeping `/api/*`, `/sw.js`, and `/manifest.webmanifest` direct and uncached.
2. Optional Cloud Sync: create a Supabase project, run `supabase/schema.sql` in the SQL Editor, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Environment Variables before building, and set your Vercel production URL as **Site URL** under Supabase **Authentication → URL Configuration**.

## iOS PWA Capabilities & Limitations (Researched Before Building)

- **Web Share Target (`share_target`) is NOT supported on iOS Safari or Home Screen Web Apps.** Apple's WebKit engine does not allow PWAs to appear in the system-wide iOS Share Sheet.
- **Outbound sharing (`navigator.share()`) IS supported** on iOS Safari and is used for sharing items out of ZIPPER (with clipboard copy fallback).
- **What ZIPPER provides on iOS instead**:
  - Prominent **Paste Link** button and gesture-gated clipboard read on Home & Save screens.
  - Native file picker import (`image/*`, `video/*`, `text/plain`, `application/pdf`, up to 25 MB/file, 50 MB/share).
  - Step-by-step **Apple Shortcuts** recipe (`https://<domain>/save?url=...&title=...`), clearly labeled as a Shortcut rather than a native share extension.
  - iOS Safari-only **Add to Home Screen** install guidance and Safari 7-day script-writable storage eviction warning.

### Future Native iOS Share Extension Architecture

To add native iOS Share Sheet support without replacing the PWA core:
1. Wrap ZIPPER in a thin native shell (Capacitor or Swift `WKWebView` app).
2. Add an iOS **Share Extension** target sharing an **App Group** container (`UserDefaults` / SQLite / shared directory) with the host app.
3. On Share Sheet invocation, write incoming URL/text/file attachments to the App Group container; when the host app opens or becomes active, pass the pending payload via a Capacitor bridge into ZIPPER's existing `pendingShares` IndexedDB queue and `/save?pending=<id>` flow.

### Future Desktop Browser Extension Architecture

A Manifest V3 browser extension (~100 lines) can register a `contextMenus` item ("Save to ZIPPER") and toolbar popup action that captures `tab.url` and `tab.title` (or selected text) and opens `https://<zipper-domain>/save?url=...&title=...` in a popup or background tab.

## Manual Physical Device QA Checklist

1. **Android Chrome (HTTPS, Installed WebAPK)**:
   - Open ZIPPER over HTTPS, tap Install app, verify WebAPK installs.
   - Share a YouTube `youtu.be/...?si=...` link from the YouTube app to ZIPPER: confirm `/save?pending=<id>` opens, auto-detects YouTube, saves offline, and appears under YouTube and `TODAY — ...` in All Saved.
   - Share an image or PDF file: confirm file saves cleanly into IndexedDB and opens in Item Details.
   - Enable Airplane Mode and confirm Home, All Saved, Collections, Search, and offline saves work without errors.
2. **iOS Safari & Home Screen Web App**:
   - Open ZIPPER in Safari: confirm Add-to-Home-Screen banner and storage eviction notice appear only when not standalone.
   - Add to Home Screen, launch standalone, verify splash screen and safe-area spacing above Home indicator.
   - Copy a link, tap **Paste Link**, save; install the documented **Apple Shortcut** and share a Safari page through the Shortcut to `/save?url=...&title=...`.
3. **Desktop Chrome / Edge / Firefox**:
   - Drag-and-drop a link or image onto the window; test `Ctrl/Cmd+K` Search, `Ctrl/Cmd+Shift+S` Quick Save, `Ctrl/Cmd+V` on Home, and `?` cheat sheet.
   - Verify Black (`#000000`) and White (`#FFFFFF`) themes at `1280px` and `375px`, and verify `Made by KRYPTONITE 6` watermark placement.

---
Made by KRYPTONITE 6
