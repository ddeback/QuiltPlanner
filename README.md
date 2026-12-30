<div align="center">

<img src="icons/icon.svg" width="88" height="88" alt="Quilt Designer logo">

# Quilt Designer

**Design a quilt in your browser: arrange the shapes, try your own fabrics at true scale, then export or print.**

[Quick start](#quick-start) · [Features](#features) · [Shortcuts](#keyboard-shortcuts) · [Saving](#saving-your-work) · [Develop](#development) · [Host it](#hosting)

<img src=".github/screenshot.png" width="860" alt="Quilt Designer with an Ohio Star quilt on the canvas, with sashing, cornerstones and a border, the shape library on the left and the quilt's settings on the right">

</div>

Quilt Designer runs in a modern browser using native JavaScript modules. GitHub Pages serves the
static files directly. Your quilts and fabric photos stay in your browser and in the files you save.

## Quick start

1. Open [Quilt Designer](https://ddeback.github.io/QuiltPlanner/) in Chrome, Edge, Firefox or Safari.
2. Pick a shape from the library, open a sample quilt, or choose **Import pattern**.

GitHub Pages publishes `main`. To run the latest work on a second machine, use a separate
checkout of `development` and serve it over HTTP.

```sh
git clone --branch development https://github.com/ddeback/QuiltPlanner.git QuiltPlanner-dev
cd QuiltPlanner-dev
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost](http://localhost:8000/). To update that checkout, run
`git pull --ff-only origin development` in `QuiltPlanner-dev` and reload the page.
Browsers restrict module imports from local `file://` URLs.
Use HTTPS or localhost for installation and offline use. A project saved in one site’s browser
storage is separate from the project at another address.

## Features

### Design

- **Shape library**: common quilting shapes (squares, HSTs, QSTs, flying geese, diamonds,
  hexagons, drunkard's path, …). Click a shape to add it next to the selected piece, or drag it
  onto the quilt.
- **New shapes**: build one from a basic shape with exact measurements, or draw it point to
  point on a snapping grid. Shapes can be edited later.
- **Sample quilts**: on an empty quilt, *Pick a sample quilt* offers thirteen, from plain patchwork
  squares to Tumbling Blocks, each with real sizes for the cutting guide. A sample just laid says
  what to do next, with Fabrics and Cutting guide buttons.
- **Arrange**: drag to move (snaps to the grid and to corners of other pieces), box-select,
  rotate (handle, buttons or `R`), mirror horizontally / vertically (`H` / `V`), duplicate,
  copy/paste, resize, undo/redo.
- **Linked blocks**: select the pieces of one block and choose *Repeat as a block* in the side
  panel to lay it as many blocks across and down as you say. Changing a patch's fabric updates
  that patch in every linked copy of the design. Blocks can be laid straight, turned as a pinwheel,
  alternating with plain blocks, or on point with setting triangles. A click selects a whole block
  and a second click one piece, and a change to that piece is made in every block; *Unlink* frees
  blocks to change on their own. A whole block stays in its grid: to move the grid, choose *Select
  the whole grid* and drag.
- **Block library**. Choose *Block library* (*Blocks* on a phone) to browse 12 repeats from the
  sample quilts and a Tumbling Cubes block. Choose a block to see its finished size, cuts and
  fabric needs at your current settings. Choose *Place block*, check the suggested open spot
  and choose *Add to quilt*. Use the cutting guide for combined yardage after placing.
  - Select a whole linked block or the loose pieces of one design and choose *Save as block*.
    Name it and choose *Save to My blocks*. Copies are kept in this browser on this site.
    Download a `.quilt` file for backup or to move a block to another device.
  - *Import from .quilt* previews one copy per linked design without changing your open quilt.
    A file of loose patches gives you one group. To extract a smaller group, open that file
    separately, select the patches you want and use *Save as block*.
  - Try the [mixed block sampler](examples/SAMPLER.md) to combine nine 12″ blocks from seven
    designs. *Download .quilt* saves a separate 36″ project. *Place sampler* adds it to the
    current layout in one undo step. Two more downloads add a 4″ border. Choose
    [44″ without sashing](examples/Mixed-sampler-44.quilt) or
    [48″ with 2″ sashing and cornerstones](examples/Mixed-sampler-48.quilt).
    The [cut lists and sewing instructions](examples/SAMPLER-48.md) cover both sizes.
  - [Tumbling Cubes](examples/TUMBLING.md) offers a 12″ block and a 36″ quilt.
    Plain squares and half-square triangles sew together in straight rows.
    The original Tumbling Blocks quilt in Samples uses 60° diamonds and Y-seams.
    The [illustrated sewing guide](examples/QuiltPlanner-sewing-guide.pdf) covers the 36″ Cubes and mixed sampler.
- **Copy a block to another quilt**. Save the source quilt first. Select the whole linked block
  and choose *Copy to another quilt*. Open or create the destination in the **same tab**. With
  nothing selected, choose *Paste* in the Quilt panel. You can also use Ctrl+C and Ctrl+V
  (⌘ on Mac). Reloading the tab clears the copy.
  - The preview shows the new pieces in red. Choose *To the right*, *Below* or *Top left*, or
    enter distances such as `6 1/2` inches from the top left **inside the borders**. The quilt
    grows to fit, up to 400″. Check for overlap before pressing *Paste*. Undo removes the whole
    transfer, including any shapes and fabrics added with it.
  - Whole linked blocks keep their links and bring their shapes, fabrics and print images.
    Identical definitions can share edits in the destination. A partial selection or a group of
    loose patches stays loose. To link a group from a sample, select one block's pieces and use
    *Repeat as a block* first.
  - Repeat and Change blocks also warn when a layout would cover other pieces. Overlays are
    allowed. The cutting guide measures gaps between axis-aligned rectangles even when some
    overlap. It flags cases where irregular outlines make coverage uncertain.
- **Mix linked designs in one grid.** Place equal-size linked blocks edge to edge in complete
  rows. Clear the selection, unlock the layout and open **Quilt → Whole quilt**. Choose
  *Join as one block grid* to keep the blocks touching, or *Add sashing* to join and space
  them in one step. Editing a patch in one Churn Dash updates the other Churn Dash copies
  and leaves the other designs alone.
  - Joining uses all the block grids. They must form one rectangle with no gaps, overlaps,
    plain cells or existing sashing. Straight and turned layouts work. Use straight rows
    for rectangular blocks. Mixed designs cannot be set on point or alternated with plain blocks.
  - Each grid can have up to 100 blocks across and 100 down. A [mixed grid](QUILT_FORMAT.md#mixed-grids)
    counts as one of the 500 grids allowed per quilt, regardless of how many designs its cells use.
    The quilt can have up to 10,000 patches including sashing and measure up to 400″ per side.
- **Border, sashing and resize**. With nothing selected, open the Quilt panel and look under
  **Whole quilt** for these tools and the list of borders, sashing and block grids. The sizes
  you type in them are *finished* sizes, and `2.5`, `2 1/2` and `2½` all work. Each change is one
  undo step.
  - **Add a border**: four strips go round the edge of the quilt, sides first, then top and bottom,
    and the quilt grows by twice the border width each way. Cut your real border strips last, to the
    length you measure through the middle of the sewn top: the cutting guide lists the drawn length.
    For butted corners use the default settings. *Mitred corners (45°)* adds extra length at
    the ends. *Diagonal strip joins (45°)* changes how shorter lengths are pieced together.
  - **Add sashing**: on a grid of linked blocks the strips go between its blocks; otherwise say how
    many blocks the quilt has across and down, and the dialog shows the block size. Strips go between
    the blocks, inside any border and not round the outside, with squares where they cross if you
    tick *Cornerstones*. Without cornerstones, pin the positions of the upright strips on each
    long crosswise strip so adjacent rows line up. The finished width can be ½″ to 24″.
    When adding sashing to loose patches, keep each patch within one block.
  - **Resize the quilt**: type a new width. The height follows and every piece grows or shrinks to
    match, while library shapes keep their size. The dialog says when finished sizes are off the ⅛″
    ruler for rotary cuts. Resize and the cutting guide also compare adjoining seams, including
    supported angled units and pieced borders, using the cuts, seam allowances and trim targets.
    When the unfinished lengths differ, measure the sewn row before cutting sashing to length.
    For a regular grid of identical rectangles the guide can also calculate the sewn size
    from the listed cuts. It uses that measurement for assembly, backing, batting and binding.
    In a mixed layout, check the trim targets and sew one test block before cutting the rest.
    Gaps, overlaps and angled outlines can prevent a reliable prediction.
  - **Change**: select a piece of a border, the sashing or a grid of linked blocks, or use the list
    under **Whole quilt**, and choose *Change border*, *Change sashing* or *Change blocks*. The dialog
    that laid it opens filled in, to change its width, fabric, number of blocks or how they are set.
    A border and the sashing can be removed there too. *Unlink…* turns a border, with the borders
    inside it, or a grid of linked blocks, with its sashing, into plain pieces where they lie.
    Sashing laid between drawn pieces has no *Unlink…*: *Remove sashing* gives the pieces back.
  - **Laid pieces**: border and sashing strips, cornerstones, plain blocks and setting triangles stay
    where they are laid. Each can take a fabric of its own, but none can be moved, turned, mirrored,
    resized or deleted on its own, and their shapes stay out of the shape library.
- **Quilt size**: *Width* and *Height* under **Finished size** (1″ to 400″) and the size presets
  change the canvas size, borders included. Pieces stay where they are and keep their size; only
  the border strips follow the new edges, growing or shrinking to fit.
- **Lock layout**: the 🔒 button (or `L`) locks the arrangement once you are happy with it. Pieces
  can still be selected and given fabrics, but nothing can be moved, rotated, added or deleted until
  you unlock it. The quilt's size is locked too, and the tools that add a border or sashing or
  resize the quilt are hidden; *Change* still opens, for fabrics only. The lock is saved with the
  quilt.
- **Black & white view**: the ◐ button on the canvas (or `B`) draws the quilt in greys, to check
  that light and dark fabrics stand apart: if the pattern fades, the fabrics are too close in
  value. Off each time the app opens; export, print and the cutting guide keep their colours.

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
  allowance and the strips to cut, and a table shows how much of each fabric to get. Hexagons, curves and other odd shapes read *cut with a
  template*, with a picture of the outline. Backing, binding and batting are sized too. The page has
  a picture of the quilt, and **Print** puts it all on paper.
  - On phones, **Shop** jumps to the shopping list and **Cut** shows the cutting rows with your
    running count. **Assemble** opens the linked layout. The up arrow returns to **Settings** and
    checks. A loose layout with sewing instructions offers **Sew first** in place of **Assemble**.
  - **[Fabric requirements](CUTTING_METHODS.md#reading-the-fabric-requirements)** matches each swatch
    and fabric letter to its uses and total amount. Enter stock under **Have** and shop from **To buy**.
    A binding assigned to a fabric is already in its quantity. The backing line gives alternative
    fabric widths when wide backing saves yardage.
  - **Assembly plan** shows the placement and orientation of complete linked blocks in a
    rectangular centre. Match the fabric positions in each row diagram and check the unfinished
    sizes as you join rows, sashing and borders. Use the cutting labels to identify each border
    pair and measure through the sewn centre before trimming.
    For incomplete layouts, loose pieces or on-point blocks, check the layout against the quilt picture.
  - **Cuts by block and fabric** traces each cutting row to the blocks, sashing, cornerstones,
    borders and loose patches that use it. Use the combined fabric totals so a shared square or
    reused strip end is counted once.
  - **Templates**: **Print templates** prints each template piece at full size, with its solid
    cutting line, dashed sewing line, a grain arrow where possible and a 1″ square to measure before
    cutting (print with Scale and Margins at Default). A reversed piece is cut with the template
    turned over. Read the fabric counts on both faces and any continuation sheets.
    A template blank is the stock to cut from. Use the printed outline for the actual patch.
    For a piece too large to print, follow the dimensions or sewing-line coordinates in the guide.
    If the guide calls for a full-size pattern, obtain it before cutting. For a parallelogram, check
    both the strip height and the distance between slices, measured perpendicular to the angled cuts.
    Use the printed strip and slice gauges when a measurement falls between ruler marks.
    If you open an older project, recheck template rows. The saved checkmark now includes the
    required blank size so that a change in size cannot mark a new cut complete.
  - **Strips drawn and shared**: each row shows its strip drawn to scale, with its cuts, any trim
    and what is left over. Follow the multiplier beside each diagram, including a partial last strip.
    Save the dotted sections for the named rows. Those rows tell you which strip ends to use
    and how to trim and cut them.
  - **Sew first**: set *Triangles* to *Sew first* and the guide cuts squares to sew into triangle
    squares (two, four, eight or one at a time), hourglass squares, flying geese (four at a time, or stitch and
    flip) and corners, instead of cutting each triangle; a *Sew first* section says how, step by
    step, and *see Sew first* in a sewn row takes you there. *Sew first, trim to size* cuts a little
    larger and has you trim each one. When the guide calls for a base trim, do it before adding the corners. The guide says when sewing first changes an amount and which
    triangles are still cut from squares, and a piece selected on the quilt says what it is sewn
    from. The choice is saved with the quilt.
  - **[Compare cutting methods](CUTTING_METHODS.md)** shows how many starting squares or
    rectangles each fabric pair takes and how many extra units each method makes. Only the
    selected method contributes to the shopping list. Four-at-a-time triangle squares have
    bias edges that can stretch.
  - **[Cutting charts](CUTTING_METHODS.md#cutting-charts)** opens printable size tables for
    half-square triangles, flying geese, hourglass units and on-point setting triangles.
    Look up a finished size or follow the stars marking sizes found in your quilt.
    Try a different seam or method here without changing the plan or yardage.
  - **Have and buy**: type what you already have of each fabric under *Have* (`1½`, `1 1/2` or
    `0.75` yd, or a number of fat quarters or precut pieces); *Buy* says what is still to get, or
    that you have enough and how much is left over, and a *To buy* list follows the table. Yards
    are kept to the ⅛ yd below what you type. The amounts are saved with the quilt.
  - **Ticks**: tick each row as you cut it; *4 of 9 rows cut* shows how far you are. Ticks are
    saved with the quilt and printed, a row whose count has changed since you ticked it says so, and
    *Clear ticks* confirms the number of saved marks on the current rows. Other rows keep their ticks.
    *Undo clear* restores the marks until you change another tick or close the guide.
    Changing the grain relative to a template can clear its tick even when the blank stays the
    same size. Older marks on trimmed cuts may disappear because the previous guide saved less
    precise measurements. Check the actual cut and trim against the current row before marking it again.
    Laying a sample quilt clears all marks.
  - **Binding fabric**: choose one of your fabrics in the guide's settings, and the binding strips
    become a row in its section, counted in its amount (not for charm or layer cake squares, which
    are too short).
  - **Fat quarters and precuts**: edit a fabric (the pencil) and set **Bought as** to *Fat
    quarters*, *Charm pack*, *Layer cake* or *Jelly roll*. The guide and the *Fabric needed* list
    then count it in fat quarters, 5″ charm squares, 10″ layer cake squares or 2½″ jelly roll strips
    instead of yards. A fabric with a piece too big for its fat quarter or precut is counted by the
    yard, and the guide says so.
  - **Fat-quarter counts** plan on 17½″ × 20″ of usable fabric (they are sold as 18″ × 21″ or 22″)
    and include your extra for waste: measure yours before you cut.
  - **Precut counts** use the whole square or strip, with no trimming room and nothing extra for
    waste. A jelly roll strip counts as long as your fabric width setting, 42″ at most.
  - **When cutting shared precuts**, follow the listed order, widest strips first. Keep the
    fat quarters, squares or jelly roll strips in the order you opened them. Take each
    strip from the first piece with enough room. For example, cut a 12″ strip from each of two
    fat quarters before cutting a 3½″ strip from each remainder.
  - **Packs**: the guide adds up each kind, at 42 squares to a charm pack or layer cake and 40 strips
    to a jelly roll. Packs differ by maker, so count yours. One fabric can stand for a whole assorted
    pack. If you buy a pack of each colour, mark each colour's fabric: the guide then gives both
    figures, mixed and separate, when they differ.
  - **How much to get**: each top fabric bought by the yard adds your extra for waste, or 2″ when that is more,
    and rounds up to the next ⅛ yd. Separate binding adds 2″ for squaring and rounds up in ⅛ yd steps.
    Backing includes the extra on each side and rounds up in ¼ yd steps.
    The backing line offers one length fewer when that still leaves
    3″ of extra on the two sides it shortens. The batting line names a packaged size that covers
    the quilt; sizes differ by maker, so check yours.
  - **Triangles to trim**: a triangle whose finished size is off the ⅛″ (the setting triangles of
    an on-point quilt) is cut from a square a little larger than the exact one, on the next ¼″
    with at least 1⁄16″ to spare, and the guide says to trim it after sewing.
  - **Settings**, saved with the quilt: seam allowance (⅛, ¼, ⅜ or ½″), fabric width, extra for
    waste, backing extra, binding strip (2¼ or 2½″), and *Make N copies* for a design that is one
    block.
  - **Check before you cut** lists pieces with no fabric, stacked or overlapping pieces and pieces
    outside the quilt; **Show** selects them.
  - **Inspector**: a selected piece shows its cut and what it finishes once the seams are sewn, and the quilt's *Fabric needed* list shows how
    much of each fabric to get.
  - Amounts are estimates that round up: check them before you cut.

### Everywhere

- **Phones & tablets**: on small screens the panels become slide-up sheets opened from a bottom
  tab bar. Drag pieces with a finger, drag empty space to pan, pinch to zoom, and use the toolbar
  under a selected piece to rotate, mirror, duplicate or delete it (☑ selects several). Drawing a
  shape: touch, slide to aim and lift to place each corner.
- **Offline**: from the hosted site the app can be added to your home screen and works offline
  once it has been opened.
- **Handbook**: step-by-step help on the [project wiki](https://github.com/ddeback/QuiltPlanner/wiki),
  linked from Tips.
- **Tips & shortcuts**. Choose **?** on the toolbar or **More → Tips** on a phone. Open any
  of the four printable cutting charts directly, or follow *Use a block in another quilt* to
  copy a linked block or make one from a built-in sample. Both features work offline.
- **Quilting words**: Tips explains 36 words the app and the cutting guide use (finished size,
  seam allowance, fat quarter, joined, odd size, what is left of a strip, value, …); the guide's *What the words mean* opens
  them. They work offline.

All measurements are in inches. Shape sizes are *finished* sizes (no seam allowance); the cutting
guide adds the seam allowance to its cut sizes.

## Keyboard shortcuts

The in-app **Tips & shortcuts** dialog (the `?` button) lists the same keys and links to the handbook. Tab to the quilt canvas to use single-letter shortcuts.

| Keys | Action |
|---|---|
| Click a shape in the library | Add it next to the selected piece |
| `Shift` + click | Select several pieces |
| Drag on empty space | Box-select pieces |
| `Enter` on the canvas | Choose patches or blocks. Browse with arrows, check with `Space`, apply with `Enter` or cancel with `Esc`. |
| `R` / `Shift` + `R` | Rotate 90° clockwise / anticlockwise |
| `H` / `V` | Mirror horizontally / vertically |
| `Ctrl` + `D` | Duplicate the selection alongside |
| `Ctrl` + `C` / `V` | Copy / paste |
| `Delete` | Remove the selected pieces |
| `L` | Lock / unlock the layout (fabrics can still be changed) |
| `B` | Black & white view on / off |
| Arrow keys | Nudge (hold `Shift` for 1″) |
| `Ctrl` + `A` | Select all |
| `Ctrl` + `Z` / `Ctrl` + `Shift` + `Z` | Undo / redo |
| Mouse wheel, `+` / `-` / `0` | Zoom in / zoom out / fit the quilt |
| Hold `Space` and drag, or right-drag | Pan around |
| Hold `Alt` while dragging | Move without snapping |

## Saving your work

- **Autosave** saves your work in this browser. The Quilt panel shows how much is stored and
  whether the browser has promised to keep it. Press **Enter** or leave the name field to save
  a rename immediately. If you reload before a save finishes, the app tries to recover the quilt
  and its name together in the same tab. If the browser asks whether to leave, stay and use
  **Save** to download a copy. This is especially important after adding a photo.
- **Working in two tabs** — If another tab saves first, autosave pauses in this tab to protect
  the newer quilt and its fabrics. Use *Save* to download your local changes before reloading.
  After the 0.8.0 storage upgrade, older versions cannot autosave. Download unsaved work
  from those tabs before closing them. If the upgrade was blocked, reload the new tab to retry.
- **Save to a file** — *Save* downloads a `.quilt` file. Version 0.8.0 accepts
  **Format 3 only**, including My blocks and browser saves. It does not convert earlier files.
  Keep backups of any earlier work. If a browser record cannot be read, autosave stays
  paused until you explicitly replace it. See the [project format](QUILT_FORMAT.md) and
  [JSON Schema](quilt.v3.schema.json).
- **Opening a file**. If you edit the quilt while a file opens or have a block draft open, the app asks before replacing your work. Cancel to keep editing the current quilt.
- **If the app cannot start**, use **Retry** after checking your connection. During a partial update the last fully installed version remains available offline.
- **When saving fails** (storage full, private browsing) a banner says so and offers to save a file
  instead.
- **If autosave is paused on startup**, the saved quilt stays in your browser. If the banner says
  the format is unsupported, reloading won't help. To resume saving, choose **New quilt** or
  **Open file** and confirm replacement. **Cancel** keeps the browser save untouched.
  **Save quilt file** downloads only the quilt on screen. It cannot recover a quilt that didn't open.
- **Keeping the data**: the first time you add a photo fabric, the app asks the browser not to
  clear its data.
- **Undo**: adding, editing, reordering or deleting a fabric can be undone like any other change,
  and a deleted photo comes back.

## Development

The app itself needs nothing but a browser. The [architecture and design guide](ARCHITECTURE.md)
explains how the editor turns linked blocks into a cutting list, assembly plan and fabric purchases.
See [the design system](DESIGN.md) for UI conventions.

See [Running the checks](tests/README.md) for the geometry, design, cutting, editor and
storage suites. Run `node tests/sample-production.test.mjs` to check sample quilts across
sizes, seam allowances and cutting methods.

### Keeping it browser-only

GitHub Pages serves the static files directly. The service worker caches the same scripts
for offline use. Local testing over HTTP exercises the same browser behavior.

- Keep fonts, scripts and styles in the repository. Use relative ES module imports. Node and
  the browser use the same production calculations.
- Add each new module to [the module manifest](scripts/module-manifest.mjs) by responsibility.
  Run `node scripts/sync-modules.mjs` to refresh the import map, offline inventory and test exports.
  Run `node scripts/check-module-dag.mjs` to verify imports and check for dependency cycles.
- Use `npm ci` to install the locked TypeScript and Playwright test dependencies. The app runs directly from the published files.
- Run `bash tests/check.sh static production modules` before editing a release. The
  [review](REVIEW.md#context7-review-follow-up) lists the sample quilts and edge cases these checks cover.

<details>
<summary><strong>Project layout</strong></summary>

See the [system map](ARCHITECTURE.md#system-map) for dependencies and the [module directory](ARCHITECTURE.md#modules-by-domain-aspect) for source files grouped by quilting task.

```
index.html                App shell and dialogs
manifest.webmanifest      Web-app manifest (add to home screen)
sw.js                     Service worker: offline cache of the app's own files
css/styles.css            All styling
icons/                    App icons
samples/                  The sample quilts as .quilt files, and index.json: their order and card lines
examples/                 Four library projects with cutting lists, layouts and sewing instructions
js/                       Application modules grouped by quilting task in the architecture guide
scripts/module-manifest.mjs   Module groups for tests and architecture checks
scripts/stamp-release.mjs     Stamp the staged site and record script and stylesheet integrity
scripts/sync-modules.mjs      Generate the release import map, test exports and offline file list
scripts/sync-samples.mjs      Validate sample projects and generate the offline picker data
scripts/check-module-dag.mjs  Link native modules and check for cycles and forbidden dependencies
```

The picker uses `js/sample-quilt-files.js` so the built-in quilts are available offline.
After editing `samples/index.json` or a sample quilt, run `node scripts/sync-samples.mjs`
and commit the generated file with the sources. The Pages workflow runs the same command
with `--check` before collecting the application.

</details>

## Hosting

Serve `index.html`, `manifest.webmanifest`, `sw.js`, `css/`, `js/` and `icons/` over HTTPS.
The host must serve `.js` files with a JavaScript MIME type. The Pages workflow gives all
imports from one deployment the same commit stamp. The offline installer verifies each script
and stylesheet against the build before switching releases. When Chrome reports an update, allow
pending saves to finish and reload the app while online.

The Quilt panel ends with a version line. On the GitHub Pages site it gives the version number and
the date, such as *Version 0.1.0 · 7 Dec 2026*, and [CHANGELOG.md](CHANGELOG.md) says what each
version changed; anywhere else it says *Version dev*.

## Credits

Quilt Designer is a fork of [IllusiveBagel/QuiltPlanner](https://github.com/IllusiveBagel/QuiltPlanner),
with thanks to its author for the project it grew from.

## License

Copyright © 2026 ddeback.

Additions and modifications in this fork (from commit `8efaf5a` onward) are licensed under the
[GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). Anyone may use, host, modify, and
redistribute the software under the terms of AGPL-3.0, including the requirement to make complete
source code available under AGPL-3.0 for any modified or hosted derivative.

Original upstream commits (`aba2855` through `565883e`) are copyright IllusiveBagel and remain
subject to their original author's copyright and license terms.
