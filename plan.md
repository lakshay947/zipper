# ZIPPER PWA — Leftover Deployment & Verification Plan

This document lists **everything remaining** outside completed v1 code development. All Phases 1–9 of `docs/PROMPT.md`, Supabase cross-device sync (JWT refresh + auto-sync + private `zipper-files` Storage), and the daily Supabase keep-alive cron endpoint are implemented and committed on `main` (`04fd9bc`, synced with `origin/main`).

---

## Current Readiness Baseline (Already Done)

- **GitHub Repo**: `https://github.com/lakshay947/zipper.git` on `main`, synced with `origin/main` (local `.env` untracked via `.gitignore`).
- **Automated Checks**: TypeScript strict check (`0` errors), ESLint strict check (`0` errors, `0` warnings), Vitest (`53 / 53` across `11` files), and Section 1A production bundle budgets (`119.37 KB / 150.00 KB` initial JS gz, `3.70 KB / 20.00 KB` CSS gz, max chunk `14.52 KB / 40.00 KB`) passed.
- **Supabase (`cvjheibivxeajokyymue`, `ap-southeast-1`)**: `ACTIVE_HEALTHY`, `0` security advisor lints, tables `collections`, `items` (`shared_files jsonb`), `sync_tombstones`, `keepalive` (`payload = null` heartbeat), and private bucket `zipper-files` (`25 MiB` cap) all provisioned with RLS.
- **Vercel (`zipper` / `prj_FoWr6dafEaHj0I7qi6DnpvMWPBdu`, team `KRYPTONITE 6`)**: Created with `framework: vite`, `buildCommand: npm run build`, `outputDirectory: dist`, `ssoProtection: preview`, and `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` configured for `production`, `preview`, and `development`.

---

## 1. Production Deployment to Vercel (Required First)

Linking `lakshay947/zipper` directly via MCP failed because Vercel has no GitHub Login Connection linked on your `KRYPTONITE 6` team yet. Pick **one** of these paths:

- [ ] **Option A — Connect GitHub in Vercel Dashboard (Recommended for auto-deploy on `git push`)**
  1. Open Vercel **Account Settings → Login Connections** and connect your GitHub account.
  2. Open `https://vercel.com/kryptonite-6/zipper/settings/git`, select `lakshay947/zipper`, and trigger a Production deploy on `main`.
- [ ] **Option B — One-time Deploy via Vercel CLI**
  Run in PowerShell inside `c:\Users\vatsl\OneDrive\Desktop\zipper{pwa}`:
  ```powershell
  npx vercel link --project zipper --yes
  npx vercel --prod --yes
  ```
- [ ] **Optional Security Hardening (`CRON_SECRET`)**
  Add a random `CRON_SECRET` environment variable in Vercel (`production`) and redeploy if you want `/api/keepalive` restricted strictly to Vercel Cron invocations (`Authorization: Bearer <CRON_SECRET>`).

---

## 2. Post-Deploy Cloud & Endpoint Configuration (~5 Minutes)

- [ ] **Configure Supabase Auth Redirect URLs**
  In Supabase Dashboard (`cvjheibivxeajokyymue`) → **Authentication → URL Configuration**:
  - Set **Site URL** to your live Vercel domain (`https://<your-app>.vercel.app`).
  - Add `https://<your-app>.vercel.app/**` to **Redirect URLs** so sign-up confirmation emails redirect to the deployed app instead of `localhost`.
- [ ] **Verify Live Production Routes**
  - Open `https://<your-app>.vercel.app/manifest.webmanifest` and confirm `200` JSON response.
  - If `CRON_SECRET` is unset, visit `https://<your-app>.vercel.app/api/keepalive` once and confirm `{ "ok": true, "payload": null }`.
  - In Vercel Project **Settings → Cron Jobs**, confirm `/api/keepalive` is scheduled daily at `0 3 * * *` (UTC). *(Honest note: Free-tier keep-alive requires Production cron active; only Supabase Pro contractually removes inactivity pausing.)*

---

## 3. Physical-Device Verification (`Implemented but untested on device`)

Verified so far via Vitest and Chrome DevTools simulation only; verify on real hardware once HTTPS Production is live:

- [ ] **Live Cross-Device Sync (Phone ↔ Desktop)**
  1. Open the live Vercel URL in **Settings → Account & Cloud Sync**, sign up, confirm via email, and sign in with the same account on both devices.
  2. Save a URL, add a note/tag/collection, upload an image or PDF (`<= 25 MB`), and permanently delete a test item on Device A; verify all changes (and deletion tombstones) sync to Device B and survive browser refresh.
- [ ] **Android Chrome (WebAPK & System Share Sheet)**
  1. Open live HTTPS URL in Chrome Android and install the app (`WebAPK`).
  2. Share a YouTube URL (`youtu.be/...?si=...`), an article link, and an image/PDF from native Android apps into ZIPPER; confirm `POST /share-target` → `/save?pending=<id>` opens and saves cleanly.
  3. Toggle Airplane Mode: verify offline browse, offline save, and automatic metadata + cloud sync once reconnected.
- [ ] **iOS Safari & Home Screen Web App** *(Note: iOS PWAs do NOT support Web Share Target)*
  1. Open in iOS Safari, confirm Add-to-Home-Screen prompt and storage eviction notice appear.
  2. Add to Home Screen, launch standalone, and verify splash screen + bottom safe-area spacing above Home indicator.
  3. Test **Paste Link**, native file picker, and the **Apple Shortcut** flow targeting `https://<your-app>.vercel.app/save?url=...&title=...`.
- [ ] **Hardware WebAuthn App Lock**
  Enable App Lock in **Settings**, register device biometrics (Face ID / Touch ID / Windows Hello), lock the app, and confirm unlock works on device.

---

## 4. Future Backlog (`Not implemented / planned` — Outside v1 Scope)

Leave these for v2 unless you decide to build them separately:

- [ ] **Desktop Browser Extension (Manifest V3)**: Context menu ("Save to ZIPPER") + toolbar popup opening `https://<your-app>.vercel.app/save?url=...&title=...`.
- [ ] **Native iOS Share Extension**: Thin Capacitor / Swift wrapper with an App Group container writing into ZIPPER's `pendingShares` / `/save?pending=<id>` flow.
- [ ] **Automated CI Pipeline**: GitHub Actions running `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and Playwright/Lighthouse on pull requests.
- [ ] **PDF Text Extraction**: Client-side preview indexing of uploaded PDF text content.

---
Made by KRYPTONITE 6
