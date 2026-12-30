# Ornate button assets (generated originals)

`button-ornate.png` is an **original AI-generated ornament** created for the CLS3 `/play/` UI on
2026-12-30 with the local Codex CLI built-in `imagegen` tool (session
`01a2c69a-46bf-71b3-bb91-d098061b95be`, raw output
`~/.codex/generated_images/01a2c69a-46bf-71b3-bb91-d098061b95be/exec-da796657-c0a4-4477-a685-6621ee3ffa29.png`).
It is not copied from Pipi / Lineage original game assets and must not be represented as original
game art. No text or game symbols are embedded in the art.

| File | Size | Purpose |
|---|---|---|
| `button-ornate.png` | 2172×724 RGB | Raw generated plaque: gold baroque filigree end caps + double gold rails on a deep wine-red / espresso enamel centre, black background removed by transparency-free layering (dark centre veil). |
| `btn-left.png` | 440×724 RGB | Left gold end cap, Pillow crop `(0, 0, 440, 724)`. Rendered `auto 100%` at the left edge. |
| `btn-right.png` | 440×724 RGB | Right gold end cap, Pillow crop `(1292, 0, 2172, 724)`. Rendered `auto 100%` at the right edge. |
| `btn-center.png` | 1292×724 RGB | Straight centre segment, Pillow crop `(440, 0, 1728, 724)`. Stretched `100% 100%` between the caps (also used alone for compact small buttons). |

Prompt summary (full text archived in the task scratch dir `/tmp/ornate-gen/btn-prompt.txt`):
"Original fantasy game UI button background art matching the supplied login-frame reference
(polished luminous gold baroque filigree on deep dark espresso / wine-brown panel). One perfectly
front-facing wide horizontal rectangular button plaque, ultra-wide 4:1 aspect ratio on pure black.
Brilliant polished gold baroque filigree end caps on the left and right ends only — symmetrical
openwork acanthus scrolls and curling leaf tendrils wrapping the ends like ornate embossed metal
fittings. Fine double parallel gold rails along the top and bottom edges between the end caps. The
long middle interior is deep glossy dark wine-red fading to dark espresso brown enamel with a
subtle warm central sheen and faint mottled texture, completely empty in the centre for an
overlaid text label. Rich golden glints, crisp embossed gold metal detail readable when scaled
small. No lettering, text, numbers, symbols, icons, central gem, controls or objects.
Flat frontal 2D game UI asset only."

CSS consumption: `css/wb-ornate-ui.css` (loaded last in `index.html`, scoped to `body.wb-mode`, i.e.
`/play/` only). Popup / drawer frames reuse the generated `css/login-redesign/` ornaments
(`corner-*.png`, `crest-*.png`, `panel-dark.webp`) — no new popup art was produced (Codex CLI popup
imagegen attempts stalled on transport reconnect and were abandoned; not represented as original
game art either).
