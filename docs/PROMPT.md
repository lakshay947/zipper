# ZIPPER — Antigravity Master Prompt (v3)
**Save anything. Find everything.**

Act as a senior full-stack developer, product designer, UI/UX architect and PWA specialist. Build a complete, production-quality Progressive Web App named ZIPPER: a personal digital library where users save links, videos, posts, articles, images and text from any app, and organize everything in one clean interface. Saving must be extremely easy and finding later even easier.

You are running inside Google Antigravity. Follow section 0 for how to plan, build, verify and report, create the project files in section 21 first, then build in the phases listed in section 20. The interface is strictly black or white, contains zero bloat (section 1A), and carries a small watermark reading `Made by KRYPTONITE 6` (section 13A).

## 0. Antigravity operating instructions
This prompt is written for Google Antigravity, an agent-first IDE. Work as an agent, not a chat assistant: plan, build, verify and leave a written trail.
- **Mode**: use Planning mode with the strongest reasoning model available, not Fast mode. Do not write app code until the plan is approved.
- **Artifacts first**: before any code, produce (1) a Task List artifact containing the phases from section 20, and (2) an Implementation Plan artifact covering stack, folder structure, data model, the share-target flow, and a dependency list with one reason per package. Stop for review, then keep the Task List updated as you work.
- **One phase at a time**: finish and verify a phase before starting the next. Pause for review after the share-target phase, because it is the riskiest. Never build the whole app in one pass.
- **Verify in the loop**: use the terminal for install, lint, type-check, unit tests, build and bundle-size checks. Use the browser agent to open the running app, run the save, search, collections and date-grouping flows at 375 px and 1280 px in both the black and white themes, and capture screenshots. Fix what fails and re-run. A feature is not done until it has passed.
- **Know the environment's limits**: the browser agent cannot use Android's system Share menu or any iOS feature. Test the share target by simulating the POST to `/share-target` with the fixtures in section 19, and list real-device checks as manual and untested in the walkthrough.
- **Walkthrough artifact**: finish with a walkthrough containing screenshots, test results, the bundle-size report, the feature status table from section 19, and known limitations.
- **Stay in scope**: build only what this prompt specifies. Extra ideas go in a Suggested later list in the walkthrough, never into the code.
- **Safe terminal use**: ask before any destructive command, never commit secrets, and keep API keys in environment variables.
- **Token discipline**: read files only when needed, edit instead of rewriting, and do not paste large files back into chat. Keep this prompt in `docs/PROMPT.md` and refer to it by section number.

## 1. Principles
- Saving takes at most 2 taps from the Share menu. Finding takes at most 1 search.
- Offline-first: everything works without a network; metadata fetching and sync are enhancements.
- Never discard incoming data silently. Every share ends in either a saved item or a visible, recoverable message.
- Be honest about platform limits (especially iOS). Never claim a capability that is not implemented and tested.
- Save original URLs and available metadata only. Do not download copyrighted media or bypass platform restrictions or logins.

## 1A. Zero bloat (applies to every section)
Ship only what this prompt asks for. Every file, package, byte and pixel must earn its place.
- Nothing extra in the product: no ads, trackers, analytics, sample or demo data, lorem ipsum, placeholder users, promo banners, nag popups, gamification or emoji in the interface. Optional features (cloud sync, app lock, extra platforms) are built last, and only if the core passes; when disabled they must not add bytes to the bundle.
- Dependency budget: at most 12 runtime dependencies, each justified in the Implementation Plan. No UI kit (MUI, Chakra, Bootstrap), no animation library, no charting library, no moment, lodash or jQuery. Use native `Intl`, `Date`, `URL` and `fetch`. Icons: one small inline SVG set of at most 30 icons, never a whole icon pack.
- Size budget: initial JavaScript at most 150 KB gzipped, CSS at most 20 KB gzipped, each route chunk at most 40 KB gzipped. No web fonts: use the system font stack. Images are SVG or WebP only.
- Clean repository: no unused files, assets, exports or dead code; no commented-out code, `console.log` calls or TODOs in shipped code. Run a bundle analyzer and an unused-code scan before finishing, and fail the build when a budget is exceeded.
- Clean behaviour: one clear action per screen, at most 3 onboarding screens, no modal that opens without the user asking for it.

