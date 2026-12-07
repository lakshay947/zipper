# ZIPPER — Project Identity

ZIPPER ("Save anything. Find everything.") is an offline-first, strictly monochrome Progressive Web App for saving links, videos, posts, articles, images, files, and text from any app into an organized personal digital library with Web Share Target support, local-day grouping, collections, and instant client-side search.

## Stack
- **Client**: React, TypeScript, Vite, plain CSS with CSS variables (zero UI/animation/Tailwind runtime)
- **Storage & Search**: IndexedDB via Dexie (source of truth), MiniSearch (client-side fuzzy search)
- **PWA & Sync**: Workbox (`injectManifest` service worker with `/share-target` POST handler), optional Supabase sync (last-write-wins on `updatedAt`)
- **Metadata**: Serverless `/api/metadata` endpoint with SSRF protection, oEmbed/OG/JSON-LD extraction, and rate limiting

## Folder Map
- `src/app/` — App bootstrap, router, error boundary, onboarding, splash
- `src/config/` — Brand constants (`BRAND.credit`), platform registry, environment config
- `src/db/` — Dexie schema, migrations, pending-share inbox, item/collection queries
- `src/lib/` — URL extraction, normalization, platform detection, date grouping, export/import
- `src/services/` — Metadata queue/fetcher, search index, optional cloud sync, storage persistence
- `src/components/` — Reusable UI primitives, inline SVG icon set (<=30), `Watermark`, cards, sheets/modals
- `src/pages/` — Route views (`Home`, `AllSaved`, `Platform`, `Collections`, `Save`, `Settings`, `Privacy`)
- `src/styles/` — Design tokens (`tokens.css`), base, layout, component CSS
- `src/sw.ts` — Workbox service worker & `/share-target` POST handler
- `api/metadata.ts` & `src/server/` — Serverless metadata handler + dev middleware
- `assets/` & `public/` — `logo-source.png`, generated icons, `manifest.webmanifest`, `offline.html`
- `tests/` — Vitest unit, integration, and simulated `/share-target` E2E tests

## Commands
- `npm run dev` — Start Vite dev server with `/api/metadata` middleware
- `npm run lint` — TypeScript + ESLint strict check
- `npm test` — Run Vitest unit & integration suite
- `npm run build` — Production build + PWA precache + bundle budget verification
- `npm run preview` — Preview built PWA locally

Full specification: see [docs/PROMPT.md](docs/PROMPT.md) (refer by section number).
