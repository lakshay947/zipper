---
trigger: always_on
---
# Monochrome UI & Watermark Rule
Enforce Section 13 and 13A:
- Only two themes: Black (`#000000` bg, `#0A0A0A` surface) and White (`#FFFFFF` bg, `#F5F5F5` surface), defaulting to `prefers-color-scheme`.
- Strictly monochrome: 1 px hairline borders, black/white/two greys (>= 4.5:1 text contrast). No gradients, glow, or glass effects. Only the ZIPPER logo keeps its supplied colours, and muted red is allowed solely on final delete confirmations.
- System font stack only. Touch targets >= 44 px. Respect `prefers-reduced-motion`.
- Render `BRAND.credit` (`'Made by KRYPTONITE 6'`) via the single `Watermark` component: 11-12 px muted grey (>= 3:1 contrast), non-clickable, never animated, in normal page flow (desktop sidebar bottom, mobile page bottom above safe-area, splash/login bottom, Settings About), hidden in Quick Save modal and print.