## 2. Tech stack and architecture (decide, then justify briefly)
Suggested defaults, which you may replace with a better-justified choice:
- React + TypeScript + Vite (a client-side PWA, so no Next.js), plain CSS with CSS variables, and CSS transitions only for animation. No Tailwind runtime, UI kit or animation library (see section 1A).
- Service worker via Workbox. Must be HTTPS and installable.
- Local storage: IndexedDB (Dexie) as the source of truth. Do NOT use `localStorage` for items.
- Optional account and cloud sync: Supabase or Firebase (auth + database + storage). Local-only mode must work without an account. Sync uses last-write-wins on `updatedAt`, with soft-delete tombstones.
- Serverless endpoint `/api/metadata` for link previews (see section 7).
- Client-side search index (MiniSearch or Fuse.js).
- Platform detection implemented as a config-driven registry (see section 4) so new platforms can be added without touching UI code.
Provide folder structure, environment variables, and run, build and deploy instructions.

## 3. Brand identity and logo
The ZIPPER logo image is supplied separately (re-attach it when you use this prompt; save it as `/assets/logo-source.png`). Use it as the primary visual identity and do not redesign it.
- Backgrounds are strictly pure black or pure white (see section 13). The logo is placed exactly as supplied and keeps its own glass and neon colours; no glow, glass or neon effects are added to the interface around it.
- Rounded corners, 1 px hairline borders instead of heavy shadows, short subtle transitions. No gradients or decorative clutter.
- Use the logo for: app icon, login screen, splash screen, sidebar/header branding, PWA icons.
- Generate all icon assets from the source: 192 and 512 PNG, a maskable 512 icon with safe-zone padding, apple-touch-icon (180), favicons, and iOS splash images. Set `theme_color` and `background_color` to match the black and white themes (declare a `theme-color` meta for each color scheme).
- The result must feel like a polished commercial product, not a student project or template dashboard.

## 4. Navigation and categorization
Sections: Home, All Saved, YouTube, Instagram, Facebook, X / Twitter, Reddit, LinkedIn, Pinterest, Websites, Articles, Other, Collections, Favourites, Archive, Recently Deleted, Settings.
Layout:
- Desktop/tablet: collapsible sidebar with all sections, grouped as Library / Platforms / Organize / System.
- Mobile: bottom tab bar with Home, All Saved, Collections, Search and a More sheet (the other 13 items do not fit in a tab bar). A floating Save button is always reachable.

Platform detection (registry of domain rules, matching subdomains and short links, e.g. `m.youtube.com`, `music.youtube.com`):
- `youtube.com`, `youtu.be` → YouTube
- `instagram.com` → Instagram
- `facebook.com`, `fb.watch`, `fb.com`, `m.facebook.com` → Facebook
- `x.com`, `twitter.com`, `t.co` → X / Twitter
- `reddit.com`, `redd.it` → Reddit
- `linkedin.com`, `lnkd.in` → LinkedIn
- `pinterest.*`, `pin.it` → Pinterest
- Unknown domains: if metadata says `og:type=article` or the page has article markup/byline/publish date → Articles; otherwise → Websites. Shared text with no URL, or a shared file → Other.
- Optional extra platforms behind a registry flag (do not clutter the main nav): TikTok, Threads, Telegram, Spotify, GitHub, Medium, Substack, Google Maps. These appear under Other with their own icon until promoted.

Rules: each platform section has independent filtering and never mixes content. Users can manually change an item's category at any time. Manual override is remembered per item and never auto-reverted by re-detection.

## 5. Highest priority: direct sharing into ZIPPER
Workflow: user taps Share in any app → selects ZIPPER → ZIPPER opens with the shared content → source is auto-detected → clean save screen → optional nickname, note, tags, collection → Save.

