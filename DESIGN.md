---
world: "Gee's Bend Cut-Cloth Geometry"
mode: operate
updated: 2026-12-19
---

# Design System: Quilt Designer

Brand and interface identity for **Quilt Designer**: asymmetric cut-cloth quilt geometry anchored in slate-charcoal, raw linen, muted denim, and rust-plum. Chrome stays calm, neutral, and WCAG-accessible so user fabric photos and quilt colours always read true.

## Brand Mark & Icons

The emblem is a four-tone asymmetric housetop block on a slate-charcoal ground (`#222428`):

| Layer | Fill | Role |
|---|---|---|
| Ground tile | `#222428` | Slate-charcoal base (full-bleed square in `icons/icon.svg` and PNGs; `rx="6"` in `32×32` favicon and topbar `.logo`) |
| Outer top-left L-band | `#eae5da` | Raw linen |
| Outer bottom-right L-band | `#3b5875` | Muted denim |
| Inner center square | `#7d343b` | Rust-plum heart block |

### Asset ownership

- `icons/icon.svg`: 512×512 full-bleed opaque square (`#222428`), artwork translated to `(64, 61)` at `scale(12)` so every corner stays inside the W3C 80% maskable safe-zone circle (max radius `180.4px` ≤ `204.8px`).
- `icons/icon-512.png`, `icons/icon-192.png`, `icons/apple-touch-icon.png`: rasterized directly from `icons/icon.svg` at `1×` device scale with embedded provenance metadata.
- `index.html`: inline `32×32` SVG data-URI favicon, inline `.logo` SVG (`30×30`), and `<meta name="theme-color" content="#7d343b">`.
- `manifest.webmanifest`: `"background_color": "#f4f1eb"`, `"theme_color": "#7d343b"`.

## Palette Tokens (`css/styles.css`)

| Token | Value | Contrast | Role |
|---|---|---|---|
| `--bg` | `#f4f1eb` | — | Raw-linen workspace ground |
| `--panel` | `#ffffff` | — | Topbar, left/right side panels, dialogs |
| `--panel-2` | `#faf8f5` | — | Subtle hover/secondary surface |
| `--line` | `#e6e1d7` | — | Hairline dividers |
| `--line-strong` | `#d5cfc3` | — | Control borders |
| `--text` | `#222428` | `15.54:1` on `#fff` | Primary slate-charcoal ink |
| `--muted` | `#64615b` | `6.17:1` on `#fff` | Secondary labels and hints |
| `--faint` | `#6d6962` | `5.46:1` on `#fff`, `4.84:1` on `--bg` | Inspector section caps, units, table headers |
| `--accent` | `#7d343b` | `8.65:1` AAA vs `#fff` | Primary buttons, active checkboxes, shape outline stroke |
| `--accent-hover` | `#63282e` | `11.21:1` AAA vs `#fff` | Primary button hover |
| `--accent-soft` | `#f2e9ea` | `7.26:1` AAA (`--accent` on soft) | Active toggle buttons, text selection background |
| `--select` | `#2f6fed` | Fixed utility | Canvas selection outline & keyboard focus ring |
| `--danger` | `#c8372d` | Fixed semantic | Destructive actions and refusal messages |

Additional shape/draw accents:
- `.thumb path`, `.preview path`: fill `#e5cfd1`, stroke `var(--accent)`.
- `#draw-svg .draw-shape`: fill `rgba(125, 52, 59, .2)`, stroke `var(--accent)`.
- `::selection`: background `var(--accent-soft)`, color `var(--text)`.
- `input, textarea`: `caret-color: var(--accent)`.

## Invariants

- Exact product name: **Quilt Designer** everywhere.
- Quilt canvas, fabric swatches, and sample quilts stay untinted by brand chrome.
- Static offline-only stack: system sans-serif font stack, classic `<script>` tags, zero external fonts/CDNs, works directly from `file://`.
- Keep `?v=dev` stamps and `<meta name="release" content="dev">` intact in source (stamped by `.github/workflows/pages.yml` on deploy).
