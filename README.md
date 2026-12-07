<div align="center">

<img src="icons/icon.svg" width="88" height="88" alt="Quilt Designer logo">

# Quilt Designer

**Design a quilt in your browser: arrange the shapes, try your own fabrics at true scale, then export or print.**

[Quick start](#quick-start) · [Features](#features) · [Shortcuts](#keyboard-shortcuts) · [Saving](#saving-your-work) · [Develop](#development) · [Host it](#hosting)

</div>

No build step, no server, no dependencies, no account. Open `index.html` in a modern browser
(Chrome, Edge, Firefox or Safari). Your quilts and fabric photos stay in your browser and in the
files you save.

## Quick start

1. Download or clone this repository.
2. Open `index.html` in your browser. Double-clicking it works.
3. Pick a shape from the library, or choose **Import pattern** to start from a picture.

> [!NOTE]
> Offline use and *Add to home screen* need the app served from a web address (see
> [Hosting](#hosting)). Browsers do not run service workers from `file://`,
> so a copy opened from disk works fully but is not cached for offline use.

## Features

### Design

- **Shape library**: common quilting shapes (squares, HSTs, QSTs, flying geese, diamonds,
  hexagons, drunkard's path, …). Click a shape to add it next to the selected piece, or drag it
  onto the quilt.
- **New shapes**: build one from a basic shape with exact measurements, or draw it point to
  point on a snapping grid. Shapes can be edited later.
- **Arrange**: drag to move (snaps to the grid and to corners of other pieces), box-select,
  rotate (handle, buttons or `R`), mirror horizontally / vertically (`H` / `V`), duplicate,
  copy/paste, resize, undo/redo.
- **Lock layout**: the 🔒 button (or `L`) locks the arrangement once you are happy with it. Pieces
  can still be selected and given fabrics, but nothing can be moved, rotated, added or deleted until
  you unlock it. The lock is saved with the quilt.

### Fabrics

- **Your own prints**: upload photos of your fabric, or add solid colours. Set how many inches of
  fabric the photo shows so prints appear at true scale, then fine-tune scale, angle and
  position per piece for fussy cutting.
- **Import pattern**: turn a picture of a grid-based quilt pattern (diagram, screenshot or flat
  photo) into pieces. The grid is detected automatically and can be adjusted. Each square becomes
  plain squares, half-square or quarter-square triangles, halves or four-patches, and the colours
  become solid fabrics. To swap one for your own fabric, use *Select every piece in this fabric*
  in the inspector, then click your fabric. A pattern import is one undo step.

### Output

- **Export**: PNG, JPEG or a one-page PDF (Letter, Legal, Tabloid, A4, A3), plus direct printing.
- **Cutting guide**: the **Cutting guide** button (in the **More** menu on phones) lists what to
  cut from each fabric, lettered A, B, C to match a key. Each row gives the cut size with seam
  allowance, the strips to cut and the amount in yards, with blank *Have* and *Buy* boxes to fill
  in. Hexagons, curves and other odd shapes read *cut with a template*, with a picture of the
  outline. Backing, binding and batting are sized too, and **Print** adds a picture of the quilt.
  - **Settings**, saved with the quilt: seam allowance (⅛, ¼, ⅜ or ½″), fabric width, extra for
    waste, backing extra, binding strip (2¼ or 2½″), and *Make N copies* for a design that is one
    block.
  - **Check before you cut** lists pieces with no fabric, stacked or overlapping pieces and pieces
    outside the quilt; **Show** selects them.
  - **Inspector**: a selected piece shows its cut, and the quilt's *Fabric needed* list shows how
    much of each fabric to get.
  - Amounts are estimates that round up: check them before you cut.

### Everywhere

- **Phones & tablets**: on small screens the panels become slide-up sheets opened from a bottom
  tab bar. Drag pieces with a finger, drag empty space to pan, pinch to zoom, and use the toolbar
  under a selected piece to rotate, mirror, duplicate or delete it (☑ selects several). Drawing a
  shape: touch, slide to aim and lift to place each corner.
- **Offline**: from the hosted site the app can be added to your home screen and works offline
  once it has been opened.

All measurements are in inches. Shape sizes are *finished* sizes (no seam allowance); the cutting
guide adds the seam allowance to its cut sizes.

## Keyboard shortcuts

The in-app **Tips & shortcuts** dialog (the `?` button) lists the same keys.

| Keys | Action |
|---|---|
| Click a shape in the library | Add it next to the selected piece |
| `Shift` + click | Select several pieces |
| Drag on empty space | Box-select pieces |
| `R` / `Shift` + `R` | Rotate 90° clockwise / anticlockwise |
| `H` / `V` | Mirror horizontally / vertically |
| `Ctrl` + `D` | Duplicate the selection alongside |
| `Ctrl` + `C` / `V` | Copy / paste |
| `Delete` | Remove the selected pieces |
| `L` | Lock / unlock the layout (fabrics can still be changed) |
| Arrow keys | Nudge (hold `Shift` for 1″) |
| `Ctrl` + `A` | Select all |
| `Ctrl` + `Z` / `Ctrl` + `Shift` + `Z` | Undo / redo |
| Mouse wheel, `+` / `-` / `0` | Zoom in / zoom out / fit the quilt |
| Hold `Space` and drag, or right-drag | Pan around |
| Hold `Alt` while dragging | Move without snapping |

## Saving your work

- **Autosave**: work is saved in the browser (IndexedDB) as you go. The Quilt panel shows how much
  is stored and whether the browser has promised to keep it.
- **Save to a file**: *Save* downloads a `.quilt` file you can open again later or on another
  computer.
- **When saving fails** (storage full, private browsing) a banner says so and offers to save a file
  instead.
- **Keeping the data**: the first time you add a photo fabric, the app asks the browser not to
  clear its data.
- **Undo**: adding, editing, reordering or deleting a fabric can be undone like any other change,
  and a deleted photo comes back.

## Development

The app itself needs nothing but a browser.

### Keeping it browser-only

The app must keep working when `index.html` is opened from disk.

- Scripts are classic `<script>` tags that share one `window.Q` namespace. ES modules do not load
  from `file://` in Chrome.
- The page and the service worker request only the app's own files. Fonts, scripts and styles ship
  in the repository.
- Heavy work runs on the device. Web Workers are built from an inline Blob, because Chrome blocks
  `new Worker('file.js')` on `file://`.
- A new file under `js/`, `css/` or `icons/` is listed in `index.html`, in `CORE` in `sw.js`, and in
  the layout below.

<details>
<summary><strong>Project layout</strong></summary>

```
index.html                App shell and dialogs
manifest.webmanifest      Web-app manifest (add to home screen)
sw.js                     Service worker: offline cache of the app's own files
css/styles.css            All styling
icons/                    App icons
js/geometry.js            Matrices, shape generators, piece transforms
js/samples.js             Procedurally drawn sample prints
js/store.js               State, undo/redo, autosave, project files
js/storage-status.js      Save-failure banner, asks the browser to keep data, storage use
js/editor.js              Quilt canvas: rendering, selection, drag/snap/rotate, zoom/pan
js/builder.js             New/edit shape dialog (basic shapes + point-to-point drawing)
js/export.js              Canvas renderer, PNG/JPEG/PDF export, printing
js/pattern-import.js      Import a quilt pattern image: grid detection, shape & colour analysis
js/colour-picker.js       Built-in colour picker (quilting colours, HSL sliders, hex box)
js/cut-plan.js            Cutting plan: cut sizes, strip counts and the cutting settings
js/yardage.js             Fabric amounts: strips, yardage, backing, binding and batting
js/quilt-checks.js        Quilt checks: missing fabric, stacked, overlapping and outside pieces, uncovered area
js/cutting-guide.js       Cutting guide: the printable list in a dialog, on paper and in the inspector
js/app.js                 UI wiring: libraries, inspector, toolbar, keyboard shortcuts
```

</details>

## Hosting

Any static file host works. Upload `index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/` and
`icons/`, and serve them over https. The service worker, and with it offline use and *Add to home
screen*, only runs from a web address, not from `file://`.