### 5.1 Android (Chrome/WebAPK, Samsung Internet)
Implement the Web Share Target API correctly. It only works once the PWA is installed over HTTPS.
- Manifest `share_target`: `action: /share-target`, `method: POST`, `enctype: multipart/form-data`, params `title`, `text`, `url`, and `files` accepting `image/*`, `video/*`, `text/plain`, `application/pdf`. Include a correct `scope` and `start_url`. Also include `id` and a full icon set.
- The service worker intercepts the POST to `/share-target`, reads the FormData, stores the payload (including file blobs) in IndexedDB as a pending share, and responds with a 303 redirect to `/save?pending=<id>`.
- Also support a GET deep link `/save?url=&title=&text=` for bookmarklets, Shortcuts and other entry points.
- URL extraction: many apps put the URL inside `text`, not `url`. Inspect all fields. Extract every URL with a robust regex; trim trailing punctuation; handle `www.` without scheme; decode and validate with `new URL()`; allow only `http`/`https`. If multiple URLs are found, show a chooser (default: first valid URL, with an option to save all as separate items). If no title is provided, use extracted metadata, then the domain. If there is text but no URL, save it as a Note item in Other. Preserve the full original shared text in `sharedText`.
- Resilience: if the app is already open, the share must still arrive (handle via the pending-share store and a `BroadcastChannel`/focus event). If the user is not logged in, hold the pending share until after login, then continue. If the user closes the save screen without saving, keep the pending share recoverable in an Inbox for 24 hours.
- Handle failures visibly: unsupported file type, oversized file (set and document a limit), storage quota errors.

### 5.2 iOS (Safari and Home Screen PWAs)
Research current iOS capabilities first and summarise findings in the README. Do not pretend Android's Share Target works on iOS. As of my knowledge, iOS PWAs cannot register as share-sheet receivers; verify this before building and state the result.
Build these instead:
- A prominent Paste Link button; on open/focus, offer a one-tap prompt if the clipboard contains a URL (use the Clipboard API only on a user gesture, and degrade gracefully when blocked).
- Manual link/text import, and file import through the native file picker where supported.
- Apple Shortcuts path: provide step-by-step instructions plus a shareable Shortcut recipe that receives the Share Sheet input and opens `https://<domain>/save?url=...&title=...`. This is the best realistic route to share-sheet saving today. Be explicit in the UI that this is a Shortcut, not a native share extension.
- Outbound sharing via `navigator.share()` with a copy-link fallback.
- Install guidance (Add to Home Screen) shown only on iOS Safari when not installed.
- A documented, optional future path for true share-sheet receiving: a native iOS Share Extension (App Group storage + Capacitor/Swift wrapper). Describe the architecture; do not claim it is implemented.

### 5.3 Desktop
- Paste URL anywhere on the Home or Save screen; Add Link dialog; drag-and-drop links, text and files onto the window.
- Keyboard shortcuts: `Ctrl/Cmd+K` search, `Ctrl/Cmd+Shift+S` or `N` quick save, `Ctrl/Cmd+V` on Home to paste-and-save, `/` focus search, `Esc` close, arrow-key navigation in lists. Show a shortcuts cheat sheet (`?`).
- Quick Save: a compact modal that auto-fills from the clipboard.
- Provide a bookmarklet in Settings. Document a future browser-extension path.

### 5.4 Save screen behaviour
- Shows platform badge, thumbnail/fallback, title, nickname, note, tags (with autocomplete), collection picker, and category override.
- Settings toggle: Quick Save mode: share → auto-save immediately with an Undo toast, instead of showing the confirmation screen.
- Duplicate detection: normalize URLs (lowercase host, strip tracking params like `utm_*`, `fbclid`, `igshid`, `si`, `feature`, trailing slash, resolve `youtu.be` to canonical). If the item exists, offer: open existing, update note, or save anyway.
- Saving must never block on network. Save instantly with `metadataStatus: pending`, then fill in the metadata in the background.

## 6. Data model
Every item has:
`id` (UUID), `url`, `normalizedUrl`, `title`, `nickname`, `note`, `tags[]`, `platform`, `platformOverridden` (bool), `contentType` (`video | post | reel | article | image | profile | note | file | link`), `domain`, `faviconUrl`, `thumbnailUrl`, `channelOrAuthor`, `description`, `collectionId` (nullable), `sharedText`, `sharedFiles[]` (blob refs), `savedAt` (ISO UTC), `updatedAt`, `isFavourite`, `isArchived`, `deletedAt` (nullable), `metadataStatus` (`pending | ok | partial | failed`), `source` (`share | paste | import | quick-save | bookmarklet`).

