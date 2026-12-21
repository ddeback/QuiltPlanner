---
name: Quilt Designer
description: Gee's Bend cut-cloth brand geometry on a neutral raw-linen quilting studio.
world: "Gee's Bend Cut-Cloth Geometry"
colors:
  rust-plum: "#7d343b"
  rust-plum-deep: "#63282e"
  rust-plum-wash: "#f2e9ea"
  raw-linen: "#f4f1eb"
  studio-white: "#ffffff"
  warm-paper: "#faf8f5"
  hairline-linen: "#e6e1d7"
  border-linen: "#d5cfc3"
  slate-charcoal: "#222428"
  muted-ink: "#64615b"
  faint-ink: "#6d6962"
  select-cobalt: "#2f6fed"
  danger-crimson: "#c8372d"
typography:
  title:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "11.5px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.06em"
rounded:
  sm: "7px"
  md: "10px"
spacing:
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  button-primary:
    backgroundColor: "{colors.rust-plum}"
    textColor: "{colors.studio-white}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "34px"
  button-primary-hover:
    backgroundColor: "{colors.rust-plum-deep}"
  button-secondary:
    backgroundColor: "{colors.studio-white}"
    textColor: "{colors.slate-charcoal}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "34px"
  toggle-active:
    backgroundColor: "{colors.rust-plum-wash}"
    textColor: "{colors.rust-plum}"
    rounded: "{rounded.sm}"
    size: "34px"
  topbar:
    backgroundColor: "{colors.studio-white}"
    height: "56px"
    padding: "0 12px 0 14px"
---

# Design System: Quilt Designer

## Overview
**Creative North Star: "The Cut-Cloth Cutting Table"**
Gee's Bend housetop emblem on a quiet studio so user fabrics read true. Rejects terracotta-craft defaults and sterile CAD chrome.

## Colors
Normative UI tokens live in frontmatter (`rust-plum` 8.65:1 AAA on white; 7.26:1 on wash). `icons/icon.svg` layers `#eae5da`, `#3b5875`, and `#7d343b` on `#222428`.

**The Neutral Canvas Rule.** Chrome never tints user fabric swatches or quilt photos.

## Typography
System sans-serif (`file://` offline). `label` is uppercase, `0.06em`.

## Layout
Grid `264px 1fr 288px`, `56px` topbar; sheets below `760px`.

## Elevation & Depth
Hairline dividers separate panels; offset shadows lift toolbars and modals only.

## Shapes
`7px` controls, `10px` cards/modals; maskable icon inside W3C 80% safe circle.

## Components
Buttons/toggles (`34px`, `7px` radius), topbar (`30×30` `.logo` + title input), shape rows (`#e5cfd1` fill, `#7d343b` stroke), `::selection` wash.

## Do's and Don'ts
### Do:
- **Do** keep **Quilt Designer** exact and `?v=dev` / `release` meta intact.
### Don't:
- **Don't** add external fonts/CDNs, ES modules, or `.logo` SVG fill overrides.
