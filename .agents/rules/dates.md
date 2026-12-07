---
trigger: model_decision
description: Apply when implementing or testing date formatting, local timezone day grouping, calendar/month filtering, or trash retention calculations.
---
# Date & Timezone Grouping Rule
Enforce Section 6, 8, and 14:
- Store all timestamps (`savedAt`, `updatedAt`, `deletedAt`, `createdAt`, `lastUsedAt`) as ISO 8601 UTC strings.
- Compute local day keys (`YYYY-MM-DD`) and calendar boundaries in the user's local timezone using native `Date` and `Intl.DateTimeFormat`.
- Group `All Saved` by local day with a single sticky header per day: `TODAY — <D Month YYYY>`, `YESTERDAY — <D Month YYYY>`, then `<D Month YYYY>`.
- Never mutate stored UTC values during display; test midnight and DST/non-UTC timezone boundaries.
- Recently Deleted retention is 30 days from `deletedAt`, displaying remaining whole days cleanly.
