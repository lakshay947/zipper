---
trigger: model_decision
description: Apply when editing the Service Worker, Web App Manifest, Share Target handler, pending share Inbox, or offline queueing.
---
# PWA & Share Target Rule
Enforce Section 5 and Section 16:
- Manifest `share_target`: `action: "/share-target"`, `method: "POST"`, `enctype: "multipart/form-data"`, params `title`, `text`, `url`, and `files` (`image/*`, `video/*`, `text/plain`, `application/pdf`). Include `id`, `scope`, `start_url`, and complete icons including `maskable`.
- Service worker intercepts POST `/share-target`, parses `FormData` (including file blobs with type/size checks), writes to IndexedDB `pendingShares` store, notifies open windows via `BroadcastChannel`, and responds `303` to `/save?pending=<id>` (or errors visibly).
- Support GET `/save?url=&title=&text=` for Shortcuts and bookmarklets.
- Never discard incoming shares silently; keep unsaved shares in the 24 h Inbox; saving never blocks on network (`metadataStatus: 'pending'`).
