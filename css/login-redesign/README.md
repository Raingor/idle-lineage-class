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

Imagegen prompt summary: "Original fantasy UI panel texture, portrait 4:5. One perfectly
front-facing rectangular frame filling canvas almost edge to edge on black. Brilliant luminous
polished gold baroque filigree, delicate curling openwork acanthus scrolls in all four corners,
fine double gold rails along straight sides. Centered small faceted crimson ruby in ornate gold
crest on top rail, small symmetric flourish bottom center. Keep decoration tightly confined to
outer 8% margins. Empty clean deep dark espresso brown interior, faint warm mottled parchment
texture with soft vignette. Rich golden glints, meticulous embossed metal craftsmanship readable
when small. No lettering, text, symbols, controls or objects inside."
