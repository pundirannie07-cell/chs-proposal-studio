# CHS Proposal Studio — Design System (MASTER)

Global source of truth for the builder UI. Page files in `pages/` may override a rule for one step; otherwise this file applies everywhere.
Generated documents (DOCX, XLSX, PPTX) keep the SolarSquare document brand and are not themed by this file.

## Where each decision came from
| Decision | Source |
|---|---|
| Style: Glassmorphism (frosted panels, 1px light borders, 10–20px backdrop blur, depth) | ui-ux-pro-max `--design-system "B2B solar energy finance dashboard"`: verified match, "Best for … financial dashboards" |
| Pattern: live operations view (live figures, update time, stale state) | ui-ux-pro-max pattern "Real-Time / Operations": the banner's live net figure, the subsidy strip, the "Updated" time under the slide preview, the stale-pack warning |
| Colours: SolarSquare blue | Brand fallback. No palette in the database matched a blue solar brand (it offered green/gold energy and slate/green dashboards), so the brand tokens below are locked by hand |
| Type: Instrument Serif + Outfit | Kept from the brand UI. The database pairing (Fira Code / Fira Sans) reads as developer tooling, not a committee-facing finance product |
| Spacing, targets, contrast, motion | ui-ux-pro-max quick-reference rules (touch-target-size, web-target-size, color-accessible-pairs, font-scale, reduced-motion) |

## Colour tokens (CSS custom properties on :root)
| Role | Dark (default) | Light | Use |
|---|---|---|---|
| Background `--night` | #0A1157 | #EEF3FF | page |
| Surface `--panel` | rgba(22,34,150,.5) glass | rgba(255,255,255,.9) | cards, KPI tiles |
| Text `--ink` / `--mute` | #F5F8FF / #A9B6EA | #0B1240 / #5B6699 | body / secondary |
| Money + primary action `--hi` | #3FD0FF | #131CA2 | rupee figures, Generate |
| Selection + focus `--sel` | #8FB0FF | #0A8FC7 | active step, focus ring, toggles |
| Success `--mint` | #3EE0A2 | #0D8257 | savings, complete, subsidy stages done |
| Error `--rose` | #FF9AA5 | #C43C28 | missing fields, failed sync |
| Info `--info` | #7FD8FF | #0A7FB5 | values read from a quote ("check it") |
No yellow, no black. Never hard-code a hex in a component; reuse a token.

## Type scale
12 · 13 · 14 · 15 · 16 · 18 px for interface text; 22 · 24 · 26 · 28 · 30 · 32 · 40 px and clamp(32px, 3.6vw, 44px) for serif figures and step titles.
Nothing below 12px except the four-letter file badges (10.5px, redundant with the file name beside them). Body line-height 1.45–1.5. Rupee figures use tabular numerals.

## Spacing and shape
`--space-xs 4` · `--space-sm 8` · `--space-md 16` · `--space-lg 24` · `--space-xl 32` · `--space-2xl 48` · `--space-3xl 64` px.
Radii: 10 (controls) · 14 (tiles, options) · 18–20 (cards, banner).

## Components
- Step banner: the one loud element. Photo, blue overlay, serif title, live net figure, PM Surya Ghar strip (7 stage dots, stage text, Track, Portal).
- Cards: glass panel, hairline border, title 16px/600, one-line purpose under it, state pill on the right.
- Option cards (`.choice`, `.plan`): pressed = sky-to-periwinkle wash; the inverter options show a check box because both can be on.
- Buttons: primary (one per view), default, ghost; 40px (34px small) on desktop, 44px on touch.
- Status pills: done (mint), need (rose), neutral (wash).
- Live slide previews: 16:9 HTML copies of deck slides in container-query units; treated as pictures (role="img"); click or Enter opens them large.

## Interaction and accessibility rules (pre-delivery checklist)
- Contrast 4.5:1 for text in both themes (checked with axe-core on all 8 steps).
- Visible focus ring (`:focus-visible`, 2px `--sel`); every input has a label; icon-only buttons have aria-label.
- Targets ≥ 24×24px on desktop, ≥ 44×44px on touch (`pointer: coarse`), 8px apart.
- Hover and press transitions 150–300ms; `prefers-reduced-motion` turns animation off.
- No horizontal page scroll at 375, 768, 1024 and 1440px; tables scroll inside their own box.
- Long IDs and names wrap (`overflow-wrap: anywhere`); no emoji as icons (SVG sprite only).
