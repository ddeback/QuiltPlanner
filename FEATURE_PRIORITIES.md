# QuiltPlanner feature priorities

Working reference for future development. Checked items have been implemented locally. See the progress notes below for scope and tests.
Baseline for the comparison is `development` at `1bef64a`. Recheck the code before starting each item.

**Start with editing the mixed quilt directly.** Then make it easy to draft and sew a block of your own. Keep the existing cutting, assembly and yardage calculations as the shared source for every new workflow.

Compared as a guest in [Nifty Fifty Pattern Designer](https://niftyfiftyquilting.com/pattern-designer) and [Nifty Fifty Quilt Designer](https://niftyfiftyquilting.com/quilt-designer). The comparison covers the public controls and on-screen results. No account, photo upload, physical print or inspection of the exported PDFs was needed. Account features and photo processing are described by the site. The examples below distinguish observations from proposed QuiltPlanner behavior.

## Build first

Order reflects the value to a quilter reusing blocks, cutting fabric and assembling a real top. Effort is relative. Medium changes extend existing tools. Large changes affect more than one of geometry, project storage, cutting and assembly.

- [x] **1. Place and swap linked blocks in a quilt** | Quilt | Extend | Medium
  - Let a quilter pick a library block and tap a cell to place or replace it. Add move, swap, fill empty and a checkerboard of two designs. Keep each placement linked and support the keyboard.
  - Swap two 12″ blocks in the sashed sampler. Preserve the 48″ size, fabric amounts, links and border. Update the row pictures. Undo restores both positions. Replacing a design must recalculate cuts and purchases.
- [x] **2. Draft a block on a grid and show how to sew it** | Block | Add | Large
  - Start with squares, half-square triangles (HSTs) and hourglasses. Offer a finished size, ruler-friendly divisions, two fabrics and mirror painting. Save to My blocks. Let the user choose between a new variation and editing linked copies.
  - Take the 12″ exercise under Repeatable checks from a blank grid to a saved block. Generate internal rows, pressing guidance and a trim check for the selected method and seam. Keep freeform drawing available.
- [x] **3. Find ways to reach a finished quilt size** | Quilt | Add | Medium
  - Let the quilter lock sewn blocks and enter a target. Rank exact options for borders, sashing or row counts. Show what changes, the resulting size and the change in yardage. Offer separate side and end widths.
  - Keep nine 12″ blocks. Both 2″ sashing with a 4″ border and no sashing with a 6″ border give 48″. Offer a reversible preview. Never silently resize a sewn block.
- [x] **4. Mix block sizes and sew in sections** | Quilt | Extend | Large
  - Start with a single design spanning a rectangle of cells. Account for the sashing inside that space. Show displaced blocks before applying. Draw lettered sections and give each join a measurable unfinished size.
  - Cover four spaces of the 48″ quilt with a 26″ feature. Keep five 12″ blocks. Remove the four internal short strips and central cornerstone, recalculate the remaining joins and allow one-step undo.
- [x] **5. Build pieced borders that fit** | Quilt | Extend | Large
  - Start with a sawtooth border made from HSTs, followed by flying geese, checkerboard, piano keys and square-in-a-square. Give the corners their own fabric. Show direction and any shortfall before cutting.
  - A 40″ center takes ten 4″ units per side and four 4″ corner squares. Finish at 48″. Replacing the plain border must remove its strips from yardage. Check an uneven fit too.

## Implementation progress

- **1.** Arrange blocks supports swaps, moving into gaps, placing from the library, filling holes and alternating two designs. The desktop browser check swapped two positions by keyboard, undid the change, then applied a library checkerboard to the 48″ sampler.

- **2.** Block library → Design a block now paints squares, triangles and hourglasses. Templates save as ordinary linked patches. The 12″ draft test completed the four corners, saved a variation and updated a linked center. The guide draws internal rows for recognized designs.

- **3.** Find a finished size keeps sewn block dimensions fixed and protects the count by default. The sampler passed both 48″ framing options and longer 48″ × 52″ and 60″ × 65″ variations with four seam settings. Unequal side and end strips use butted corners. Use the updated app when opening these projects.

- **4.** A feature can span one rectangle in a linked grid. The 26″ Pinwheel leaves five 12″ blocks, eight short strips and three cornerstones. Both phone and desktop showed the sections and reversed the edit in one undo. The saved and reopened project passed 36 production combinations.

- **5.** Piece a border previews sawtooth, flying geese, checkerboard, piano keys and square-in-a-square units. For a 40″ center at 4″ width, sawtooth uses 80 triangles and 4 corner squares, for 259 total patches. A 3″ repeat is blocked with 1″ left over. All five patterns passed the desktop and phone walkthroughs and 36 production combinations each.

See [the multi-axis review](REVIEW.md) for four integration corrections, the 864-case production matrix and recommendations. Finish the block layout before adding a pieced border. The size finder and feature-block tool operate on a complete grid with plain borders. One feature rectangle is supported per grid.

## Refactoring checklist

Work follows [the review](REVIEW.md#recommended-order) in order, starting from `9d71a12`. Each step checks the 48″ sampler and Sawtooth Star at 100%, 125% and 150%, using ⅛″, ¼″, ⅜″ and ½″ seams in all three triangle modes.

- [x] **1. Prepare edits once** for previews, samples and the store. Compare placements, cuts and fabric purchases after reopening.
  - The same pure preparation now validates previews and writes. All 108 combinations passed, including both the original loose Sawtooth Star and a linked 3 × 3 version. The 72 original results matched the baseline.
- [x] **2. Share physical layout slots** across the drawing, assembly, edge checks and fabric allocation. Account for every patch exactly once.
  - Drawing, assembly, allocation and seam checks now share ordered positions and patch IDs. An independent outline check tests every placement. All 108 cases passed and the original samples produced 144 unchanged screen and print guides.
- [x] **3. Separate production calculations and presentation.** Share the purchase summary, separate printable instructions and controls, and isolate recipe families with reference tests.
  - The guide and previews share material quantities. Printable sewing instructions and recipe families have separate modules. All 108 cases and 144 screen and print comparisons passed. Reference tests cover triangle yield, directional fabric and template rounding.
- [x] **4. Generate module inventories** from an ordered manifest and check dependency order, the offline cache and Pages output.
  - The ordered manifest now drives all 70 application scripts, the cache, the browser test page and Node fixtures. All 108 cases and 144 screen and print comparisons passed. Six deliberate errors in a scratch copy were rejected and each generated list was restored exactly.
- [x] **Final review.** Check quilt math, production output, storage, interactions, module boundaries and delivery.
  - The independent review found undersized piano keys after a fractional resize and a misplaced file-format paragraph. Both are corrected. All 900 production cases, 1,890 Chromium module checks and 28 planning interactions at each of 1280 px and 390 px passed. See [the review](REVIEW.md#pre-push-review-of-the-four-refactors) for checks and limitations.

## Next and later

- [ ] **6. Mixed blocks on point and offset rows** | Quilt | Extend | Large
  - Add diagonal row diagrams, grain-safe side and corner triangles and explicit sashing rules. For brick layouts, show how each staggered row ends. Preview any change in block count.
- [ ] **7. Full-size templates across pages** | Block | Extend | Medium
  - Tile oversized outlines with matching marks, page labels, overlap and a 1″ test square. Test Letter and A4 at 100%. Keep the warning for a seam outline that crosses itself.
- [ ] **8. Draw the back and preview the binding** | Quilt | Extend | Medium
  - Show panel cuts, seam positions and the binding color. Compare standard and wide fabric. Then try an inserted strip of spare blocks, counting only new fabric and maintaining the required overhang.
- [ ] **9. Start from sewn blocks, a panel or a finished top** | Quilt | Add | Large
  - Pair a local image with measured dimensions and a clear finished or unfinished label. Size the framing strips around a panel. A sewn top should add no new patch purchases.
- [ ] **10. Price the shopping list** | Quilt | Extend | Small
  - Use To buy after stock deductions. Accept prices per yard, fat quarter or pack, show unpriced items, and copy a plain-text shopping list. Keep a separate downloadable list of cuts.
- [ ] **11. Try color variations without losing links** | Both | Extend | Medium
  - Map light, medium and dark fabrics for one copy or every copy. Offer a reversible color balance preview and warn when neighboring values blend. Test that a new fabric changes the right totals.
- [ ] **12. Recover earlier work and guide first use** | Both | Extend | Medium
  - Keep named local snapshots before replacing a project. Offer a short, optional exercise that follows one block into a quilt and its cutting guide. Preserve .quilt backup and restore.
- [ ] **13. Check quilting distance against batting** | Quilt | Add | Large
  - Preview stitches across the whole quilt or by area. Flag large unquilted spaces against the maker’s stated maximum. Keep stitch spacing separate from the seam allowance used to piece the top.
- [ ] **14. Plan appliqué layers and templates** | Block | Add | Large
  - Distinguish fusible from turned edges. Include a placement sheet, the correct outline and mirrored fusible output where needed. Offer a true-size SVG cutter file after checking scale.
- [ ] **15. Draft foundation paper piecing patterns** | Block | Add | Large
  - Treat this as a separate sewing method. Validate the order of seams, numbered pieces and section joins. Reuse tiled printing for mirrored foundations. Add photo tracing and QuiltAssistant import only after those checks work.

## Why the 48″ example matters

The public Quilt Designer offered six exact ways to turn a 42″ layout into 48″. I made a 3 × 3 checkerboard of Ohio Star and Classic Log Cabin blocks. With 12″ blocks, two 2″ gaps and two 4″ borders, the designer showed 48″. This matched the size of our sampler, but the designs and fabric assumptions differed. Their yardage figures are not a benchmark for ours.

| Layout | Finished width | Assembly consequence |
| --- | --- | --- |
| Nine equal blocks | 3 × 12″ + 2 × 2″ + 2 × 4″ = 48″ | Sew three block rows with two sashing rows. |
| One block spans four spaces | 12″ + 2″ + 12″ = 26″ | Six placements remain. The preview switched to sections A, B and C. Undo restored nine. |
| Fit a three-by-three star | 26″ ÷ 3 = 8⅔″ | A ⅛″ ruler cannot mark that exactly. A picture can fill a space even when the units are awkward to cut. |

**Our proposed solution** is a 24″ star with a 1″ finished frame on each side, giving a 26″ unit with easy 8″ subdivisions. At a ¼″ seam, check the framed block at 26½″ unfinished, the center at 40½″ and the top at 48½″. Count that frame separately. This is a suggested option for QuiltPlanner, not a feature verified on the other site.

### Repeatable checks

- **12″ draft.** In Pattern Designer I filled a 3 × 3 grid with navy squares, chose an HST and used 4-Way on one corner. The corners rotated to 0°, 90°, 270° and 180° in reading order. Cutting showed five 4½″ navy squares and two 4⅞″ starting squares in each fabric for the four HSTs. Build showed how to sew pairs, trim to 4½″, alternate row pressing and check the unfinished block at 12½″. This check uses a ¼″ seam and the two-at-a-time method.
- **48″ sampler.** The project’s [sampler reference](examples/SAMPLER-48.md) uses seven designs, nine blocks, 179 patches, 12 sashing strips and four cornerstones. At ¼″ seams, 40″ usable width and the documented extra for waste, top fabric totals 3½ yd for Cut from squares and 3⅞ yd for Sew first. Reorder without changing quantities. Replacing a design must update the allocation.
- **36″ Sawtooth Star.** Use this [sample](samples/sawtooth-star.quilt) as the second everyday example for flying geese. At ¼″ seams the 153 patches need 1¾ yd for the top. Keep Tumbling Cubes for checking a dense triangle design.
- **36″ Tumbling Cubes.** The [sewing reference](examples/TUMBLING.md) uses nine identical repeats facing the same way. Expect 216 HST units and 108 plain squares, six rows of six units per block, and 2⅜ yd for the top with the documented two-at-a-time settings. Avoid automatic turns when distributing blocks.
- **Other seams.** Retain the ¼″ default and all available seam options. At ⅜″ the sampler’s unfinished checkpoints become 12¾″, 40¾″ and 48¾″. Recalculate the starting cuts and yardage. Never scale up the seam allowance with the block.

## Pattern Designer comparison

The first two columns describe Nifty Fifty controls or capabilities. The last column describes QuiltPlanner at the baseline and the specific opportunity. Numbers refer to the priorities above.

| Tool | What Nifty Fifty offers | QuiltPlanner today and the gap |
| --- | --- | --- |
| Grid Paint | Thirteen named units, two active fabrics, 1 × 1 to 4 × 4 brushes, rotation, Fill All and Checker. | #2. Free placement, a shape builder and pattern import already work. Add a unit grid that becomes an editable library block. |
| Size and symmetry | Square or rectangular sizes, ⅛″-friendly divisions, horizontal or vertical reflection and 4-Way. Arrow keys and Enter paint cells. | #2. Snapping, mirroring placed pieces and resize warnings exist. Show suitable divisions up front and rotate the unit in each reflected cell. |
| Cutting and Build | Fabric counts, precut suggestions, supplies, unit steps, row pressing, final size and a pattern footer. | #2. Sew first already explains units. Add internal row diagrams and sequence for each supported new block, between making units and joining the top. |
| Colors | Value map, minimum contrast and harmony feedback. The navy and muslin test showed 12.1 to 1 contrast. | #11. Black-and-white view exists. Highlight adjoining fabrics that are hard to distinguish. Treat scores as advice. |
| Fabric Catalog | Kona and Bella search by name or hex, nearest solids, Spoonflower print search by color, uploads and stash. | #11. True-scale photos and print placement exist. Start with nearest matches among the user’s own fabrics and optional product codes. |
| Appliqué | Heart, circle, leaf and star stamps, point editing, curve smoothing and layer order. A test heart received needle-turn instructions and rough cuts. | #14. Loose overlays exist. Add method-specific allowances and placement templates. The site also offers a mirrored fusible cutter SVG. |
| FPP | A mirrored stroke produced six pieces in two sections. The panel showed sewing order, sharp points, alternate starting pieces and a rough-cut option. | #15. English paper piecing uses paper shapes. Foundation paper piecing sews fabric in order onto a printed foundation and needs its own validation. |
| Large templates | Foundation controls include section selection, sets, Letter, A4, Tabloid and A3. The test preview called for two pages for A and four for B on Letter. | #7. Existing templates have grain, seam lines and calibration. Valid outlines exceeding 7¼″ wide or 7½″ high are skipped. Adapt tiling to these first. |
| Recovery and output | Earlier drawings, feature tour, PNG, SVG, pattern PDF and a footer field. A block can be saved for reuse. | #12. Local My blocks, undo, autosave, file transfer, PNG, JPEG, PDF and print exist. Add recoverable versions and optional vector output. |

## Quilt Designer comparison

| Tool | What Nifty Fifty offers | QuiltPlanner today and the gap |
| --- | --- | --- |
| Palette and cells | Search, saved blocks, favorites, photos and fabric squares. Place, move, recolor, turn or mirror one cell. | #1. Library import and linked copies exist. A copy can turn or mirror in place. Make replacing and moving one linked design direct. |
| Fill & Arrange | Fill Empty, Fill All, two-block Checkerboard, random fill, shuffle, spin and group turns. Balance by value or color. | #1, #11. Alternating with plain blocks and turned repeats exist. Add two-design fills and preserve intentional orientations. |
| Quilt size | Ways to get there, size lock, shrinkage, inches or cm, mattress drop and pillow tuck. Finished and cut sizes appear together. | #3. Presets, individual settings and proportional resize exist. Solve for a target while protecting completed work. Add metric display separately. |
| Block sizes | Individual row heights and column widths, cell spans, Big Center and lettered sewing sections. | #4. Joining grids requires equal cells in a complete rectangle. Add spans first, then unequal tracks. Never stretch a block silently. |
| Alternative settings | On-Point kept two designs and sashing in the test. Nine places became eight. The screen listed side and corner cuts. Brick required sashing off. | #6. Single-design on-point already has setting triangles. Add mixed layouts, sashing, diagonal assembly and explicit offset-row ends. |
| Border | Different widths for sides and ends, five pieced styles, corner fabric, direction and unit-fit feedback. | #3, #5. Multiple plain borders, mitred corners and diagonal strip joins exist. Calculate whole border units and handle the remainder explicitly. |
| Sewn pieces | Your sewn blocks, Fabric panel and My finished top. The site describes framing strips to fit odd panel dimensions. | #9. Pattern import turns a picture into editable patches. Add measured, already-made pieces excluded from new fabric purchases. |
| Materials | Per-fabric price and fallback price, shopping list copy, text cuts and shrinkage. At $12 per yard the 2⅜ yd block subtotal was $28.50. | #10. Stock, precuts, shared strips and method-specific quantities already work. Price the remaining purchase in the selected buying unit. |
| Back and binding | Compare 44″, 108″ and 120″ backs and see seams. Four leftover 12″ blocks changed the 44″ estimate from 3¼ yd to 2¼ yd in the trial. | #8. The guide already compares backing amounts and counts binding. Show panel joins and optional inserts with the required extra fabric around the top. |
| View and quilting | Ghost, Value, Row numbers, thread color and quilting by area or edge to edge. A 12″ unquilted gap triggered a 4″ batting-limit warning. | #11, #13. Grayscale, hidden seams, row diagrams and batting sizes exist. Add a quilting preview and a spacing check based on the batting label. |

## Details to retain when planning the work

- **Grid Paint** includes plain square, HST, triangle-in-a-square, quarter-square triangle, square-in-a-square, mini log cabin, bow tie, pinwheel, Drunkard’s Path, hexagon, cathedral arch, snowball and leaf stem. The button labeled Geese describes a square spike. Keep that geometry distinct from a rectangular flying geese unit. Give every unit a real cutting method before enabling production output.
- **Fill & Arrange** offers Even scrappy, Light to dark, Light center and Color wash. Palette presets coordinate borders, sashing and cornerstones. The cell menu exposes dark, mid and light colors. Local fabric assignment and per-copy exceptions are proposals for QuiltPlanner.
- **Finished size** offers 3% and 5% wash adjustments, a side drop and a 10″ pillow tuck. Quilt dimensions after washing and extra yardage for prewashing fabric are separate quantities. Avoid counting the same shrinkage twice.
- **Back** offers a strip across or down. The tested choice used four leftover blocks and the position that saves the most fabric. Recheck the math for different usable bolt widths, directional prints and seam allowances before using this idea.
- **Foundation paper piecing** offers tracing, section seams, joining selected pieces on one foundation, deleting seams, changing the first piece, repeating sets and importing .qa2. This would require a dedicated model. English paper piecing and foundation paper piecing have different assembly rules.
- **Smaller additions** worth considering include a one-tap binding preview, a metric equivalent next to the finished size, a pattern footer, a fill counter, block search, favorites, a vector quilt image and a short tour. None requires a public profile.

## Keep and defer

- **Keep** the local-first GitHub Pages design, cross-quilt clipboard, independent block copies, adjustable seams, actual strip planning, fabric stock, directional prints, precut counts, cutting progress and phone navigation.
- **Do not duplicate** the library, ordinary sashing, cornerstones, plain borders, general printing, triangle methods or cutting charts. Extend the existing tools.
- **Defer** hosted accounts, community uploads, exchanges, public galleries, seller tools and retail integrations. They require data rights or service infrastructure outside the current product. The site advertises 1,400+ community blocks. Its catalog dialog showed 741 solids and 11,000+ prints. These counts were not independently audited.
- **Check before coding** whether a catalog item represents a measured block, a photo or an actual cutting recipe. A layout preview alone cannot establish fabric requirements.

## Where to resume in the code

| Area | Start here |
| --- | --- |
| Product direction and existing features | [PRODUCT.md](PRODUCT.md), [README.md](README.md), [CUTTING_METHODS.md](CUTTING_METHODS.md) |
| Library, copies and cell editing | [block-picker.js](js/block-picker.js), [blocks.js](js/blocks.js), [mixed-grids.js](js/mixed-grids.js), [QUILT_FORMAT.md](QUILT_FORMAT.md) |
| Geometry, resize and sashing | [block-math.js](js/block-math.js), [resize-design.js](js/resize-design.js), [borders.js](js/borders.js), [edge-fit.js](js/edge-fit.js) |
| Unit methods, fabric and assembly | [cut-plan.js](js/cut-plan.js), [cutting-views.js](js/cutting-views.js), [cut-allocation.js](js/cut-allocation.js), [yardage.js](js/yardage.js), [assembly-plan.js](js/assembly-plan.js) |
| Drawing, templates and storage | [builder.js](js/builder.js), [pattern-import.js](js/pattern-import.js), [cutting-templates.js](js/cutting-templates.js), [store.js](js/store.js) |
