# Quilt Designer

A browser-only tool built for a family of experienced quilters and open to anyone on the public site: draw a quilt from shapes and fabrics, then get a cutting guide that says what to cut and how much fabric to buy.

## Language

### The quilt

**Quilt**:
The whole design: a canvas, the pieces placed on it, and the shape and fabric libraries they draw on.
_Avoid_: Project, document

**Quilt file**:
A quilt written to a `.quilt` file on the quilter's device, to keep, share or open again.
_Avoid_: Project, project file, save file

**Saved quilt**:
The copy of the open quilt that the browser keeps by itself, so the quilt is still there next time.
_Avoid_: Project, autosave (as a noun), draft

**Canvas**:
The rectangle the quilt is drawn in, with a width and a height in inches: the finished size of the quilt top.
_Avoid_: Board, sheet, page

**Shape**:
An outline with no position and no fabric. The shape library keeps the quilter's shapes. Border and sashing strips, cornerstones, plain blocks and setting triangles are cut from shapes worked out from their sizes, which stay out of the library; Unlink gives the pieces it frees shapes in the library, adding any it lacks.
_Avoid_: Template (that is a way of cutting), block

**Piece**:
One placed copy of a shape: a position, rotation, mirroring, scale, a fabric and a print placement.
_Avoid_: Patch, tile, instance

