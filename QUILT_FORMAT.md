# The `.quilt` File Format (v1)

A `.quilt` file is the project file saved and opened by Quilt Designer.

## At a glance

- **Plain text JSON:** Every `.quilt` file is UTF-8 JSON (`application/json`, formatted with 1-space indentation). You can inspect or edit one in any text editor.
- **Self-contained:** Your canvas size, shape library, fabric library (including embedded fabric photos), placed pieces, layout lock, and cutting-guide settings are all stored in a single file. Sharing or backing up the `.quilt` file keeps everything together with no separate image folder.
- **File size:** Quilts using only solid colours are a few kilobytes. Adding photo fabrics embeds each photo inline as a base64 JPEG (resized to at most 1600 px on its longest side), which makes the file larger.
- **Finished sizes in inches:** All measurements in the file are *finished* sizes in inches (no seam allowance). The cutting guide adds your seam allowance when working out cut sizes.
- **Machine-readable schema:** [quilt.v1.schema.json](quilt.v1.schema.json) is a Draft 2020-12 JSON Schema for editor autocomplete and automated validation.

## Contents

- [Top-level structure](#top-level-structure)
- [Coordinates, units and transforms](#coordinates-units-and-transforms)
- [Identifiers and references](#identifiers-and-references)
- [Quilt settings (`quilt`)](#quilt-settings-quilt)
- [Shapes (`shapes`)](#shapes-shapes)
- [Fabrics (`fabrics`)](#fabrics-fabrics)
- [Pieces (`pieces`) and print placement (`fill`)](#pieces-pieces-and-print-placement-fill)
- [Validation, repair and compatibility](#validation-repair-and-compatibility)
- [Examples](#examples)
- [Validating files with `quilt.v1.schema.json`](#validating-files-with-quiltv1schemajson)

---

## Top-level structure

| Field | Type | Required | Default | Purpose |
|---|---|---|---|---|
| `app` | `string` | Yes | — | Must be `"quilt-designer"`. Files without this are refused. |
| `version` | `integer` | Yes | — | File format version. Always `1`. |
| `name` | `string` | Yes | `"Untitled quilt"` | Quilt name shown in the top bar, download filename, and PDF/print captions. A name that is not text, or holds nothing but spaces or other blank characters, opens as `"Untitled quilt"`, silently; a name that is text is kept as written, spaces and all. |
| `quilt` | `object` | Yes | Default canvas & settings | Canvas size, grid/snapping, seam display, and cutting-guide settings. |
| `shapes` | `array` | Yes | `[]` | Shape library entries, in display order. |
| `fabrics` | `array` | Yes | `[]` | Fabric library entries, in display and cutting-guide order (A, B, C…). |
| `pieces` | `array` | Yes | — | Placed pieces on the canvas, in drawing order (index `0` at the back, last item in front). |
| `locked` | `boolean` | No | `false` | Layout lock state. When `true`, layout edits are blocked while fabric and print-placement changes still work. |
| `$schema` | `string` | No | — | Optional JSON Schema path for editors (e.g. `"./quilt.v1.schema.json"`). Ignored on open and omitted when re-saved. |

---

## Coordinates, units and transforms

- **Units:** Inches throughout. Quilt Designer rounds coordinates and generated shape vertices to 4 decimal places (`0.0001″`).
- **Canvas axes:** Origin `(0, 0)` is the **top-left corner** of the canvas; `+x` goes right and `+y` goes down. Pieces may sit outside `[0, quilt.width] × [0, quilt.height]` (the cutting guide warns about them and grows the quilt box to include them for backing, binding, and batting).
- **Shape axes:** Each shape's `points` live in shape-local inches, normalised so its bounding box starts at `(0, 0)` (`minX = 0`, `minY = 0`).
- **Angles:** Degrees **clockwise**. Quilt Designer normalises edited piece angles to `[0, 360)` rounded to 3 decimal places, though any finite angle (such as `-90`) is accepted on open. A shape's `angle` size is a corner of the shape, not a turn.

### Placing a piece on the canvas

A piece's `(x, y)` is the world position of its shape's **bounding-box centre** (not the top-left corner). For a shape with local bounding box width `w` and height `h`, each local vertex `(u, v)` maps to world coordinates in this order:

1. Centre the shape at the origin: `(u - w / 2, v - h / 2)`
2. Mirror and scale: `((u - w / 2) * flipX * scale, (v - h / 2) * flipY * scale)`
3. Rotate clockwise by `rotation` degrees around `(0, 0)`
4. Translate to `(x, y)`

### Placing a print inside a piece

For `kind: "image"` fabrics, the print repeats seamlessly across the piece. The tile size in inches is:

- `tileWidth = (fabric.widthIn || 6) * (fill.zoom || 1)`
- `tileHeight = tileWidth * (fabric.imgH / fabric.imgW)`

The print follows the piece's rotation (like real cut fabric) without being mirrored or resized when the piece itself is flipped or scaled: in piece-local space, the pattern origin sits at `(w / 2, h / 2)`, undoes the piece's flip and scale (`flipX / scale`, `flipY / scale`), then applies `fill.rotation` and `(fill.offsetX, fill.offsetY)`.

---

## Identifiers and references

- **Allowed format:** Every `id` (and every non-null `shapeId` / `fabricId`) must be 1–64 ASCII characters matching `^[A-Za-z0-9_-]{1,64}$`. Quilt Designer refuses any file with an ID outside this set.
- **Generated IDs:** Quilt Designer prefixes generated IDs with `shp_` (shapes), `fab_` (fabrics), `pc_` (pieces) and `blk_` (linked block definitions), but any string matching the pattern works.
- **Uniqueness:** IDs must be unique within `shapes`, within `fabrics`, and within `pieces`. The schema cannot check this, so it only says so in its descriptions; a shape, a fabric and a piece may share an ID, as each is looked up in its own list. A file that repeats an ID still opens: see [Validation, repair and compatibility](#validation-repair-and-compatibility).
- **Missing references:**
  - `piece.shapeId` may be `null` (or reference an ID absent from `shapes`). The piece is not drawn or counted in the cutting guide, and *Check before you cut* flags it.
  - `piece.fabricId` may be `null` (or reference an ID absent from `fabrics`). The piece is drawn in a neutral placeholder colour (`#e4ded3`) and listed under *No fabric yet*.

---

## Quilt settings (`quilt`)

### Canvas, appearance and snapping

| Field | Type | Default | Notes |
|---|---|---|---|
| `width` | `number` (`> 0`, `<= 1000`) | `36` | Finished canvas width in inches. UI controls allow `1″`–`400″`; a side over `1,000″` in a file opens as `1,000″`, with a notice. |
| `height` | `number` (`> 0`, `<= 1000`) | `36` | Finished canvas height in inches. Same range note as `width`. |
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

The guide also keeps what the quilter chooses in it, on the same `quilt` object and outside undo history. Each of these fields is optional, and is written only while it holds something: a quilt with nothing chosen has none of them, as files from Quilt Designer 0.4.2 and earlier have none. New quilt removes all four. Laying a sample quilt removes the ticks (`cutDone`) and the binding choice (`bindingFabricId`), and keeps what is on hand (`onHand`) and the sewing choice (`sewing`); Clear ticks in the guide removes the ticks alone.

| Field | Type | Purpose |
|---|---|---|
| `bindingFabricId` | ID string (`^[A-Za-z0-9_-]{1,64}$`) | The fabric the binding is counted in. Its strips become that fabric's last row in the guide and are added to its amount, the waste counted once on the sum, and the supplies table's Binding line says where it is counted. A fabric used for nothing else is listed after the quilt's own fabrics, so no other letter changes. The Binding line keeps its own amount instead when that fabric is counted in charm or layer cake squares, when `copies` is over `1`, or when the ID names no fabric in `fabrics`. Such an ID is kept as written, so the choice comes back with the fabric (an undo). |
| `onHand` | object, at most 500 entries: fabric ID → `{ "amount": number, "unit": string }` | What the quilter has of each fabric, typed under HAVE in the cutting guide; BUY and the guide's To buy section count from it. `unit` names the unit as a fabric's `boughtAs` does (`yard`, `fatQuarter`, `charm`, `layerCake`, `jellyRoll`), so the file has one name per unit: `yard`, never `yd`. `amount` is `0`–`1000`; in any unit but `yard` it is a whole number. A yard amount is counted to the ⅛ yd below it. An amount counts only while its unit is the one the guide counts that fabric in now; in another unit it is kept but not used, and typing an amount replaces it. An entry whose ID names no fabric in `fabrics` is kept, so it comes back with the fabric (an undo). |
| `cutDone` | object, at most 2,000 entries: row key → whole number | The rows of the cutting guide ticked as cut, each with the count the row had when it was ticked: its pieces, or the binding's strips. A row shows ticked only while its count is still that number; when the count has changed it shows unticked and says what it was. The keys are opaque text of at most 200 characters, each holding a `\|`: Quilt Designer makes them from the row's fabric, cut, hand and the seam allowance, and a reader must not parse them. A key no row has is kept and ignored, so a setting put back or an undo finds its ticks again. Each count is `1`–`1000000`. |
| `sewing` | object of up to three choices: `triangles` (`cut`, `sew`, `sewAndTrim`), `triangleSquares` (`twoAtATime`, `eightAtATime`, `oneAtATime`), `flyingGeese` (`fourAtATime`, `stitchAndFlip`) | How the cutting guide makes triangles: cut from squares, or sewn first (two at a time, eight at a time, one at a time, four at a time, stitch and flip), with squares cut exact or to trim to size. Quilt Designer writes only choices that are not the default (the first of each list), and omits the object when it is empty. A kind's choice is kept while `triangles` is `cut`, so choosing sew first again brings back the way chosen for triangle squares and flying geese. |

### Linked blocks (`blocks`)

A block laid many times can be kept **linked**: its drawing is stored once, as a **definition** in `quilt.blocks`, and each place it is laid on the quilt (a **placed block**) is written out as ordinary pieces, each carrying a `block` field that names its definition, its placed block and its part. Fabric and print placement stay on each piece. `blocks` is optional and written only while the quilt has a linked block, never as an empty list. Unlike the cutting guide's fields, it is part of the layout, and of undo history.

| Field | Type | Notes |
|---|---|---|
| `blocks` | array of 1–500 definitions | The quilt's linked blocks. |

A definition:

| Field | Type | Notes |
|---|---|---|
| `id` | Identifier | Unique among the definitions. Quilt Designer generates `blk_` IDs. |
| `name` | `string`, 1–60 characters, at least one not a space | The block's name, kept as written. |
| `width`, `height` | `number` (`> 0`, `<= 1000`) | The block's rectangle, in inches. |
| `parts` | array of 1–5,000 parts | The block's pieces, in drawing order. |

A part lies in its block as a piece lies on the canvas:

| Field | Type | Notes |
|---|---|---|
| `id` | Identifier | Unique in its definition. Quilt Designer writes `p1`, `p2` and so on, in drawing order. |
| `shapeId` | Identifier | A shape in `shapes`. |
| `x`, `y` | `number` (`-100000`–`100000`) | The centre of the part's bounding box, in inches from the block's top-left corner. |
| `rotation` | `number` | Clockwise degrees. |
| `flipX`, `flipY` | `-1 \| 1` | Mirrors, as a piece's. |
| `scale` | `number` (`> 0`, `<= 1000`) | Size multiplier, as a piece's. |

A linked piece's `block` is `{ "id": "<definition id>", "placed": "<placed id>", "part": "<part id>" }`. Quilt Designer writes placed IDs `b1`, `b2` and so on, a new one being `b` and one more than the largest number of up to 15 digits in use, passing over an ID already in use; any Identifier is accepted on open.

**Where a placed block lies.** Its place is not stored: it is read from any one of its pieces, with that piece's part. Let `q` be the part's centre less the block's centre, `(part.x - width / 2, part.y - height / 2)`, and `R(a)` the clockwise turn by `a` degrees that pieces turn by. Then the placement the piece implies is:

- flips `fx = piece.flipX * part.flipX` and `fy = piece.flipY * part.flipY`;
- angle `r = piece.rotation - fx * fy * part.rotation`, brought into `[0, 360)`;
- centre `c = (piece.x, piece.y) - R(r)(fx * qx, fy * qy)`.

Laying a part at a placement `{ c, r, fx, fy }` is the reverse: the piece goes at `c + R(r)(fx * qx, fy * qy)` (rounded to `0.0001″`), turned to `r + fx * fy * part.rotation` (brought into `[0, 360)`), with flips `(fx * part.flipX, fy * part.flipY)` and scale `part.scale`. For example, part `p1` of a `9″ × 9″` block, at `(1.5, 1.5)`, has `q = (-3, -3)`; laid at a placement centred on `(13.5, 4.5)` and turned `90°`, `R(90°)(-3, -3) = (3, -3)`, so its piece lies at `(16.5, 1.5)`, turned `90°`.

**Intact.** A placed block is intact when it has exactly one piece for each part of its definition, each on that part's shape, and every piece lies where the placement read from the piece of its first part puts it: centre within `0.01″` each way, angle within `0.01°` measured round the circle (`0.001°` and `359.999°` are `0.002°` apart), the same flips, and scale within `0.001`. Fabric does not count. Quilt Designer refuses an edit that would leave an intact placed block neither intact nor gone, so a linked block is moved, turned, mirrored and deleted whole.

**Opening.** The blocks are checked after every other repair, in four steps:

1. **Definitions.** Only the first 500 entries of `blocks` are read, and a `blocks` that is not a list is removed. A definition is kept whole or dropped whole. It is dropped when it is not an object; when its `id` is not an Identifier, is `__proto__`, `constructor` or `prototype`, or is already held by an earlier definition that was kept; when its `name` is not text as above; when `width` or `height` is not a number above `0` and at most `1000`; when `parts` is not a list of 1 to 5,000; or when any part is not an object, has an `id` that is not an Identifier, is one of those three names or is used twice in the definition, is on a shape not in `shapes`, has an `x` or `y` that is not a number within ±100,000, a `rotation` that is not a finite number, a flip other than `1` or `-1`, or a `scale` that is not a number above `0` and at most `1000`. Quoted numbers are not read as numbers here.
2. **Links.** A piece's own `block` field (`null` included) is removed, and counted, when it is not an object of exactly `id`, `placed` and `part`, each an Identifier, `placed` not one of the three names above; when its definition or part was not kept; or when the piece is not on the part's shape. A piece with no `block` field is plain, and counts nothing.
3. **Placed blocks.** The linked pieces are grouped by definition and placed ID. In each group every piece gives the placement it implies, and joins the earliest bucket whose first piece's placement agrees with its own (centres within `0.01″` each way, angles within `0.01°`, the same flips), or starts one. The buckets are taken most distinct parts first, then by their first piece's place in drawing order. In each bucket the earliest piece of each part stays linked, and when those cover every part and are intact they are a placed block: the first keeps the group's placed ID, and each later one is given a new one. Every other piece of the group loses its link, and is counted: the extra copies in a bucket, every piece of a bucket that lacks a part, and every piece of a set that is not intact. After this every placed block is intact.
4. **Definitions no piece links to** are removed, uncounted, and a `blocks` list left empty is removed.

The count is the number of pieces that lost their link: *"Opened with repairs: 1 piece unlinked from its block"*, or *"9 pieces unlinked from their blocks"*.

**Older versions.** Quilt Designer 0.4.2 to 0.6.0 open a quilt with linked blocks, draw and count every piece, and keep `blocks` and every `block` field when they save it. Their edits know nothing of links: a piece moved, resized or deleted there leaves its placed block broken, and a piece duplicated there is a second copy of its part; the next open here unlinks those pieces, with the notice. A whole block copied there opens here as a placed block of its own.

---

## Shapes (`shapes`)

Each entry in `shapes` is an outline kept in the shape library:

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | Identifier | Yes | Unique shape ID. |
| `name` | `string` | Yes | Name shown in the shape library and cutting guide. |
| `type` | `string` | Yes | One of the 22 built-in types below, or `"custom"`. |
| `params` | `object \| null` | Yes (built-in) | Sizes for the built-in `type`, or `null` when `type` is `"custom"`. |
| `points` | `[number, number][]` | Yes | 3 to 1,000 `[x, y]` vertices in shape-local inches, each coordinate within ±100,000″, normalised so `minX = 0` and `minY = 0`, with area `>= 1e-6` sq in. The polygon closes automatically from the last point back to the first. |

### How `type`, `params` and `points` work together

- **Drawing and export** always use `points` directly.
- **Editing a shape** opens the *Basic shape* tab if `type` is a built-in type whose sizes, as Quilt Designer reads them, build `points` corner for corner within `0.001″` in the same order from the same starting corner (pre-filled with those sizes), or the *Draw point to point* tab otherwise; saving from there stores the shape as `"custom"`.
- **Cutting guide recipes** check whether rebuilding the shape from `type` and `params` produces the same vertices as `points` (within `0.001″`). If they match, the guide uses the built-in ruler cutting recipe (where available). If they differ — or the built-in recipe gives no cut, or for `"custom"` shapes — the guide checks whether the outline is a 4-corner right-angled rectangle (within `0.5°` and `0.002″` opposite sides), a half diamond or a half hexagon (recognised by outline, like a rectangle, within `0.5°` and `0.002″` on the sides that must be equal; a half hexagon's long side is twice its short side within `0.004″`) and otherwise lists it as a template piece.

### Built-in shape types

All lengths are positive numbers in inches (`min 0.125` in the UI); `angle` is a number of degrees, not a length; `sides` and `points` are integers from `3` to `100`. Whenever Quilt Designer builds an outline from `params` (a new shape, an edit, or a repair on open) it rounds these two to a whole number and keeps them within `3`–`100`; an `angle` of `30`, `45` or `60` stays as it is (a quoted `"45"` is read as `45`) and any other `angle` becomes `60`. A stored shape whose `angle` does not build its `points` (`50` beside a 50° outline, say) is drawn from `points`: it is not read as `60`.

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
| `drunkardsPath` | `{ "size": 4, "r": 2.5 }` | 28 vertices (`size × size` square with `min(r, size)` curved cutout); template |
| `custom` | `null` | User-drawn or custom polygon; rectangle cut if 4 right corners, 30° strip cut if the outline is a half diamond, 60° strip cut if it is a half hexagon, else template |

---

## Fabrics (`fabrics`)

Each entry in `fabrics` is either a **solid colour** (`kind: "color"`) or a **print photo** (`kind: "image"`).

### Common fields

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | Identifier | Yes | Unique fabric ID. |
| `name` | `string` | Yes | Name shown in the fabric library, inspector, and cutting guide. |
| `kind` | `"color" \| "image"` | Yes | Selects solid colour vs. embedded image. |
| `boughtAs` | `string` | No | How the fabric is counted in the cutting guide: `"yard"`, `"fatQuarter"`, `"charm"`, `"layerCake"`, or `"jellyRoll"`. Omit for by-the-yard (default). |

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
| `dataUrl` | `string` | Yes | Base64 data URL (`data:image/<type>;base64,...`). Uploaded photos are resized to `<= 1600 px` on the longest side and encoded as `image/jpeg` (quality `0.88`); built-in sample prints are `256 × 256` `image/png`. |
| `imgW` | `integer` (`>= 0`) | Yes | Encoded image width in pixels. Write `1` or more: `0` is accepted on open only because Quilt Designer itself stores `0` for a picture several thousand times longer than it is wide, and such a print does not draw properly. |
| `imgH` | `integer` (`>= 0`) | Yes | Encoded image height in pixels. Same note as `imgW`. |
| `widthIn` | `number` (`> 0`) | Yes | Real-world width of fabric shown across the image, in inches (defaults to `8″` on upload; UI minimum `0.25″`). A value that is missing or does not read as a number above `0` opens as `6″`, silently; a quoted number is read as its number. |

---

## Pieces (`pieces`) and print placement (`fill`)

Each entry in `pieces` is one placed copy of a library shape:

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `id` | Identifier | Yes | — | Unique piece ID. |
| `shapeId` | `Identifier \| null` | Yes | — | ID from `shapes[]`, or `null`. |
| `fabricId` | `Identifier \| null` | Yes | — | ID from `fabrics[]`, or `null` (*No fabric yet*). |
| `x` | `number` (`-100000`–`100000`) | Yes | `0` | World X of the shape's bounding-box centre, in inches. A value past ±100,000″ in a file opens as `0`, with a notice. |
| `y` | `number` (`-100000`–`100000`) | Yes | `0` | World Y of the shape's bounding-box centre, in inches. Same range note as `x`. |
| `rotation` | `number` | Yes | `0` | Clockwise rotation in degrees about `(x, y)`. |
| `flipX` | `-1 \| 1` | Yes | `1` | Horizontal mirror before rotation (`1` normal, `-1` mirrored). |
| `flipY` | `-1 \| 1` | Yes | `1` | Vertical mirror before rotation (`1` normal, `-1` mirrored). |
| `scale` | `number` (`> 0`, `<= 1000`) | Yes | `1` | Uniform size multiplier applied to the shape (the Size box takes `5%`–`100,000%`, that is `0.05`–`1000`). A value over `1000` in a file opens as `1`, with a notice. |
| `fill` | `object` | No | `{}` | Optional print-placement overrides (ignored for solid fabrics). |
| `block` | `object` | No | — | The piece's link to a linked block, `{ "id", "placed", "part" }`, each an Identifier: the definition in `quilt.blocks`, the placed block and the part. Omitted for a piece that is not linked. See [Linked blocks](#linked-blocks-blocks). |

### Print placement (`fill`)

All fields are optional; newly created pieces store `{}`. A field is read as a number when the file opens, silently (a quoted `"2"` becomes `2`); one that does not read as a finite number is removed, so its default applies.

| Field | Type | Default | UI slider range | Purpose |
|---|---|---|---|---|
| `zoom` | `number` (`> 0`) | `1` | `0.25`–`4` (step `0.05`) | Multiplier on `fabric.widthIn`. |
| `rotation` | `number` | `0` | `0`–`359` (step `1`) | Clockwise print rotation relative to the piece, in degrees. |
| `offsetX` | `number` | `0` | `-12`–`12` (step `0.05`) | Horizontal print shift in inches. |
| `offsetY` | `number` | `0` | `-12`–`12` (step `0.05`) | Vertical print shift in inches. |

---

## Validation, repair and compatibility

When opening a `.quilt` file, Quilt Designer checks the file before replacing the open quilt:

- **Refused (open quilt stays untouched):**
  - Invalid JSON, missing or wrong `app`, non-array `pieces`, or an entry in `pieces` that is `null` or not an object.
  - Any `id`, non-null `shapeId`, or non-null `fabricId` that does not match `^[A-Za-z0-9_-]{1,64}$`.
- **Repaired on open, with a notice** (*"Opened with repairs: 1 shape rebuilt, 2 pictures missing (now grey), 1 quilt side reduced to 1,000″, 3 pieces put back"*). The notice names each count above 0, in this order: shapes rebuilt, shapes removed, pictures missing (now grey), fabrics removed, quilt sides reduced to 1,000″, pieces put back, pieces unlinked from their blocks.
  - **A shape without a usable outline.** `points` must be an array of 3 to 1,000 `[x, y]` pairs of unquoted finite numbers, each within ±100,000″. An outline with more than 1,000 points or a point past ±100,000″ is not usable. Otherwise a built-in `type` whose `params` is an object is redrawn from its `type` and `params` (missing or unusable sizes take the type's defaults, an `angle` other than `30`, `45` or `60` among them; `sides` and `points` are kept within `3`–`100`), and the repaired `params` and `points` are what the next save writes. A `"custom"` shape, an unknown `type`, or a rebuild that still gives no outline is **removed** from the library; its pieces stay in the file, are not drawn or counted, and *Check before you cut* flags them.
  - **A fabric that cannot be shown.** A fabric whose `kind` is neither `"color"` nor `"image"`, or an `"image"` fabric with a missing or unreadable base64 `dataUrl` or an `imgW`/`imgH` that is not a finite number `>= 0`, becomes a grey solid (`#bdbdbd`). It keeps its `id` and `name`, so its pieces keep their fabric; its other fields, `boughtAs` included, are dropped.
  - **A library that is not a list.** `shapes` or `fabrics` set to anything other than an array, `null`, or omitted opens as an empty library and counts as one entry removed. An entry in either list that is not an object is removed.
  - **An ID used twice in `shapes` or in `fabrics`.** A later entry with an ID an earlier one holds is removed, and counted once, as a shape or a fabric removed, whatever else would have been counted for it. For fabrics the first entry stays, grey if its picture cannot be shown. For shapes the first one that survives its repair stays, so a shape that cannot be drawn does not keep its ID from a later one that can. Pieces that use the ID use the one that stays, as the drawing already did.
  - **A side over 1,000″.** A `quilt.width` or `quilt.height` over `1000` opens as `1000`; each side counts once.
  - **A piece placed or sized far off.** A piece whose finite `x` or `y` is past ±100,000″ is put back at `0` on that axis, and one whose `scale` is over `1000` is put back at scale `1`. Each such piece counts once.
  - **A linked block pulled apart, or a link that cannot be used.** A piece loses its `block` field when the field is not a link of the right form, names a definition or part the open does not keep, or sits on a shape other than its part's; and when its placed block is not whole and intact, or it is a second copy of a part. It stays where it is, as a plain piece, and each piece unlinked counts once. This runs after every other repair: see [Linked blocks](#linked-blocks-blocks) for the four steps.
- **Repaired on open, silently:**
  - A piece whose `id` is already used by an earlier piece gets a new generated `pc_` ID that no other piece in the file holds. The first piece keeps the ID, and every piece keeps its place in the list and its other fields.
  - Quoted numbers on `quilt` sizes, grid/snap steps, cutting settings, and piece transforms (e.g. `"36"`) are converted to numbers.
  - Non-positive or non-numeric canvas/scale values fall back to defaults (`36`, `1`); non-finite `x`/`y`/`rotation` fall back to `0`; `flipX`/`flipY` become `-1` if `< 0`, else `1`.
  - A non-numeric `gridSize` or `snapStep`, or one under `1/64″` (`0.015625`), opens as the default (`1`, `0.5`).
  - Non-hex colours on `quilt.background`, `quilt.seamColor`, and solid `fabric.color` are replaced with `#fbfaf7`, `#2b2b2b`, and `#bdbdbd` respectively. A 3-digit colour is expanded, each digit doubled as written: `#fA0` opens as `#ffAA00`.
  - A `name` that is not text (a number, `true`, `null`, an object or an array), or holds nothing but spaces or other blank characters, opens as `"Untitled quilt"`. A `name` that is text with something in it is kept as written, not trimmed.
  - Each `fill` field (`zoom`, `rotation`, `offsetX`, `offsetY`) is read as a number, so a quoted `"2"` becomes `2`; one that does not read as a finite number is removed, so its default applies. Other fields of `fill` are kept.
  - An `image` fabric's `widthIn` that is missing or does not read as a number above `0` becomes `6`, the width the drawing already falls back to; a quoted number is read as its number. It is not removed: the schema requires it.
  - Out-of-range cutting settings are clamped or reset to defaults when the cutting guide runs.
  - A `quilt.bindingFabricId` that is not an ID string (a number, `""`, text with other characters, `null`) is removed. A quoted number such as `"123"` is an ID and stays text.
  - A `quilt.onHand` that is not an object (an array included) is removed. Of its entries only its own are read, in order, and an entry is dropped when its key is not an ID or is `__proto__`, `constructor` or `prototype`; when its `amount` is not an unquoted number from `0` to `1000`, or not a whole number in a unit other than `yard`; or when its `unit` is not one of the five `boughtAs` names (`yd` included). Each kept entry holds its `amount` and `unit` alone. The first 500 entries kept stay, and an `onHand` left with none is removed.
  - A `quilt.cutDone` that is not an object (an array included) is removed. Of its entries only its own are read, in order, and an entry is dropped when its key is over 200 characters, holds no `|`, or is `__proto__`, `constructor` or `prototype`, or when its value is not an unquoted whole number from `1` to `1000000`. The first 2,000 entries kept stay, and a `cutDone` left with none is removed.
  - A `quilt.sewing` that is not an object (an array included) is removed. Of its entries only its own are read: one whose key is not `triangles`, `triangleSquares` or `flyingGeese`, or whose value is not one of that choice's values or is its default, is dropped, and a `sewing` left with none is removed.
  - A definition no piece links to is removed, and so is a `blocks` list left empty; a whole block written twice under one placed id (an older version's paste) becomes a second placed block with the next free `b<n>` id. A definition that cannot be used is dropped without a count of its own: the links of its pieces are counted (above).
- **Forward compatibility:** Unrecognised properties on `quilt` are preserved across save/load, and an unrecognised `fabric.boughtAs` value is counted by the yard without being overwritten when you edit the fabric. A shape `type` the running app does not know is kept as written, drawn from `points` and cut from its outline; `angleDiamond`, `halfDiamond`, `quarterDiamond` and `halfHexagon` are not known to Quilt Designer 0.3.0 and earlier.
- **Generating files:** Always emit valid JSON matching [quilt.v1.schema.json](quilt.v1.schema.json) — unquoted numbers, valid hex colours, valid `points` outlines, and complete `image` fabric fields (`dataUrl`, `imgW`, `imgH`, `widthIn`) — so files open cleanly across versions.

---

## Examples

### Minimal empty `.quilt` file

```json
{
 "app": "quilt-designer",
 "version": 1,
 "name": "Untitled quilt",
 "quilt": {
  "width": 36,
  "height": 36
 },
 "shapes": [],
 "fabrics": [],
 "pieces": []
}
```

### Quilt with built-in and custom shapes, solid and print fabrics

```json
{
 "app": "quilt-designer",
 "version": 1,
 "name": "Nine-Patch Sample",
 "quilt": {
  "width": 12,
  "height": 12,
  "background": "#fbfaf7",
  "gridSize": 1,
  "snapStep": 0.5,
  "showGrid": true,
  "snapGrid": true,
  "snapPieces": true,
  "seams": true,
  "seamColor": "#2b2b2b",
  "seamAllowance": 0.25,
  "fabricWidth": 40,
  "wastePercent": 10,
  "backingOverage": 4,
  "bindingStripWidth": 2.5,
  "copies": 1
 },
 "shapes": [
  {
   "id": "shp_sq4",
   "name": "Square 4×4",
   "type": "square",
   "params": { "size": 4 },
   "points": [[0, 0], [4, 0], [4, 4], [0, 4]]
  },
  {
   "id": "shp_half_dia",
   "name": "Half diamond",
   "type": "custom",
   "params": null,
   "points": [[0, 0], [3.4641, 0], [1.7321, 1]]
  }
 ],
 "fabrics": [
  {
   "id": "fab_cream",
   "name": "Cream",
   "kind": "color",
   "color": "#f3ead8"
  },
  {
   "id": "fab_navy",
   "name": "Navy",
   "kind": "color",
   "color": "#22344f",
   "boughtAs": "fatQuarter"
  },
  {
   "id": "fab_dot",
   "name": "Polka dot",
   "kind": "image",
   "dataUrl": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
   "imgW": 256,
   "imgH": 256,
   "widthIn": 1,
   "boughtAs": "charm"
  }
 ],
 "pieces": [
  {
   "id": "pc_1",
   "shapeId": "shp_sq4",
   "x": 2,
   "y": 2,
   "rotation": 0,
   "flipX": 1,
   "flipY": 1,
   "scale": 1,
   "fabricId": "fab_navy",
   "fill": {}
  },
  {
   "id": "pc_2",
   "shapeId": "shp_sq4",
   "x": 6,
   "y": 2,
   "rotation": 90,
   "flipX": 1,
   "flipY": 1,
   "scale": 1,
   "fabricId": "fab_dot",
   "fill": {
    "zoom": 1.25,
    "rotation": 45,
    "offsetX": -0.5,
    "offsetY": 0.25
   }
  }
 ],
 "locked": false
}
```

---

## Validating files with `quilt.v1.schema.json`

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
      "url": "./quilt.v1.schema.json"
    }
  ]
}
```

You can also add `"$schema": "./quilt.v1.schema.json"` at the top of an individual `.quilt` file while editing it; Quilt Designer ignores the key when opening the file.

### From the command line

With Python (`pip install jsonschema`):

```bash
python3 -c '
import json, sys
from jsonschema import Draft202012Validator
schema = json.load(open("quilt.v1.schema.json"))
doc = json.load(open(sys.argv[1]))
Draft202012Validator(schema).validate(doc)
print("OK")
' my-quilt.quilt
```

### Rules outside JSON Schema

JSON Schema validates types, ranges, enums, and patterns, but cannot check a few cross-field invariants that tools generating `.quilt` files should also uphold:

1. Unique `id` values within `shapes`, within `fabrics`, and within `pieces`; and within `quilt.blocks` and within each definition's `parts`.
2. Non-null `piece.shapeId` and `piece.fabricId` pointing to existing entries in `shapes` and `fabrics`.
3. Non-degenerate shape outlines (`polygonArea(points) >= 1e-6` sq in, normalised to `minX = 0, minY = 0`).
4. For built-in shape types, `points` matching the polygon built from `type` and `params` within `0.001″`.
5. A piece's `block` names a definition in `quilt.blocks` and one of its parts, and the piece is on that part's shape.
6. Each placed block (definition and placed id) has exactly one piece for each part, laid as the placement read from its first part puts them, within `0.01″` and `0.01°`, flips equal and scale within `0.001`.
