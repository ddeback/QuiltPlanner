# The `.quilt` File Format (v2)

A `.quilt` file is the project file saved and opened by Quilt Designer. This page describes format version 2, the one Quilt Designer writes now. [Opening version 1 files](#opening-version-1-files) explains how version 1 files are handled and converted offline.

## At a glance

- **Plain text JSON:** Every `.quilt` file is UTF-8 JSON (`application/json`, formatted with 1-space indentation). You can inspect or edit one in any text editor.
- **A quilt is stored as a tree:** the blocks drawn once, the **layout** (a centre wrapped in borders, the centre holding loose pieces and grids of blocks), and the drawing order. What a flat list of pieces would hold, and the quilt's width and height, are **worked out** from the tree and are **not stored**.
- **Self-contained:** The shape library, fabric library (including embedded fabric photos), blocks, layout, drawing order, layout lock and cutting-guide settings are all stored in a single file. Sharing or backing up the `.quilt` file keeps everything together with no separate image folder.
- **File size:** Quilts using only solid colours are a few kilobytes. A grid of linked blocks stores one `id` for each piece it lays, not the piece itself. Adding photo fabrics embeds each photo inline as a base64 JPEG (resized to at most 1600 px on its longest side), which makes the file larger.
- **Finished sizes in inches:** All measurements in the file are *finished* sizes in inches (no seam allowance). The cutting guide adds your seam allowance when working out cut sizes.
- **Compatibility.** Older Format 2 readers can draw [mixed grids](#mixed-grids) as separate grids. A Format 1 reader requires a top-level `pieces` list and refuses Format 2 files. Convert Format 1 files with the standalone helper `node scripts/upgrade-v1-quilt.mjs`.
- **Machine-readable schema:** [quilt.v2.schema.json](quilt.v2.schema.json) is a Draft 2020-12 JSON Schema for editor autocomplete and automated validation.

## Contents

- [Top-level structure](#top-level-structure)
- [What is stored and what is worked out](#what-is-stored-and-what-is-worked-out)
- [Coordinates, units and transforms](#coordinates-units-and-transforms)
- [Identifiers and references](#identifiers-and-references)
- [Quilt settings (`quilt`)](#quilt-settings-quilt)
- [Shapes (`shapes`)](#shapes-shapes)
- [Fabrics (`fabrics`)](#fabrics-fabrics)
- [Pieces and print placement (`fill`)](#pieces-and-print-placement-fill)
- [Block definitions (`blocks`)](#block-definitions-blocks)
- [The layout (`layout`)](#the-layout-layout)
- [Drawing order (`order`)](#drawing-order-order)
- [Limits](#limits)
- [Validation, repair and compatibility](#validation-repair-and-compatibility)
- [Opening version 1 files](#opening-version-1-files)
- [Examples](#examples)
- [Validating files with `quilt.v2.schema.json`](#validating-files-with-quiltv2schemajson)

---

## Top-level structure

| Field | Type | Required | Default | Purpose |
|---|---|---|---|---|
| `app` | `string` | Yes | — | Must be `"quilt-designer"`. Files without this are refused. |
| `version` | `integer` | Yes | — | File format version. Always `2`. It is read as a number, so `"2"` opens as `2`. A version above `2` (`3`, `"3"` or `2.5`) is refused as saved by a newer version. A file whose `version` is missing, reads as a number below `2` (`null` reads as `0`) or does not read as a number is refused on open: if it has a `pieces` array it is refused as a format 1 file (convert it offline with `node scripts/upgrade-v1-quilt.mjs`; see [Opening version 1 files](#opening-version-1-files)), otherwise as not a Quilt Designer project. |
| `name` | `string` | Yes | `"Untitled quilt"` | Quilt name shown in the top bar, download filename, and PDF/print captions. A name that is not text, or holds nothing but spaces or other blank characters (those JavaScript's `trim()` removes), opens as `"Untitled quilt"`, silently; a name that is text is kept as written, spaces and all. |
| `quilt` | `object` | Yes | Default settings | Grid/snapping, seam display and cutting-guide settings. It holds **no** `width`, `height` or `blocks`: the size follows from `layout`, and the blocks are the top-level `blocks`. The schema refuses any of those three here, and the app ignores them when it opens the file. A field this version does not know is kept as written. |
| `locked` | `boolean` | No | `false` | Layout lock state. When `true`, layout edits are blocked while fabric and print-placement changes still work. Another value opens as JavaScript reads it, `true` for `"yes"` and `false` for `null`. |
| `shapes` | `array` | Yes | `[]` | Shape library entries, in display order. |
| `fabrics` | `array` | Yes | `[]` | Fabric library entries, in display and cutting-guide order (A, B, C…). |
| `blocks` | `array` | Yes | `[]` | Block definitions: each linked block drawn once. Written as `[]` when the quilt has none. |
| `layout` | `object` | Yes | An empty `36 × 36` centre, no borders | The quilt's structure: `{ "centre": { … }, "borders": [ … ] }`. |
| `order` | `string[]` | Yes | Every piece, in tree order | The `id` of every piece the layout holds or lays, back to front. |
| `$schema` | `string` | No | — | Optional JSON Schema path for editors (e.g. `"./quilt.v2.schema.json"`). Ignored on open and omitted when re-saved. |

There is no top-level `pieces`. A file that has `blocks`, `layout` or `order` missing still opens (as no blocks, an empty `36 × 36` centre, and every piece in tree order), but write all three.

The browser's own saved copy of the open quilt is a separate record, not a `.quilt` file, and is not described here.

---

## What is stored and what is worked out

**Stored:**

- the shape and fabric libraries, and the quilt's settings;
- each block definition, with its parts, their fabrics and print placement;
- the layout: the centre's size, its loose pieces, its grids (their place, counts, cells, sashing and setting triangles) and its borders, each with its sizes and fabrics;
- the `id` of every piece the layout lays, and any fabric or print placement a quilter chose for that one piece;
- the drawing order.

**Worked out, never stored** (a tool that draws or counts the quilt does the same sums):

- the flat list of pieces, each with its `x`, `y`, `rotation`, flips and `scale` on the quilt;
- the quilt's width and height, calculated by adding twice each border's side width to the centre width and twice its end width to the centre height, rounding to `0.0001″` after each plain layer on plain-only quilts or at the outside edge on quilts with pieced borders.
- the place of every cell, copy, plain block, sashing strip, cornerstone, setting triangle and border strip, from the counts, sizes, and the grid's Setting and Layout;
- the **layout shapes** those strips, plain blocks and triangles are cut from (see [Laid pieces and layout shapes](#laid-pieces-and-layout-shapes)). They are never in `shapes`.

---

## Coordinates, units and transforms

- **Units:** Inches throughout. Quilt Designer rounds coordinates and generated shape vertices to 4 decimal places (`0.0001″`).
- **A length that can be cut:** a block's side, a pieced grid's cell side, a sashing's or border's width and the centre's width and height must be at least `0.00005″`, the shortest length that rounds to above `0` at `0.0001″`. A shorter one would cut a piece of no size, and the open repairs it (see [Validation, repair and compatibility](#validation-repair-and-compatibility)).
- **Frames.** Each part of the tree has its own origin `(0, 0)` at a **top-left corner**, with `+x` to the right and `+y` down:
  - **The quilt** starts at the top-left corner of the outermost border, or the centre when there are no borders. Let `s` be the sum of the border side widths and `e` the sum of their end widths. The quilt measures `(centre.width + 2s) × (centre.height + 2e)`.
  - **The centre** starts at `(s, e)` in quilt coordinates. Measure its loose pieces and the `left` and `top` of its grids from this corner.
  - **A cell of a grid:** the top-left corner of the cell's block box (unturned). A cell's loose pieces are in this frame.
  - **A block definition:** the block's top-left corner. A part's `x` and `y` are in this frame.
  - **A border** starts at its own outer top-left corner (see [Borders](#borders)). Its quilt coordinates are the sums of the side and end widths of the borders outside it.
- **Outside the centre:** Pieces may sit outside `[0, width] × [0, height]` of the quilt (the cutting guide warns about them and grows the quilt box to include them for backing, binding, and batting).
- **Shape axes:** Each shape's `points` live in shape-local inches, normalised so its bounding box starts at `(0, 0)` (`minX = 0`, `minY = 0`).
- **Angles:** Degrees **clockwise**. Quilt Designer normalises edited piece angles to `[0, 360)` rounded to 3 decimal places, though any finite angle (such as `-90`) is accepted on open. A shape's `angle` size is a corner of the shape, not a turn.

### Placing a piece

A piece's `(x, y)` is the position of its shape's **bounding-box centre** (not the top-left corner), in the frame of the node that holds it. For a shape with local bounding box width `w` and height `h`, each local vertex `(u, v)` maps to the node's coordinates in this order:

1. Centre the shape at the origin: `(u - w / 2, v - h / 2)`
2. Mirror and scale: `((u - w / 2) * flipX * scale, (v - h / 2) * flipY * scale)`
3. Rotate clockwise by `rotation` degrees around `(0, 0)`
4. Translate to `(x, y)`

A tool that flattens a quilt adds the frame's offset to reach quilt coordinates (a loose piece of the centre: `(x + b, y + b)`).

### Placing a print inside a piece

For `kind: "image"` fabrics, the print repeats seamlessly across the piece. The tile size in inches is:

- `tileWidth = (fabric.widthIn || 6) * (fill.zoom || 1)`
- `tileHeight = tileWidth * (fabric.imgH / fabric.imgW)`

The print follows the piece's rotation (like real cut fabric) without being mirrored or resized when the piece itself is flipped or scaled: in piece-local space, the pattern origin sits at `(w / 2, h / 2)`, undoes the piece's flip and scale (`flipX / scale`, `flipY / scale`), then applies `fill.rotation` and `(fill.offsetX, fill.offsetY)`. A piece laid by a copy of a block keeps its part's `fill` this way.

---

## Identifiers and references

- **Allowed format:** Every `id` (and every non-null `shapeId` / `fabricId`, `fabric`, `plainFabric`, `cornerFabric`, `block`) must be 1–64 ASCII characters matching `^[A-Za-z0-9_-]{1,64}$`. A loose piece, shape or fabric whose `id`, `shapeId` or `fabricId` is outside this set refuses the whole file, except a shape whose `id` starts `lay:`, which is removed (see Reserved prefix below). Elsewhere an unusable `id` is repaired (see [Validation, repair and compatibility](#validation-repair-and-compatibility)).
- **Generated IDs:** Quilt Designer prefixes generated IDs with `shp_` (shapes), `fab_` (fabrics), `pc_` (pieces), `blk_` (block definitions) and `grd_` (grids). A part's `id` is `p1`, `p2` and so on. Any string matching the pattern works.
- **Piece IDs are unique across the whole quilt.** Every piece has one `id` that no other piece holds, wherever it lives: a loose piece of the centre, a loose piece in a cell, a copy's `ids`, a plain block's `id`, and the `id` of each slot of a border, the sashing or the setting triangles. The schema cannot check this. A file that repeats one still opens: the later holder gets a new `pc_` ID, silently.
- **Other lists:** IDs are unique within `shapes`, within `fabrics`, within `blocks` and within the grids of the centre, and a part's `id` is unique within its definition. A shape, a fabric, a definition and a grid may share an ID, as each is looked up in its own list. Of the shapes, fabrics or definitions that share an ID, the first usable one is kept and the others are removed: the first shape that survives step 1 of the repairs (a shape removed there does not keep its ID from a later one), the first fabric (a fabric is never removed by its repair, so the first is always kept), and the first definition that passes its checks (step 4 of the repairs). A grid whose ID is missing, repeats an earlier grid's, is `"centre"` or is `__proto__`, `constructor` or `prototype` gets a new `grd_` ID, silently.
- **Reserved prefix:** a library shape may not have an `id` starting `lay:`. That prefix belongs to the layout shapes. Such a shape is removed on open, counted as a shape removed.
- **Missing references:**
  - A loose piece's `shapeId` may be `null` (or reference an ID absent from `shapes`). The piece is not drawn or counted in the cutting guide, and *Check before you cut* flags it.
  - A fabric field (`fabricId`, or a node's `fabric`, `plainFabric`, `cornerFabric`) may be `null` (or reference an ID absent from `fabrics`). The piece is drawn in a neutral placeholder colour (`#e4ded3`) and listed under *No fabric yet*.
  - A part's `shapeId` must name a shape in `shapes`, or the part is removed on open.
  - A grid's `block` must name a definition in `blocks`, or the grid is removed on open.

---

## Quilt settings (`quilt`)

The `quilt` object holds the settings of the quilt, not its size. Its fields are v1's, less `width`, `height` and `blocks`.

### Appearance and snapping

| Field | Type | Default | Notes |
|---|---|---|---|
| `background` | Hex colour | `"#fbfaf7"` | Canvas background (`#RGB` or `#RRGGBB`, case-insensitive). A `#RGB` colour opens as `#RRGGBB`, silently. |
| `gridSize` | `number` (`>= 0.015625`) | `1` | Grid line spacing in inches (UI minimum `0.25`; every 4th line is a major line). A value under `1/64″` in a file opens as the default, silently. |
| `snapStep` | `number` (`>= 0.015625`) | `0.5` | Snap and arrow-key nudge increment in inches (UI choices: `1`, `0.5`, `0.25`, `0.125`). A value under `1/64″` in a file opens as the default, silently. |
| `showGrid` | `boolean` | `true` | Show the grid overlay on the canvas. |
| `snapGrid` | `boolean` | `true` | Snap dragged pieces to `snapStep`. |
| `snapPieces` | `boolean` | `true` | Snap corners of dragged pieces to other pieces and the canvas corners. |
| `seams` | `boolean` | `true` | Draw seam lines around pieces on screen and in prints. |
| `seamColor` | Hex colour | `"#2b2b2b"` | Colour of the drawn seam lines (`#RGB` or `#RRGGBB`). A `#RGB` colour opens as `#RRGGBB`, silently. |

### Cutting guide settings

Stored on the same `quilt` object (kept outside undo history, like `locked`).

| Field | Type | Default | Valid values / range | Purpose |
|---|---|---|---|---|
| `seamAllowance` | `number` | `0.25` | `0.125`, `0.25`, `0.375`, `0.5` | Seam allowance per cut edge, in inches (⅛″, ¼″, ⅜″, or ½″). |
| `fabricWidth` | `number` | `40` | `20`–`120` | Usable width of fabric in inches, selvedges excluded. |
| `wastePercent` | `number` | `10` | `0`–`50` | Extra percentage added to yardage and fat-quarter counts for waste (yardage uses at least `2″` for squaring). |
| `backingOverage` | `number` | `4` | `0`–`12` | Extra backing and batting margin added on each side of the quilt box, in inches. |
| `bindingStripWidth` | `number` | `2.5` | `2.25`, `2.5` | Cut width of binding strips, in inches. |
| `copies` | `integer` | `1` | `1`–`200` | Multiplies all piece counts (for single-block designs). Finishing is omitted when `copies > 1`. |

The guide also keeps what the quilter chooses in it, on the same `quilt` object and outside undo history. Each of these fields is optional, and is written only while it holds something: a quilt with nothing chosen has none of them, as files from Quilt Designer 0.4.2 and earlier have none. New quilt removes all four. Laying a sample quilt removes the ticks (`cutDone`) and the binding choice (`bindingFabricId`), and keeps what is on hand (`onHand`) and the sewing choice (`sewing`). Clear ticks removes only keys that match rows in the current guide, including changed counts. Methods that share the same cut key share one mark. Undo clear keeps the previous marks in memory until the next tick edit or the guide closes.

| Field | Type | Purpose |
|---|---|---|
| `bindingGrain` | `"straight" \| "bias"` (optional) | How binding is cut: straight grain strips across usable width of fabric (default, omitted), or continuous 45° bias-tube square(s) (`"bias"`). Any value other than `"bias"` is removed silently on open. |
| `bindingFabricId` | ID string (`^[A-Za-z0-9_-]{1,64}$`) | The fabric the binding is counted in. Its strips become that fabric's last row in the guide and are added to its amount, the waste counted once on the sum, and the supplies table's Binding line says where it is counted. A fabric used for nothing else is listed after the quilt's own fabrics, so no other letter changes. The Binding line keeps its own amount instead when that fabric is counted in charm or layer cake squares, when `copies` is over `1`, or when the ID names no fabric in `fabrics`. Such an ID is kept as written, so the choice comes back with the fabric (an undo). |
| `onHand` | object, at most 500 entries: fabric ID → `{ "amount": number, "unit": string }` | What the quilter has of each fabric, typed under HAVE in the cutting guide; BUY and the guide's To buy section count from it. `unit` names the unit as a fabric's `boughtAs` does (`yard`, `fatQuarter`, `charm`, `layerCake`, `jellyRoll`), so the file has one name per unit: `yard`, never `yd`. `amount` is `0`–`1000`; in any unit but `yard` it is a whole number. A yard amount is counted to the ⅛ yd below it. An amount counts only while its unit is the one the guide counts that fabric in now; in another unit it is kept but not used, and typing an amount replaces it. An entry whose ID names no fabric in `fabrics` is kept, so it comes back with the fabric (an undo). |
| `cutDone` | object, at most 2,000 entries: row key → whole number | The rows of the cutting guide ticked as cut, each with the count the row had when it was ticked: its pieces, or the binding's strips. A row shows ticked only when its key and count both match. Straight binding needs the same strip width and usable length. A rectangle that needs trimming also records its trim target in the key. Changing between trimmed and as-cut sizes retires the previous checkmark. Older marks without the required length or trim target remain stored and do not match. When only the count changes, the app shows the previous count beside the unticked row. The keys are opaque text of at most 200 characters, each holding a `\|`: Quilt Designer makes them from the row's fabric, cut, hand and the seam allowance, and a reader must not parse them. Template keys include the stock dimensions even if the quilt uses only one template. A directional print fixes both axes. Free templates can share a drawing when it fits by turning or flipping the same outline. Older template marks without a stock size stay in the file and need rechecking. The guide rejects counts above 1,000,000 before saving. A key no row has is kept and ignored, so a setting put back or an undo finds its ticks again. Each count is `1`–`1000000`. |
| `sewing` | object of up to three choices: `triangles` (`cut`, `sew`, `sewAndTrim`), `triangleSquares` (`twoAtATime`, `fourAtATime`, `eightAtATime`, `oneAtATime`), `flyingGeese` (`fourAtATime`, `stitchAndFlip`) | How the cutting guide makes triangles: cut from squares, or sewn first (two at a time, eight at a time, one at a time, four at a time, stitch and flip), with squares cut exact or to trim to size. Quilt Designer writes only choices that are not the default (the first of each list), and omits the object when it is empty. A kind's choice is kept while `triangles` is `cut`, so choosing sew first again brings back the way chosen for triangle squares and flying geese. |

---

## Shapes (`shapes`)

Each entry in `shapes` is an outline kept in the shape library. **A built-in shape stores its type and sizes; only a drawn shape stores its points.**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | Identifier | Yes | Unique shape ID. May not start `lay:`. |
| `name` | `string` | Yes | Name shown in the shape library and cutting guide. A name that is missing or not text opens as `"Shape"`, silently. |
| `type` | `string` | Yes | One of the 22 built-in types below, or `"custom"` (a drawn shape). A `type` that is not text opens as `"custom"`. |
| `params` | `object \| null` | Yes (built-in) | Sizes for the built-in `type`. A `"custom"` shape has `null` here (Quilt Designer writes `null`) or no `params`; any other value opens as `null`. |
| `points` | `[number, number][]` | Yes (`"custom"` only) | 3 to 1,000 `[x, y]` vertices in shape-local inches, each coordinate within ±100,000″, normalised so `minX = 0` and `minY = 0`, with area `>= 1e-6` sq in. The polygon closes automatically from the last point back to the first. For a built-in `type`, a stored `points` is ignored and not written. |

### How `type`, `params` and `points` work together

- **A built-in shape's outline is built from `type` and `params`** (the table below says what each type is), each vertex rounded to 4 decimal places and normalised to `minX = 0, minY = 0`. The vertex order and starting corner are those of `buildShape` in `js/geometry.js`; this page does not repeat them. Quilt Designer builds the outline once on opening and each time the shape is edited, and every reader uses that outline. A tool that needs an outline of its own should write the shape as `"custom"` with its `points`.
- **A `"custom"` shape's outline is its `points`**, as stored.
- **Editing a shape** opens the *Basic shape* tab for a built-in `type` (pre-filled with its sizes), or the *Draw point to point* tab for a `"custom"` one; saving from the point-to-point tab stores the shape as `"custom"`.
- **Cutting guide recipes** use the built-in ruler cutting recipe for the built-in types that have one (see the table). For any other shape, and where the built-in recipe gives no cut, the guide checks whether the outline is a 4-corner right-angled rectangle (within `0.5°` and `0.002″` opposite sides), a half diamond or a half hexagon (recognised by outline, like a rectangle, within `0.5°` and `0.002″` on the sides that must be equal; a half hexagon's long side is twice its short side within `0.004″`) and otherwise lists it as a template piece.
- **A type or size this version does not know is not repaired.** A shape is read as saved by a newer version, and the **whole file is refused** ("This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version"), when:
  - its `type` is text that is neither `"custom"` nor one of the 22 types in the table; or
  - its `params` is an object holding a listed size this version cannot draw: an `angle` that is a number, or text that reads as one, other than `30`, `45` or `60` (`75`, `"75"` and `45.5` all refuse); or a `sides` or `points` that reads as a number above `0` and rounds to more than `100` (`100.6` and `"200"` refuse; `100.4` is kept as `100`).

  Anything else is not newer. A size that is missing, or does not read as a number, takes the type's default instead, and so does a `sides` or `points` of `0` or less (see Validation). A `type` that is not text never refuses the file: the shape opens as a drawn shape (step 1 of the repairs).

### Built-in shape types

All lengths are positive numbers in inches (`min 0.125` in the UI); `angle` is a number of degrees, not a length; `sides` and `points` are integers from `3` to `100`. Whenever Quilt Designer builds an outline from `params` it rounds these two to a whole number and keeps them within `3`–`100`; an `angle` is one of `30`, `45` or `60` (a quoted `"45"` is read as `45`).

Each length is at most the largest number that can build a usable outline (every point within ±100,000″ once rounded to `0.0001″`) with some choice of the shape's other sizes; the next number up builds none, whatever they are. The schema holds each limit exactly; rounded, they are:

| Lengths | At most, about |
|---|---|
| `angleDiamond` and `halfDiamond` `side`, `star` `outer` | `57735.02695` |
| `quarterDiamond` `side` | `115470.05390` |
| `hexagon` and `halfHexagon` `side` | `50000.000025` |
| `octagon` `side` | `41421.35626` |
| `star` `inner` | `70710.67815` |
| `drunkardsPath` `r` | no limit (the curve is `min(r, size)`) |
| every other length | just under `100000.00005` |

Some sizes reach past ±100,000″ together, each under its limit: an `angleDiamond` of side `57735` builds a usable outline only at `60°`, and a `star` whose `inner` is `70710` only with `4` points. The open removes such a shape (step 1 of the repairs).

| `type` | `params` (with defaults) | Outline & cutting-guide recipe |
|---|---|---|
| `square` | `{ "size": 3 }` | 4 vertices; rectangle/square cut |
| `rectangle` | `{ "w": 6, "h": 3 }` | 4 vertices; rectangle cut |
| `hst` | `{ "size": 3 }` | 3 vertices (half-square triangle); square cut once on diagonal (2 per cut) |
| `qst` | `{ "size": 6 }` | 3 vertices (quarter-square triangle, `size` is the square); square cut twice on diagonals (4 per cut) |
| `rightTriangle` | `{ "w": 4, "h": 3 }` | 3 vertices (base `w`, height `h`); HST cut when `w ≈ h`, else template |
| `isoTriangle` | `{ "w": 6, "h": 3 }` | 3 vertices (flying geese, base `w`, height `h`); QST cut when `w ≈ 2h`, 30° strip cut when the outline is a half diamond, else template |
| `equilateral` | `{ "size": 4 }` | 3 vertices (side `size`); 60° angled strip cut |
| `diamond` | `{ "w": 3, "h": 5 }` | 4 vertices (diagonals `w` and `h`); square cut when `w ≈ h`, 30°/45°/60° strip cut when acute angle matches a ruler angle, else template |
| `angleDiamond` | `{ "side": 2, "angle": 60 }` | 4 vertices (sides `side`, acute corner `angle`); 30°/45°/60° angled strip cut |
| `halfDiamond` | `{ "side": 2 }` | 3 vertices (half of a 60° diamond with sides `side`, cut along its long diagonal, so the base is that diagonal, `side × √3`); 30° strip cut |
| `quarterDiamond` | `{ "side": 2 }` | 3 vertices (half of a half diamond: a quarter of a 60° diamond with sides `side`); template |
| `parallelogram` | `{ "w": 4, "h": 2, "slant": 2 }` | 4 vertices; 30°/45°/60° angled strip cut when `atan2(h, slant)` matches a ruler angle (tracks left/right hand unless a rhombus), else template |
| `trapezoid` | `{ "top": 3, "bottom": 6, "h": 1.5 }` | 4 vertices (symmetric isosceles trapezoid); 60° strip cut when the outline is a half hexagon, else template |
| `hexagon` | `{ "side": 2 }` | 6 vertices; template |
| `halfHexagon` | `{ "side": 2 }` | 4 vertices (short side `side`, long side twice that); 60° strip cut |
| `octagon` | `{ "side": 2 }` | 8 vertices; template |
| `polygon` | `{ "sides": 5, "side": 2 }` | Regular `sides`-gon; template |
| `kite` | `{ "w": 3, "h": 5, "cross": 1.5 }` | 4 vertices (`cross` measured from top); template |
| `star` | `{ "points": 5, "outer": 3, "inner": 1.3 }` | `2 × points` alternating vertices; template |
| `circle` | `{ "d": 4 }` | 72-vertex polygon approximation; template |
| `quarterCircle` | `{ "r": 4 }` | 26 vertices (origin + 24-step quarter arc); template |
| `drunkardsPath` | `{ "size": 4, "r": 2.5 }` | 28 vertices (`26` when `r` reaches or rounds to `size`; `size × size` square with `min(r, size)` curved cutout); template |
| `custom` | none (`points` instead) | User-drawn polygon; rectangle cut if 4 right corners, 30° strip cut if the outline is a half diamond, 60° strip cut if it is a half hexagon, else template |

---

## Fabrics (`fabrics`)

Each entry in `fabrics` is either a **solid colour** (`kind: "color"`) or a **print photo** (`kind: "image"`). Fabrics are as in version 1.

### Common fields

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | Identifier | Yes | Unique fabric ID. |
| `name` | `string` | Yes | Name shown in the fabric library, inspector, and cutting guide. A name that is missing or not text opens as `"Fabric"`, silently. |
| `kind` | `"color" \| "image"` | Yes | Selects solid colour vs. embedded image. |
| `boughtAs` | `string` | No | How the fabric is counted in the cutting guide: `"yard"`, `"fatQuarter"`, `"charm"`, `"layerCake"`, or `"jellyRoll"`. Omit for by-the-yard (default). Other text is kept as written and counted by the yard; a value that is not text is removed on open, silently. |
| `directional` | `boolean` | No | When `true`, the fabric print has a direction: the cutting guide keeps cuts upright on the print and never rotates them 90°. Omit when `false` (default); any value other than `true` is removed on open, silently. |

Precut planning sizes when `boughtAs` is set:
- `fatQuarter`: `17½″ × 20″` usable (sold as `18″ × 21″` or `22″`; joins and waste apply)
- `charm`: `5″ × 5″` square (42 per pack; no waste, no joins)
- `layerCake`: `10″ × 10″` square (42 per pack; no waste, no joins)
- `jellyRoll`: `2½″ × min(42″, fabricWidth)` strip (40 per pack; joins allowed, no waste)

### Solid colour (`kind: "color"`)

| Field | Type | Required | Notes |
|---|---|---|---|
| `color` | Hex colour | Yes | `#RGB` or `#RRGGBB` (case-insensitive). A `#RGB` colour opens as `#RRGGBB`, silently. |

### Print / photo (`kind: "image"`)

| Field | Type | Required | Notes |
|---|---|---|---|
| `dataUrl` | `string` | Yes | Base64 raster image data URL (`data:image/<png\|jpeg\|webp\|gif>;base64,...`). Non-raster, active, or empty data URLs (such as `image/svg+xml`, `text/html`, or `data:,`) are refused and repaired to a grey solid (`picturesLost`). Uploaded photos are resized to `<= 1600 px` on the longest side (at least `1 px` on each side) and encoded as `image/jpeg` (quality `0.88`); built-in sample prints are `256 × 256` `image/png`. |
| `imgW` | `integer` (`>= 0`) | Yes | Encoded image width in pixels. Write `1` or more; earlier versions could store `0` with `data:,` for very thin uploads, which now repair to a grey solid on open. A readable image with a legacy zero dimension renders with a one-pixel minimum. |
| `imgH` | `integer` (`>= 0`) | Yes | Encoded image height in pixels. Same note as `imgW`. |
| `widthIn` | `number` (`> 0`) | Yes | Real-world width of fabric shown across the image, in inches (defaults to `8″` on upload; UI minimum `0.25″`). A value that is missing or does not read as a number above `0` opens as `6″`, silently; a quoted number is read as its number. |

An invalid image URL or unusable dimensions produce a grey solid while retaining the fabric’s valid purchase unit and direction. The standalone converter and the Format 2 reader use the same repair rules.

A valid raster data URL can still contain truncated bytes. Before opening a project or restoring an autosave, the browser decodes the pictures. A failed decode increments `picturesLost` and replaces the picture with a grey solid (`#bdbdbd`) while keeping its ID, name and valid purchasing and direction settings. Library import refuses a project that needs this repair. The file format is unchanged.

---

## Pieces and print placement (`fill`)

A **piece** is one placed copy of a library shape. The layout holds pieces in three places, all with the fields below:

- the **loose pieces of the centre** (`layout.centre.pieces`): drawn by hand, or from a pattern;
- the **loose pieces of a cell** (`cell.pieces`): a cell of a pieced grid, or one block unlinked from a grid;
- the **parts of a block definition** (`blocks[].parts`), which are pieces drawn in the block's frame, with an `id` that is unique only in its definition (see [Block definitions](#block-definitions-blocks)).

A piece the layout *lays* (a copy of a block, a plain block, sashing, a border, a setting triangle) is not written out: see [The layout](#the-layout-layout).

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | Identifier | Yes | — | Unique piece ID (a part's: unique in its definition). |
| `shapeId` | `Identifier \| null` | Yes | — | ID from `shapes[]`, or `null` (loose pieces only; a part must name a shape). A loose piece without it opens with `null`. |
| `fabricId` | `Identifier \| null` | Yes | — | ID from `fabrics[]`, or `null` (*No fabric yet*). A piece or part without it opens with `null`. |
| `x` | `number` (`-100000`–`100000`) | Yes | `0` | X of the shape's bounding-box centre, in inches, in the frame of the node that holds it. A value past ±100,000″ in a file opens as `0`, with a notice. |
| `y` | `number` (`-100000`–`100000`) | Yes | `0` | Y of the shape's bounding-box centre. Same range note as `x`. |
| `rotation` | `number` | Yes | `0` | Clockwise rotation in degrees about `(x, y)`. |
| `flipX` | `-1 \| 1` | Yes | `1` | Horizontal mirror before rotation (`1` normal, `-1` mirrored). |
| `flipY` | `-1 \| 1` | Yes | `1` | Vertical mirror before rotation (`1` normal, `-1` mirrored). |
| `scale` | `number` (`> 0`, `<= 1000`) | Yes | `1` | Uniform size multiplier applied to the shape (the Size box takes `5%`–`100,000%`, that is `0.05`–`1000`). A value over `1000` in a file opens as `1`, with a notice. |
| `exactCut` | `true` | No | Omitted | Preserve the finished dimensions of a pieced repeat before calculating cut and trim sizes. Patterned borders supply this flag when laid out. An unlinked or copied piece and a block part retain it. Older readers may drop it and round the repeat. |
| `fill` | `object` | No | `{}` | Optional print-placement overrides (ignored for solid fabrics). |

There is no `block` field. A linked block is a cell's `copy` of a definition; unlinking a block turns its cell into a cell of loose `pieces`. A `block` field, or any other field the table does not list, is dropped on open.

### Print placement (`fill`)

All fields are optional; newly created pieces store `{}`. A field is read as a number when the file opens, silently (a quoted `"2"` becomes `2`); one that does not read as a finite number is removed, and so is a `zoom` of `0` or less, so its default applies. A field this version does not know is kept as written. A `fill` that is not an object is removed.

| Field | Type | Default | UI slider range | Purpose |
|---|---|---|---|---|
| `zoom` | `number` (`> 0`) | `1` | `0.25`–`4` (step `0.05`) | Multiplier on `fabric.widthIn`. |
| `rotation` | `number` | `0` | `0`–`359` (step `1`) | Clockwise print rotation relative to the piece, in degrees. |
| `offsetX` | `number` | `0` | `-12`–`12` (step `0.05`) | Horizontal print shift in inches. |
| `offsetY` | `number` | `0` | `-12`–`12` (step `0.05`) | Vertical print shift in inches. |

---

## Block definitions (`blocks`)

A block laid many times is kept **linked**: its drawing is stored once, as a **definition** in `blocks`, and each block laid on the quilt is a **copy** held by a cell of a grid (see [The layout](#the-layout-layout)). Every copy lays the definition's parts, so a change to a part changes it in every copy. `blocks` is a list of 0 to 500 definitions, written as `[]` when the quilt has none.

A definition:

| Field | Type | Notes |
|---|---|---|
| `id` | Identifier | Unique among the definitions. Quilt Designer generates `blk_` IDs. May not be `__proto__`, `constructor` or `prototype`: such a definition is removed on open, with the grids that name it. |
| `name` | `string`, 1–60 characters, at least one not blank | The block's name, kept as written. |
| `width`, `height` | `number` (`>= 0.00005`, `<= 1000`) | The block's rectangle, in inches. Each side [can be cut](#coordinates-units-and-transforms). |
| `parts` | array of 1–5,000 parts | The block's pieces, in drawing order. |

A part is a [piece](#pieces-and-print-placement-fill) lying in its block, with `id`, `shapeId`, `x`, `y`, `rotation`, `flipX`, `flipY` and `scale` as a piece has them, in the block's frame (`x` and `y` the centre of the part's bounding box, in inches from the block's top-left corner), and also:

| Field | Type | Notes |
|---|---|---|
| `fabricId` | `Identifier \| null` | The part's fabric, **the same in every copy**. |
| `fill` | `object` | The part's print placement, the same in every copy. |

A part's `id` is unique in its definition and is not `__proto__`, `constructor` or `prototype`. Quilt Designer writes `p1`, `p2` and so on, in drawing order. A copy's pieces take their fabric and print placement from the parts; nothing is stored per copy.

A definition no grid names is not kept: it is removed on open and by the edit that leaves it unused.

---

## The layout (`layout`)

The quilt is a **centre** wrapped in **borders**, inside out.

```json
"layout": { "centre": { "width": 13, "height": 13, "pieces": [ … ], "grids": [ … ] },
            "borders": [ { "width": 2, "fabric": "fab_navy", "own": { … } } ] }
```

### Centre

| Field | Type | Notes |
|---|---|---|
| `width`, `height` | `number` (`>= 0.00005`) | The centre's size, in inches; each side [can be cut](#coordinates-units-and-transforms). The whole quilt's side (the centre plus twice the borders) is at most `1000`. UI controls allow `1″`–`400″` for the whole quilt. |
| `pieces` | array of [pieces](#pieces-and-print-placement-fill) | The centre's loose pieces, in the centre's frame. |
| `grids` | array of 0–500 grids | The grids of blocks in the centre. |

### Grids

A stored grid is either a **block grid** with one definition, or a **pieced grid** whose cells hold loose pieces. A [mixed grid](#mixed-grids) uses several block grids in the file.

| Field | Type | Notes |
|---|---|---|
| `id` | Identifier | Unique among the grids. Quilt Designer generates `grd_` IDs. Not `"centre"`. |
| `left`, `top` | `number` (within ±100,000) | The grid's top-left corner, in the centre's frame. |
| `block` | Identifier | A block grid only: the definition it lays. Its cell size is the definition's size. A grid with no `block` is a pieced grid. |
| `cellWidth`, `cellHeight` | `number` (`>= 0.00005`, `<= 1000`) | A pieced grid only: the size of its cells; each [can be cut](#coordinates-units-and-transforms). Not stored on a block grid. |
| `arrangement` | `"straight" \| "turned" \| "alternate" \| "onPoint" \| "pieced"` | What Repeat or Change last laid. A block grid has one of the first four, a pieced grid `"pieced"`. The Repeat dialog shows it as two lists: **Setting** (Straight or On point) and **Layout** (Straight, Turned or Alternate). See below. |
| `across`, `down` | integer, `1`–`100` | The blocks across and down. |
| `cells` | array of cells | One per place, in laying order (see below). |
| `members` | optional object | For a [mixed grid](#mixed-grids), maps empty cell indexes to other grid IDs in the same centre. |
| `span` | optional object | For a [feature block](#feature-blocks), identifies the top-left cell and the number of spaces it covers across and down. |
| `plainFabric` | `Identifier \| null` | A block grid: the fabric of the plain blocks. Always `null` on a pieced grid. |
| `triangles` | object `\| null` | An on-point grid: its setting triangles (`{ "fabric", "own" }`). `null` means none (they were deleted), and is the only value for any other grid. |
| `sashing` | object `\| null` | Sashing between the cells (`{ "width", "fabric", "cornerstones", "cornerFabric", "own" }`). `null` for none. An on-point grid has none. |

**Setting and Layout.** The stored `arrangement` is what the grid's Setting and Layout were set to when Repeat or Change last laid it: `onPoint` is Setting **On point**; the other three are Setting **Straight** with Layout **Straight**, **Turned** or **Alternate**. A reader needs it only to tell an `onPoint` grid (whose cells lie on the on-point lattice, with setting triangles) from the rest: for the other three, **a cell's own turn and flips are the truth** (below), and a pieced grid is `"pieced"`. `arrangement` is what Change shows, and Change lays the turns again only when the Setting or Layout itself is changed.

**Cells.** `cells` lists one entry per place, in laying order:

- Straight, turned, alternate and pieced grids go **row by row**, `across × down` cells.
- An **on-point** grid has `across × down + (across − 1) × (down − 1)` cells: row 0's `across` blocks, then the `across − 1` blocks between row 0 and row 1, then row 1's `across` blocks, and so on.

A cell is one of four things:

| Cell | Holds |
|---|---|
| `{ "copy": { "rotation", "flipX", "flipY" }, "ids": { "<part id>": "<piece id>", … } }` | A copy of the grid's block: its turn and mirror, and the id of each part's piece. A block grid only. |
| `{ "plain": { "id", … } }` | A **plain block**: one rectangle the size of the cell. The entry holds its piece `id` and, optionally, a `fabricId` and `fill` of its own. A block grid only; not in an on-point grid. |
| `{ "pieces": [ … ] }` | Loose [pieces](#pieces-and-print-placement-fill) in the cell's frame: a pieced grid's cell, or one block unlinked from a block grid. |
| `{}` | Empty in this grid. A [member grid](#mixed-grids) may occupy the same position. |

A cell holds exactly one of these, and no other field. A copy's `rotation` must leave the block covering its cell, to within `0.01°`: a square block turned a multiple of `90°`, any other block a multiple of `180°`, either mirrored or not, and in an on-point grid `45°` plus a multiple of `90°`. A copy turned otherwise, or a cell holding two kinds, is read as empty (see Validation); any other field of a cell is dropped.

**Where a cell lies.** A cell's box is its block's own size, `cellW × cellH` (a block grid's definition, or a pieced grid's `cellWidth`/`cellHeight`), unturned. With `gap` the sashing's `width` (or `0`):

- Row by row: cell `(row, col)` has its top-left corner at `(left + col × (cellW + gap), top + row × (cellH + gap))`.
- On point (the block is square, side `w`, and `d = w × √2`): the `across` blocks of row `r` are centred at `(left + (i + ½) × d, top + (r + ½) × d)` for `i` from `0` to `across − 1`; the `across − 1` blocks between row `r` and row `r + 1` are centred at `(left + i × d, top + (r + 1) × d)` for `i` from `1` to `across − 1`. Each is turned `45°`. The grid is `across × d` wide and `down × d` high.

A cell's place is its row and column (or its place in the on-point lattice), not its position in the list: when the counts change, cells keep their contents by place.

**A copy's pieces.** A copy lays each part of the definition. Let `(cx, cy)` be the centre of the cell's box, `r`, `fx`, `fy` the copy's `rotation`, `flipX` and `flipY`, and `q = (part.x − w / 2, part.y − h / 2)` the part's centre from the block's centre (`w`, `h` the block's size). With `R(a)` the clockwise turn by `a` degrees, the part's piece has:

- centre `(cx, cy) + R(r)(fx × qx, fy × qy)`, rounded to `0.0001″`;
- rotation `r + fx × fy × part.rotation`, rounded to `0.001°` and brought into `[0, 360)`;
- flips `(fx × part.flipX, fy × part.flipY)`, and scale `part.scale`;
- the part's `shapeId`, `fabricId` and `fill`.

Quilt Designer first settles the copy's placement (it lays the first part, then reads the block's centre and turn back from that piece), so that the parts land where Repeat put them; the difference is at most a rounding step, `0.0001″`. The piece's `id` is the copy's `ids` entry for that part.

**A plain block** is a rectangle the cell's size, centred on the cell. **Loose pieces of a cell** lie at their `x`, `y` from the cell's top-left corner.

### Mixed grids

**Join as one block grid** combines aligned copies of equal-size designs in a complete rectangle. **Add sashing** can join them in the same edit. The editor keeps each copy linked to its own definition, so changing a part affects copies of that design only. Joining accepts straight and turned grids with no existing sashing. The mixed grid can remain straight or use the turned layout for square blocks.

The saved file stays at `version: 2`. Each stored block grid still uses exactly one definition.

1. The parent grid supplies the cell size, layout and any sashing. When joining, the most frequent design becomes its `block`. Cells for other designs are empty objects `{}`.
2. Each of those empty places has a separate straight, unsashed `1 × 1` grid in `layout.centre.grids`. This member grid holds the actual `block`, the copy's rotation and flips, and its original piece IDs. Its `left` and `top` are the cell's position in the centre, including the gaps for sashing. Keep each piece ID in `order` once.
3. The parent's optional `members` object links the two. Each key is a zero-based cell index written in decimal without leading zeros. The value is the member grid's ID. Each member may be used once. A stored cell has no `block` field.

In the [48″ sampler](examples/Mixed-sampler-48.quilt), the parent holds two Churn Dash copies in cells 0 and 8. The mapping `"1": "grd_member_1_grd_sampler_24"` places Sawtooth Star at `(14, 0)` in the centre, one 12″ block plus 2″ of sashing from the left. The 4″ border is outside this frame. The parent and seven member grids count as eight of the 500 stored grids allowed per quilt.

The reader validates the grids before restoring the group. A member must start at the exact position of an empty cell in a straight setting. Its dimensions must match that cell or its declared feature span. Joining, editing and reopening compare each pair of unrounded sides in inches with a tolerance of `1e-9 × max(1, sideA, sideB)`. This keeps equivalent fractional and decimal measurements together as the quilt scales. A missing, moved, incompatible or already claimed member leaves that link unused. Valid independent grids remain in the quilt.

An older Format 2 reader can ignore `members` and draw the same patches, linked copies and sashing from the individual grids. Change the sashing in the updated app. Older versions move only the parent grid and can overlap the other designs.

When possible the writer names members `grd_member_<index>_<parentID>`. If a legacy save stripped all the maps, the reader can recover these links after checking the parent, empty cell, position and dimensions. It skips ambiguous locations. If the ID would exceed the format limit or is already taken, the writer uses a unique `grd_member_<serial>` ID instead. Those IDs require the explicit map for grouping. Other grids stay independent.

### Feature blocks

A straight or turned grid can hold one larger linked block. For example, `"span": {"index": 0, "across": 2, "down": 2}` covers the top-left four spaces. The index starts at zero in row order. The rectangle must fit inside the grid and cover at least two cells.

Keep the original grid dimensions, default block and cell count. In the file, each covered cell is `{}`. The top-left index must have an explicit `members` entry for the larger block. Leave the other covered indexes out of `members`. The larger member's finished width equals the combined widths of its cells plus their internal gaps. Apply the same calculation vertically. Two 12″ cells separated by 2″ therefore require a 26″ finished block.

Sashing on a grid with a feature block uses cornerstones. Omit the strips and cornerstones strictly inside the rectangle from `sashing.own`. A 2 × 2 span removes two upright strips, two crosswise strips and one cornerstone. Retain the original slot keys around the rectangle. The reader checks the member, dimensions, covered cells and remaining slots before accepting the span. An invalid span leaves the larger member independent and restores regular sashing.

**Compatibility.** Earlier readers may add sashing through the feature block. Use a version that supports spans when cutting or saving a quilt with a feature block.

### Sashing

`sashing` is `{ "width", "fabric", "cornerstones", "cornerFabric", "own" }`:

| Field | Type | Notes |
|---|---|---|
| `width` | `number` (`>= 0.00005`, `<= 1000`) | Finished strip width in inches. The dialogs accept `½″`–`24″`. Resize can produce any width that [can be cut](#coordinates-units-and-transforms) up to `1000″`. |
| `fabric` | `Identifier \| null` | The strips' fabric. |
| `cornerstones` | `boolean` | Whether a square lies where two strips cross. |
| `cornerFabric` | `Identifier \| null` | The cornerstones' fabric. |
| `own` | object | One entry per strip and cornerstone, by slot key (see [Laid pieces and slots](#laid-pieces-and-slots)). |

The strips are **worked out**, never stored, from the grid's counts, cell size and `width`, in this order:

1. **Upright strips**, row by row: for each row `r` and each gap `c` between block `c` and block `c + 1` (`c` from `0` to `across − 2`): a strip `width` wide and `cellH` high, in the gap.
2. **Strips across**, for each gap `r` between row `r` and row `r + 1` (`r` from `0` to `down − 2`): **without** cornerstones, one strip the grid's full width (`across × cellW + (across − 1) × width`) and `width` high; **with** cornerstones, one strip `cellW` wide and `width` high under each block `c`.
3. **Cornerstones** (when `cornerstones`): a `width × width` square at each crossing, row by row.

A strip taller than it is wide is laid as a rectangle turned `90°`.

### Setting triangles

An on-point grid's `triangles` is `{ "fabric", "own" }`. The triangles are worked out, in the grid's frame (`left`, `top` its corner, `across × d` wide and `down × d` high):

- **Side triangles**, edge by edge (top, right, bottom, left), each edge counted left to right or top to bottom: one at each block corner, `(k + 1) × d` along the edge for `k` from `0`, its box's centre `d / 4` in from the edge. Each is a `qst` of size `d`, long side on the edge, turned `0°` on the top, `90°` on the right, `180°` on the bottom and `270°` on the left. There are `across − 1` on the top and the bottom, and `down − 1` on each side.
- **Corner triangles**, one in each corner, clockwise from the top left: an `hst` of size `d / 2`, its box's centre `d / 4` in from both edges, turned `0°` top left, `90°` top right, `180°` bottom right and `270°` bottom left.

Each centre is rounded to `0.0001″`. There are `2 × (across − 1) + 2 × (down − 1)` side triangles and `4` corner triangles.

### Borders

`borders` is a list of 0 to 20 borders, **the first innermost**:

| Field | Type | Notes |
|---|---|---|
| `width` | `number` (`>= 0.00005`, `< 500`) | Finished width of the left and right strips in inches. It also sets the top and bottom widths unless `endWidth` is present. |
| `endWidth` | optional `number` (`>= 0.00005`, `< 500`) | Finished width of each top and bottom strip. Omit for equal widths. Only butted corners allow this field. |
| `fabric` | `Identifier \| null` | The border's fabric. |
| `mitred` | `boolean` (optional) | When `true`, the four strips meet at 45° mitred corners (`trapezoid` layout shapes cut with mitre length allowance); omitted when `false` (butted corners). |
| `diagonalJoin` | `boolean` (optional) | When `true`, strips longer than usable fabric width are joined with 45° diagonal seams (losing one cut strip width per join) instead of straight 90° seams; omitted when `false`. |
| `pattern` | optional object | A pieced border stores a `style` and a `direction`. Omit `endWidth`, `mitred` and `diagonalJoin` for these layers. |
| `own` | object | Plain borders have exactly four entries, one per strip: `left`, `right`, `top`, `bottom` (see [Laid pieces and slots](#laid-pieces-and-slots)). |

A pieced layer uses `sawtooth`, `geese`, `checkerboard`, `keys` or `diamond`, with direction `clockwise` or `counterclockwise`. Both inside lengths must hold a whole number of repeats. Corner squares use keys `topLeft`, `topRight`, `bottomLeft` and `bottomRight`. The other keys have the form `side:unit:part` with zero-based indexes. Each patch has its own id and can override the layer fabric. Older readers cannot reproduce these borders. Open, cut and save these designs using this version or newer.

The dialogs take `½″`–`24″` for each width. Resize can scale either outside this range. Both strip pairs must leave room for the centre within the quilt's `1000″` limit on each side.

Each border surrounds a rectangle of size `W × H`. Let `w` be the side width and `e` the end width, defaulting to `w`. For plain-only layouts, the outside dimensions are `fullW = round(W + 2w)` and `fullH = round(H + 2e)`.

If any layer has a pattern, keep the centre and intermediate widths and heights at full precision. Scale the centre and every layer by the same factor. Round the final outside dimensions to four decimal places. For example, resizing a 48″ sampler to 50″ leaves a 4⅙″ border and a 41⅔″ centre. Ten sawtooth repeats fit across that centre. Rounding the unit width to 4.1667″ before the fit check would incorrectly reject the quilt. Files that rely on rounding an intermediate length to conceal a partial repeat can fail this check.

- **Butted corners (default, `mitred` omitted):** the `left` and `right` strips are as high as what is inside them, and the `top` and `bottom` strips span the full width, corners included. Their boxes in the border's own frame are:

| Strip | Box (left, top, width × height) |
|---|---|
| `left` | `(0, e)`, `w × H` |
| `right` | `(w + W, e)`, `w × H` |
| `top` | `(0, 0)`, `fullW × e` |
| `bottom` | `(0, e + H)`, `fullW × e` |

Each butted strip lies centred on its box, laid as a `rectangle` turned `90°` when its box is taller than wide, as the `left` and `right` strips usually are.

- **45° mitred corners (`mitred: true`):** the four strips are symmetric isosceles `trapezoid` layout shapes meeting along the four 45° corner diagonals from `(0, 0)` to `(w, w)` and their mirrors, with centres and rotations in the border's own frame:

| Strip | Shape (`trapezoid` params) | Centre `(x, y)` | Rotation |
|---|---|---|---|
| `left` | `{ "top": H, "bottom": H + 2w, "h": w }` | `(round(w / 2), round(fullH / 2))` | `90°` |
| `right` | `{ "top": H, "bottom": H + 2w, "h": w }` | `(round(w + W + w / 2), round(fullH / 2))` | `270°` |
| `top` | `{ "top": W, "bottom": W + 2w, "h": w }` | `(round(fullW / 2), round(w / 2))` | `180°` |
| `bottom` | `{ "top": W, "bottom": W + 2w, "h": w }` | `(round(fullW / 2), round(w + H + w / 2))` | `0°` |

For both corner styles, round positions to `0.0001″`. Use the layer dimensions above for sizes. See [Laid pieces and layout shapes](#laid-pieces-and-layout-shapes).

**Compatibility.** Earlier Format 2 readers ignore `endWidth` and assume equal widths. Open quilts with unequal widths in a version that supports this field before checking measurements, cutting or saving changes.

### Laid pieces and slots

Every piece the layout lays has a **slot**, a place named in its node's own terms, never by a list index. A slot keeps its piece's `id`, and its own `fabricId` or `fill` when a quilter chose one for that piece.

| Piece | Where its `id` lives | Slot key |
|---|---|---|
| A copy's part | the cell's `ids`, by part id | — |
| A plain block | the cell's `plain` | — |
| A border strip | the border's `own` | `left`, `right`, `top`, `bottom` |
| A sashing strip | the sashing's `own` | `u:r<R>:c<C>` for the upright strip between block `C` and block `C + 1` in row `R`; `a:r<R>` for the strip across between row `R` and row `R + 1` (no cornerstones), or `a:r<R>:c<C>` (cornerstones) for the one under block `C` |
| A cornerstone | the sashing's `own` | `k:r<R>:c<C>` for the square where the gap after row `R` crosses the gap after block `C` |
| A setting triangle | the triangles' `own` | `side:<edge>:<K>` for the `K`th side triangle along the `top`, `right`, `bottom` or `left` edge (counting from `0`, left to right or top to bottom), and `corner:topLeft`, `corner:topRight`, `corner:bottomRight`, `corner:bottomLeft` |

Row, column and `K` indexes are counted from `0`. A grid holds at most 100 blocks across and down, so a row or block index runs from `0` to `99`, and the index of a gap between them, or of a side triangle, from `0` to `98`. For example, in a `2 × 2` grid with sashing and no cornerstones the slots are `u:r0:c0`, `u:r1:c0` and `a:r0`.

An `own` entry is `{ "id": "pc_…" }`, with `"fabricId"` and `"fill"` added when that piece has its own. A slot keeps its `id` while it exists (a border made wider keeps its strips' ids).

**Fabric of a laid piece:**

- A copy's part takes its fabric and `fill` from the definition, never from a slot.
- A plain block takes its entry's `fabricId` if the key is present, else the grid's `plainFabric`.
- Any other laid piece takes its `own` entry's `fabricId` if the key is present, else its node's: a border strip the border's `fabric`, a sashing strip the sashing's `fabric`, a cornerstone the sashing's `cornerFabric`, a setting triangle the triangles' `fabric`.
- A plain block or slot's print placement is its entry's `fill`, else none (`{}`): a node has no `fill` of its own.
- **A `fabricId` key that is present wins, `null` included** (*No fabric yet*), so a reader tests for the key, not for a value. A writer sets `null` to remove a fabric, never deletes the key.
- When every slot of one fabric field has the same fabric, Quilt Designer moves that fabric to the field and removes it from the slots. A reader accepts either.

### Laid pieces and layout shapes

A laid strip, cornerstone, plain block or setting triangle is cut from a **layout shape**, not a library shape. A layout shape is a built-in type worked out from the piece's size, with an `id` made from its type and sizes, rounded to `0.0001″`, under the reserved prefix (`lay:rectangle:44x2`, `lay:mitred:trapezoid:36x40x2`, `lay:qst:8.4853`) and a name the side panel shows ("Border 44×2", "Mitred border 36×40×2", "Sashing 40×2", "Plain 12×12", "Cornerstone 2×2", "Side setting triangle 8.485", "Corner setting triangle 4.243"):

- a butted border strip, sashing strip or plain block is a `rectangle` `{ w: long side, h: short side }`, turned `90°` when it is taller than wide;
- a 45° mitred border strip is a `trapezoid` `{ top, bottom, h }` with `id` `lay:mitred:trapezoid:<top>x<bottom>x<h>`, name `"Mitred border <top>×<bottom>×<h>"`, and `mitredBorder: true` on the layout shape so the cutting guide plans it as a rotary-cut strip with mitre length allowance (`bottom + max(3″, 2(1 + √2) × seam)` by `h + 2 × seam`), whereas a generic library `trapezoid` (including a mitred border strip promoted to the library by Unlink, which carries no `mitredBorder` flag) cuts as a template (or 60° strip when a half hexagon);
- a cornerstone is a `square`;
- a side setting triangle is a `qst` of size `d`, and a corner triangle an `hst` of size `d / 2`.

If distinct generated sizes in one view would share a rounded ID, their displayed pieces and shapes use the full dimensions in that ID. These temporary IDs never replace the saved piece IDs.

So each cuts with the built-in recipe of its kind. Pieces whose layout shape has the same `id`, the same type and sizes, share that one shape, named after whichever of them comes first in `order`: a `12 × 2` butted border strip and a `12 × 2` sashing strip are one shape, while a `2″` cornerstone (`lay:square:2`) and a `2 × 2` sashing strip (`lay:rectangle:2x2`) are two, and a mitred border trapezoid (`lay:mitred:trapezoid:…`) stays separate from any plain `lay:trapezoid:…`. Layout shapes are not in `shapes` and not written; a tool that lists a quilt's shapes adds them.

---

## Drawing order (`order`)

`order` lists the `id` of every piece, back to front: the loose pieces, the pieces of each copy, plain blocks, strips, cornerstones, triangles and border strips together. A block's pieces are not necessarily together: one piece of a block may lie behind a loose piece. The order is not a property of the tree, so it is stored.

A reader opens it as follows: each `id` once, in the file's order; an `id` that no piece holds, or that repeats, is dropped; a piece missing from it is added at the end, in tree order (the centre's loose pieces; then each grid in turn, with its cells in laying order, its setting triangles and its sashing in slot order; then the borders, innermost first). None of this is counted as a repair.

---

## Limits

| What | Limit |
|---|---|
| Block definitions | 500 |
| Parts in a definition | 5,000 |
| Grids in the centre, including [member grids](#mixed-grids) | 500 |
| Blocks across or down in a grid | 100 |
| Borders | 20 |
| The whole quilt's side | 1,000″ (the UI takes 1″–400″) |
| A block's side, a pieced grid's cell side, a sashing's width | 1,000″ |
| A border's width | under 500″ (the dialogs take ½″–24″) |
| A length that is cut: a block's or cell's side, a sashing's or border's width, the centre's sides | at least 0.00005″ |
| A built-in shape's length | about 41,421.356″ to 115,470.054″, by type and size (see [Built-in shape types](#built-in-shape-types)) |
| A piece's `x`, `y`, any laid piece's place | ±100,000″ |
| A piece's `scale` | up to 1,000 |
| A block's name | 1 to 60 characters |
| A shape's `points` | 3 to 1,000 |
| **`MAX_LAID_PIECES`**, the most pieces a quilt can hold | currently 10,000 |

`MAX_LAID_PIECES` only limits the edits that add pieces: they are refused past it ("That would make 10,400 pieces: the most a quilt can hold is 10,000"). A quilt already past it still opens when the file stores the `id` of each piece, as every file Quilt Designer writes does. A file that does not store them is refused (below).

---

## Validation, repair and compatibility

When opening a `.quilt` file, Quilt Designer checks the file before replacing the open quilt:

- **Refused (open quilt stays untouched):**
  - Invalid JSON, or missing or wrong `app`.
  - A `version` that reads as a number above `2`, or a shape of a `type` or listed size this version does not know (see [How `type`, `params` and `points` work together](#how-type-params-and-points-work-together)): "This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version".
  - A `version` that is missing, reads as a number below `2` (`null` reads as `0`) or does not read as a number: if the file holds a `pieces` array it is refused as a format 1 file ("This quilt was saved in format 1: convert it to format 2 with node scripts/upgrade-v1-quilt.mjs."), otherwise as "This file is not a Quilt Designer project.".
  - Any `id`, non-null `shapeId` or non-null `fabricId` of a shape, a fabric or a loose piece (in the centre or in a cell) that does not match `^[A-Za-z0-9_-]{1,64}$`, and an entry in a list of loose pieces that is `null` or not an object.
  - More pieces **whose `id` the file does not store** than `MAX_LAID_PIECES` (currently 10,000): "This quilt has more pieces than Quilt Designer can lay out". Quilt Designer counts these from counts and part totals **before anything is laid or any `id` is made**. Every laid piece keeps its `id` in a cell or a slot, so a quilt whose pieces are all stored opens at any size. Two counting rules close ways a small file could ask for millions of pieces or cells: a definition `id` that repeats counts its **largest** part total and no stored ids, and a grid counts the cells it lists **plus the cells it leaves out** (`across × down`, or `across × down + (across − 1) × (down − 1)` on point, less the cells listed). A file the app writes lists every cell, so neither rule touches it. The count reads the file as written, before any repair, so it is a quick measure, not the exact number of ids the open makes: what a repair later drops still counts (a copy of a definition that step 4 drops, a cell past the grid's counts), and an `id` written in a cell or an `own` entry counts as stored even when step 10 or 11 replaces or drops it (an `id` that repeats, a key that names no slot).
- **Repaired on open, with a notice** (*"Opened with repairs: 1 shape rebuilt, 2 pictures missing (now grey), 1 quilt side reduced to 1,000″, 3 pieces put back"*). The notice names each count above 0, in this order: shapes rebuilt, shapes removed, pictures missing (now grey), fabrics removed, quilt sides reduced to 1,000″, pieces put back, pieces unlinked from their blocks (offline format 1 converter only), pieces removed from a block (by block name), borders removed, block grids removed (by block name), blocks removed, linked blocks that are now ordinary pieces (offline format 1 converter only). The repairs run in this order:

| Step | What | Repair | Counted as |
|---|---|---|---|
| 1 | **Shapes.** A built-in shape's sizes build a **usable outline**: 3 to 1,000 points, each coordinate within ±100,000″. A `"custom"` shape's `points` are a usable outline. No `id` starts `lay:`. | A shape whose `type` is not text is read as a drawn shape (`"custom"`, `params` `null`), uncounted, and a `"custom"` shape's `params` opens as `null`. A missing or unusable size takes the type's default (`sides` and `points` are kept within `3`–`100`). A built-in shape whose `params` is not an object or whose sizes build no usable outline (a `square` of size `150000`), or a drawn shape whose `points` are not a usable outline, is **removed**: a loose piece cut from it stays in the file, is not drawn or counted, and *Check before you cut* flags it; a part cut from it is dropped at step 3. A `lay:` shape is removed too, but a loose piece that names one refuses the whole file, as `lay:…` is not an `id` (see [Identifiers and references](#identifiers-and-references)). Nothing more is checked: a drawn shape whose area is under `1e-6` sq in (three points on one line) is kept, and *Check before you cut* says its pieces have "a missing or unreadable shape" and leaves them out of the guide; drawn `points` that do not start at `minX = 0, minY = 0` are kept as written. `points` stored on a built-in shape are ignored. | shapes removed. A built-in shape is never "rebuilt" by being built from its sizes. |
| 2 | **Fabrics.** As in version 1: a fabric that cannot be shown (a picture that cannot be read, or a `kind` other than `color` and `image`) becomes a grey solid (`#bdbdbd`) keeping its `id`, `name`, valid `boughtAs` and `directional` settings. Image fields are discarded. A repeated `id` is removed. | v1's repairs. | pictures missing (now grey); fabrics removed |
| 3 | **Parts.** A part is read as a piece is. | A part that cannot be read as a piece, whose `id` is `__proto__`, `constructor`, `prototype` or already used in its definition, or whose shape is not in `shapes`, is dropped on its own; the others are repaired as a loose piece is. | "3 pieces removed from Star" |
| 4 | **Definitions.** `id` valid and first of its `id`; `name` valid; `width` and `height` that [can be cut](#coordinates-units-and-transforms) and at most `1000`; 1 to 5,000 parts; at most 500 definitions (the first 500 entries are read). | A definition that fails is dropped. It is not counted itself: the grids that name it are (step 7), under its name when that is a valid one. | — |
| 5 | **Borders.** Each specified width must be cuttable. Mitres need equal widths. At most 20 borders. | Drop invalid borders and any beyond the first 20. Omit an equal `endWidth` on save. An invalid `fabric` becomes `null` and an invalid `own` becomes empty. Only strictly `true` keeps the `mitred` flag. | "1 border removed" |
| 6 | **Centre.** `width` and `height` that can be cut (a missing one, or one that does not read as a number that can be cut, is `36`, uncounted); the whole quilt's side at most `1000`. | The centre is reduced first, as version 1 reduces a quilt's side, and counted so; outer borders are dropped only when they leave the centre no room. | quilt sides reduced to 1,000″; borders removed |
| 7 | **Grids.** At most 500 usable grids; unique `id`s; `across` and `down` whole numbers `1`–`100`; `arrangement` one of the five; a block grid names a definition kept at step 4; a pieced grid has both cell sides that can be cut and at most `1000`; `sashing` and fabric fields valid. | A field that cannot be used takes its default: a missing or bad `left`, `top` is `0`, a bad count `1`, an `arrangement` that is not one of the four block arrangements `straight` (a pieced grid's is always `pieced`), an `onPoint` grid of a block that is not square `straight`, a fabric `null`, a bad `sashing` none. A pieced grid's `plainFabric` is `null`, and a block grid's `cellWidth` and `cellHeight` are dropped. `sashing` is kept only when its `width` can be cut and is at most `1000`; an on-point grid keeps no `sashing` and any other grid no `triangles`. A missing, repeated or `"centre"` grid `id` gets a new one, uncounted. A grid that names no definition, or has no usable cell size, is **removed**. | "Star grid removed (9 blocks)", "2 Star grids removed (18 blocks)", by block name; "Block grid removed (4 blocks)" for a pieced grid, or a grid whose `block` names no definition with a valid name |
| 8 | **Cells.** As many as the layout and counts give, each one of the four kinds, fitting its grid; a copy's turn valid (see above). | A missing cell is empty, an extra one dropped, a cell that does not fit its grid (not an object, two kinds, a copy in a pieced grid, a copy turned so it no longer covers its cell, a plain block in an on-point or pieced grid) is emptied. | "4 blocks removed", when any held a copy |
| 9 | **Laid places.** Every laid piece within ±100,000″. | A grid that would lay a piece outside is moved to `0, 0`; one that still does is removed (as step 7). | pieces put back |
| 10 | **Ids.** Every piece `id` unique across the quilt, and every slot and cell part has one. | A repeated `id` gets a new one, the first holder keeping it, in the order of [Drawing order](#drawing-order-order)'s tree order; a missing one is made. A copy's `ids` are kept for the definition's parts only, in part order. | not counted |
| 11 | **`own`.** Keys name slots. | Unknown keys are dropped; each entry keeps only its `id`, `fabricId` and `fill`, cleaned as a piece's are (a `fabricId` that is not an `id` or `null` is removed; `fill` is repaired). | not counted |
| 12 | **`order`.** Every piece `id` once. | As in [Drawing order](#drawing-order-order). | not counted |
| 13 | **Definitions no grid names.** | Dropped. | not counted |

These repairs, made at steps 3, 6 and 8 to each loose piece and part and at steps 1 and 2 to the libraries, are counted too:

**Pieces put back.** A piece's `scale` over `1000` becomes `1`, and a finite `x` or `y` past ±100,000″ becomes `0`. Each such piece counts once as a piece put back.

**Shapes and fabrics removed.** A library that is not a list (`shapes` or `fabrics` set to anything other than an array, `null`, or omitted) opens as an empty library and counts as one shape or fabric removed. An entry that is not an object is removed, and so is every shape or fabric after the first usable one of its `id` (see [Identifiers and references](#identifiers-and-references)); each counts as one removed.

- **Repaired on open, silently:**
  - A field this page does not name is not kept. That holds on the file's top level, `layout` and the centre, and on each shape, fabric, loose piece, part, definition, grid, cell, copy, sashing, setting triangles, border, slot entry and plain block. Two records keep fields this version does not know, as written: the quilt's settings (`quilt`) and a print placement (`fill`).
  - Numbers in `layout`, `blocks`, cells and slots are read as a piece's are, through `Number()`: a quoted `"2"` becomes `2`, and a value that is not finite or not in its range takes its row's repair. A key named `__proto__`, `constructor` or `prototype` in `own`, `ids`, `onHand` or `cutDone` is skipped.
  - A `quilt` field that is missing or not a plain object opens with the default settings; quoted numbers on `quilt` grid/snap steps, cutting settings and piece transforms (e.g. `"36"`) are converted to numbers.
  - A non-positive or non-numeric scale falls back to `1`; non-finite `x`/`y`/`rotation` fall back to `0`; `flipX`/`flipY` become `-1` if `< 0`, else `1`.
  - A non-numeric `gridSize` or `snapStep`, or one under `1/64″` (`0.015625`), opens as the default (`1`, `0.5`).
  - Non-hex colours on `quilt.background`, `quilt.seamColor`, and solid `fabric.color` are replaced with `#fbfaf7`, `#2b2b2b`, and `#bdbdbd` respectively. A 3-digit colour is expanded, each digit doubled as written: `#fA0` opens as `#ffAA00`.
  - A `name` that is not text (a number, `true`, `null`, an object or an array), or holds nothing but spaces or other blank characters (those JavaScript's `trim()` removes), opens as `"Untitled quilt"`. A `name` that is text with something in it is kept as written, not trimmed. A shape's or fabric's `name` that is missing or not text opens as `"Shape"` or `"Fabric"`.
  - A loose piece or part without a `shapeId` or `fabricId` opens with `null` there. A part without a shape is then dropped at step 3, as one naming a shape not in `shapes` is.
  - Each `fill` field (`zoom`, `rotation`, `offsetX`, `offsetY`) is read as a number; one that does not read as a finite number is removed, and so is a `zoom` of `0` or less, so its default applies. Other fields of `fill` are kept. A `fill` that is not an object is removed from its piece, part, slot entry or plain block.
  - A fabric's `boughtAs` that is not text is removed, so the fabric is counted by the yard.
  - An `image` fabric's `widthIn` that is missing or does not read as a number above `0` becomes `6`; a quoted number is read as its number.
  - A cutting setting out of its range or not a number, and a toggle (`showGrid`, `snapGrid`, `snapPieces`, `seams`) that is not `true` or `false`, stay in the quilt as written. The cutting guide clamps such a setting, or uses its default, when it runs, and the canvas reads a toggle as JavaScript does (`"yes"` is on, `null` is off). A saved file holds each as it is used: a `fabricWidth` of `500` is saved as `120`, a `seamAllowance` of `50` as `0.25`, and a `showGrid` of `"yes"` as `true`.
  - A `quilt.bindingFabricId` that is not an ID string (a number, `""`, text with other characters, `null`) is removed. A quoted number such as `"123"` is an ID and stays text.
  - A `quilt.onHand` that is not an object (an array included) is removed. Of its entries only its own are read, in order, and an entry is dropped when its key is not an ID or is `__proto__`, `constructor` or `prototype`; when its `amount` is not an unquoted number from `0` to `1000`, or not a whole number in a unit other than `yard`; or when its `unit` is not one of the five `boughtAs` names (`yd` included). Each kept entry holds its `amount` and `unit` alone. The first 500 entries kept stay, and an `onHand` left with none is removed.
  - A `quilt.cutDone` that is not an object (an array included) is removed. Of its entries only its own are read, in order, and an entry is dropped when its key is over 200 characters as JavaScript counts a string's `length` (UTF-16 code units: a character such as an emoji counts as two, where the schema counts it once), holds no `|`, or is `__proto__`, `constructor` or `prototype`, or when its value is not an unquoted whole number from `1` to `1000000`. The first 2,000 entries kept stay, and a `cutDone` left with none is removed.
  - A `quilt.sewing` that is not an object (an array included) is removed. Of its entries only its own are read: one whose key is not `triangles`, `triangleSquares` or `flyingGeese`, or whose value is not one of that choice's values or is its default, is dropped, and a `sewing` left with none is removed.
- **Forward compatibility:** Fields this version does not know are kept across save and load on `quilt` and on a print placement (`fill`), and nowhere else (above). A `boughtAs` value it does not know is kept and counted by the yard, and editing the fabric leaves it as it is unless another unit is chosen. A shape `type` or listed size the running app does not know is **not** kept: the file is refused as saved by a newer version. A change to what a type's sizes build is a change of the format, with a new `version`.
- **Version 1 readers.** Quilt Designer 0.1.0 through 0.7.1 require a top-level `pieces` list. A format 2 file omits that list, so these readers report “This file is not a Quilt Designer project.” and keep the open quilt. Quilt Designer has written format 2 since 0.7.2.
- **Browser storage.** The browser database has its own version. Upgrading it to version 3 preserves the saved project and fabric records. The file format stays at version 2. Tabs running Quilt Designer through 0.7.8 can no longer autosave after the upgrade because they use database version 1 or 2. Use *Save quilt file* to keep any changes in those tabs before closing them. If another tab blocks the upgrade, close it and reload this page to retry. Tabs using database version 3 check the saved revision before writing and pause autosave if another tab saved first.
- **Generating files:** Always emit valid JSON matching [quilt.v2.schema.json](quilt.v2.schema.json) — unquoted numbers, valid hex colours, typed shapes with their sizes (and `points` only for drawn shapes), complete `image` fabric fields (`dataUrl`, `imgW`, `imgH`, `widthIn`), every cell of every grid listed, and an `id` for every piece the layout lays — so files open cleanly across versions.

---

## Opening version 1 files

A file with `version: 1` (or a `version` that is missing, reads as a number below `2` or does not read as a number) holds a flat `pieces` list and `quilt.width`, `quilt.height` and, when it has linked blocks (made by Quilt Designer 0.7.0 and 0.7.1, and kept by 0.4.2 to 0.6.0 when they save such a file), `quilt.blocks`. Quilt Designer 0.1.0 through 0.7.1 wrote this format.

**The browser app refuses version 1 files on open**, leaving the open quilt untouched:

- A file with `version < 2` (or missing/non-numeric) and a `pieces` array is refused with `"This quilt was saved in format 1: convert it to format 2 with node scripts/upgrade-v1-quilt.mjs."`.
- A file with `version < 2` (or missing/non-numeric) without a `pieces` array is refused with `"This file is not a Quilt Designer project."`.

To convert a version 1 file to format 2 offline, run the standalone converter `node scripts/upgrade-v1-quilt.mjs <input.quilt> [output.quilt]` (also supports `--in-place` and `--stdin`). It writes format 2 only and offers no conversion back. In order, the converter performs:

1. **Version 1's own repairs run first**, as that version ran them (a shape rebuilt or removed, a picture turned grey, a side reduced to 1,000″, a piece put back, a link that cannot be used removed). A shape or fabric keeps only the fields this page names (a piece keeps every field until the upgrade is done: see steps 3 and 5). A quilt side shorter than `0.00005″` opens as `36″`, uncounted. A definition with a side shorter than `0.00005″` cannot be used, so the pieces linked to it lose their links and stay where they lie, counted as pieces unlinked from their blocks.
2. **The size.** `quilt.width` and `quilt.height` become the centre's size. The other `quilt` settings, `locked` and the fabrics stay as they were. There are no borders.
3. **Pieces.** Every piece that step 5 does not make part of a grid becomes a loose piece of the centre with the same `id`, place and fields, less its `block` link and any field this page does not name. `order` is every piece's `id` in the drawing order the file had, so nothing changes place in it.
4. **Shapes.** A shape whose stored `points` its `type` and `params` build, corner for corner within `0.001″`, becomes typed (its `points` are no longer written); any other becomes `"custom"` with its `points`.
5. **Linked blocks** (written by 0.7.0 and 0.7.1). `quilt.blocks` moves to the top-level `blocks`, each definition and part keeping only the fields this page names, and each part takes its fabric and print placement from the **first** block of its definition in drawing order. The links say where each block lies:
   - Blocks on one lattice (the block's size plus one gap, the same across and down: `0`, or the sashing's width) whose cells touch at an edge or a corner form one **block grid**, with its `left`, `top`, `across` and `down`. Each block keeps its turn, mirror, piece ids and place in `order`.
   - The sashing, plain blocks and setting triangles v0.7.0 laid round the grid are adopted into it when they lie exactly where this version lays them for that grid (the same outline, place and turn, within `0.01″`), keeping their ids, fabrics and places in `order`. Sashing and setting triangles are adopted whole or not at all. A piece holding a field this page does not name is never adopted, so neither is the rest of its sashing or triangles: it stays a loose piece (step 3). Blocks spread apart by sashing of which only some pieces lie as this version lays them form no grid: each becomes a grid of one block.
   - A group whose grid would pass a limit (more than 100 blocks across or down, or more empty cells than `MAX_LAID_PIECES` allows) becomes a grid of one block for each of its blocks.
   - `arrangement` is `onPoint` for blocks at `45°`, `alternate` where plain blocks were adopted, `turned` where the turns follow Repeat's Turned pattern, else `straight`.
   - **A block on its own** (pasted, or dragged away from the others) becomes a grid of one block, still linked.
   - **A block that fits no cell** (turned `30°`, a rectangle turned `90°`, lying over a cell another block holds), a block whose pieces were recoloured on their own, and blocks past the 500-grid limit become ordinary loose pieces where they lie, counted as linked blocks that are now ordinary pieces. Nothing moves and no fabric changes.
6. **Borders, and sashing not adopted in step 5, stay loose pieces** (the rectangles version 1 laid for them, named "Border" or "Sashing"). Recognising them would be guessing: version 1 never recorded which pieces they were. Step 5 adopts only sashing that lies exactly where this version lays it round a grid of linked blocks.

A converted quilt opens directly in Quilt Designer and looks, prints and cuts as before, with one exception: a linked block that became ordinary pieces prints its templates' grain arrow along the quilt, not along the block.

---

## Examples

### Minimal empty `.quilt` file

```json
{
 "app": "quilt-designer",
 "version": 2,
 "name": "Untitled quilt",
 "quilt": {},
 "shapes": [],
 "fabrics": [],
 "blocks": [],
 "layout": {
  "centre": { "width": 36, "height": 36, "pieces": [], "grids": [] },
  "borders": []
 },
 "order": []
}
```

### A 2 × 2 grid of one two-part block, with sashing

One definition, `blk_two`, a `6″ × 6″` block of two `3″ × 6″` rectangles. A block grid lays it in 2 cells across and 2 down, with `1″` sashing between. The centre is `2 × 6 + 1 = 13″` each way. There are 11 pieces: 8 parts (2 in each of 4 cells) and 3 sashing strips. Only the cells' piece ids, the sashing's three slot ids and the drawing order are stored for them: no piece list.

```json
{
 "app": "quilt-designer",
 "version": 2,
 "name": "Two by Two",
 "quilt": {
  "background": "#fbfaf7",
  "seamAllowance": 0.25
 },
 "locked": false,
 "shapes": [
  {
   "id": "shp_half",
   "name": "Rectangle 3×6",
   "type": "rectangle",
   "params": { "w": 3, "h": 6 }
  }
 ],
 "fabrics": [
  { "id": "fab_cream", "name": "Cream", "kind": "color", "color": "#f3ead8" },
  { "id": "fab_navy", "name": "Navy", "kind": "color", "color": "#22344f" },
  { "id": "fab_grey", "name": "Sashing grey", "kind": "color", "color": "#c9c9c9" }
 ],
 "blocks": [
  {
   "id": "blk_two",
   "name": "Two halves",
   "width": 6,
   "height": 6,
   "parts": [
    { "id": "p1", "shapeId": "shp_half", "x": 1.5, "y": 3, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1, "fabricId": "fab_navy", "fill": {} },
    { "id": "p2", "shapeId": "shp_half", "x": 4.5, "y": 3, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1, "fabricId": "fab_cream", "fill": {} }
   ]
  }
 ],
 "layout": {
  "centre": {
   "width": 13,
   "height": 13,
   "pieces": [],
   "grids": [
    {
     "id": "grd_1",
     "left": 0,
     "top": 0,
     "block": "blk_two",
     "arrangement": "straight",
     "across": 2,
     "down": 2,
     "cells": [
      { "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_1", "p2": "pc_2" } },
      { "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_3", "p2": "pc_4" } },
      { "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_5", "p2": "pc_6" } },
      { "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_7", "p2": "pc_8" } }
     ],
     "plainFabric": null,
     "triangles": null,
     "sashing": {
      "width": 1,
      "fabric": "fab_grey",
      "cornerstones": false,
      "cornerFabric": null,
      "own": {
       "u:r0:c0": { "id": "pc_9" },
       "u:r1:c0": { "id": "pc_10" },
       "a:r0": { "id": "pc_11", "fabricId": "fab_navy" }
      }
     }
    }
   ]
  },
  "borders": []
 },
 "order": ["pc_1", "pc_2", "pc_3", "pc_4", "pc_5", "pc_6", "pc_7", "pc_8", "pc_9", "pc_10", "pc_11"]
}
```

What a reader works out from it:

- **The cells** lie row by row: cell 0 at `(0, 0)`, cell 1 at `(7, 0)`, cell 2 at `(0, 7)`, cell 3 at `(7, 7)`, each `6 × 6` (the block's size plus the `1″` sashing between).
- **Part `p1`** of cell 0 is a `3 × 6` rectangle centred at `(1.5, 3)` in navy, `p2` one centred at `(4.5, 3)` in cream. Cell 1's are at `(8.5, 3)` and `(11.5, 3)`.
- **The sashing** is three strips: `u:r0:c0`, a `1 × 6` strip centred at `(6.5, 3)` (laid as a `6 × 1` rectangle turned `90°`); `u:r1:c0`, centred at `(6.5, 10)`; and `a:r0`, a `13 × 1` strip across the full width, centred at `(6.5, 6.5)`. The first two take the sashing's `fab_grey`. The third has a `fabricId` of its own, so it is navy, whatever the sashing's `fabric` is.
- **The quilt** is `13 × 13`: no borders, so the centre's size.

### A border

A `2″` navy border round the quilt above adds one entry to `borders`. The quilt becomes `17 × 17`; the centre and its pieces keep their own coordinates, and are shifted by `(2, 2)` on the quilt. Its strips are the `left` and `right` strips `2 × 13`, and the `top` and `bottom` strips `17 × 2`:

```json
"borders": [
 {
  "width": 2,
  "fabric": "fab_navy",
  "own": {
   "left": { "id": "pc_12" },
   "right": { "id": "pc_13" },
   "top": { "id": "pc_14" },
   "bottom": { "id": "pc_15" }
  }
 }
]
```

with `"pc_12"` to `"pc_15"` added to `order`.

---

## Validating files with `quilt.v2.schema.json`

### In VS Code

Add this to your workspace or user `settings.json` to get hover descriptions, autocomplete, and live validation for every `.quilt` file:

```json
{
  "files.associations": {
    "*.quilt": "json"
  },
  "json.schemas": [
    {
      "fileMatch": ["*.quilt"],
      "url": "./quilt.v2.schema.json"
    }
  ]
}
```

You can also add `"$schema": "./quilt.v2.schema.json"` at the top of an individual `.quilt` file while editing it; Quilt Designer ignores the key when opening the file.

### From the command line

With Python (`pip install jsonschema`):

```bash
python3 -c '
import json, sys
from jsonschema import Draft202012Validator
schema = json.load(open("quilt.v2.schema.json"))
doc = json.load(open(sys.argv[1]))
Draft202012Validator(schema).validate(doc)
print("OK")
' my-quilt.quilt
```

### Rules outside JSON Schema

The schema checks each field's type, range, choices and pattern, and some rules between fields: a grid is a block grid (with `block`) or a pieced grid (with `cellWidth` and `cellHeight`, its `arrangement` `"pieced"`, and no copy or plain block in its cells); an on-point grid has no `sashing` and no plain block; any other grid has no `triangles`; no grid is `"centre"`; no grid, definition or part `id`, and no key of a copy's `ids` or of `onHand`, is `__proto__`, `constructor` or `prototype`; a border is under `500″` wide and its `own` holds its four strips; the keys of a sashing's and a setting triangles' `own` are slot keys; and `order` names no `id` twice. It also holds each length that is cut to at least `0.00005″` and each built-in size to its limit, a cell to one kind and that kind's fields, a `name` to a character that is not blank (as JavaScript's `trim()` counts blank), an `onHand` amount in any unit but `yard` to a whole number, and the indexes in a slot key to a grid's 100 blocks across and down. It cannot check these, which tools generating `.quilt` files should also uphold:

1. Unique piece `id` values across the whole quilt: the centre's loose pieces, cells' loose pieces, every copy's `ids`, every plain block, and every slot of a border, the sashing and the triangles. Unique `id` values within `shapes`, within `fabrics`, within `blocks`, within the centre's `grids`, and within each definition's `parts`.
2. Non-null `shapeId` and `fabricId` (and a node's `fabric`, `plainFabric`, `cornerFabric`) pointing to existing entries in `shapes` and `fabrics`; a part's `shapeId` and a grid's `block` always pointing to an entry.
3. Non-degenerate shape outlines: a drawn shape's `polygonArea(points) >= 1e-6` sq in, normalised to `minX = 0, minY = 0`; a built-in shape's sizes building a usable outline (3 to 1,000 points, each within ±100,000″). The schema limits each size on its own, but some sizes reach past ±100,000″ together, each under its limit (see [Built-in shape types](#built-in-shape-types)). Quilt Designer removes a shape without a usable outline, but keeps a drawn shape whose area is under `1e-6` sq in, and drawn `points` not normalised, as written (see step 1 of the repairs).
4. A grid's `cells` holding exactly the cells its counts and `arrangement` give (`across × down`, or `across × down + (across − 1) × (down − 1)` on point), a copy's `ids` holding every part of the definition and no other key, each copy turned so its block still covers its cell, and an on-point grid's block square.
5. Each sashing and setting-triangle `own` holding exactly one entry for every slot its node lays, and no other; `order` holding every piece `id` and no other. Quilt Designer drops an extra key or `id` silently (steps 10 to 12 of the repairs).
6. The quilt's whole side (the centre's plus twice the borders) at most `1000″`, and at most `MAX_LAID_PIECES` pieces whose `id` the file does not store.

The schema is stricter than the open in places: Quilt Designer opens some files it refuses, such as a piece with no `fabricId` key or a `fabricWidth` of `500`, and saves them as the schema asks, the first with `fabricId` `null` and the second as `120`, the width the cutting guide uses.
