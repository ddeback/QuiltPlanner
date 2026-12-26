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

For project structure, block reuse, production calculations and deployment, see [Architecture and design](ARCHITECTURE.md).

<!-- impeccable:design-map -->
Name: Quilt Designer
World: Gee's Bend Cut-Cloth Geometry
Colors: primary: rust-plum #7d343b; tertiary: select-cobalt #2f6fed; neutral: raw-linen #f4f1eb; primary: rust-plum-deep #63282e; primary: rust-plum-wash #f2e9ea; tertiary: danger-crimson #c8372d (+7 more in the sidecar)
Fonts: ui-sans-serif (title, body, label)
Type sizes: title 15px, body 14px, label 11.5px
Spacing: sm 8px, md 12px, lg 16px
Radius: sm 7px, md 10px
North Star: "The Cut-Cloth Cutting Table"
Rules:
- The Neutral Canvas Rule. Chrome never tints user fabric swatches or quilt photos.
Don't:
- Don't add external fonts/CDNs, ES modules, or `.logo` SVG fill overrides.
Do:
- Do keep Quilt Designer exact and `?v=dev` / `release` meta intact.
Components (6): Primary Button, Secondary Button, Active Toggle Button, Topbar Brand Mark, Quilt Dimension Input, Shape Library Row
Map: icons/icon.svg
Full: .impeccable/design-full.md (read a section when you need its detail)