Collection: `id`, `name`, `icon`, `colour`, `createdAt`, `lastUsedAt`, `updatedAt`.

Store timestamps in UTC; display and group in the user's local timezone. Include schema versioning and IndexedDB migrations.

Display title rule: show `nickname` prominently when set, otherwise the extracted `title`, otherwise the `domain`. The original `title` stays visible, smaller, beneath the `nickname`. Nickname is editable at any time, inline from the card, detail view and the save screen. Exact saved date and time appear in item details.

## 7. Metadata extraction
Browsers cannot fetch most pages cross-origin, so implement a serverless `/api/metadata` endpoint:
- Priority: platform oEmbed (YouTube, Reddit, Pinterest, X where available) → Open Graph / Twitter Card tags → JSON-LD → `<title>` and favicon.
- YouTube: construct thumbnails from the video ID (`i.ytimg.com`) as an instant fallback.
- Instagram/Facebook generally need authentication for rich data; do not scrape behind logins or use unofficial APIs. Show a clean branded fallback card instead.
- Security: block private/internal IP ranges (SSRF protection), allow only `http`/`https`, cap redirects, response size and timeout, rate-limit, and sanitize all returned text.
- Fallback card: monochrome platform icon, domain, and title or nickname on a plain surface. Never show a broken image: use `onError` handling and lazy loading.
- Retry failed metadata with backoff and offer a manual Refresh metadata action.

## 8. Date-wise organization
All Saved is chronological, newest first by default, grouped by local day with a sticky date heading shown once per day:
- `TODAY — 4 December 2026`, `YESTERDAY — 3 December 2026`, then `2 December 2026`, and so on. Each row shows platform label, nickname/title and thumbnail.
- Sort toggle: newest→oldest / oldest→newest.
- Calendar picker to jump to a date (dates with saved items are marked); month-wise browsing (year → month → day); a date-range filter.
- Virtualized list for performance with thousands of items.
- Keep it light and card-based, not a spreadsheet.

## 9. Platform pages
Each platform page has its own header, count, filters and sort, and consistent compact cards:
- YouTube: thumbnail, title, channel, nickname, saved date, favourite. Optional filter: Videos / Shorts / Playlists / Channels.
- Instagram: reels, posts, profiles. Preview if available, else fallback. Nickname prominent.
- Facebook: videos, posts, pages, shared links.
- Reddit: posts and discussions; subreddit and author when available.
- Pinterest: pins in a masonry grid, suited to inspiration/design references.
- X / Twitter, LinkedIn: post/profile/article cards with author and snippet.
- Websites / Articles: favicon, domain, description, estimated reading time when known.
- Other: notes, files, unclassified links.
Card actions: open original, copy link, share (`navigator.share`), edit nickname/note/tags, favourite, add to collection, move category, archive, delete. Support multi-select with bulk actions on every list.

## 10. Collections
Create, rename, delete (ask whether to keep or move its items), choose icon and colour, add multiple items, move items between collections, search inside a collection, reorder collections. An item belongs to at most one optional collection and always keeps its platform category. The Collections page shows a grid with item counts, plus a recently-used list for the dashboard.

## 11. Search and filters
Instant client-side search (debounced under 100 ms perceived) across nickname, original title, URL, platform, tags and notes, with fuzzy matching, field weighting (`nickname > title > tags > note > URL`) and match highlighting. Global search overlay (`Ctrl/Cmd+K`) plus in-page search. Filters: platform, date range, collection, favourites, recently added, tags, content type, has-note. Save recent searches. Provide helpful empty states with suggested actions.

## 12. Dashboard (Home)
Very clean and uncrowded:
1. Header: logo, search bar, profile/settings.
2. Welcome: a short greeting plus one prominent Save Link button (with paste shortcut).
3. Quick stats (3 only): total saved, saved this week, collections.
4. Recently saved: latest 5–8 compact cards.
5. Platform shortcuts: YouTube, Instagram, Facebook, Reddit, More.
6. Collections: recently used.
No charts or extra widgets. If the Inbox holds unsaved shares, show a single subtle banner.

