---
name: share-test
description: Test the Web Share Target flow, URL extraction fixtures, and GET /save deep links.
---

# Share Target Verification

1. Run unit tests for URL extraction, normalization, duplicate detection, and platform registry against all Section 19 fixtures.
2. Verify `manifest.webmanifest` defines `share_target` (`POST /share-target`, `multipart/form-data`, `title`, `text`, `url`, `files`) and icons.
3. Run the simulated `POST /share-target` end-to-end test in Vitest/browser against the built Service Worker, verifying `303` redirect to `/save?pending=<id>` and IndexedDB persistence.
4. Test `GET /save?url=...&title=...&text=...` and open-window `BroadcastChannel` delivery plus 24 h Inbox recovery.
5. Verify error handling for unsupported file types and oversized files.
