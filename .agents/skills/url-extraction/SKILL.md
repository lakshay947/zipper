---
name: url-extraction
description: URL extraction, canonical normalization, platform detection rules, and Section 19 share payload fixtures for ZIPPER.
---

# URL Extraction, Normalization & Section 19 Fixtures

## Extraction Rules
1. Inspect `url`, `text`, and `title` fields from share payloads (`POST /share-target` or `GET /save`).
2. Extract all candidate URLs (`https?://...` and bare `www.[^\s]+`), strip trailing punctuation (`.,!?;:)'"]`), prepend `https://` to bare `www.` URLs.
3. Validate every candidate with `new URL()`: accept ONLY `http:` and `https:` protocols.
4. Preserve original full `text` in `sharedText`. If multiple valid URLs exist, default to first and allow saving all separately. If no URL exists and text is present, create a `note` item under `Other`.

## Normalization Rules (Duplicate Detection)
1. Parse with `new URL()`. Lowercase protocol and hostname; strip default ports (`:80`, `:443`).
2. Resolve `youtu.be/<id>` to canonical `https://www.youtube.com/watch?v=<id>` (preserve `t` / `list` if non-tracking, drop `si`).
3. Remove tracking query params: `utm_*`, `fbclid`, `igshid`, `si`, `feature`, `gclid`, `mc_cid`, `mc_eid`, `ref_src`, `ref_url`.
4. Normalize path by stripping trailing `/` (except root `/`) and sorting remaining query params deterministically.

## Section 19 Test Fixtures
1. **URL only in text**: `{ title: '', text: 'https://example.com/article?utm_source=x', url: '' }` -> extracts `https://example.com/article?utm_source=x`, normalized `https://example.com/article`.
2. **Title + text containing URL**: `{ title: 'Great post', text: 'Check this out: https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share!', url: '' }` -> strips `!`, extracts YouTube URL, preserves `sharedText`.
3. **Several URLs**: `{ text: 'Compare https://a.com/1 and www.b.com/2.' }` -> returns both `https://a.com/1` and `https://www.b.com/2`, defaults primary to first.
4. **Text with no URL**: `{ title: 'Idea', text: 'Buy archival paper tomorrow' }` -> `urls: []`, saves as `note` under `Other`.
5. **`youtu.be` with `?si=`**: `{ url: 'https://youtu.be/abc123XYZ?si=trackingToken&t=42' }` -> platform `youtube`, normalized `https://www.youtube.com/watch?t=42&v=abc123XYZ` (or canonical param order).
6. **Instagram reel link**: `{ url: 'https://www.instagram.com/reel/Cx9AbCdEfGh/?igsh=123' }` -> platform `instagram`, `contentType: 'reel'`.
7. **Reddit `redd.it`**: `{ url: 'https://redd.it/1abcde' }` -> platform `reddit`, `contentType: 'post'`.
8. **File share**: `{ title: 'Receipt', files: [File('receipt.pdf', 'application/pdf')] }` -> platform `other`, `contentType: 'file'`, blob ref saved.
