# The `.quilt` File Format (v3)

Quilt Designer reads and writes **Format 3 only**. Every project file must have `"app": "quilt-designer"` and the number `"version": 3`. The app refuses other versions without converting the file or replacing the open quilt.

## At a glance

- A `.quilt` file is UTF-8 JSON. Exports use one space per indentation level.
- The file includes the shape and fabric libraries, embedded photos, block drawings, layout, drawing order, lock and cutting settings. No separate image folder is needed.
- A block definition stores its parts once and can group them into [construction units](#construction-units). Each [linked cell](#cells) names its definition, placement and piece IDs. Different designs can share one grid.
- The layout stores a centre surrounded by borders. The app computes the finished quilt size and the flat list of placed pieces from this tree.
- Dimensions are finished inches. The cutting guide adds seam allowances.
- Use [quilt.v3.schema.json](quilt.v3.schema.json) for editor completion and validation. Also check the [rules outside JSON Schema](#rules-outside-json-schema).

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
  - [Construction units](#construction-units)
- [The layout (`layout`)](#the-layout-layout)
  - [Cells](#cells), [mixed grids](#mixed-grids) and [feature blocks](#feature-blocks)
  - [Sashing](#sashing), [setting triangles](#setting-triangles) and [borders](#borders)
- [Drawing order (`order`)](#drawing-order-order)
- [Limits](#limits)
- [Validation, repair and compatibility](#validation-repair-and-compatibility)
- [Examples](#examples)
- [Validating files with `quilt.v3.schema.json`](#validating-files-with-quiltv3schemajson)

---

## Top-level structure

| Field | Type | Required | Default | Purpose |
|---|---|---|---|---|
| `app` | `string` | Yes | — | Must be `"quilt-designer"`. Files without this are refused. |
| `version` | `integer` | Yes | — | Must equal the number `3`. A missing version or the string `"3"` is refused. |
| `name` | `string` | Yes | `"Untitled quilt"` | Quilt name for the top bar, download filename and print captions. |
| `quilt` | `object` | Yes | Default settings | Display, snapping and cutting-guide settings. Keep size in `layout` and block definitions in `blocks`. |
| `locked` | `boolean` | No | `false` | When true, the layout is locked. Fabric and print-placement changes still work. |
| `shapes` | `array` | Yes | — | Library shapes, in display order. |
| `fabrics` | `array` | Yes | — | Fabrics, in display and cutting-guide order (A, B, C…). |
| `blocks` | `array` | Yes | — | Definitions used by grids or their linked cells. |
| `layout` | `object` | Yes | — | The quilt's `centre` and `borders`. |
| `order` | `string[]` | Yes | — | Every placed piece ID exactly once, back to front. |
| `$schema` | `string` | No | — | Optional editor schema path, such as `"./quilt.v3.schema.json"`. Omitted on export. |

Write empty arrays as `[]`. Loose pieces belong in the centre or in independent cells. There is no top-level `pieces` array. See the [minimal file](#minimal-empty-quilt-file) for the complete structure.

---

## What is stored and what is worked out

| Stored in the file | Calculated when opening or editing |
|---|---|
| Library shapes and fabrics, block definitions and optional construction units | The shape outlines and transformed patch positions for each copy |
| The centre, loose pieces, grid positions, cell contents, sashing, setting triangles and borders | The positions and [layout shapes](#laid-pieces-and-layout-shapes) of plain blocks, strips, cornerstones, triangles and border patches |
| Piece IDs, fabric and print overrides, drawing order | A flat list of pieces ready to draw and count |
| Centre dimensions and border widths | The finished width and height of the quilt |

Add twice the sum of the side widths to the centre width and twice the sum of the end widths to the centre height. Keep the intermediate lengths at full precision. Round only the displayed outside dimensions to 0.0001″. See [Borders](#borders).

---

## Coordinates, units and transforms

- **Units.** Store source measurements and local positions in inches at their calculated precision. Render patch centres and generated outlines at 0.0001″. Never write a displayed position back over an unchanged source coordinate. Stock and trim calculations have their own precision.
- **A length that can be cut:** a block's side, a pieced grid's cell side, a sashing's or border's width and the centre's width and height must be at least `0.00005″`, the shortest length that rounds to above `0` at `0.0001″`. A shorter length rounds to zero and cannot be used (see [Validation, repair and compatibility](#validation-repair-and-compatibility)).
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

To reach quilt coordinates, add the frame's offset. A loose piece in the centre lands at `(x + s, y + e)`.

### Placing a print inside a piece

For `kind: "image"` fabrics, the print repeats seamlessly across the piece. The tile size in inches is:

- `tileWidth = (fabric.widthIn || 6) * (fill.zoom || 1)`
- `tileHeight = tileWidth * (fabric.imgH / fabric.imgW)`

The print follows the piece's rotation (like real cut fabric) without being mirrored or resized when the piece itself is flipped or scaled: in piece-local space, the pattern origin sits at `(w / 2, h / 2)`, undoes the piece's flip and scale (`flipX / scale`, `flipY / scale`), then applies `fill.rotation` and `(fill.offsetX, fill.offsetY)`. A piece laid by a copy of a block keeps its part's `fill` this way.

---

## Identifiers and references

All IDs and non-null references must match `^[A-Za-z0-9_-]{1,64}$`. Reserve `__proto__`, `constructor` and `prototype` in all ID namespaces. The name `centre` is reserved for the centre and the prefix `lay:` for generated [layout shapes](#laid-pieces-and-layout-shapes).

- **Library and layout IDs** are unique within each of `shapes`, `fabrics`, `blocks` and `layout.centre.grids`. Typical prefixes are `shp_`, `fab_`, `blk_` and `grd_`.
- **Part IDs** such as `p1` are local to a block definition. The definition's construction units and each copy's `ids` use these local IDs.
- **Piece IDs** such as `pc_1` are unique across the whole quilt. This includes loose pieces, copies' placed parts, plain blocks, sashing, cornerstones, setting triangles and border patches. Use these IDs in `order`.
- A block part must reference a library shape. The grid default and every linked cell must reference block definitions.
- A loose piece with a null or missing shape reference is skipped in drawing and cutting and flagged by *Check before you cut*. A null or missing fabric reference draws a neutral placeholder (`#e4ded3`) and appears under *No fabric yet*.

---

## Quilt settings (`quilt`)

The `quilt` object holds display, editing and cutting settings. The layout determines the finished size.

### Appearance and snapping

| Field | Type | Default | Notes |
|---|---|---|---|
| `background` | Hex colour | `"#fbfaf7"` | Canvas background (`#RGB` or `#RRGGBB`, case-insensitive). A `#RGB` colour opens as `#RRGGBB`, silently. |
| `gridSize` | `number` (`>= 0.015625`) | `1` | Grid line spacing in inches (UI minimum `0.25`; every 4th line is a major line). A value under `1/64″` in a file opens as the default. |
| `snapStep` | `number` (`>= 0.015625`) | `0.5` | Snap and arrow-key nudge increment in inches (UI choices: `1`, `0.5`, `0.25`, `0.125`). The inspector also displays a valid custom step until a preset is chosen. Arrow keys preserve that increment in the source coordinates. A value under `1/64″` in a file opens as the default. |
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

Fabric identifiers such as `off` and `mixed` are literal IDs wherever a fabric can be selected. Special picker options use values outside the identifier alphabet and cannot be written as fabric IDs.

The following choices are optional and stored outside undo history. Omit empty fields. Laying a sample quilt removes the ticks (`cutDone`) and the binding choice (`bindingFabricId`), and keeps what is on hand (`onHand`) and the sewing choice (`sewing`). Clear ticks removes only keys that match rows in the current guide, including changed counts. Methods that share the same cut key share one mark. Undo clear keeps the previous marks in memory until the next tick edit or the guide closes.

| Field | Type | Purpose |
|---|---|---|
| `bindingGrain` | `"straight" \| "bias"` (optional) | How binding is cut: straight grain strips across usable width of fabric (default, omitted), or continuous 45° bias-tube square(s) (`"bias"`). Any value other than `"bias"` is removed silently on open. |
| `bindingFabricId` | ID string (`^[A-Za-z0-9_-]{1,64}$`) | The fabric the binding is counted in. Its strips become that fabric's last row in the guide and are added to its amount, the waste counted once on the sum, and the supplies table's Binding line says where it is counted. A fabric used for nothing else is listed after the quilt's own fabrics, so no other letter changes. The Binding line keeps its own amount instead when that fabric is counted in charm or layer cake squares, when `copies` is over `1`, or when the ID names no fabric in `fabrics`. Such an ID is kept as written, so the choice comes back with the fabric (an undo). |
| `onHand` | object, at most 500 entries: fabric ID → `{ "amount": number, "unit": string }` | What the quilter has of each fabric, typed under HAVE in the cutting guide; BUY and the guide's To buy section count from it. `unit` names the unit as a fabric's `boughtAs` does (`yard`, `fatQuarter`, `charm`, `layerCake`, `jellyRoll`), so the file has one name per unit: `yard`, never `yd`. `amount` is `0`–`1000`; in any unit but `yard` it is a whole number. A yard amount is counted to the ⅛ yd below it. An amount counts only while its unit is the one the guide counts that fabric in now; in another unit it is kept but not used, and typing an amount replaces it. An entry whose ID names no fabric in `fabrics` is kept, so it comes back with the fabric (an undo). |
| `cutDone` | object, at most 2,000 entries: row key → whole number | The rows of the cutting guide ticked as cut, each with the count the row had when it was ticked: its pieces, or the binding's strips. A row shows ticked only when its key and count both match. Straight binding needs the same strip width and usable length. A joined cut needs the same seam, segment lengths, trim and number of pieces per join. A whole cut and a joined cut have separate marks. A trim key includes the precise target and distinguishes older marks rounded to thousandths. A directional trim can fix the print axis even when the starting blank is square. Recheck older marks that no longer appear. Changing between trimmed and as-cut sizes retires the previous checkmark. When only the count changes, the app shows the previous count beside the unticked row. The keys are opaque text of at most 200 characters, each holding a `\|`: Quilt Designer makes them from the row's fabric, cut, hand and the seam allowance, and a reader must not parse them. Template keys include stock dimensions and distinguish analytic arcs, registration marks and straight outline segments. Recheck earlier template ticks because they could refer to either an arc or its straight chords. A directional print fixes both axes. Free templates can share a drawing when it fits by turning or flipping the same outline. The guide rejects counts above 1,000,000 before saving. A key no row has is kept and ignored, so a setting put back or an undo finds its ticks again. Each count is `1`–`1000000`. |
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

- **A built-in shape stores its geometry in `type` and `params`.** The editor and reader share `typedShape` in [geometry.js](js/geometry.js). The canvas uses vertices rounded to four decimal places and normalised to `minX = 0, minY = 0`. Physical measurements reconstruct the design outline with `designShape` from the stored parameters before applying scale and placement. The vertex order and starting corner follow `buildShape`. Edits with contradictory points or unsupported parameters are refused. Use `"custom"` for an outline defined by its own vertices.
- **A `"custom"` shape's outline is its `points`**, as stored. A name-only edit keeps every coordinate at source precision. The drawing board applies its four-place precision when the outline changes.
- **Editing a shape** opens the *Basic shape* tab for a built-in `type` (pre-filled with its sizes), or the *Draw point to point* tab for a `"custom"` one; saving from the point-to-point tab stores the shape as `"custom"`.
- **Cutting guide recipes** use the built-in ruler cutting recipe for the built-in types that have one (see the table). For any other shape, and where the built-in recipe gives no cut, the guide checks whether the outline is a 4-corner right-angled rectangle (within `0.5°` and `0.002″` opposite sides), a half diamond or a half hexagon (recognised by outline, like a rectangle, within `0.5°` and `0.002″` on the sides that must be equal; a half hexagon's long side is twice its short side within `0.004″`) and otherwise lists it as a template piece.
- **A type or size this version does not know is not repaired.** A shape is read as saved by a newer version, and the **whole file is refused** ("This quilt was saved by a newer version of Quilt Designer: reload the page to get the newest version"), when:
  - its `type` is text that is neither `"custom"` nor one of the 22 types in the table; or
  - its `params` is an object holding a listed size this version cannot draw: an `angle` that is a number, or text that reads as one, other than `30`, `45` or `60` (`75`, `"75"` and `45.5` all refuse); or a `sides` or `points` that reads as a number above `0` and rounds to more than `100` (`100.6` and `"200"` refuse; `100.4` is kept as `100`).

  Anything else is not newer. A size that is missing, or does not read as a number, takes the type's default instead, and so does a `sides` or `points` of `0` or less (see Validation). A `type` that is not text never refuses the file: the shape opens as a drawn shape.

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

Some sizes reach past ±100,000″ together, each under its limit: an `angleDiamond` of side `57735` builds a usable outline only at `60°`, and a `star` whose `inner` is `70710` only with `4` points. The reader removes a shape with out-of-range vertices.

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

Each entry in `fabrics` is either a **solid colour** (`kind: "color"`) or a **print photo** (`kind: "image"`).

### Common fields

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | Identifier | Yes | Unique fabric ID. |
| `name` | `string` | Yes | Name shown in the fabric library, inspector, and cutting guide. A name that is missing or not text opens as `"Fabric"`, silently. |
| `kind` | `"color" \| "image"` | Yes | Selects solid colour vs. embedded image. |
| `boughtAs` | `string` | No | How the fabric is counted in the cutting guide: `"yard"`, `"fatQuarter"`, `"charm"`, `"layerCake"`, or `"jellyRoll"`. The library omits the default `"yard"`. Reading a project or placing a saved block treats explicit `"yard"` as the same stock unit as omission. Other text stays intact and counts as yardage. Opening a quilt discards non-text units. |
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
| `imgW` | `integer` (`>= 0`) | Yes | Encoded image width in pixels. Write `1` or more. A readable image with a zero dimension renders with a one-pixel minimum. |
| `imgH` | `integer` (`>= 0`) | Yes | Encoded image height in pixels. Same note as `imgW`. |
| `widthIn` | `number` (`> 0`) | Yes | Real-world width of fabric shown across the image, in inches (defaults to `8″` on upload; UI minimum `0.25″`). A value that is missing or does not read as a number above `0` opens as `6″`, silently; a quoted number is read as its number. |

An invalid image URL or unusable dimensions produce a grey solid while retaining the fabric’s valid purchase unit and direction.

The browser tries to decode each valid raster data URL on Open and when restoring autosave. A failed decode keeps the encoded photograph and all fabric settings. The app shows a grey placeholder and a retry notice. Edit the fabric or reopen the project to retry. Block import and picture export refuse an unavailable photo to avoid an incomplete copy.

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
| `exactCut` | `true` | No | Omitted | Preserve the placed dimensions before calculating stock and trim sizes. Patterned borders and on-point setting triangles supply this flag when laid out. An unlinked or copied piece and a block part retain it. |
| `fill` | `object` | No | `{}` | Optional print-placement overrides (ignored for solid fabrics). |

Keep `block` references on grids and linked cells. Unlinking a block replaces its linked cell with an independent cell containing loose `pieces`.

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

The `blocks` array holds up to 500 definitions. Each [linked cell](#cells) places one copy of a definition. Editing a part changes it in every linked copy.

| Field | Type | Notes |
|---|---|---|
| `id` | Identifier | Unique among the definitions. Quilt Designer generates `blk_` IDs. Reserve `__proto__`, `constructor` and `prototype`. |
| `name` | `string`, 1–60 characters, at least one not blank | The block's name, kept as written. |
| `width`, `height` | `number` (`>= 0.00005`, `<= 1000`) | The block's rectangle, in inches. Each side [can be cut](#coordinates-units-and-transforms). |
| `parts` | array of 1–5,000 parts | The block's pieces, in drawing order. |
| `construction` | optional object | How parts are grouped into [sewing units](#construction-units). |

A part is a [piece](#pieces-and-print-placement-fill) in the block's frame. Its `x` and `y` locate its bounding-box centre in inches from the block's top-left corner. Each part needs a unique local `id` and a `shapeId` in the library. Its `fabricId` and optional `fill` are shared by every linked copy.

Keep definitions referenced by any grid default or linked cell, including the default of a grid filled entirely with other designs. Unused definitions are dropped.

### Construction units

The optional `construction` object records unit membership independently of drawing order. Square drafts carry row order. Grouped blocks can specify their own join sequence. Both kinds contain an ordered `units` array. Each unit has a `type` and an ordered `partIds` array of **local part IDs**. Every part must occur exactly once. The parts themselves supply the geometry, fabric and print placement.

| Unit type | Parts | Where used |
|---|---|---|
| `square` | 1 square | Square draft |
| `hst` | 2 half-square triangles | Either form |
| `qst` | 4 quarter-square triangles | Either form |
| `geese` | 3 triangles forming flying geese | Grouped block |
| `split` | 3 triangles forming a split square | Grouped block |
| `patch` | 1 individual patch | Grouped block |

**Square draft.** Include `across`, an integer from 1 to 12. The block must be square. Write exactly `across × across` equal-size units in row order, starting at the top left. Within each triangle unit, start with the primary patch and list the others clockwise. For example, a block made from two half-square triangles has this `construction` object.

```json
{ "across": 1, "units": [{ "type": "hst", "partIds": ["p1", "p2"] }] }
```

**Grouped block.** Omit `across` for a list of compound units and individual patches. Include at least one compound unit. For example, a flying geese unit and a separate patch can be stored together.

```json
{
  "units": [
    { "type": "geese", "partIds": ["p1", "p2", "p3"] },
    { "type": "patch", "partIds": ["p4"] }
  ]
}
```

**Compound joins.** An optional `rows` array on a grouped block lists rows from top to bottom. Each row lists units from left to right. Use the first part ID of a unit as its reference. A list in place of a reference means join those units in a vertical stack first. For example, `[["a", ["b", "c"]], ["d"]]` describes a tall unit beside a stack, with one full-width row underneath. Every unit must occur once. Adjacent widths, heights, positions and the full block bounds must agree. Drawing order is independent.

**Framed construction.** Instead of top-level units, store `core` and a nonempty `layers` array. The core contains its orientation (`rotation`, `flipX`, `flipY`), its local `partIds`, and optional `construction` for a square draft or grouped block. Each layer references one or both opposing strip pairs by local part ID. `endsFirst` selects whether the top and bottom precede the sides. List layers from the core outward. Reframing extends this sequence. The outer block’s parts hold every patch exactly once. No strip is identified by its name alone.

The reader refuses invalid references, duplicate membership and inconsistent geometry. Resizing and framing must retain the construction or refuse the operation. An intentional part edit that breaks a relationship can leave a freeform design. Opening or pasting a freeform design preserves that choice.

---

## The layout (`layout`)

The quilt is a **centre** wrapped in **borders**, listed from the inside out. This example shows an empty `layout` object with a 13″ square centre.

```json
{
  "centre": { "width": 13, "height": 13, "pieces": [], "grids": [] },
  "borders": []
}
```

### Centre

| Field | Type | Notes |
|---|---|---|
| `width`, `height` | `number` (`>= 0.00005`) | The centre's size, in inches; each side [can be cut](#coordinates-units-and-transforms). The whole quilt's side (the centre plus twice the borders) is at most `1000`. UI controls allow `1″`–`400″` for the whole quilt. |
| `pieces` | array of [pieces](#pieces-and-print-placement-fill) | The centre's loose pieces, in the centre's frame. |
| `grids` | array of 0–500 grids | The grids of blocks in the centre. |

### Grids

A **block grid** uses a default definition for cell dimensions. A **pieced grid** specifies the dimensions directly. Each grid has one record in `layout.centre.grids`, including a [mixed grid](#mixed-grids).

| Field | Type | Notes |
|---|---|---|
| `id` | Identifier | Unique among the grids. Quilt Designer generates `grd_` IDs. Not `"centre"`. |
| `left`, `top` | `number` (within ±100,000) | The grid's top-left corner, in the centre's frame. |
| `block` | Identifier | Default definition of a block grid. Its width and height set the cell size. Omit on a pieced grid. |
| `cellWidth`, `cellHeight` | `number` (`>= 0.00005`, `<= 1000`) | A pieced grid only: the size of its cells; each [can be cut](#coordinates-units-and-transforms). Not stored on a block grid. |
| `arrangement` | `"straight" \| "turned" \| "alternate" \| "onPoint" \| "pieced"` | What Repeat or Change last laid. A block grid has one of the first four, a pieced grid `"pieced"`. The Repeat dialog shows it as two lists: **Setting** (Straight or On point) and **Layout** (Straight, Turned or Alternate). See below. |
| `across`, `down` | integer, `1`–`100` | The blocks across and down. |
| `cells` | array of cells | One per place, in laying order (see below). |
| `span` | optional object | For a [feature block](#feature-blocks), identifies the top-left cell and the number of spaces it covers across and down. |
| `plainFabric` | `Identifier \| null` | Default fabric for plain blocks, including plain blocks in a pieced grid. |
| `triangles` | object `\| null` | An on-point grid: its setting triangles (`{ "fabric", "own" }`). `null` means none (they were deleted), and is the only value for any other grid. |
| `sashing` | object `\| null` | Sashing between the cells (`{ "width", "fabric", "cornerstones", "cornerFabric", "own" }`). `null` for none. An on-point grid has none. |

The `arrangement` records the setting and layout last chosen in the editor. Both `turned` and `onPoint` require a square default block. Each linked cell records its actual rotation and flips, even when they follow the selected layout.

### Cells

Write one entry for each place. Indexes start at zero.

- Straight, turned, alternate and pieced grids have `across × down` cells, row by row from the top left.
- An on-point grid has `across × down + (across − 1) × (down − 1)` cells. Between each pair of full rows of `across` cells, insert a row of `across − 1` cells.

Each cell has a required `kind`. Include exactly the fields listed for that kind.

| `kind` | Other fields | Meaning |
|---|---|---|
| `"linked"` | `block`, `copy`, `ids` | A copy of a named definition in a block grid. Include `block` even if it equals the grid default. |
| `"plain"` | `plain` | One rectangle filling the cell. Its entry requires an `id` and may override `fabricId` and `fill`. Allowed in every arrangement except `onPoint`. |
| `"independent"` | `pieces` | A nonempty array of loose [pieces](#pieces-and-print-placement-fill) in the cell's frame. Each has its own shape, placement and fabric. |
| `"empty"` | None | No pieces. Keep the entry so every following cell retains its index. |

This example `cells` array uses all four kinds with the definition and fabrics from the [two-by-two example](#examples). The definition `blk_two` has parts `p1` and `p2`. Only the placed IDs `pc_1` through `pc_4` appear in `order` for these cells.

```json
[
  { "kind": "linked", "block": "blk_two",
    "copy": { "rotation": 90, "flipX": 1, "flipY": 1 },
    "ids": { "p1": "pc_1", "p2": "pc_2" } },
  { "kind": "plain", "plain": { "id": "pc_3", "fabricId": "fab_navy" } },
  { "kind": "independent", "pieces": [
    { "id": "pc_4", "shapeId": "shp_half", "fabricId": "fab_cream",
      "x": 1.5, "y": 3, "rotation": 0, "flipX": 1, "flipY": 1, "scale": 1 }
  ] },
  { "kind": "empty" }
]
```

A linked cell's `ids` must map **every part of its own definition** to one unique piece ID, with no extra keys. Its `copy` must contain a numeric `rotation` and two flips, `flipX` and `flipY`, each `1` or `-1`. Check the angle against that cell's definition. Square blocks allow multiples of 90°, other rectangles multiples of 180°. On point, use a square block at 45° plus a multiple of 90°. The angle tolerance is 0.01°. The square test allows a side difference of 0.01″.

**Where a cell lies.** A regular cell's box is its block's own size, `cellW × cellH` (a block grid's definition, or a pieced grid's `cellWidth`/`cellHeight`), unturned. With `gap` the sashing's `width` (or `0`):

- Row by row: cell `(row, col)` has its top-left corner at `(left + col × (cellW + gap), top + row × (cellH + gap))`.
- On point (the block is square, side `w`, and `d = w × √2`): the `across` blocks of row `r` are centred at `(left + (i + ½) × d, top + (r + ½) × d)` for `i` from `0` to `across − 1`; the `across − 1` blocks between row `r` and row `r + 1` are centred at `(left + i × d, top + (r + 1) × d)` for `i` from `1` to `across − 1`. Each is turned `45°`. The grid is `across × d` wide and `down × d` high.

A cell's place is its row and column (or its place in the on-point lattice), not its position in the list: when the counts change, cells keep their contents by place.

**A copy's pieces.** A copy lays each part of the definition. For a [feature block](#feature-blocks), use the entire spanned rectangle as the cell box. Let `(cx, cy)` be the centre of the cell's box, `r`, `fx`, `fy` the copy's `rotation`, `flipX` and `flipY`, and `q = (part.x − w / 2, part.y − h / 2)` the part's centre from the block's centre (`w`, `h` the block's size). With `R(a)` the clockwise turn by `a` degrees, the part's piece has:

- centre `(cx, cy) + R(r)(fx × qx, fy × qy)`, rounded to `0.0001″` only for display;
- rotation `r + fx × fy × part.rotation`, rounded to `0.001°` and brought into `[0, 360)`;
- flips `(fx × part.flipX, fy × part.flipY)`, and scale `part.scale`;
- the part's `shapeId`, `fabricId` and `fill`.

Calculate each part directly from the precise cell placement and the definition. Round the displayed result only after transformation. Never derive a later part’s pose from a displayed earlier patch. The piece’s `id` comes from the copy’s `ids` entry for that part.

**A plain block** is a rectangle the cell's size, centred on the cell. **Loose pieces of a cell** lie at their `x`, `y` from the cell's top-left corner.

### Mixed grids

A mixed grid stores different linked designs directly in its `cells`. Editing a definition changes only copies that name it. Changing the grid's default leaves each stored link unambiguous. The grid has one origin, one sashing layout and one entry toward the 500-grid limit. A `members` field is invalid.

In the [48″ sampler](examples/Mixed-sampler-48.quilt), `grd_sampler_24` has Churn Dash (`blk_sampler_6`) as its default. Cell 1 names Sawtooth Star (`blk_sampler_29`) directly. Its top-left corner is at `(14, 0)` in the centre, one 12″ block plus 2″ of sashing from the left. The 4″ border is outside this frame.

Each linked definition must match the cell's finished width and height, except for a [feature block](#feature-blocks). Compare unrounded lengths `a` and `b` in inches with a tolerance of `1e-9 × max(1, a, b)`. This keeps equivalent fractional and decimal measurements together as the quilt scales.

### Feature blocks

A straight or turned grid can hold one larger linked block. For example, `"span": {"index": 0, "across": 2, "down": 2}` covers the top-left four spaces. The index starts at zero in row order. The rectangle must fit inside the grid and cover at least two cells.

Keep the original grid dimensions, default block and full cell count. Store the larger block as a `"linked"` cell at `span.index`. Every other covered cell must be `{"kind": "empty"}`. The larger definition's width equals the sum of the covered cell widths and their internal gaps. Apply the same calculation vertically. Two 12″ cells separated by 2″ require a 26″ finished block.

If the grid has sashing, it must use cornerstones. Omit strips and cornerstones strictly inside the span from `sashing.own`. A 2 × 2 span removes two upright strips, two crosswise strips and one cornerstone. Retain the original slot keys around the rectangle. A span with an invalid rectangle, incompatible anchor, occupied covered cell or incorrect sashing slots is refused.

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

Display each centre at `0.0001″` precision. Keep the calculated positions for measuring and sewing. There are `2 × (across − 1) + 2 × (down − 1)` side triangles and `4` corner triangles.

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

A pieced layer uses `sawtooth`, `geese`, `checkerboard`, `keys` or `diamond`, with direction `clockwise` or `counterclockwise`. Both inside lengths must hold a whole number of repeats. Corner squares use keys `topLeft`, `topRight`, `bottomLeft` and `bottomRight`. The other keys have the form `side:unit:part` with zero-based indexes. Each patch has its own id and can override the layer fabric.

The dialogs take `½″`–`24″` for each width. Resize can scale either outside this range. Both strip pairs must leave room for the centre within the quilt's `1000″` limit on each side.

Each border surrounds a rectangle of size `W × H`. Let `w` be the side width and `e` the end width, defaulting to `w`. Compute `fullW = W + 2w` and `fullH = H + 2e` and use those unrounded values for the next layer, regardless of style. For a 12″ square with two 1.00002″ layers, the precise outside length is 16.00008″ and the displayed length is 16.0001″.

Scale the centre and every layer by the same factor. Round the final outside dimensions to four decimal places. For example, resizing a 48″ sampler to 50″ leaves a 4⅙″ border and a 41⅔″ centre. Ten sawtooth repeats fit across that centre. Rounding the unit width to 4.1667″ before the fit check would incorrectly reject the quilt. Files that rely on rounding an intermediate length to conceal a partial repeat can fail this check.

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

For both corner styles, round positions to `0.0001″` only for display. Use the layer dimensions above for sizes. See [Laid pieces and layout shapes](#laid-pieces-and-layout-shapes).

### Laid pieces and slots

Every piece the layout lays has a **slot**, a place named in its node's own terms, never by a list index. A slot keeps its piece's `id`, and its own `fabricId` or `fill` when a quilter chose one for that piece.

| Piece | Where its `id` lives | Slot key |
|---|---|---|
| A copy's part | the cell's `ids`, by part id | — |
| A plain block | the cell's `plain` | — |
| A pieced border patch | the border’s `own` | `side:unit:part` or a corner name (see [Borders](#borders)) |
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

Opening or editing requires an exact match between the IDs of physical patches and the drawing order. A missing, unknown or repeated ID causes refusal. Reordering patches can change which fabric shows on top.

---

## Limits

| What | Limit |
|---|---|
| Block definitions | 500 |
| Parts in a definition | 5,000 |
| Grids in the centre, counting each [mixed grid](#mixed-grids) once | 500 |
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
| `MAX_LAID_PIECES` for edits that add pieces | 10,000 |

The editor refuses additions that would exceed 10,000 placed pieces. A larger quilt with complete references can still open. The reader checks the number of missing cells and pieces without stored IDs before expanding the layout. It refuses more than 10,000 of these, even if a later check would remove some. Pieced borders also have a combined limit of 10,000 patches. Always supply the complete cell list, part maps and slot IDs.

---

## Validation, repair and compatibility

The app checks a file before replacing the open quilt. **Only Format 3 is supported.** A project with a different or missing version, including a quoted `"3"`, is refused with “This app opens only Format 3 quilt files.” The same rule applies when reading files for the block library. Changing the version number alone cannot make an incompatible file valid.

### When the file is refused

- Invalid JSON, an incorrect `app`, missing or non-array `shapes` or `fabrics`, a missing centre object, or a missing or non-array `blocks`, `order`, `layout.borders`, `layout.centre.pieces` or `layout.centre.grids`. Write all required arrays even when they have no entries.
- Unreadable library or loose piece IDs, or an unsupported [shape type or listed size](#how-type-params-and-points-work-together).
- Invalid grid placement. Examples include the wrong number of cells, an unknown or contradictory cell kind, a linked cell without its own definition ID, incomplete part maps, invalid turns or flips, incompatible block sizes and broken feature spans.
- Missing, repeated or unknown IDs in [drawing order](#drawing-order-order).
- Incorrect generated slot keys, missing or reused patch IDs, incomplete drawing order, invalid frame or row references, duplicate definition IDs, invalid sewing units, an unreadable block part, or a change that would remove a grid or border, discard sashing or change the setting.
- A pieced border that cannot fit the inside dimensions, or a layout exceeding the [expansion limits](#limits).

### What can be repaired

Some damaged Format 3 records can still open. Keep the original file and review any repair notice before cutting. The reader can make the following changes.

| Area | Handling |
|---|---|
| Shapes | Build typed outlines from sizes. Remove unusable outlines and reserved `lay:` shapes. Keep the first usable entry for each library ID. |
| Fabrics | A malformed image record may require a grey replacement. A temporary display or decoding failure preserves the encoded photograph. A later reload can render it again. |
| Pieces | Fall back to `1` for invalid scales and `0` for out-of-range coordinates. Clean print placement as described under [`fill`](#print-placement-fill). |
| Blocks | Drop unused definitions. A project that would lose block parts or a placed grid is refused. |
| Centre and borders | Refuse loss of borders and reduce an oversized centre to fit the 1,000″ limit. Omit redundant `endWidth` values on save. |
| Settings | Supply defaults for missing settings. Expand three-digit hex colours. Use `"Untitled quilt"` for a missing, non-text or blank name. The cutting guide applies its ranges on use and export. |

A repair notice counts losses such as missing pictures. Default settings may be applied silently.

### Browser storage

A downloaded file contains all its fabrics. Browser storage keeps a separate project record and fabric records. The IndexedDB database version and the saved project's `version` are independent. An unsupported project record stays untouched and autosave is disabled to prevent overwriting it. A database upgrade does not convert projects.

If another tab blocks the database upgrade, close that tab and reload. Tabs check the saved revision before writing and pause autosave if another tab saved first. Use *Save quilt file* to keep unsaved work in a tab whose autosave has paused.

---

## Examples

### Minimal empty `.quilt` file

```json
{
 "app": "quilt-designer",
 "version": 3,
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

The `blk_two` definition draws a 6″ square from two 3″ × 6″ rectangles. Four linked cells share that drawing. A 1″ gap between rows and columns makes a 13″ square centre. The eight placed parts and three sashing strips have eleven distinct IDs in `order`.

```json
{
 "app": "quilt-designer",
 "version": 3,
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
      { "kind": "linked", "block": "blk_two", "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_1", "p2": "pc_2" } },
      { "kind": "linked", "block": "blk_two", "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_3", "p2": "pc_4" } },
      { "kind": "linked", "block": "blk_two", "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_5", "p2": "pc_6" } },
      { "kind": "linked", "block": "blk_two", "copy": { "rotation": 0, "flipX": 1, "flipY": 1 }, "ids": { "p1": "pc_7", "p2": "pc_8" } }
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

To add a 2″ navy border, replace the empty `borders` array above with the following array and append `"pc_12"` through `"pc_15"` to `order`. The quilt becomes 17″ × 17″. The centre shifts by `(2, 2)` and its pieces keep their local coordinates.

```json
[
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

---

## Validating files with `quilt.v3.schema.json`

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
      "url": "./quilt.v3.schema.json"
    }
  ]
}
```

You can also add `"$schema": "./quilt.v3.schema.json"` at the top of an individual `.quilt` file while editing it; Quilt Designer ignores the key when opening the file.

### From the command line

With Python (`pip install jsonschema`):

```bash
python3 -c '
import json, sys
from jsonschema import Draft202012Validator
schema = json.load(open("quilt.v3.schema.json"))
doc = json.load(open(sys.argv[1]))
Draft202012Validator(schema).validate(doc)
print("OK")
' my-quilt.quilt
```

### Rules outside JSON Schema

The schema checks field types, limits, required keys, legal cell kinds and many relationships within a record. A generator should also check the project as a whole.

1. Enforce [ID uniqueness](#identifiers-and-references) and resolve references to library entries, block definitions and local part IDs. Check that `order` includes each placed piece exactly once.
2. Check the built-in shape outlines against the coordinate limits. Normalise custom outlines to `minX = minY = 0` and require at least `1e-6` square inches of area.
3. If [construction units](#construction-units) are present, verify geometry, membership and order. Every local part must be used exactly once. A square draft needs exactly `across²` units.
4. Check each grid's place count and each linked cell's dimensions, pose and part map against its own definition. For a [feature block](#feature-blocks), also check the rectangle, its anchor and the remaining covered cells.
5. Generate the slots for sashing, setting triangles and borders. Compare each `own` map against exactly those keys. Check the fit of pieced border repeats at full precision.
6. Check the complete quilt dimensions and [piece limits](#limits).

The schema describes what to write. The app also performs [repairs](#what-can-be-repaired) on some damaged records. Use both schema validation and a test open when generating files.