## 13. Design system and UI/UX
- Two themes only: Black (`#000000` page background) and White (`#FFFFFF` page background). Follow the system setting by default, with a manual toggle in Settings. No third theme and no custom colours. Define design tokens (spacing scale, radius, border, motion) as CSS variables.
- Colour: strictly monochrome. Pure black or white page, surfaces one step off (`#0A0A0A` or `#F5F5F5`), 1 px hairline borders, and text in black, white and two greys. The only colour in the interface is the logo itself. Platforms are told apart by a small monochrome icon and label, never by colour. Destructive actions are marked by an icon and wording, with one muted red allowed only on the final delete confirmation.
- Typography: the system font stack (no web fonts to download) with a clear hierarchy; nickname is the strongest text on every card.
- Cards: rounded, compact, hairline border, 16:9 thumbnail slot with a fallback; hover/press states.
- Motion: 150–250 ms transitions, plain skeleton loaders, no spring physics, respect `prefers-reduced-motion`.
- Beautiful empty states for every section, with a clear next action.
- Responsive: 360 px phones through ultrawide; bottom sheets on mobile, modals on desktop; safe-area insets; large touch targets (≥44 px).
- Toasts with Undo; confirmation only for destructive, irreversible actions.
- Splash screen and a subtle first-run onboarding (3 screens max) that explains saving, and shows platform-specific install and share instructions (Android vs iOS vs desktop).

## 13A. Watermark
- Text: show a small, quiet watermark reading `Made by KRYPTONITE 6` at the bottom of the app. 11 to 12 px, centered, system font, muted grey that still keeps at least 3:1 contrast on both themes. Not a link, not clickable, never animated.
- Placement: on desktop, at the bottom of the sidebar. On mobile, at the end of every page's scrolling content, above the safe-area inset. Also on the splash and login screens near the bottom edge, and in Settings under About.
- Never in the way: it is part of the page flow, not a fixed overlay. It must not cover list items, the floating Save button, the bottom tab bar, bottom sheets or modals, and it is hidden in the Quick Save modal and in print.
- One source of truth: render it from a single `Watermark` component that reads one constant, `BRAND.credit = 'Made by KRYPTONITE 6'`, from the brand config file. Also set the package author and the HTML author meta tag to `KRYPTONITE 6`, and add the same line to the README footer.

## 14. Archive, Favourites and Recently Deleted
- Favourites: a cross-platform view of starred items.
- Archive: hidden from All Saved but searchable on request; restore anytime.
- Recently Deleted: soft delete with 30-day retention, restore or delete permanently, empty trash; show days remaining.

## 15. Settings, import/export and privacy
- Account (optional): sign in/out, sync status, delete account and data.
- Appearance: theme (System, Black or White), density (compact/comfortable), default sort.
- Saving: Quick Save mode, default collection, auto-detect clipboard, tracking-param stripping.
- Data: export (JSON full backup, CSV, and Netscape bookmarks HTML) and import (browser bookmarks HTML, CSV, ZIPPER JSON; with a duplicate-handling choice and a preview before commit). Storage usage meter and a clear-cache option.
- Share setup: platform-aware instructions for Android install, the iOS Shortcut, the desktop bookmarklet, and a self-test button that checks that the manifest, service worker and share target are active.
- Privacy: no third-party trackers; analytics off by default and opt-in; a plain-language privacy page. Clear note on what is fetched from external servers for previews.
- Optional: PIN/biometric app lock via WebAuthn; hidden/private collection.

## 16. PWA, offline and performance
- Complete manifest (`name`, `short_name`, `id`, `display: standalone`, `orientation`, `categories`, shortcuts for Quick Save and Search, screenshots for richer install UI).
- Precache the app shell; runtime-cache thumbnails with an expiry cap; offline fallback page; install prompt handling (`beforeinstallprompt`) with a dismissible custom UI; update-available toast.
- Offline saves queue and sync later; metadata retried when online (Background Sync where supported, with a fallback).
- Request persistent storage (`navigator.storage.persist()`) to reduce eviction risk, and warn iOS users about Safari's storage eviction for non-installed sites.
- Targets: Lighthouse PWA pass; Performance ≥ 90 on mobile; LCP < 2.5 s; code splitting per route; images lazy-loaded.

