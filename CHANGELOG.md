# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.8.0] - 2026-12-30

**Before updating, save your work in every older tab and close it.** Version 0.8.0 opens only [Format 3](QUILT_FORMAT.md) quilts, saved blocks and browser records. It cannot convert earlier files. Keep a copy of the [previous version](https://github.com/ddeback/QuiltPlanner/tree/v0.7.8) for Format 2 projects. Opening 0.8.0 upgrades browser storage at that address and stops older tabs from autosaving. If a browser record cannot be read, autosave pauses until you confirm that you want to replace it.

### Added

- Place and swap linked blocks, fill cells and arrange a checkerboard. Draft squares, half-square triangles and hourglasses, then save a variation or update the linked copies.
- Find a finished size by adjusting sashing, border widths or block counts. Preview fabric changes before applying a layout.
- Place a larger feature block across several grid cells and sew the quilt in sections. A framed block inside a second frame now gives the verified strip sequence from the inside out.
- Build pieced borders and follow their repeat diagrams in the assembly guide.
- Jump to shopping, cutting and assembly on phones. The cutting counter stays visible while scrolling.
- Follow row diagrams in the guide and on paper. Tumbling Cubes includes a larger block diagram for matching the diagonals.
- Block library with 12 sample blocks, cutting lists, suggested positions, local saved blocks and import from a second quilt.
- A mixed sampler and a Tumbling Cubes quilt with printable sewing diagrams. The cube illusion uses half-square triangles and plain squares in straight rows.
- Join equal-size linked blocks in one grid, with optional sashing and cornerstones. Copies of each design keep their links.
- Download the [44″ or 48″ sampler](examples/SAMPLER-48.md) with a 4″ border. The 48″ version adds 2″ sashing and cornerstones.
- Fabric requirements pair swatches with quantities and uses. Printed guides repeat the triangle method and label cuts to match their destinations. Supporting browsers number the pages.
- The printable cutting guide includes an assembly plan with unfinished size checks and a breakdown of shared cuts by block and fabric.
- Printable cutting charts for half-square triangles, flying geese, hourglasses and on-point setting triangles. The charts work offline and mark matching finished sizes in the quilt.
- Tips & shortcuts opens all four printable charts directly and explains how to copy a block between quilts, including how to link loose patches from a sample.
- Copy linked blocks between quilts in the same tab, preview the placement and undo the transfer in one step. Whole blocks include their shapes, fabrics and print images.
- Resize and the cutting guide warn when rounded cuts make adjoining straight edges different lengths after sewing.
- Repeat and Change blocks warn about overlap before placing blocks. The guide accounts for overlapping rectangles when checking for gaps.

### Changed

- Blocks retain their patch relationships, sewing units and frame layers when resized or reused. The guide lists the joins for recognized compound units and shows how to place directional border cuts.
- Finished sizes, binding and backing use the measured top through every border layer. Where the sewing plan cannot establish a size, the guide flags the uncertainty.
- The app uses native JavaScript modules. The editor, printed guide and shopping list share the production calculation. The [system map](ARCHITECTURE.md#system-map) groups modules by quilting task.
- The offline installer verifies every script and stylesheet before replacing the working release.
- Grouped browser tests by task and shared the setup for repeated cases. The sample production suite cross-checks cuts, strips, purchases, assembly and finishing across sizes and seams.
- Retired the all-square pixel interpretation from the block library and example downloads. The traditional diamond sample and the half-square triangle example remain available.

### Fixed

- Overlap warnings now use the placed radius of quarter circles and Drunkard’s Path cutouts. A shared seam stays clear when a patch turns or flips.
- A rotated copy of a circle is recognized as a duplicate. Moving a grid away and back keeps its original backing and batting requirements.
- Equivalent templates give consistent grain directions and purchases. The guide identifies bias edges on wedge pieces even after a turn or reflection.
- Undo during a drag or selection clears deleted snap targets and patches.
- Finished-size checks now catch shifted stitch-and-flip corners and short template seams. The block library and cutting guide flag sizes the planner cannot verify.
- Nearly square rectangles keep both cutting dimensions. Angled strips use the trimmed width to count slices and the full strip height to calculate yardage. Recheck completion ticks on affected rows saved by earlier development builds.
- Pieced borders retain fractional repeat widths. Drafted block charts show the cut reference and print direction for each placement, including on a picture-free printout.
- A layout lock protects swapped cells even when a part ID matches a project field. Assembly distinguishes unassigned fabric from a fabric named by the ID `null` and reserves user-entered block names before numbering duplicates.
- Linking a Snowball beside a triangle unit preserves its corner cuts and fabric purchases. Removing one block design keeps unrelated grid placements intact.
- Opening a quilt retires the previous project's controls. A failed photo preview preserves the source image, and the guide waits for the current pictures before printing.
- Open reports damaged fabric pictures and marks their swatches grey. Block import refuses a file that needs repair. Picture and PDF exports identify an unavailable print instead of silently substituting a color.
- Reapplying a saved block restores its overlapping pieces in their saved order without disturbing neighboring layers.
- A stale tab can no longer overwrite a newer autosave. A blocked upgrade holds writes until reload, and a stale removal confirmation cannot delete a different saved block.
- Changing a draft to match another design preserves the two independent sets of linked copies.
- Section joins and centre measurements use the same sewn dimensions as the cutting list. The size finder rejects layouts that would sew to a different size.
- Show exact strip repetitions and partial last strips. Reserve shared ends by cutting label and give each subcut once.
- Limit Clear ticks to the current cutting rows and allow Undo clear while the guide stays open, until the next tick change.
- Separate top, backing and binding allowances. Show the binding cuts before adding the squaring allowance.
- Identify the border sides by cutting label and sewing order and give measurements before trimming.
- Compare rounded cuts against the planned span even when adjacent rows match. Use the sewn size for a verified uniform grid, including finishing supplies.
- Preserve the assembly rows of resized mixed samplers while rejecting actual holes, unreadable patches and overlaps.
- Let blocks with only floating-point differences in size share a grid, including after saving and reopening.
- Preserve empty margins of linked blocks during paste, duplication and placement suggestions.
- Preview cuts and unfinished sizes in the block library with the open quilt’s seam allowance and distinguish the download defaults.
- Use the fabric key to distinguish identically named fabrics in sashing, cornerstones and borders.
- Start saving standalone fabric edits immediately so a quick reload keeps new solids, renamed fabrics and uploaded prints.
- Show precise trim targets for resized patches, square up pressed triangle units and mark Y-seams at the seam-line intersections.
- A paste with missing dependencies now leaves the destination unchanged. Conflicting shape, fabric and block IDs no longer cause partial transfers or substitute a different print.
- Edits publish the library and layout together and save both in one browser transaction. Undo and redo preserve the original print even when another image reuses its ID.

## [0.7.8] - 2026-12-22

### Added

- Continuous 45° bias-tube binding solver (`quilt.bindingGrain: 'bias'`, `#cg-binding-grain`, `Q.yardage.biasSquareYield` / `Q.yardage.biasBinding`) using exact asymmetric 2-seam tube math, minimal ⅛″ square sizing, multi-square splitting across fat quarters or wide perimeters, and jelly-roll width guards (`R21`), with Playwright E2E coverage.
- Optional 45° diagonal border strip joins (`border.diagonalJoin: true`, `#border-diagonal-join`) accounting for exact `stripHeight` overlap per join (`R20`), with Playwright E2E coverage.
- Analytical DXF bulge-wire (`b = tan(Δθ/4)`) curve engine on `Q.geo` with exact radial `R ± s` seam-allowance offsetting, smooth SVG `A` and Canvas `ctx.arc` rendering, sagitta-bounded (`δ ≤ 0.001″`) polygonization, and `0.08″` midpoint registration notches (`.tpl-notch`) on printed curved templates (`R22`), with Playwright E2E coverage.
- Piecing and textile-physics advisories (`Q.quiltChecks.advisories`, `PIECING & PRESSING NOTES`) with interactive `[Show]` selection for valence ≥ 6 swirl-press seam hubs, set-in Y-seams lacking a 180° through-line, and high-density perpendicular seam wave along long unpieced borders/sashing (`R23`), with Playwright E2E coverage.

### Changed

- **Tests:** Regrouped browser E2E sections from 27 files to 18 domain modules (`builder`, `canvas`, `editing`, `files_and_storage`, `guide_output`, `shapes`), extracted shared `Run.attempt`/`Run.open_dialog_button` helpers in `tests/browser/common.py`, added optional `--jobs N` and automatic stale-output pruning to `tests/browser/run.py`, marked 8 viewport-independent E2E sections `PHONE = False` (moving the 390px picker-scroll check into `controls.py`; 390px drops from 429 checks / 15 sections to 241 checks / 6 sections while keeping all 622 desktop checks), extracted malformed/untrusted-record tests from `tests/store.test.js` into `tests/record-checks.test.js` with `queueMicrotask`-backed `memoryIndexedDB` callbacks, folded `tests/samples.test.js` into `tests/sample-quilts.test.js`, pruned 13 helper meta-tests from `tests/sample-quilt-files.test.js`, and consolidated repetitive matrix tests in `tests/cutting-guide.test.js` and `tests/cut-plan.test.js`.
- Grouped `#cutting-templates` and `#cutting-print` in `.cg-print-actions` (`index.html`, `css/styles.css`) so both print buttons stay paired on one row on the right when `#cutting-settings` wraps.

### Fixed

- Physical vertex-drift guard (`MAX_ANGLE_DRIFT = 0.015″`) on `ANGLE_SLACK` custom-outline rotary snapping so skewed large parallelograms, half-diamonds, and half-hexagons route safely to 1:1 templates instead of silently altering finished dimensions (`R19`).
- Mitre-tail seam redistribution in `Q.yardage.joinLayout` so multi-WOF 45° mitred border strips split into equal pieces whenever a greedy trailing stub would place a seam inside the mitered corner zone (`R20`).

## [0.7.7] - 2026-12-19

### Changed

- Updated the brand identity to the Gee's Bend Cut-Cloth Geometry mark (`icons/icon.svg`, regenerated `icons/icon-192.png`, `icons/icon-512.png`, and `icons/apple-touch-icon.png`, inline favicon, and topbar `.logo`), refreshed `.github/screenshot.png`, aligned `manifest.webmanifest` (`theme_color` `#7d343b`, `background_color` `#f4f1eb`), updated `css/styles.css` accent/surface tokens to raw-linen `#f4f1eb`, slate-charcoal `#222428`, and rust-plum `#7d343b` (8.65:1 AAA on white; 7.26:1 AAA on `--accent-soft`), tightened `--faint` to `#6d6962` (5.46:1 AA on white), and documented the tokens in `DESIGN.md`.

## [0.7.6] - 2026-12-19

### Added

- Added the GNU Affero General Public License v3.0 (`LICENSE`) and a `## License` notice in `README.md` covering fork contributions while noting original upstream authorship.

## [0.7.5] - 2026-12-19

### Added

- Five new sample quilts (13 total, all using default solid fabrics with zero guide warnings): Half Log Cabin (turned 2×2 nested squares from 2½″-wide strips, fits a jelly roll), Pinwheel (4×4 at 10″, pure HSTs, 8 exact 8-at-a-time sets), Hunter's Star (turned two-colour 8-point stars, 16 exact 8-at-a-time sets), Card Trick (4×4, 16 three-fabric hourglasses and 64 HST pairs with 0 spare under Sew first), and Irish Chain On Point (45° setting with trimmed side and corner setting triangles).
- Optional 45° mitred borders (`border.mitred: true` in Format 2 / `quilt.v2.schema.json`, `#border-mitred` in Add/Change border dialogs, 45° trapezoid layout shapes, and WOF/LOF rectangular strip-cut mitre length planning in `Q.cutPlan` / `Q.borders` / `Q.laying`).
- Standalone zero-dependency Node CLI/library (`scripts/upgrade-v1-quilt.mjs`, tested by `tests/upgrade-v1-quilt.test.mjs`) to convert legacy Format 1 `.quilt` files to Format 2 (`--in-place`, `--stdin`, `<in> [out]`).
- Acyclic `Q.*` module-DAG and topological `<script>` load-order gate (`scripts/check-module-dag.mjs`, wired into `.github/workflows/test.yml` with a single-pass JS lexer handling URLs, apostrophes, regex literals, template `${...}` expressions, and HTML comments) plus `tests/headless-invariants.test.mjs` verifying all 20 domain modules load in pure Node, pre-`load()` `36″ × 36″` store dimensions, `manifest.webmanifest` icon splits, and `Q.cuttingPage` / `Q.geo` exports.
- Service Worker update-readiness watcher (`Q.swStatus` in `js/ui.js`) showing a non-blocking reload toast when a new release finishes installing (deduplicated `controllerchange` attached before `window.load`, keeping `update-ready` intact when a superseded worker transitions `activated → redundant`).

### Changed

- Sped up bulk loose-piece edits in `Q.quiltEdits` (`js/quilt-edits.js`) by adding a mutable-field fast path in `isUnchanged`, standard-order literal copying in `withoutOrigin` / `copyStandardViewPiece` (with `hasOwn` guard), single-pass partitioning with loose-only short-circuits in `piecesChange`/`editPieces`, and a single-pass plain loose-centre path for `assignFabric` and `moveBy`.
- Decomposed `js/cutting-page.js` (`cutting-svg.js`, `cutting-templates.js`, `cutting-views.js`, `cutting-page.js`), `js/editor.js` (`editor-stage.js`, `editor.js`), and `js/app.js` (`ui.js`, `inspector.js`, `app.js`), and extracted `Q.blockMath` (`js/block-math.js`, lazy O(1) `blockTurnOf` and reconciled single-owner helpers), `Q.editCore` (`js/edit-core.js`, reused by `blocks.js`, `borders.js`, and `quilt-edits.js`), `Q.recordChecks` (`js/record-checks.js`), and `Q.shapeLabels` (`js/shape-labels.js`) across an acyclic 37-script DAG (44 cached `sw.js` `CORE` files), preserving `Q.cuttingPage` and `Q.editor` exports.
- Unified 2D vector helpers (`dot`, `cross`, `cross3`, `dist`, `unit`) on `Q.geo` (`js/geometry.js`), updated `README.md` project layout, `QUILT_FORMAT.md`, and `ast-grep` rules (`quilt-edits-no-commit` includes `js/editor-stage.js`; `no-es-modules` ignores Node `tests/*.mjs`), split `"any"` and `"maskable"` icon entries in `manifest.webmanifest`, unified keyboard focus rings on `var(--select)`, synced `aria-expanded` on mobile sheet toggles and `#btn-more`, and pinned GitHub Actions SHAs, `playwright-core@1.66.1`, and `pyyaml==6.0.3` in `.github/workflows/{test,pages}.yml`.

### Removed

- **BREAKING:** Retired in-browser Format 1 (`js/v1-upgrade.js`, `repairBlocks` in `js/blocks.js`, and Format 1 fallback branches in `js/store.js`) from the active runtime. `Q.store.importProjectFile` now refuses Format 1 files with `Q.store.FORMAT_1_FILE` and `Q.store.load()` holds writes (`reason: 'unread'`, leaving IndexedDB untouched) on legacy non-v2 records; convert Format 1 `.quilt` files offline with `node scripts/upgrade-v1-quilt.mjs`.

### Fixed

- Widened `.pane-basic`'s side column in `css/styles.css` (`300px` → `320px`) so the Shape Builder's `#basic-strip` line stays single-line under wider sans-serif fallbacks such as DejaVu Sans, and added a DejaVu Sans height guard to `tests/browser/sections/angled_shapes.py`.
- Fixed reopened mitred-border key order in `js/layout-checks.js` (`readBorders` puts `mitred` before `own`, matching `Q.borders`) so layout-locked Undo succeeds after fabric-only edits; fixed `Q.editCore.gridOrderAfter` z-order insertion, `Q.cuttingTemplates.templates` early empty return, `Q.cuttingViews.givingText` 3rd-taker strip-1 wording, joined mitred-border legend/hint contradictions (`cutting-views.js`, `quilt-tools.js`, `index.html`), and `onPointerMove` rAF coalescing (`js/editor.js`).
- Capped `hatchLines` density (`MAX_HATCH_LINES = 500`) and `hasStripPicture` height (`400″`) in `js/cutting-svg.js` against single-file directional-fabric OOM hangs; made `normalizedDataUrl` fail closed and validated/allowlisted `addFabric`/`updateFabric` (`js/record-checks.js`, `js/store.js`); stripped own prototype keys in `repairQuilt`/`repairFill` and enforced `isOwnId` across ID boundaries; guarded null `#notice` / `fabricAsset` and non-hex swatch colours (`js/ui.js`, `js/app.js`, `js/inspector.js`); revoked object URLs on `img.onerror` (`js/pattern-import.js`).
- Hardened `scripts/upgrade-v1-quilt.mjs` for schema and runtime parity (`boughtAs`, `onHand` `0..1000`, `cutDone` `|` key, base64 padding, `version > 2` refusal, `shapeParams`/`isOutline`/`normAngle`/`libraryEntries`), strict CLI flag parsing, bounded reads, symlink checks, and atomic `--in-place` writes.

## [0.7.4] - 2026-12-19

### Changed

- Strip-end sharing (`Q.yardage`, `Q.cuttingPage`) now packs up to 3 smaller taking rows across wide leftover strip tails (First-Fit Decreasing) instead of stopping after the first taker, while keeping single-taker row data, wording, and golden snapshots unchanged.
- Canvas pointer drags and pinches (`js/editor.js`) now cache the stage bounding rectangle across frames, coalesce high-rate `pointermove` bursts per animation frame with synchronous release flushes, reuse snap-dot and marquee SVG overlay nodes in place, and delegate shape/fabric library events (`js/app.js`) to their two container elements.
- Consolidated all 7 scattered `@media print` blocks in `css/styles.css` into one unified flat-selector `@media print` stylesheet with zero CSS `&` nesting while preserving `.tpl-page`'s `1px` Chromium PDF stroke-clip calibration.
- Hardened `Q.geo.normalize`, `Q.geo.bounds`, and `Q.geo.buildShape` (`js/geometry.js`) with frozen vertex tuples/bounding boxes (protecting `shapeBounds`'s `WeakMap` cache), omitted-`params` defaults, and `globalThis.Q` / `globalThis.QUILT_*_OPTIONS` root bindings across all 28 `js/*.js` files so non-DOM modules run in pure Node or Web Workers without a `window` shim.

## [0.7.3] - 2026-12-19

### Added

- Directional fabric grainline lock: fabrics now support optional `directional: true` in `.quilt` v2 (`quilt.v2.schema.json`, `Q.store`), `#fabric-dialog` (`#fabric-directional`), library/cutting-guide badges, print-space recipes (`Q.cutPlan`), grain-locked strip/precut packing and strip sharing (`Q.yardage`), and upright single-headed grain-arrow templates (`Q.cuttingPage`).

### Changed

- Undo and redo now keep structural snapshots of the quilt tree instead of full JSON copies and cache layout-lock keys per step, cutting memory use and undo latency on large quilts.
- The quilt canvas now patches SVG pieces and print patterns in place by piece ID instead of rebuilding the layer on non-move edits, and image/PDF export reuses one canvas pattern per print fabric.
- Sidebar library tabs now implement ARIA `tablist`/`tab`/`tabpanel` semantics with roving `tabindex` and `ArrowLeft`/`ArrowRight`/`Home`/`End` navigation, all 11 static and 2 dynamic `<dialog>` modals expose accessible names (`aria-labelledby` / `aria-label` + `aria-describedby`), and keyboard `:focus-visible` outlines (including `forced-colors` rings) are restored across interactive controls.
- GitHub Actions (`test.yml`) now runs `tests/release-stamp.test.sh` and the full Playwright browser E2E suite at `1280` px and `390` px; viewport-independent browser sections carry `PHONE = False` so `all --width 390` runs only responsive/sheet sections.

### Removed

- Retired unused internal exports `Q.store.moveFabric`, `Q.store.pieceById`, and `Q.layout.laidCount` (simplifying `Q.layout.unbackedCount`).

### Fixed

- A Drunkard's Path shape whose curve radius reaches its square size now draws without duplicate corners, so its printable template and cutting line work cleanly.
- Opening a quilt file or starting a new quilt now saves the quilt and its fabric library together in one browser storage transaction, so a full-storage error cannot leave them out of sync.
- Uploaded fabric photos with extreme aspect ratios now stay at least 1 px on each side instead of saving an empty image, and a quilt file whose `quilt` settings field is not an object opens cleanly with the default settings.

### Security

- Opening a quilt file now accepts only raster base64 fabric images (`PNG`, `JPEG`, `WebP`, `GIF`); active or non-raster data URLs (such as `SVG` or `HTML`) are refused and replaced with a grey solid fabric.
- Added auto-escaping `Q.markup.html` tagged templates and private-symbol `Q.markup.raw` wrappers (`js/markup.js`), migrating `innerHTML` builders in `js/app.js`, `js/builder.js`, `js/colour-picker.js`, and `js/pattern-import.js` to default-escaped rendering.

## [0.7.2] - 2026-12-12

### Added

- **Change:** a border, the sashing and a grid of linked blocks can be changed after they are laid.
  Select a piece of one and choose *Change border*, *Change sashing* or *Change blocks* in the side
  panel, or choose it from the list under Whole quilt in the Quilt panel, which names each border, the
  sashing and each grid of blocks. The dialog that laid it opens filled in: a border changes its width
  and fabric, the sashing its width and fabric and its cornerstones and their fabric, and a grid of
  blocks how many go across and down, its Setting and Layout, and the fabric of its plain blocks and
  setting triangles. *Remove this border* and *Remove sashing* take them away. The line says what the
  quilt becomes before Apply, and each change is one undo step. While the layout is locked, Change
  still opens, for the fabrics only.
- **Unlink:** *Change blocks* unlinks a whole grid of blocks, *Change sashing* the grid of linked
  blocks with its sashing, and *Change border* a border with every border inside it. Each asks first,
  saying what will become plain pieces, and nothing moves. Sashing laid between drawn pieces has no
  *Unlink…*: *Remove sashing* gives the pieces back. With a whole grid selected, the side panel's
  *Unlink* unlinks the whole grid, and after any Unlink there a toast says it is done, with Ctrl+Z to
  undo.
- **Linked blocks:** a whole grid of blocks moves as one: select a piece of it, choose *Select the
  whole grid* in the side panel, and drag. Dragged past the right or bottom edge of the part inside the
  borders (the whole quilt when it has none), it makes the quilt bigger, and any border moves out.

### Changed

- **Quilt files:** a quilt saved in this version, to a file or in the browser, opens only in this
  version or later; an older version says such a file is not a Quilt Designer project. Every quilt
  saved by an older version still opens here, with nothing moved and no fabric changed.
- **Laid pieces:** the strips of a border or of the sashing, the cornerstones, the plain blocks and the
  setting triangles stay where their border, sashing or grid of blocks lays them. Each can still take a
  fabric of its own, but moving, turning, mirroring, resizing or deleting one on its own is refused,
  and the message names the Change that changes it. Deleting every strip of a border removes the border
  and the quilt shrinks; deleting all the sashing, strips and cornerstones together, closes the gaps. A
  drag on pieces that cannot move pans the quilt, as a drag does while the layout is locked.
- **Shape library:** the shapes that borders, sashing, cornerstones, plain blocks and setting triangles
  are cut from no longer fill the library, and editing or removing a library shape no longer changes
  them. A strip, cornerstone, plain block or setting triangle that is copied, duplicated or pasted
  becomes an ordinary piece on a library shape of its outline, added to the library when it has none.
- **Linked blocks:** a whole linked block stays in its grid: a drag on it pans the quilt, and the
  message says to *Unlink* it to move it on its own. It still turns or mirrors where it keeps filling
  its place, any block by a half turn and a square block by a quarter turn; any other turn is refused.
  Blocks freed by the side panel's *Unlink* stay in their grid's cells and move with the whole grid,
  and *Repeat as a block* refuses them: "Pieces freed by Unlink stay in their grid: to repeat them,
  click Change blocks in the Quilt panel, then Unlink". A whole block that is pasted or duplicated
  stays linked, as a grid of one block that drags on its own; past the right or bottom edge of the part
  inside the borders, the quilt grows to take it in, and any border moves out.
- **Sashing:** *Add sashing* works after a border, inside it. On a grid of linked blocks it goes
  between the grid's blocks and no longer asks how many there are, and on blocks that have sashing it
  opens *Change sashing*. Sashing over two grids of blocks is refused, and so is sashing on a grid with
  loose pieces lying over its blocks or where the sashing would spread them; each message says what to
  unlink, move or delete first. Drawn pieces that sashing goes between stay in its grid, and *Repeat as
  a block* refuses them until the sashing is removed.
- **Borders:** *Add a border* says when the quilt has a border already, and points to *Change border*
  to widen it. *Repeat as a block* in a quilt with a border pushes the border outward. *Remove this
  border* says when a loose piece then reaches outside the quilt, and *Add sashing* refuses loose
  pieces that lie on a border, saying to move them inside it first.
- **Quilt size:** with a border, the Quilt panel's Width and Height and its size presets size the whole
  quilt, borders included: the border strips move to the new edges and stretch to fit, and the part
  inside takes what the borders leave. A size that would leave less than 1″ inside the borders, typed
  or from *Resize the quilt*, is refused, and the message says how big the quilt must be.
- **Pieces:** a quilt holds at most 10,000 pieces. Any change that would take it past that, such as
  *Repeat as a block*, Duplicate or Paste, is refused with a message. A quilt that already holds more
  still opens, and its pieces can still be moved, changed and deleted.
- **Opening a quilt:** a quilt with linked blocks from 0.7.x opens with each grid of blocks whole. Its
  sashing, plain blocks and setting triangles become part of their grid where they lie exactly as
  Repeat and Add sashing laid them, so Change works on them. A block dragged away from the others
  opens as a grid of its own, still linked. A block turned so that it fits no place in a grid, or
  recoloured on its own in an older version, opens as plain pieces where it lies, and the notice says
  how many. The borders of a quilt from an older version, and its sashing unless it lies between
  linked blocks, stay plain pieces, which Change does not reach. The handbook says how to lay such a
  border again so that it can be changed.
- **Samples:** Churn Dash, Sawtooth Star and Ohio Star are the blocks alone, with no sashing and no
  border, so each is 36″ × 36″ and its fabric amounts and cutting guide change.

### Fixed

- **Resize the quilt:** the line under the new width no longer says what the quilt becomes when
  *Resize* would then refuse it, for a piece pushed too far from the canvas or made too big: it gives
  the reason instead.

## [0.7.1] - 2026-12-11

### Changed

- **Blocks:** the side panel, the Repeat dialog and Tips now say that a change to a piece of one
  linked block (its fabric, a move, turn, mirror, size or delete) changes that piece in every block,
  not only its fabric. On point, the Repeat dialog describes the blocks set on point instead of
  laid to the right and below.

### Fixed

- Undo and redo no longer move pieces while the layout is locked: they go through fabric and print
  changes as before, and a step that would change the layout is refused with a message to unlock it.
- The Edit and Remove buttons in the shape and fabric libraries can be reached from the keyboard.
  Enter on one does only that button's job, and the focus stays in the library after a change.

## [0.7.0] - 2026-12-11

### Added

- **Cutting guide:** Print templates prints every template piece at full size: its cutting and
  sewing lines, a grain arrow, and a 1″ test square on each page to measure first. A reversed piece
  says to cut it with the template turned over, and the guide's check says which templates are too
  big to print. In a linked block set on point the arrow follows the block, so its pieces are cut on
  the grain as for an ordinary block. Tips' `cut with a template` names it.
- **Blocks:** select the pieces of one block and choose *Repeat as a block*: it is laid as many
  blocks across and down as you say, linked, so a fabric chosen for a piece of one block changes it
  in every block. Blocks can be laid straight, turned (pinwheel) or alternating with plain blocks in
  a fabric you choose, and square blocks can be set on point, with side and corner setting
  triangles, most of which the guide cuts a little large, to trim after sewing. A click selects a
  whole block and a second click one piece; a piece moved, turned, mirrored, resized or deleted in
  one block changes the same way in every block. *Unlink* frees blocks to change on their own. An
  older version opens such a quilt and shows every piece.
- **Sew first:** One at a time for triangle squares: a square of each fabric cut to the finished
  size plus two seam allowances, sewn on the diagonal and trimmed, for a few triangle squares or a
  print that must point one way. With trim to size the squares are cut a little larger.
- **Tips:** Linked block, On point and Setting triangle among the Quilting words.

### Changed

- **Sashing:** starts with the number of blocks across and down when the quilt is a grid of linked
  blocks, straight, turned or alternating with plain blocks.
- **Cutting guide:** a template's patch size follows its cutting line. A point sharper than about
  29° is cut flat one seam allowance beyond its tip, so a few sharp shapes (a tall thin triangle, a
  star with narrow points, a Drunkard's Path whose curve reaches the corners) fit a smaller patch.

## [0.6.0] - 2026-12-10

### Added

- **Cutting guide:** each row shows its strip drawn to scale, with the cuts, what goes to the next
  row, what is trimmed and what is left over, on screen and on paper. Quilting words in Tips says
  what its marks mean.
- **Cutting guide:** a Triangles setting, Sew first, with a Sew first section that says how:
  triangle squares two or eight at a time, hourglass squares of two or three fabrics, flying geese
  four at a time or stitch and flip, and corners sewn on; and Sew first, trim to size. The guide
  says when sewing first changes an amount, and which triangles are still cut from squares.
- **Side panel:** a piece sewn first says what it is sewn from.
- **Tips:** six quilting words for sewing first, and `spare` covers what sewing first makes too.

### Changed

- **Cutting guide:** a smaller cut is taken from what is left of a larger row's strips when that
  saves a strip, by the yard and by the fat quarter, so some fabric amounts go down; the row says
  where its cuts come from, and the row it takes from says what to cut for it.

### Fixed

- **Cutting guide:** a fabric whose name begins with its letter (`F Multi`) is no longer printed
  with the letter twice.

## [0.5.0] - 2026-12-09

### Added

- **Canvas:** a black-and-white view, from the new button on the canvas, the `B` key or its pill.
  The quilt is drawn in greys, so you can see how light or dark each fabric is: if the pattern
  fades, its fabrics are too close in value. Swatches in the fabric library and the side panel turn
  grey too; the cutting guide, export and print keep their colours. It is off each time the app
  opens.
- **Tips:** Quilting words, 26 short meanings of the words the app and the cutting guide use. The
  cutting guide's *What the words mean* opens them.
- **Cutting guide:** type what you already have of each fabric under HAVE (`1½`, `1 1/2` or `0.75`
  yd, or a number of fat quarters or precut pieces), and BUY says what is still to get, or that you
  have enough and how much is left over. A *To buy* list follows the supplies table, on screen and
  on paper. Amounts are kept with the quilt.
- **Cutting guide:** tick each row as you cut it. *4 of 9 rows cut* shows how far you are, the
  ticks are kept with the quilt and printed, a row whose count has changed since you ticked it says
  so, and *Clear ticks* asks before it clears them.

### Changed

- **Sample quilts:** a sample just laid says what to do next (select a piece, then choose a fabric
  in Fabrics), with Fabrics and Cutting guide buttons, until your first change. The quilt is fitted
  below it.
- **Side panel:** a selected piece's cut line says what it finishes once the seams are sewn, or
  that an odd size finishes a little larger than drawn, or that a triangle cut large is trimmed after
  sewing.
- **Opening a quilt:** a repair on opening, and new starting shapes added at start-up, are told in a
  notice at the top of the canvas that stays until you close it, in place of a message that went
  after a few seconds. Fit keeps the quilt clear of the notice.
- **Cutting guide:** a strip longer than your fabric is wide reads *joined*, not *pieced*.
- **Cutting guide:** the binding can be counted in one of your fabrics (*Binding fabric* in the
  guide's settings): its strips become a row in that fabric's section, and its amount includes them.
- **Border:** the Border dialog, and the cutting guide when a strip is joined, say the corners are
  butted, and how long to cut the strips to mitre them instead.

### Fixed

- **Keyboard:** Space presses a button reached with the keyboard, as Enter does; after a mouse
  click, Space still pans. Space on a shape in the library adds it without also starting to pan.

## [0.4.2] - 2026-12-09

### Added

- **Tips:** a link to the handbook, a step-by-step guide on the web to a first quilt and to every
  part of the cutting guide. The ? button is now called Tips & shortcuts.

## [0.4.1] - 2026-12-09

### Changed

- **Shape library:** when a quilt saved in the browser before 0.4.0 opens, the new starting shapes
  its library lacks (the 30° and 45° diamonds, the half and quarter diamonds and the half hexagon)
  are added to the end, once, and the app says how many. A shape you already have, drawn from any
  corner, is not added again, and one you delete afterwards stays deleted. A quilt file keeps the
  library it holds.

## [0.4.0] - 2026-12-09

### Added

- New shapes in New shape → Basic shape: a diamond set by its side and angle (30°, 45° or 60°), the
  half and the quarter of a 60° diamond, and a half hexagon. On a first visit the shape library
  holds one of each: a 30°, a 45° and a 60° diamond, a half diamond, a quarter diamond and a half
  hexagon. A library you already have is left as it is.
- The cutting guide cuts half diamonds and half hexagons from strips, including ones already in
  your quilts.
- New shape says which strips a strip-cut shape is cut from, and when its size is an odd one.

### Changed

- **Opening a quilt:** a quilt wider or taller than 1,000″ opens at 1,000″. A piece placed far
  outside any quilt is brought back to the canvas's edge, and one sized far too big goes back to
  full size. The app says what it changed.
- **Editing:** a move, paste, resize or import that would put a piece more than 100,000″ from the
  canvas, or make it bigger than 100,000%, is refused with a message.
- **Canvas:** moving around a quilt with many pieces selected is smoother.
- **Sample quilts:** "Try a sample quilt" is now "Pick a sample quilt": a choice of eight, from
  plain patchwork squares to Tumbling Blocks, each with its size, piece count and a line on how hard
  it is. A sample gives the quilt its name while it is still called Untitled quilt. Tumbling
  Blocks' cutting guide lists 4 template pieces, not 22.
- **Shape builder:** the diamond set by width and height reads Diamond (W × H). On a first visit,
  the shape library's 60° diamond is set by side and angle, and so are the Tumbling Blocks sample's
  diamond, half diamond and quarter diamond; a library you already have is left as it is.

### Fixed

- **Opening a quilt:** a damaged file with a far-off position or size no longer freezes the page. A
  hand-edited file with a short colour such as #fff, an empty or broken entry among its pieces, or
  an id used twice now opens as it should, or is refused with a plain message. A file whose name is
  not text, or is blank, opens as Untitled quilt, and no longer stops Save and export. A piece whose
  file gives it an angle far too big is drawn, and can be turned and mirrored.
- **Side panel:** an emptied Left, Top or Angle box no longer moves or turns the piece, and a size
  or position too small or too big to use is refused with a message. An angle far too big no longer
  makes the piece jump to the corner. A typed number the piece does not take as typed (405° is 45°,
  or one too close to its own to change anything) shows the piece's own value.
- **Shape builder:** a shape too big to use, or with more than 1,000 corners, is refused with a
  message, instead of being added or saved. A lost touch no longer adds or moves a corner. Edit
  opens a shape of a kind this version does not know, or one whose outline no longer matches its
  sizes, as a drawn shape, so saving cannot redraw it. On a phone, Edit opens with the shape's tile
  in view. In Draw point to point, Enter on a button or a list does what that control does, and
  finishes the shape only from the board. Edit on a library shape shows that shape on the drawing
  board, never an earlier drawing. A size too big to draw says so at once.
- **Import pattern:** a lost touch on the frame puts the frame back, instead of leaving it half
  moved.
- **Export and print:** when the picture cannot be made the message says so, and Print no longer
  fails without a word.

## [0.3.0] - 2026-12-09

### Added

- An empty quilt now offers **Try a sample quilt**: one click lays out a Tumbling Blocks quilt
  (34.64″ × 36″, 377 pieces in three colours) to explore, recolour or open in the cutting guide.
  Ctrl+Z takes it away.

### Changed

- A star has 3 to 100 points and a polygon 3 to 100 sides, in the shape builder and in a file that is
  opened, so a damaged file cannot freeze the page.

### Fixed

- Typing a number in the side panel, or the quilt's name, and then pressing Tab or clicking something
  no longer loses your place or the click.
- A damaged `.quilt` file or saved quilt now opens repaired and says what changed: a shape with a
  garbled outline is rebuilt (or removed, if it was drawn by hand), and a fabric whose picture is
  missing turns grey. Before, such a quilt could open part-way or stop the app from starting.
- Dragging can no longer leave a piece without a position when every piece left selected is one
  whose shape is missing from the library.

## [0.2.1] - 2026-12-08

### Changed

- The installed app (home screen or desktop) is now named Quilt Designer, the same as the browser
  tab. An app that is already installed may keep its old name until it is installed again.

## [0.2.0] - 2026-12-08

### Changed

- Dragging a large group of pieces is smoother: each move takes about half the time, letting go
  takes about 40 % less, and the group snaps on any of its corners, not only a few.

### Fixed

- Escape, a lost touch, or a mouse button let go outside the window now ends a drag and puts the
  pieces back where they were, with nothing to undo. Escape partway through a selection box puts
  the old selection back.
- A piece whose shape is missing from the library can be selected and dragged without stopping
  the canvas.
- Arrow keys on a fabric's print slider keep changing the slider instead of moving the piece, and
  every other shortcut still works after using a slider.
- A library shape saved without its outline no longer stops a picture import.
- A screen reader announces why a picture import was refused.

## [0.1.0] - 2026-12-07

The first numbered version.

### Added

- **Design:** a quilt canvas with a shape library and your own shapes: drag, snap, rotate, mirror,
  copy and undo, with a lock for a finished layout.
- **Design:** add a border or sashing, or resize the whole quilt, each as one undo step.
- **Fabrics:** photos of your own fabric or solid colours, with print scale, angle and position set
  per piece.
- **Import:** turn a picture of a grid-based quilt pattern into pieces.
- **Cutting guide:** what to cut from each fabric and how much to get, by the yard, in fat quarters
  or in precuts, with backing, binding, batting, checks before you cut and printing.
- **Output:** export PNG, JPEG or a one-page PDF, or print.
- **Saving:** autosave in the browser, `.quilt` files, and a warning when saving fails.
- **Everywhere:** runs from disk, on phones and tablets, and offline from the hosted site. The Quilt
  panel shows the version and its date.

### Changed

- The cutting guide asks for less fabric by the yard, offers one backing length fewer where that
  still fits, names a packaged batting size, and says to cut setting triangles large and trim them.

### Fixed

- The offline copy no longer mixes files from two releases.
- PDF captions keep accented letters and curly quotes.

### Security

- Opening a `.quilt` file can no longer run script.

[Unreleased]: https://github.com/ddeback/QuiltPlanner/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.8...v0.8.0
[0.7.8]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.7...v0.7.8
[0.7.7]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.6...v0.7.7
[0.7.6]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.5...v0.7.6
[0.7.5]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.4...v0.7.5
[0.7.4]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.3...v0.7.4
[0.7.3]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.2...v0.7.3
[0.7.2]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/ddeback/QuiltPlanner/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/ddeback/QuiltPlanner/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/ddeback/QuiltPlanner/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/ddeback/QuiltPlanner/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/ddeback/QuiltPlanner/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/ddeback/QuiltPlanner/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/ddeback/QuiltPlanner/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/ddeback/QuiltPlanner/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/ddeback/QuiltPlanner/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/ddeback/QuiltPlanner/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ddeback/QuiltPlanner/releases/tag/v0.1.0
