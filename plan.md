# ZIPPER PWA — Deployed Status & Remaining Device Checks

**Production URL**: https://zipper-eight.vercel.app

All Phases 1–9 of `docs/PROMPT.md`, Supabase cross-device sync (JWT refresh + auto-sync + private `zipper-files` Storage), the daily Supabase keep-alive cron (`/api/keepalive`), Vercel Production deployment, and Supabase Auth URL configuration are **complete and verified live**.

---

## Deployed Baseline (Verified Complete)

- **Vercel Production (`zipper` / `prj_FoWr6dafEaHj0I7qi6DnpvMWPBdu`, team `KRYPTONITE 6`)**:
  - Live at **https://zipper-eight.vercel.app** (`framework: vite`, `buildCommand: npm run build`, `outputDirectory: dist`, `ssoProtection: preview`).
  - Environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured for `production`, `preview`, and `development`.
  - Live HTTP `200` verified across `/`, `/save`, `/manifest.webmanifest`, `/sw.js`, `/api/keepalive` (`{"ok":true,"payload":null}`), and `POST /api/metadata`.
  - Daily Cron (`0 3 * * *` UTC → `/api/keepalive`) active on Production in `vercel.json`.
- **Supabase (`cvjheibivxeajokyymue`, `ap-southeast-1`)**:
  - `ACTIVE_HEALTHY`, `0` security advisor lints, tables `collections`, `items` (`shared_files jsonb`), `sync_tombstones`, `keepalive` (`payload = null`), and private bucket `zipper-files` (`25 MiB` cap) with RLS.
  - Auth **Site URL** (`https://zipper-eight.vercel.app`) and **Redirect URLs** configured in Supabase Dashboard.
- **GitHub & Checks (`main`, synced with `origin/main`)**:
  - TypeScript strict check (`0` errors), ESLint strict check (`0` errors, `0` warnings), Vitest (**53 / 53** across `11` files), and Section 1A production bundle budgets (`119.37 KB / 150.00 KB` initial JS gz, `3.70 KB / 20.00 KB` CSS gz, max chunk `14.52 KB / 40.00 KB`) passed. Local `.env` and `.vercel/` stay untracked via `.gitignore`.

---

## 1. Completed Release Steps

- [x] **Vercel Production Deployment** (`npx vercel --prod --yes` → `https://zipper-eight.vercel.app`)
- [x] **Live Production Endpoint & API Verification** (`/`, `/save`, `/manifest.webmanifest`, `/sw.js`, `/api/keepalive`, `/api/metadata`)
- [x] **Supabase Auth URL Configuration** (Dashboard **Site URL** & **Redirect URLs** updated for `https://zipper-eight.vercel.app`)

### Optional Post-Deploy Hardening (Not Required to Run)
- [ ] **GitHub Auto-Deploy**: Connect GitHub (`lakshay947/zipper`) via `npx vercel git connect` or Vercel Dashboard if you want future `git push` commits to redeploy automatically.
- [ ] **`CRON_SECRET` Lock**: Add a random `CRON_SECRET` environment variable in Vercel (`production`) and redeploy if you want `/api/keepalive` restricted strictly to Vercel Cron's `Authorization: Bearer` header.

---

## 2. Physical-Device Verification (`Implemented but untested on device`)

Automated unit/integration suites and headless Chrome DevTools checks passed; real-hardware checks remain manual on your own devices against **https://zipper-eight.vercel.app**:

- [ ] **Live Cross-Device Sync (Phone ↔ Desktop)**
  1. Open `https://zipper-eight.vercel.app` → **Settings → Account & Cloud Sync**, create an account / confirm email, and sign in on both devices with the same credentials.
  2. Save a link, add a note/tag/collection, upload an image or PDF (`<= 25 MB`), and permanently delete a test item on Device A; confirm all changes (and deletion tombstones) sync to Device B.
- [ ] **Android Chrome (WebAPK & System Share Sheet)**
  1. Open `https://zipper-eight.vercel.app` in Chrome Android and install the app (`WebAPK`).
  2. Share a YouTube URL (`youtu.be/...?si=...`), an article link, and an image/PDF from native Android apps into ZIPPER (`POST /share-target` → `/save?pending=<id>`).
  3. Toggle Airplane Mode: verify offline browsing, offline save, and auto-sync upon reconnect.
- [ ] **iOS Safari & Home Screen Web App** *(Note: iOS PWAs do NOT support Web Share Target)*
  1. Open in iOS Safari, confirm Add-to-Home-Screen guidance and storage eviction notice appear.
  2. Add to Home Screen, launch standalone, and verify splash screen + bottom safe-area spacing above Home indicator.
  3. Test **Paste Link**, native file picker, and the **Apple Shortcut** flow targeting `https://zipper-eight.vercel.app/save?url=...&title=...`.
- [ ] **Hardware WebAuthn App Lock**
  Enable App Lock in **Settings**, register device biometrics (Face ID / Touch ID / Windows Hello), lock the app, and verify biometric unlock.

---

## 3. Future Backlog (`Not implemented / planned` — Outside v1 Scope)

- [ ] **Desktop Browser Extension (Manifest V3)**: Context menu ("Save to ZIPPER") + toolbar popup opening `https://zipper-eight.vercel.app/save?url=...&title=...`.
- [ ] **Native iOS Share Extension**: Thin Capacitor / Swift wrapper with an App Group container writing into ZIPPER's `pendingShares` / `/save?pending=<id>` flow.
- [ ] **Automated CI Pipeline**: GitHub Actions running `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and Playwright/Lighthouse on pull requests.
- [ ] **PDF Text Extraction**: Client-side preview indexing of uploaded PDF text content.

---
Made by KRYPTONITE 6
