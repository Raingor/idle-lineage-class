# Login redesign assets (generated originals)

These files are **original AI-generated ornament art** created for the CLS3 `/play/` login card
on 2026-12-30 through the local Codex CLI built-in `imagegen` tool. They are not copied from
Pipi / Lineage original game assets, and they must not be represented as original game art.

- `login-frame.png` — 1122×1402 RGBA panel (ornate gold filigree frame, ruby crest, deep
  dark-brown interior; no text). The original generated panel was RGB with an opaque pure-black
  surround; its outer black region (7.31% of pixels, flood-filled from the image border, threshold
  max RGB ≤ 40, never reaching the interior) is now alpha=0 with anti-aliased edges, so the page
  behind `#wb-login-card` shows through the margins and filigree gaps. Used as the desktop
  `#wb-login-card` background (card background-color transparent, `filter: drop-shadow` follows
  the ornate silhouette). RGB original kept out of the repo at
  `qa/pipi-login-map-evidence/login-redesign/originals/login-frame-original-rgb.png`; keying
  script `qa/pipi-login-map-evidence/login-redesign/key-login-frame.py`.
- `corner-tl.png`, `corner-tr.png`, `corner-bl.png`, `corner-br.png`, `crest-top.png`,
  `crest-bottom.png` — chroma/luminance-keyed transparent ornaments derived from `login-frame.png`
  (Pillow) for the compact/portrait layout.
- `panel-dark.webp` — dark interior texture derived from `login-frame.png` for the compact layout.
- `notice-frame.png` — 1122×1402 RGBA panel generated on 2026-12-31 (same Codex CLI built-in
  `imagegen`, same gold-filigree / ruby-crest / dark espresso style; session
  `01a2c907-2897-7f52-bfcb-1e4937d914de`, raw output
  `~/.codex/generated_images/01a2c907-2897-7f52-bfcb-1e4937d914de/exec-2f6223f6-1de8-49d6-8c08-3e1f7455b562.png`).
  Drawn by a dedicated transparent layer `#wb-notice-frame` (`index.html`, desktop / portrait /
  short-landscape rules in `css/wb-ornate-ui.css` §5, scoped to `body.wb-mode`, z-index 2 under
  the text layer `#login-title-layer`). Outer black surround keyed to alpha=0 (6.67% of pixels,
  flood-fill from the border, threshold max RGB ≤ 40, leaked interior 0); there is no backdrop
  colour behind the image, so the transparent margins reveal the `310.png` artwork and only the
  gold frame silhouette remains. The layer box is sized per breakpoint so every opaque notice
  pixel still covers the original `310.png` left gold frame (old-gold peek check in
  `qa/pipi-login-map-evidence/login-left-panel/verify-left-panel.mjs`). RGB original kept
  out of the repo at `qa/pipi-login-map-evidence/login-left-panel/originals/notice-frame-original-rgb.png`;
  keying script `qa/pipi-login-map-evidence/login-left-panel/key-notice-frame.py`; full prompt
  `qa/pipi-login-map-evidence/login-left-panel/notice-prompt.txt`.

Imagegen prompt summary: "Original fantasy UI panel texture, portrait 4:5. One perfectly
front-facing rectangular frame filling canvas almost edge to edge on black. Brilliant luminous
polished gold baroque filigree, delicate curling openwork acanthus scrolls in all four corners,
fine double gold rails along straight sides. Centered small faceted crimson ruby in ornate gold
crest on top rail, small symmetric flourish bottom center. Keep decoration tightly confined to
outer 8% margins. Empty clean deep dark espresso brown interior, faint warm mottled parchment
texture with soft vignette. Rich golden glints, meticulous embossed metal craftsmanship readable
when small. No lettering, text, symbols, controls or objects inside."

`notice-frame.png` prompt summary: "Original fantasy game UI announcement-board background art
matching the supplied login-frame reference (polished gold baroque filigree, deep dark
espresso-brown interior, crimson ruby gem), tall portrait 4:5, front-facing rectangular panel on
solid black. Gold filigree acanthus scrolls in all four corners, double gold rails along the
straight sides, small faceted crimson ruby in an ornate gold crest at top center, small symmetric
gold flourish at bottom center; decoration confined to outer 8% margins. Calm, evenly dark
espresso interior with faint warm mottled parchment texture and soft vignette, readable under
light text. No lettering, text, numbers, symbols, icons, controls or objects inside."