## 17. Accessibility and quality
WCAG 2.2 AA: semantic HTML, focus rings, full keyboard navigation, ARIA for dialogs/menus, contrast of at least 4.5:1 in both themes (check the greys), screen-reader labels for icon buttons, reduced-motion support. Add error boundaries and sensible logging. Strict TypeScript and linting.

## 18. Security
Sanitize all user and remote content (no raw HTML injection); strict Content-Security-Policy; validate and escape URLs (reject `javascript:`/`data:` schemes); open external links with `rel=noopener noreferrer`; validate file types and sizes; row-level security on the cloud database (a user only sees their own data); secure auth/session handling; and rate-limit the metadata endpoint.

## 19. Testing and acceptance criteria
Provide unit tests for URL extraction, normalization and platform detection, with fixtures for the real-world share payloads: URL only in text; title + text containing a URL; several URLs; text with no URL; `youtu.be` with `?si=`; Instagram reel link; Reddit `redd.it`; and a file share. Add tests for the date-grouping logic (timezone and midnight boundaries), duplicate detection and the search ranking. Include an end-to-end test of the share flow (simulated POST to `/share-target`).

Provide a manual QA checklist covering Android Chrome (installed), iOS Safari and Home Screen, and desktop Chrome/Edge/Firefox, each with expected results. Mark each feature as `Implemented and tested`, `Implemented but untested on device`, or `Not implemented / planned`, and be truthful about it.

Done means: an installed Android PWA appears in the system Share menu and saves a YouTube link with the correct platform, nickname and date grouping; iOS offers working Paste and Shortcut flows with honest messaging; every section works offline; no broken images appear anywhere.

It also means: the initial JavaScript is within the budget in section 1A, the interface was checked in both the black and white themes at 375 px and 1280 px, the watermark appears on every screen listed in section 13A, and no demo data, unused dependency or dead code remains.

## 20. Deliverables and build order
1. Antigravity project files (section 21), then the Task List and Implementation Plan artifacts, data model and folder structure.
2. Design tokens, logo/icon pipeline, app shell and navigation.
3. Local database, save flow, URL extraction, platform registry and share target (service worker + manifest). Validate this phase first.
4. Metadata endpoint and fallback cards.
5. All Saved with date grouping, platform pages, collections, favourites, archive and trash.
6. Search/filters, dashboard, settings, import/export.
7. iOS Shortcut/paste flows, desktop shortcuts and bookmarklet.
8. Optional auth and sync.
9. Tests, accessibility pass, Lighthouse report, README (setup, deploy, device-testing guide, iOS limitations, future native extension plan).

Deliver complete, runnable code (no placeholders or TODO stubs in core flows), a README, and a short list of any assumptions and known limitations.

## 21. Antigravity project files (create these first)
Create these before any app code. Rules and `GEMINI.md` are loaded into every prompt, so keep each one short.
- `GEMINI.md` (project identity, under 1,500 tokens): one paragraph on what ZIPPER is, the stack, the folder map, the commands to run, and a pointer to `docs/PROMPT.md` for the full spec.
- Always-On rules: `zero-bloat` (the budgets in section 1A), `monochrome-ui` (black and white only, system fonts, the watermark constant), `security` (allowed URL schemes, sanitizing, SSRF protection) and `honesty` (use the status labels in section 19 and never claim an untested feature works).
- Model Decision rules (loaded only when relevant): `pwa-share` for service worker, manifest and share-target work, and `dates` for grouping and timezone logic.
- Workflows (slash commands): `/verify`, `/share-test`, `/bloat-check` and `/walkthrough`, each a short numbered list of steps.
- Optional skill: `url-extraction`, a `SKILL.md` holding the URL extraction and normalization rules plus the test fixtures from section 19.
- `.antigravityignore`: `node_modules`, `dist`, `coverage`, generated icons, lockfiles and `.env` files.
- Folder name: Antigravity versions differ between `.agent/` and `.agents/`. Use whichever one the Rules and Workflows panel in your installed version creates, with `rules/`, `workflows/` and `skills/` inside it.
