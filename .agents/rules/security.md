---
trigger: always_on
---
# Security Rule
Enforce Section 7 and Section 18:
- Allow only `http:` and `https:` URLs via `new URL()`; reject `javascript:`, `data:`, `vbscript:`, and `file:` schemes.
- Never inject raw HTML (`dangerouslySetInnerHTML`); sanitize and escape all user and remote metadata.
- Open external links with `rel="noopener noreferrer"`.
- Validate shared/imported file MIME types and byte size caps before saving to IndexedDB.
- `/api/metadata`: validate public DNS IPs (block loopback, private IPv4/IPv6, link-local, metadata IPs for SSRF protection), cap redirects (<= 3), response size (<= 512 KB), timeout (<= 5 s), and rate-limit per IP.
- Cloud database uses row-level security; secrets stay in environment variables only.