**Mirror**:
To turn a piece over, left to right or top to bottom. What mirroring does to how the piece is cut is its hand.
_Avoid_: Flip (the code's name), reflect

**Fabric**:
An entry in the fabric library: a plain colour or a print made from a photo.
_Avoid_: Material, swatch, colour (when a print is possible)

**Colorway**:
One coloring of the quilt: a list of fabric swaps, each "this fabric becomes that one", applied to every piece that uses it. The quilt's layout is the same in every colorway; a colorway never gives two pieces of one fabric different fabrics.
_Avoid_: Color path, color scheme, version, copy of the quilt

**Sample print**:
A print the app draws itself and puts in a new quilt's fabric library, to try before adding photos.

**Print placement**:
How a print sits inside one piece: zoom, rotation and offset.
_Avoid_: Fill (the code's name), texture

**Layout**:
Everything about where pieces are and what shape they have: the pieces' positions, rotations, mirroring, scales and drawing order; the grids, with their linked blocks, plain blocks, setting triangles and sashing; the borders; the shapes; and the canvas size. Fabrics and print placement are not layout. The Layout list of Repeat as a block (Straight, Turned, Alternate) is narrower: how one grid's blocks are turned or alternated.
_Avoid_: Arrangement, design

**Layout lock**:
A state of the quilt in which the layout cannot change, while fabrics and print placement still can.
_Avoid_: Freeze, read-only

**Quilt edit**:
One change to the quilt that the quilter asked for, undone as a single step. A layout edit is a quilt edit that the layout lock refuses.
_Avoid_: Mutation, operation, action

**Sample quilt**:
A ready-made quilt the app lays out on an empty canvas, to explore before drawing one.
_Avoid_: Demo, example, template

**Pattern**:
A published design for a quilt. Import pattern reads a picture of one, laid out on a grid, into pieces.
_Avoid_: Pattern for the design printed on a fabric (that is a print)

**Repair**:
A change the app makes to a damaged quilt as it opens so that it can be shown, and tells the quilter about: a shape rebuilt or removed, a fabric turned grey.
_Avoid_: Fix, migration, recovery

**Block**:
A rectangle of pieces repeated across a quilt, bounded by sashing, other blocks or the canvas edge. A repeating group with any other outline, such as a cube of Tumbling Blocks, is not a block.
_Avoid_: Block for a non-rectangular repeat, unit

**Linked block**:
A block laid many times from one drawing: a change to a piece of one (its fabric, place, turn, size, or deleting it) changes that piece in all. A whole block stays in its grid of linked blocks: turning or mirroring it changes only that block, where it still fills its place, and it moves only with the whole grid. The quilt file keeps the drawing once and each block as a place in its grid.
_Avoid_: Copy, instance, clone (Copies is the cutting guide's Make setting)

**Grid**:
Blocks laid across and down as one, with what is laid among them: the linked blocks Repeat as a block lays from one drawing, with their plain blocks, setting triangles and sashing, or drawn pieces that Add sashing sorts into blocks and spreads apart. A grid moves as one: Select the whole grid, then drag. Not the grid of lines on the canvas that pieces snap to: the app names that one through its settings (Show grid, Grid size, Snap to grid) and as the grid pieces stay on. It calls a grid of blocks a grid, its grid, the whole grid or a grid of blocks, heads the side panel's Grid section with it, and names one in the open notice by its block ("Star grid removed").
_Avoid_: Block grid

**Plain block**:
A block of one fabric, the size of the linked blocks it lies among, that Repeat as a block lays between them when its Layout is Alternate with plain blocks. It stays where its grid lays it; Change blocks gives every plain block of the grid one fabric.
_Avoid_: Alternate block, setting square, solid block

**Unlink**:
Turn linked blocks back into plain pieces, so each can be changed on its own. Blocks unlinked from a grid that stays keep their place in it and move with it. Unlinking a whole grid of linked blocks, or its sashing, turns everything the grid lays (blocks, plain blocks, setting triangles, sashing) into plain pieces where they lie; unlinking a border does the same to that border and every border inside it, while the borders outside stay borders. Nothing moves and no fabric changes.
_Avoid_: Detach, explode, ungroup

**On point**:
Blocks turned 45° so their corners point up, down and to the sides, with setting triangles filling the edges.
_Avoid_: Diagonal set, diamond layout

**Setting triangle**:
A triangle that fills the edge of an on-point quilt. For straight grain along the outside, cut a side square on both diagonals or a corner square on one diagonal. Four-at-a-time triangle squares have bias edges. Support them while you sew and press.
_Avoid_: Filler triangle, edge triangle

**Border**:
Four strips round the edge of the quilt: the sides first, then the top and bottom the full width, with butted corners. Each new border goes round the borders already there, and the quilt grows by twice its width each way. A border has one fabric, and each strip can take one of its own.

**Sashing**:
Strips of fabric between blocks.

**Cornerstone**:
A square where two sashing strips cross.

**Change**:
To alter a border, the sashing or a grid of linked blocks after it is laid, in the dialog that laid it, opened again and filled in: Change border, Change sashing or Change blocks. The side panel offers it for the selected pieces, the Quilt panel for every one. The same dialog removes a border or the sashing. Its Unlink… turns a border, with the borders inside it, or a grid of linked blocks, with its sashing, into plain pieces where they lie; sashing laid between drawn pieces has no Unlink, and Remove sashing gives the pieces back. One Change is one quilt edit; while the layout is locked it changes only fabrics.
_Avoid_: Edit (any quilt edit), modify, Resize (that scales the whole quilt)

### Cutting

**Seam allowance**:
The extra fabric on each cut edge that disappears into the seam.

**Finished size**:
The size of a piece as it appears in the sewn quilt.

**Cut size**:
The size to cut from fabric: the finished size plus seam allowance, rounded up to the next ⅛″.

**Recipe**:
How one shape at one scale is cut: as a rectangle, as a square cut on the diagonal, from a strip, or with a template.
_Avoid_: Method, rule

**Template piece**:
A piece too irregular for a ruler, cut round a printed template.

**Template**:
A full-size outline of one template piece at one scale, printed from the cutting guide: its cutting line, its sewing line and a grain arrow. Turned over, it cuts the reversed hand.
_Avoid_: Pattern piece

**Cutting line**:
The solid outer line of a template: the sewing line moved out by the seam allowance, its sharpest points cut flat.
_Avoid_: Cut line (the side panel's line of text)

**Sewing line**:
The dashed inner line of a template: the piece's finished outline.
_Avoid_: Seam line

**Test square**:
The 1″ square on every page of templates, measured before cutting to prove the page printed at full size.

**Straight grain**:
The direction of the threads, along the selvedge or straight across it. A template's arrow lies along it.

**Hand**:
Which way round a cut is when it is not its own mirror image. The first piece of a kind sets the plain hand; the other is reversed.
_Avoid_: Chirality, orientation, mirrored

**Row**:
One line of the cutting guide: all pieces of one fabric, one recipe and one hand.
_Avoid_: Line item, entry

**Ruler size**:
A size that falls on a ⅛″ mark, so it can be cut exactly with a ruler.

**Odd size**:
A cut size that had to be rounded up by more than 1⁄16″, so the piece is cut noticeably oversize and stays that way.

**Triangle to trim**:
A triangle whose finished size is not a ruler size, cut from a square made a little large on purpose and trimmed to the exact size after sewing. Never also an odd size.
_Avoid_: Odd size, oversize triangle

**Cut a little large**:
A half diamond whose strip had to be rounded up to the ruler by more than 1⁄16″. The quilter matches the wide corners; the extra lies on the long edge only, so the short sides finish exact. Never also an odd size.
_Avoid_: Odd size, oversize

**Half diamond**:
A 60° diamond cut in two along its long diagonal: a triangle with two equal sides and corners of 30°, 30° and 120°, its long edge the diamond's long diagonal. Cut from a strip, whatever drew it.
_Avoid_: Half-diamond, setting triangle

**Quarter diamond**:
Half of a half diamond: a triangle with corners of 30°, 60° and 90°. A template piece, with a hand.
_Avoid_: Quarter-diamond

**Half hexagon**:
A hexagon cut through two opposite corners: four sides, the long one twice the short ones, with corners of 60°, 60°, 120° and 120°. Cut from a strip, whatever drew it.
_Avoid_: Half-hexagon, trapezoid (that is the general four-sided shape)

**Strip**:
A band cut across the usable fabric width, from which cuts are taken.

**What is left of a strip**:
The part of a strip past its own row's cuts, from the last cut to the strip's end. The cutting guide cuts another row's cuts from it when that saves that row a strip.
_Avoid_: End (the cut end of the fabric is Squaring's), piece (a placed copy of a shape), scrap, remnant

**Spare**:
What one more square makes beyond what the quilt needs: extra triangles from the last square cut on the diagonal, or extra triangle squares, hourglass squares or flying geese from the last one sewn first. Fabric still in hand after the cuts is *left over*, never *spare* (BUY, 2026-12-09). The cutting guide says it in a row's detail for triangles cut first, and in a sewn row's main text, by partner.

**Join**:
A cut longer than the usable fabric width, sewn together from strips.
_Avoid_: Pieced, pieced cut, splice

**Usable fabric width**:
The width of fabric that can be cut from, selvedges excluded.

**Waste**:
A percentage added to the fabric used, to allow for mistakes.

**Squaring**:
The length lost straightening the cut end of the fabric before cutting.

**Copies**:
How many of this quilt are being made; multiplies every count.

**Bought as**:
How a fabric is bought, and so what its amount is counted in: yards, fat quarters, or the precuts of a charm pack, layer cake or jelly roll.
_Avoid_: Unit (the code's name), supply type

**Fat quarter**:
A piece of fabric 18″ × 21″ or 22″ (half a yard, cut in half across the bolt), sold as a unit instead of by the yard. The app plans with its usable size, 17½″ × 20″: one edge squared and the selvedge off.

**Precut**:
A piece of fabric sold already cut to size, planned at that full size with no trimming room: a charm square, a layer cake square or a jelly roll strip. Counted in pieces, with no waste added.

**Pack**:
Precuts sold together. The app counts 42 squares to a charm pack or a layer cake and 40 strips to a jelly roll; makers differ.
_Avoid_: Set, bundle

**Charm square**:
A precut square 5″ × 5″, sold in a charm pack.

**Layer cake**:
A pack of precut 10″ squares. One of them is a layer cake square.

**Jelly roll**:
A pack of precut 2½″ strips. One of them is a jelly roll strip, planned as long as the usable fabric width, 42″ at most.

**Finishing**:
Backing, binding and batting, sized from the quilt box.

**Quilt box**:
The canvas grown to include any piece that reaches outside it.

**Check**:
Something the cutting guide found that the quilter should look at: a warning or a note, tied to pieces or fabrics.
_Avoid_: Error, lint, validation

**On hand**:
What the quilter already has of a fabric, typed under HAVE in the cutting guide, in the unit the guide counts that fabric in. BUY is what is still to get after it.
_Avoid_: Stash, inventory

**Binding fabric**:
The fabric the binding is counted in, chosen in the cutting guide's settings; its strips become a row of that fabric.

**Tick**:
A row marked cut in the cutting guide. It remembers the row's count, so a row whose count has changed shows unticked.
_Avoid_: Checkmark, done flag

**Sew first**:
Making triangles by sewing squares (or a square and a rectangle) together and cutting after, so no bias edge is sewn loose. The cutting guide's Triangles setting; cut first is the default.
_Avoid_: Method, technique, sewn unit

**Way of sewing**:
How a sew-first kind is made: two at a time, eight at a time, one at a time or four at a time (how many one sewing gives), or stitch and flip.
_Avoid_: Method, technique

**Triangle square**:
A square of two half-square triangles in two fabrics, sewn first from two squares. The four-at-a-time method sews the perimeter before cutting both diagonals. Press gently because all outside edges are on the bias.
_Avoid_: HST (in the guide's words), half-square triangle unit, unit

**Hourglass square**:
A square of four quarter-square triangles in two fabrics alternating, or in three with one fabric in two opposite triangles, sewn first from squares.
_Avoid_: QST unit, unit

**Flying goose** (flying geese):
A rectangle twice as wide as tall: a large triangle (the goose) with a side triangle at each end.
_Avoid_: Goose unit, unit

**Side triangles**:
The two small triangles of a flying goose.
_Avoid_: Sky, wings

**Stitch and flip**:
Sewing a small square across a corner of a larger piece on its diagonal, trimming beyond the seam and pressing it back into a triangle. How flying geese can be made, and how corners are sewn on.
_Avoid_: Connector square, snowball corner (in the guide's words)

**Trim to size**:
Squares for sewing first cut so each square they make has at least ⅛″ to trim, up to the next ¼″, then trimmed after sewing to the finished size plus the seam allowances, which the guide prints.
_Avoid_: Cut a little large (a half diamond's), triangle to trim (a triangle off the ruler), oversize
