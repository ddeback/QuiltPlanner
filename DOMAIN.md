# QuiltPlanner domain model

**Format 3 on development.** A quilt records how to build a top. All coordinates and dimensions use inches. The editor, saved file and production packet must describe the same patches.

## Ownership and invariants

The [review and verification record](REVIEW.md) lists the regression cases for these invariants.

| Concept | Owns | Must hold |
| --- | --- | --- |
| Project | Name, lock, settings, libraries and design | Each accepted edit applies to the revision it previewed. Storage and UI resources stay outside the design. |
| Shape and fabric | Geometry, print, direction and purchase properties | Stable project-local IDs. A saved library block is an independent snapshot. |
| Block definition | Finished size, local parts and construction | Part IDs are unique within the definition. Ordered units reference these IDs. A unit must agree with the geometry. Freeform blocks remain valid. |
| Block instance | Definition reference, turn, reflection and part-to-patch ID map | Each physical patch has its own ID. Changing the definition edits all linked instances. Detaching retains the placed patches independently. |
| Grid | Cell positions, dimensions, arrangement, feature span, sashing and setting triangles | One occupant per cell. A linked copy must fit the cell and permit its turn. A span covers otherwise empty cells and omits only internal sashing. |
| Border layer | Pattern, width, joins, corners and patch placements | Keep physical orientation and cut references per placement even when pieces share a cutting row. |
| Layout | Centre, grids, loose patches, borders and drawing order | Each visible patch occurs once in the order. A removed design cannot erase another cell's independent pieces. |
| Measurement | Finished and unfinished sizes, trim and ruler cuts | Scale source coordinates without cumulative rounding. Add two seam allowances once per axis. Round stock up only after establishing the trim target. |
| Production plan | Cuts, assembly order, sewn dimensions, fabric purchases | One plan for the whole quilt. Pool compatible stock by fabric. Exact-size claims need measured support. No separate per-block yardage totals. |

A cut has a stock size, a target after trimming, a seam allowance and any constraints on hand, grain and print direction. Pool physical work only when the relevant constraints agree. Reordering patches cannot change the stock needed. A checkmark belongs to the matching physical work and its count.

A half hexagon with short side *a* and seam allowance *s* needs a working strip height of *a*√3/2 + 2*s*. Its long cutting edge measures 2*a* + 2*s*√3. Purchase the stock strip rounded up to the next eighth, then trim to the working height before slicing. The long edge and the two 60° cuts determine the other three sides.

## Representation

Use plain records for saved data and immutable replacements for edited definitions, placements, shapes and fabrics. The store shares unchanged library records with undo history. Resolve current records by ID after edits. Domain operations validate the proposed result before the store installs it. The flattened canvas pieces and generated shapes are derived views, never a second editable design.

Keep construction relationships separate from part coordinates. Editing and assembly can use the ordered part IDs even after scaling. A change that breaks a relationship must invalidate it. Unsupported freeform geometry must never acquire invented sewing instructions.

Format 3 stores a mixed grid once. Its cells distinguish a linked copy, a plain patch, independent pieces and an empty position. Only Format 3 opens. Unsupported browser records stay unread and writes are held pending explicit replacement. Project-local references and imported library snapshots have different placement semantics.

## From design to sewn top

1. The layout owns precise local coordinates. A fabric-only edit preserves them even if the canvas shows rounded coordinates. Resizing scales the entire construction in those local frames. Use stored positions for placement, sewing and fabric calculations. Test readability at each placed scale before including a patch in Repeat or the finishing extent.
2. A linked cell owns its definition ID, patch IDs and copy orientation. The definition keeps part orientation local. Turning one copy leaves the other copies and their shared design intact. Apply local mirrors before turning. When editing a shared part, invert the copy transform to recover its local position. If the grid loses its default, a surviving linked cell of the right size can take its place. A pieced grid can keep plain and independent cells without any definition.
3. A draft lists equal units in row order. A compound block can specify rows with vertical stacks. A frame wraps a core and adds ordered pairs of side or end strips. Local references survive scaling and placement. The assembly chart resolves them to physical cuts.
4. Cutting chooses a method for each geometric unit. A unit may be pressed in its own rotated frame. Its internal seams and the boundary it presents to adjacent patches must both fit. A pattern too large to print needs precise manual drafting information for certification. Pressed edges establish the centre. Diagonal joins must agree along their full length, including where several short edges meet a longer one. A trim gauge measures the perpendicular cutting width. Yardage uses the larger stock width. Each plain layer must fit that centre or the preceding layer. Pieced bands must also fit their corners, and mitres retain tails for joining. The result is verified, mismatched or unmeasured. A supported measured size supplies assembly, binding and backing. A target search requires a verified fit.
5. The same slot and order checks protect edits, files and autosaves. Typed dimensions determine the outline. Saved blocks must be readable, including their photographs, before storage. An initial storage failure leaves the saved revision unknown and ordinary edits cannot release the write hold. Replacement retires pending fields and asynchronous work from the outgoing project. A photograph’s encoded bytes outlive temporary display failures.

## Curved seams

Measure a quarter circle and its matching Drunkard’s Path cutout at their placed radii. Apply turns, reflections and scale before checking the common region. Touching at a point, sharing a seam or overlapping by at most 0.01″ is allowed by the contact check. A deeper intersection is reported even if the canvas drawing hides it. Keep the same decision when the drawing order reverses. An overlap warning leaves both patches on the cutting list because the quilter may intend an appliqué.

## Acceptance checks

- Repeat a resize, export and reopen in both directions. Preserve original size, patch IDs, draft editing and assembly order.
- Reject an invalid turn before committing. Accepting then reopening an edit must not remove valid cells or require repair.
- Unlink a mixed-grid cell and delete the last default definition. Retain independent patches, their order and their cuts.
- Check each sample against its own geometry and instructions. Compare preview, committed and reopened production plans for the 48″ sampler, Sawtooth Star and Pinwheel.
