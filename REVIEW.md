# QuiltPlanner development review

## Audit remediation on development after 8686b14

**All 16 findings addressed.** The audit found three blockers, ten high-priority defects and three maintenance issues. The table uses the original audit IDs. The fixes preserve Format 3 and the distinction between a block definition and its placements. This is a development-branch verification record. GitHub Pages serves the release on `main`.

### Findings and regression coverage

| ID | Change | Permanent regression evidence |
| --- | --- | --- |
| A01 · P0 | [Reload recovery](js/reload-checkpoint.js) saves the complete project against eligible database revisions with the same immutable palette. The [save coordinator](js/project-persistence.js) validates a matching candidate and retires it only when its own write commits. No photo bytes are copied into tab storage. | [Autosave](tests/browser/sections/autosave.py) checks immediate width changes on the 48″ sampler and Sawtooth Star, with and without a rename. It also interrupts recovery a second time, races a competing tab, rejects damaged candidates, and checks the warning and file download when recovery is unavailable. [Undo during a palette write](tests/store.test.js) requires a warning if either transaction outcome would leave the design without its fabrics. |
| A02 · P0 | A lost database connection invalidates the palette receipt. A returning photo decode cannot clear a newer request to rewrite the library. | [Database loss during decode](tests/browser/sections/autosave.py) checks all 14 IDs against 14 stored rows and 14 reopened fabrics. An injected abort after the project and first fabric put preserves both previous stores. |
| A03 · P0 | [Shape authoring](js/builder.js) gives one pointer ownership of a provisional corner. Undo, Clear, switching drafts and cancellation retire that gesture and any press timer before changing the outline. | [Builder](tests/browser/sections/builder.py) holds corner four, invokes Undo three times, moves, releases and finishes. It also covers a foreign pointer, Clear and a tab switch. No sparse outline or exception. |
| A04 · P1 | A failed startup read leaves the checkpoint available. A successful load checks the actual database revision before considering it. | [Autosave](tests/browser/sections/autosave.py) interrupts the outgoing write and the first open, then retries and verifies both the title and the saved project. A late acknowledgement cannot remove a newer checkpoint. |
| A05 · P1 | [Store](js/store.js) and [history](js/project-history.js) retain a transient design identity through Undo and Redo. Sample placement and replacement import declare their intent explicitly. New and Open retire the old identity. | [Autosave](tests/browser/sections/autosave.py) checks interrupted Pinwheel placement, Undo, rename, same-title replacement, New and Open. [Pattern changes](tests/pattern-import.test.js) distinguish Add from Replace. |
| A06 · P1 | [Unit geometry](js/unit-geometry.js) resolves reciprocal seam choices before consuming triangles. Competing claims remain loose. Charts, inspector and production use physical coordinates instead of rounded display positions. | [Physical cuts](tests/physical-cuts.test.mjs) checks all 120 orders in all three modes. Each fabric requires ¾ yd, for 2¼ yd total. Previously half the sew-first orders required 3½ yd. The overlap and unmeasured warnings stay visible. Tests also cover symmetric ties, geese, clipped bases and hourglasses. |
| A07 · P1 | [Cutting guide](js/cutting-guide.js) cancels the old print job before showing a chart. A superseded image decode cannot initiate a second print. | [Printed instructions](tests/browser/sections/printed_instructions.py) holds guide decoding while opening a chart. Browser Print and the chart button produce a half-square triangle chart. [Packet tests](tests/browser/sections/guide_packet.py) retain the intended rebuild after an actual edit. |
| A08 · P1 | [Pattern import](js/pattern-import.js) validates whole counts from 1 to 120 and a finite finished cell size of at least ¼″. It rechecks the same inputs at submission. | [Pattern dialog](tests/browser/sections/pattern_import.py) checks blank, out-of-range and fractional counts, legal endpoints, invalid sizes and a last-keystroke submit in both modes. Refused input leaves the original quilt intact. |
| A09 · P1 | A drag owns a provisional crop. Analysis uses the committed rectangle. Releasing or cancelling the pointer rechecks the final frame and current settings. | [Controlled-clock crop tests](tests/browser/sections/pattern_import.py) move the analysis callback around capture loss and compare the restored preview with the imported colours. |
| A10 · P1 | [Release stamping](scripts/stamp-release.mjs) gives the page and worker the same per-asset SHA-384 values. Supporting browsers check imported modules and CSS before enabling the editor. Retry refreshes a rejected stylesheet. | [Build checks](tests/release-stamp.test.sh) and [simulated Pages updates](tests/browser/sections/offline.py) exercise missing assets, a compatible but stale cutting module returned with HTTP 200, stale CSS, a clean update under an older worker and offline reopening. |
| A11 · P1 | [Persistence](js/project-persistence.js) keeps one active writer and one request for the latest snapshot. It preserves fabric changes until acknowledgement, stops on abort or conflict and drains before connection close. | [Storage tests](tests/store.test.js) issue 256 settings edits and expect two transactions with 58 copies saved. They also test a replacement with new fabrics during the drain, rollback and explicit retry. |
| A12 · P1 | [Inspector](js/inspector.js) checks the active project and the original colour field when applying a picker result. Unrelated work can complete independently. | [Photo choices](tests/browser/sections/photo_choices.py) finishes an upload during a background change and checks same-field conflicts and replacement. |
| A13 · P1 | Detection, sampling and source display use the same white backing for transparent pixels, matching the photo importer. | [Pattern dialog](tests/browser/sections/pattern_import.py) checks a half-black, half-transparent PNG through the preview, fabric assignments and cutting rows. |
| A14 · P2 | [Stock calculations](js/fabric-stock.js) apply the existing 0.000001″ allowance once to a physical span before dividing. This makes the tolerance independent of the cut length. The acceptance boundary can change a whole-strip purchase on an extremely close fit. | [Physical cuts](tests/physical-cuts.test.mjs) checks both sides of the tolerance for rectangles, 30° diamond lead-in, joins, mitres, precuts, stock on hand and bias strips. |
| A15 · P2 | The [toolbar](js/app.js) cancels an edit that returns to the original name before leaving the field. | [Autosave](tests/browser/sections/autosave.py) types and deletes a character in a name with surrounding spaces. Both spelling and revision survive reload. |
| A16 · P2 | Strict checking now includes the save coordinator and tab checkpoint. An unread revision is distinct from a confirmed missing revision and a committed token. | [Compile-time checks](tests/persistence-contracts.ts) check the producer, read result, revision and failure contracts. [Storage tests](tests/store.test.js) exercise the corresponding transaction boundaries. |

### Cutting, assembly and yardage verification


The [sample production suite](tests/sample-production.test.mjs) passed **1,116 of 1,116 scenarios**. Each design ran at 100%, 125% and 150% of its original size with ⅛″, ¼″, ⅜″ and ½″ seams. Each size and seam was checked in Cut, Sew first and Sew first with trimming.

| Stock and designs | Guides | Patches | Cut rows | Assembly rows | Fabric purchases |
| --- | ---: | ---: | ---: | ---: | ---: |
| 40″ usable, 10% waste. All 13 samples, four examples and nine edits | 936 | 202,896 | 15,000 | 1,836 | 2,844 |
| 20″ usable, 25% waste. The 48″ sampler plus loose and linked versions of Sawtooth Star and Pinwheel | 180 | 26,676 | 1,728 | 432 | 432 |

The checks derive expected measurements, strip capacity and purchases from the placed outlines. They also check joining, sashing, borders, backing, binding and the relationship between cuts and assembly. At standard stock settings the 48″ sampler ran at 48″, 60″ and 72″. The suite included 180 file round trips in each stock configuration.

A separate comparison against `8686b14` matched all 936 standard guides for individual fabric rows and amounts, sewing groups, allocations, warnings, sewn dimensions, finishing and assembly. The resulting CSV was byte-identical. The A06 overlap and A14 stock boundaries use separate adversarial fixtures because those failures do not occur in the standard samples.

Independent checks reconstructed 304,531 accepted joined-strip layouts from the issued lengths. None finished short, exceeded usable width or violated mitre clearance. Another 30,893 requests did not yield a join and are excluded from that count. Reversing the layer order preserved the cut dimensions, counts and stock lengths in 1,584 additional shape and orientation cases.

### Verification and limits

- `bash tests/check.sh production` passed 77 domain, 112 assembly orientation, 39 angled coverage and 52 physical cut tests, followed by the standard sample matrix. Use `node tests/sample-production.test.mjs --focus --stock 20 25` to reproduce the narrow-stock run.
- `bash tests/check.sh static` passed sample generation, syntax, release and offline checks. The graph has 98 modules, zero cycles and 34 modules reachable from production calculations. The offline inventory contains 105 files. All 15 release stamping tests passed.
- A real IndexedDB probe held the first transaction during 256 updates. The peak was one active write. Two transactions saved the final setting of 58 copies. In the original 16 immediate-reload trials the edited width and title now both survive.
- `bash tests/check.sh modules` passed strict type checking for five JavaScript modules and the persistence contract tests. Chromium passed 2,236 checks covering geometry (234), design (501), cutting (898), editing (261) and storage (342).
- At both 1280 and 390 pixels, Chromium passed 38 autosave, 33 Pattern Import and 19 colour picker checks. Desktop also passed 29 shape builder checks. An initial repeat of the cancelled-drag test triggered long-press deletion before the first move. The test now controls the gesture clock and separately verifies deliberate long presses.
- The 332 selected desktop checks passed for the production guide, charts, assembly plans, samples, mixed grids, block reuse, file pickers and export sessions. The chart tests read the resulting PDFs and count print requests. At 390 pixels, 218 checks passed for mixed grids, plans, the production packet, samples, file pickers and exports. These are targeted browser sections.
- All 23 offline and update checks passed in Chromium 156 using locally stamped releases. Other engines and a live Pages deployment were outside this run. Browsers that ignore import-map integrity cannot enforce that check on first load. Worker installation still checks the release assets.
- Tab recovery requires a matching database revision and unchanged palette. An edit involving new or changed fabric records must finish its database write. The app requests a browser warning if recovery is unsafe. Browser policies can suppress the warning and sudden process termination can prevent both exit handlers from running.

Timing observations are for drift only. On Node 24.22.3 with other checks running concurrently, static checks took 218.0 s, production took 474.8 s, the additional 180 scenarios took 35.3 s and the detailed baseline comparison took 387.0 s. Modules took 370.8 s. The selected workflow checks took 815.7 s at desktop width and 333.0 s at phone width. Autosave took 268.5 s and 119.5 s respectively.

## Partial-curve overlap on development after 9f1fe3f

**Resolved.** Preview, coverage and the production guide now use [the same contact calculation](js/patch-contact.js) for quarter circles and Drunkard’s Path cutouts. Two patches can share a seam or touch at a corner. The guide warns when the overlap is deeper than 0.01″ and retains both cuts for possible appliqué. This change concerns overlap warnings. It does not certify the sewn size of an unsupported curved construction.

The old test used straight chords between drawing vertices. Halfway along a chord on a 52″ radius the error can reach 0.02784″, enough to hide a real overlap or report one on a matching seam. [Quilt checks](js/quilt-checks.js) now pass the placed square, centre and radius into the calculation. Straight edges, arc crossings and extreme points determine the narrowest width. For inward curves, a bound can rule out contact but only an actual separating tangent can establish it. A split concave polygon retains the combined area of its parts outside the cutout.

### Evidence for the fix

| Check | Result |
| --- | --- |
| Independent placements after file round-trip | Before the fix, preview and production each missed 48 overlaps and gave 88 false warnings in 568 cases. All 568 now agree with the expected result in both paths. |
| [Nine permanent regression tests](tests/angled-coverage.test.mjs) | Passed on both sides of the tolerance and at exactly 0.01″. Cases include opposing quarters, matching seams, clipped endpoints, containment, mirrored cutouts, a thin L, reflections, scale changes and reversed drawing order. |
| Generated placements | All 64,800 cases with calculated expectations passed. Reversing 200,000 random pairs changed no decisions. The latter checks symmetry only. |
| Independent geometry bounds | GEOS confirmed 2,706 overlaps using inner regions and 2,282 disjoint pairs using outer regions. For the last 12 pairs the outer intersection was at most 0.00975″ wide. All 5,000 classifications agreed. |
| Existing geometry and editing checks | All 5,400 full-circle and 1,680 mixed circle and arc cases passed. Replaying G01–G06 reproduced none of the original defects. |

### Cutting, assembly and yardage

The [sample matrix](tests/sample-production.test.mjs) used 100%, 125% and 150% sizes, ⅛″, ¼″, ⅜″ and ½″ seams, and all three triangle methods. Both exported result tables matched the previous architecture run byte for byte.

| Fabric settings and scope | Plans passed | Patches | Cut rows | Assembly rows | Fabric purchases |
| --- | ---: | ---: | ---: | ---: | ---: |
| 40″ usable, 10% waste · all 13 samples, four examples and nine edited layouts | 936 | 202,896 | 15,000 | 1,836 | 2,844 |
| 20″ usable, 25% waste · 48″ sampler and loose and linked versions of Sawtooth Star and Pinwheel | 180 | 26,676 | 1,728 | 432 | 432 |

An independent calculation reconstructed all 43,032 patches in 204 additional plans at 87.5%, 112.5% and 175%. It confirmed 196 matching finished sizes and eight correct warnings where rounding Patchwork Squares cuts changes the sewn size. All 544 additional cutting combinations, 4,500 stock groups and 17,049 finishing cases passed.

All 268 Node regression tests, type checks, 2,229 Chromium module checks, static checks and release simulations passed. The full application passed 1,008 desktop checks at 1280 px and 497 phone checks at 390 px, including the applicable G07 and G08 workflows. The [system map](ARCHITECTURE.md) covers 97 application modules with zero import cycles. Production reaches 34 modules. The offline cache contains 104 files.

**Timing for drift only.** Production suite 113.1 s, standard matrix alone 55.9 s, narrow stock 20.4 s, independent math 50.6 s, browser modules with type checks 165.8 s, static checks 96.2 s and desktop and phone workflows together 696.8 s.

## Earlier architecture changes after 9f1fe3f

The working tree keeps Format 3. One definition can serve linked cells with independent turns and reflections. The changes address the three architectural problems identified in the review below. The result is a targeted recheck of G01–G08. A new independent 12-dimensional merge review remains outstanding.

- **Orientation.** [Orientation](js/orientation.js) composes a copy with a part, converts an edit back to local axes and resolves the mirror in a nested assembly chart. [The vector tests](tests/assembly-orientation.test.mjs) compare transformed points with independent rotation and reflection calculations.
- **Geometry.** [Layout](js/layout.js) resolves physical coordinates and the exact top extent together. [Production cuts](js/production-cuts.js) supplies that placement to fit, perimeter and warning calculations. [Geometry](js/geometry.js) owns the physical bounds. Repeat and finishing check readability at the placed scale.
- **Gesture lifetime.** [The editor](js/editor.js) checks the dependencies of a gesture on design changes. A preview with cached snap targets or linked copies expires on revision change. A free move can continue through an unrelated insertion. A marquee keeps tracking live pieces.

### Defects and regression evidence

| Finding | Resolution | Verification |
| --- | --- | --- |
| G01 · P1 | [Template planning](js/cut-templates.js) considers the matching rotations of every outline in the required hand before choosing a common grain arrow and sizing stock. | 264 pairs of ID permutations gave identical arrow availability and purchases. [Permanent tests](tests/physical-cuts.test.mjs) include a 5″ charm boundary, a 0.001° perturbation and three close bearings where only the middle one works. |
| G02 · P1 | [Triangle cutting](js/cut-triangles.js) identifies the actual exposed segments and compares them with the assigned print or cutting direction. It handles unequal legs, collinear vertices and tiny edges removed at cutting scale. | All 576 wedges verified, including 288 biased placements. There were no missing warnings or contradictory instructions. [Assembly tests](tests/assembly-orientation.test.mjs) cover the guide and printed packet. |
| G03 · P1 | [Edits](js/quilt-edits.js), snapping, transfers and [yardage](js/yardage.js) use stored coordinates. The inspector preserves an unchanged axis. | 32 returns and 32 transfers showed no drift in size, backing or batting. [Domain tests](tests/domain-model.test.mjs) retain a real 0.00004″ overhang. [Cutting tests](tests/physical-cuts.test.mjs) distinguish 0.000499″ and 0.000501″ at a backing panel boundary. |
| G04 · P2 | [Block containment](js/block-math.js) and [border edits](js/borders.js) use physical bounds and the same edge tolerance as the guide. | All 108 excessive circle moves refused, all 36 controls accepted. All 192 scale cases agreed with the expected result. [Border tests](tests/angled-coverage.test.mjs) distinguish both sides of the 0.01″ tolerance. |
| G05 · P2 | [Stack detection](js/quilt-checks.js) identifies a full circle by its centre and radius. Rotation can still change print direction. | 48 duplicates flagged and 48 controls clear. [The test](tests/angled-coverage.test.mjs) checks both physical cuts after reopening. |
| G06 · P3 | [Overlap checks](js/quilt-checks.js) measure full circles against circles and polygon edges. The follow-up above extends the calculation to partial arcs and their endpoints. | All 720 generated cases agreed with the oracle. [Regression cases](tests/angled-coverage.test.mjs) cover tangencies, concave patches and both sides of a curved seam. |
| G07 · P2 | [Drag reconciliation](js/editor.js) clears a pending snap when Undo removes its target. | [Chromium](tests/browser/sections/canvas.py) verified the original position and Redo. Paste and Duplicate during a free move still let the original patch move. |
| G08 · P2 | [Selection reconciliation](js/editor.js) removes deleted IDs from both the live and saved selection. Copy leaves the clipboard alone if no patch survives. | [Chromium](tests/browser/sections/canvas.py) verified Escape and continuing a Shift selection after Undo. |

### Verification scope

All 259 Node regression tests and 2,229 Chromium module checks passed. The [sample matrix](tests/sample-production.test.mjs) covered 13 samples, four examples and nine edited designs. It used 100%, 125% and 150% sizes, ⅛″ through ½″ seam allowances and three triangle methods. All 936 standard plans and 180 narrow-stock plans passed. The latter cover the 48″ sampler, Sawtooth Star and Pinwheel with 20″ usable width and 25% waste. Both result files matched the 9f1fe3f review byte for byte.

Independent checks reconstructed 43,032 patches in 204 plans. They confirmed 196 verified sizes and eight expected Patchwork Squares warnings from rounding cuts at fractional sizes. Additional probes covered 102 layouts, 544 cutting combinations, 4,500 stock groups, 17,049 finishing cases and 10,800 geometric coverage cases with 834 controls.

Chromium printed 13 targeted projects to 36 Letter and A4 guides and template PDFs spanning 86 pages. Packet text and the expanded wedge plans agreed on grain direction. The inspector and keyboard each returned the on-point grid to exactly zero through reopen, with one 1¾ yd backing panel. A pasted four-patch required 1¼ yd. The archived outside, duplicate and overlap examples retained their appropriate warnings.

The [system map](ARCHITECTURE.md) covers all 96 application modules. The module graph has zero cycles. The production calculation reaches 33 modules. Static checks passed, including the 103-file offline cache and release stamp checks. The project file format stays at version 3.

The broad UI runs exercised 1,008 desktop and 497 phone checks. The initial desktop run caught three regressions and the phone run caught one of the same three. Pasting or duplicating a patch interrupted an unrelated free drag. Typing 0.00004″ at zero made an invisible edit. The fixes limit drag invalidation to its dependencies and round the inspector’s typed destination before computing the exact displacement. The reruns passed all 94 desktop canvas checks and all 44 panel checks at each of the desktop and phone widths. The stored 0.00004″ overhang and the on-point inspector return were rechecked. Only the affected UI sections were rerun on the revised code.

**Scope of this earlier run.** The follow-up above replaces the sampled checks for partial curves and the chord fallback near arc endpoints. The PDF checks cover content and geometry in Chromium. Physical print scaling and actual sewing were not tested.

**Timing for drift only.** Standard plans 190.7 s, narrow stock 76.8 s, static checks 333.3 s, browser modules 695.2 s and targeted paper output 436.5 s. Desktop UI 2492.4 s, phone UI 1034.1 s, canvas rerun 563.3 s and panel reruns 291.9 s desktop and 207.5 s phone. These are elapsed times on a shared machine. They did not determine acceptance.

## Historical independent 12-dimensional review · development at 9f1fe3f

**Hold the merge to main.** Eight findings remain open. G01–G03 are merge blockers. The shipped samples pass the production matrix. Generated projects expose different fabric purchases for equivalent geometry, incorrect grain advice and edits that the application should refuse. The earlier F01–F07 corrections held in their original cases. Two paths regressed since the parent commit, the mixed hexagon template in G01 and the linked circle move in G04. The other six issues also reproduce on the parent.

Reviewed [9f1fe3f](https://github.com/ddeback/QuiltPlanner/commit/9f1fe3f02351a2c1eacef0f5bca4342d557eebb7) across [72 commits and 305 files since 70b398f](https://github.com/ddeback/QuiltPlanner/compare/70b398f...9f1fe3f). For regression attribution, [a5c5ef1](https://github.com/ddeback/QuiltPlanner/commit/a5c5ef19c35f8597b10ce255f07a75c63d240b57) is the immediate parent. The coverage matrix was set before execution. All application code and permanent tests remained unchanged. The results below supersede the earlier merge recommendation.

### Merge blockers

#### G01 · P1 · The chosen paper orientation changes grain and yardage for the same hexagons

Build a regular hexagon at 15° and a six-sided polygon of the same side length at 345°. The shapes start at 0° and −90° respectively. Their placed vertices differ by 120°, exactly two vertex steps. They have identical sewing outlines and can share an arrow. [Matching](js/cut-templates.js#L413-L426) keeps the smallest fitting turn. [Grain resolution](js/cut-templates.js#L346-L357) tests only that turn. With a symmetric shape a different fitting turn can be the one that preserves the grain.

- **Regression.** Six 6½″ cells with corner fillers form a verified 19½″ × 13″ top. At ¼″ seams, choosing the [printable portrait drawing](js/cut-templates.js#L255-L267) now removes the common arrow. The guide changes from two 7⅛″ strips and ½ yd to one 7⅜″ strip and ⅜ yd. The latter plan assumes free rotation. Six grain-aligned blanks need 42¾″ across a 40″ bolt. Only five fit per strip. Of 288 six-cell plans, ten changed purchases from the parent. Five lost the arrow and five gained it.
- **Existing dependence on IDs.** Eight 4½″ cells form a verified 18″ × 9″ top. Reversing only the eight hexagon IDs changes Blue from ⅜ to ¼ yd. At ¼″ seams the grain-aligned cut spans `4.5 + 4 × 0.25 × cos(15°) / √3 = 5.05768″` on both axes. Seven 5⅛″ squares fit across 40″, so eight need two strips. Of 40 mixed ID pairs, 38 changed arrow availability and 16 changed purchases. All 80 single-shape control pairs kept the same purchase. All 240 tops verified.

Preserve the printable drawing. Consider all symmetry-equivalent fits when choosing a common grain, then size the stock and derive cut progress from that result. Require the same physical arrow and purchase across ID permutations, both hands and both shape definitions. Retain the clipped-tip controls from F02.

#### G02 · P1 · The guide tells a quilter to keep a biased wedge edge straight

Next to a 4″ triangle square, split a 2.3094″ × 4″ rectangle into 30°/60° right triangles. Set the lower wedge’s print to 45°. B1 has a 5⅞″ × 3¾″ blank. Its exposed horizontal edge projects `2.3094 / √2 ≈ 1.633″` onto each grain axis. The paper template puts that edge on the bias. The assembly says to keep straight grain on the outside and offers no warning for B1.

[Perimeter recognition](js/cut-allocation.js#L103-L119) requires equal legs and a √2 hypotenuse. [Advice](js/cut-allocation.js#L177-L186) generalizes from the recognized subset. Across 576 verified tops, all 192 bias cases with unequal legs missed the warning. All 192 aligned wedges and 192 equal-leg controls passed. The parent also missed the unequal-leg cases. Check the actual exposed segment against the allocated grain in both hands. Limit positive guidance to edges actually checked and flag an unknown grain where necessary.

#### G03 · P1 · Returning a grid to zero or pasting at the origin can add a backing panel

Use a 3 × 3 on-point Nine Patch resized to 52″, with 60″ usable fabric and 4″ backing margins. Select all and press Shift+Left and Shift+Up once. Enter 0 in Left and Top. Both fields read 0, but the grid starts at 0.0001″ on each axis and the top becomes 52.0001″ square. The guide verifies it, changes batting from Throw to Twin and prices two 60⅛″ panels at 3½ yd. Returning with Shift+Right and Shift+Down keeps one 60″ panel at 1¾ yd. Chromium reload preserved both outcomes.

[Inspector placement](js/quilt-edits.js#L975-L978) and [Paste](js/quilt-edits.js#L209-L239) use [bounds](js/quilt-edits.js#L145-L158) derived from display geometry. The displayed corner gives `3.3333 − 8.6667 / 2 = −1.00005″`. Exact geometry gives `10/3 − (26/3) / 2 = −1″`. Pasting the same layout at the origin grows the top by 1/30,000″. A separate 32″ four-patch paste at default settings adds a yard while the pressed checkpoint stays 32½″.

Both revisions added panels in eight of 32 inspector returns and 16 of 32 transfers, including linked and detached copies. All 32 keyboard returns were exact. Resolve source positions and typed shapes at full precision as [dragging does](js/editor.js#L575-L604). Carry the exact displacement into placement and growth. Keep strict fabric thresholds for genuine overhangs.

### Further actionable findings

#### G04 · P2 · A linked circle can move or scale beyond its block

The [linked edit check](js/blocks.js#L794-L798) uses [sampled vertices](js/block-math.js#L422-L426). A 52″ circle rotated 2° still has radius 26″. Enter −0.02″ for both Left and Top on the circle in a linked 52″ block. The sampled excess is only `0.02 − 26 × (1 − cos 2°) = 0.00416″`. The actual excess is 0.02″, twice the 0.01″ limit. The file reopens with the patch outside and a production warning.

The revised inspector placement makes this sequence newly reachable. It accepted 30 of 108 invalid placements previously refused. Both revisions accepted all 36 within tolerance. The underlying defect is older. A separate Size edit on a 32″ circle at 100.1% also survives history, reopening and saving as a block. Of 152 oversized scales, 54 passed. At the boundary, a 40″ circle at 5° scaled to 100.05% was refused even though the excess is exactly 0.01″. Use [analytic bounds](js/geometry.js#L755-L767) on the proposed part and apply a consistent comparison at the tolerance boundary. Keep the production warning and real backing allowance for existing overhangs.

#### G05 · P2 · Rotation hides a duplicate patch warning

Place two identical 20″ circles at (10, 10) and rotate just one by 2°. The warning about an exact stack and its fabric flag disappear. The guide now reports an ordinary overlap. It still charges for two 20½″ blanks on a 40″ bolt, 1⅜ yd with 10% waste, versus ¾ yd for one. Both revisions missed 24 of 48 exact stacks. All 48 offset controls were correctly distinguished. [Duplicate detection](js/quilt-checks.js#L58-L91) compares a sampled ring. Identify a true circle from its placed centre and radius independent of rotation, with separate identity for drawn polygons. Retain the warning so the quilter can decide whether to remove a copy.

#### G06 · P3 · A real overlap can disappear when a circle is turned

A 52″ circle centred at (26, 26) overlaps a rectangle starting at 51 31/32″ by 1/32″. At 2.5° the closest sampled vertex falls short of the circle’s right edge by `26 × (1 − cos 2.5°) ≈ 0.02475″`. The apparent overlap drops below 0.01″ and the guide loses the notice. [The narrow intersection test](js/quilt-checks.js#L161-L169) still clips [straight segments](js/quilt-checks.js#L205-L219). Both revisions missed 104 of 480 positive cases, including overlaps as deep as 1/16″. All 240 separated or tangent controls passed. Check circular intersections against the real arc, or adaptively refine the segments when approximation error can change the decision. True bounds alone cannot resolve this case.

#### G07 · P2 · Undo during a loose drag leaves a deleted snap target active

Start with a loose 2″ square centred at (2, 4). Duplicate it to (4, 4). Drag the original towards (5.9, 4), undo the duplicate while holding the pointer, then move slightly and release. Chromium shows a snap dot at the vanished corner (5, 3), commits (6, 4), saves that position in IndexedDB and loses the redo. Undo before starting the same drag gives (5.9, 4) without a snap dot.

[Drag invalidation](js/editor.js#L553-L558) only has a [revision for prepared linked edits](js/editor.js#L575-L578). Record the revision for a loose drag that caches targets too. Cancel when the design changes before release. Verify cancellation leaves redo available and that ordinary selection notices keep the drag live.

#### G08 · P2 · Cancelling a selection box can restore a deleted ID and erase the clipboard

Select the original square, copy it and duplicate it. Start a box on empty canvas, undo the duplication while holding the pointer, press Escape and release. Enter reports a selected patch although none is highlighted. Copy replaces the valid one-patch clipboard with an empty one. Shift-dragging the box after Undo can also retain the deleted ID. Three of four box sequences failed. The gesture failures in G07 and G08 also reproduce on the parent.

Invalidate [saved box selections](js/editor.js#L477-L486) when their design changes. Intersect both the [cancel selection](js/editor.js#L539) and the [moving selection](js/editor.js#L730-L731) with live patch IDs. [Copy](js/editor.js#L815-L825) must keep the previous clipboard when the selection resolves to no patches. Verify the next Paste still inserts the original square.

### Cutting, assembly and yardage across the shipped designs

All 13 files in [samples](samples/) and four in [examples](examples/) were reopened and exercised. [The production suite](tests/sample-production.test.mjs) ran at 100%, 125% and 150% with ⅛″, ¼″, ⅜″ and ½″ seam allowances and each of Cut from squares, Sew first and Sew and trim. Both CSVs matched the preceding F01–F07 verification run on the same code byte for byte. The rows below separate different stock assumptions. The generated checks that follow reuse many of the same projects.

| Scope | Plans passed | Patches | Matched edges | Cut rows | Assembly rows | Purchases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 17 shipped files plus nine edited designs, 40″ usable width, 10% waste | 936/936 | 202,896 | 58,428 | 15,000 | 1,836 | 2,844 |
| 48″ sampler and linked and loose versions of Sawtooth Star and Pinwheel, 20″ usable width, 25% waste | 180/180 | 26,676 | 7,176 | 1,728 | 432 | 432 |

<details>
<summary>All 17 original designs at ¼″ seams</summary>

Each design passed its 36 standard production combinations. This reference uses the original size, Cut from squares, 40″ usable width and 10% waste. The three yardages are the sum of top fabric purchases, separate binding and standard backing. Cut rows group repeated cuts. Every original and enlarged assembly packet passed the Letter and A4 checks.

| Quilt | Target in inches | Patches | Cut rows | Top (yd) | Binding (yd) | Backing (yd) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Card Trick](samples/card-trick.quilt) | 48 × 48 | 384 | 8 | 3½ | ½ | 3¼ |
| [Churn Dash](samples/churn-dash.quilt) | 36 × 36 | 153 | 5 | 1¾ | ½ | 2½ |
| [Half Log Cabin](samples/half-log-cabin.quilt) | 40 × 40 | 144 | 9 | 1⅞ | ½ | 2¾ |
| [Hunter’s Star](samples/hunters-star.quilt) | 48 × 48 | 384 | 4 | 3 | ½ | 3¼ |
| [Irish Chain on point](samples/irish-chain-on-point.quilt) | 42.4264 × 42.4264 | 241 | 5 | 2¼ | ½ | 3 |
| [Log Cabin](samples/log-cabin.quilt) | 36 × 48 | 108 | 9 | 2⅛ | ½ | 2½ |
| [Nine Patch](samples/nine-patch.quilt) | 36 × 48 | 60 | 3 | 1⅞ | ½ | 2½ |
| [Ohio Star](samples/ohio-star.quilt) | 36 × 36 | 189 | 4 | 1¾ | ½ | 2½ |
| [Patchwork Squares](samples/patchwork-squares.quilt) | 36 × 45 | 80 | 2 | 1¾ | ½ | 2½ |
| [Pinwheel](samples/pinwheel.quilt) | 40 × 40 | 128 | 2 | 2¼ | ½ | 2¾ |
| [Rail Fence](samples/rail-fence.quilt) | 36 × 48 | 144 | 3 | 1⅞ | ½ | 2½ |
| [Sawtooth Star](samples/sawtooth-star.quilt) | 36 × 36 | 153 | 4 | 1¾ | ½ | 2½ |
| [Tumbling Blocks](samples/tumbling-blocks.quilt) | 34.641 × 36 | 377 | 7 | 2⅛ | ½ | 2½ |
| [44″ mixed sampler](examples/Mixed-sampler-44.quilt) | 44 × 44 | 163 | 28 | 3 | ½ | 3 |
| [48″ mixed sampler](examples/Mixed-sampler-48.quilt) | 48 × 48 | 179 | 30 | 3½ | ½ | 3¼ |
| [36″ mixed sampler](examples/Mixed-sampler.quilt) | 36 × 36 | 159 | 26 | 2⅜ | ½ | 2½ |
| [Tumbling HST](examples/Tumbling-HST.quilt) | 36 × 36 | 540 | 5 | 2⅜ | ½ | 2½ |

</details>

**Independent arithmetic.** A separate reader expanded the serialized definitions, slots, sashes, borders and loose patches. The checks reconstructed coverage from coordinates, counted physical cuts and recomputed bolt capacity, waste, panel joins and yard increments. The application supplied the results under test. Reopening, ID changes and comparisons with earlier runs tested consistency separately.

- At 87.5%, 112.5% and 175%, 204 more plans accounted for 43,032 patches, 2,112 cut rows and 564 purchases. The 196 matching sizes and eight Patchwork Squares warnings agreed with the reference. Its 8 × 10 field of rounded 4″ or 5⅛″ squares finishes at 32″ × 40″ or 41″ × 51¼″. Finishing followed those dimensions.
- Across 544 other plans, the four half-square methods, both flying-geese methods, seam, size, stock, waste and copy count varied. All 114,752 patches, 63,220 starting cuts for sewing units and 1,504 purchases reconciled.
- At ¼″ the 48″ sampler has a 40½″ unfinished centre from three 12″ blocks and two 2″ gaps. Two 4″ borders on each axis bring the unfinished top to 48½″. All 179 patches and 30 cut rows were present. The top, binding and 40″ backing purchases were 3½, ½ and 3¼ yd.
- At ¼″ the 36″ Sawtooth Star has nine 17-patch blocks. Nine quartered and 36 halved squares give 108 triangles, plus 36 corners and nine centres. The three purchases were 1¾, ½ and 2½ yd. The 40″ Pinwheel needs 32 starting squares per colour at 5⅞″. Six fit per strip. Six strips per colour use 35¼″ before waste, or 1⅛ yd per colour after rounding. The purchases were 2¼, ½ and 2¾ yd.

### Coverage matrix

The independent checks used source geometry, elementary trigonometry, separate polygon and strip calculations, and action sequences with known end states. Earlier challenge cases were replayed alongside fresh generators, including seed `0x9f1fe3f`. A passing comparison with a previous build establishes stability only. The review also tested whether physically equivalent quilts produced the same instructions.

| Dimension | Evidence and result |
| --- | --- |
| D01 · Format 3, identity and order | The shipped files passed 408 reorder and reopen comparisons and 204 ID permutations covering 43,032 patches. **G01** breaks that property when two shape types describe the same regular hexagon. |
| D02 · Geometry and seam coverage | Independent line sweeps on 102 layouts covered 21,516 placements and 27,084 crossings. All 17 deliberate 1/64″ displacements were detected. Clearance held across 25,200 offsets and 10,800 cases checked with GEOS. The two checks rejected 1,008 and 834 deliberate contacts respectively. Of 432 repeated-point, half-hexagon and control outlines, all verified. All 144 displaced controls stayed unmeasured. Circle containment, stacks and overlap still depend on rotation in **G04–G06**. |
| D03 · Cutting, templates and grain | Checked 2,016 circular arc drawings and 672 fallbacks, 1,296 triangle plans, 648 strip-yield cases and 2,880 sewing grids. All 256 clipped-tip and control cases behaved as expected. Checks for 42 loose and 96 border cases passed. **G01** and **G02** escaped those controls. |
| D04 · Assembly and physical joins | Reconciled 1,348 rows and 31,192 placements across 180 plans, plus 4,384 joins and 560 size matches in 80 border plans. Checked 48 asymmetric and 108 saved sashed layouts. All 45 freeform block cases respected copy boundaries. **G02** gives incorrect written guidance despite correct joins. |
| D05 · Fabric and finishing | Independent checks covered 4,500 stock groups including 3,600 precut groups, 22,285 cut rows, 810 splits across available stock, 680 binding plans and 17,049 finishing cases at panel thresholds and 1/100,000″ either side. The stock calculations agreed given their inputs. **G01** and **G03** change those inputs incorrectly. |
| D06 · Resize, transform and reuse | Checked 96 rotations and reflections of framed designs with 24,576 inner patches and 6,144 strips. In 32 nested Card Trick plans, all 1,312 dimension checks and eight directional references per plan agreed. All 36 resize returns and 72 nearby controls passed. Inspector and transfer paths failed in **G03** and **G04**. |
| D07 · Commands, locks and progress | In 33 histories up to 8,013 patches, 709 edits survived Undo, Redo and stale-command checks. Another 33 did nothing and five were refused. A 221-edit sequence exercised the 150-entry limit and 89 locked refusals. All 3,150 snap positions matched. A separate browser round trip retained the saved cut progress. **G07–G08** occur when Undo runs during a gesture. |
| D08 · File and storage integrity | Checked 775 file and 775 autosave reads. All 76 malformed mutations were refused through file, recovery, library and live replacement without replacing the active quilt. Accepted incorrect positions in **G03**, **G04** and **G07** survived reload. Serialization alone cannot detect them. |
| D09 · Concurrency and replacement | Tested 270 callback orders, eight simulated and six browser Open outcomes, all six three-tab save orders, 18 three-writer races and 16 four-writer races. No stale writer won. Native IndexedDB also passed 14 delayed loads, nine rollback cases and 12 recovery races. The stale data in **G07–G08** lives in the editor. |
| D10 · Architecture and release | All 95 application modules were reachable. The module graph had 577 direct imports and zero cycles. The 32 modules reachable from [production](js/production.js) remain isolated from active state, sample data, UI and rendering. Static and release checks and the 102-file offline inventory passed. |
| D11 · Duplication, branches and bespoke rules | Scanned 4,605 functions across the application and service worker. No matching normalized bodies at least 80 characters and 25 tokens long. Four exact cross-file sequences of 40 or more tokens are discussed below. Targeted compiler diagnostics found no unreachable statements, fallthrough or unused local declarations. Dynamically infeasible paths can still exist. |
| D12 · Browser, release and print | All 241 Node tests and 2,229 Chromium module checks passed, including 898 cutting checks. Strict type checking passed for the three configured modules. Chromium passed 1,005 checks across all 27 desktop sections and 497 across all 14 phone-width sections. See the packet checks below. |

### Production packet and release checks

- Letter and A4 output for the 17 shipped files at 100% with ¼″ seams and 125% with ⅜″ seams and Sew first produced 68 guides spanning 340 pages. Patch counts, cutting rows, purchases and finishing quantities agreed. Each paper format retained 89 original and 116 enlarged linked cut references. The enlarged sampler showed a 50¾″ unfinished centre and 60¾″ unfinished top.
- Replayed the 30 saved F01–F07 challenge and control files on both papers. The 60 guides covered 214 pages. All 32 template pages had a 72-point calibration square. The previous seven targeted corrections held.
- Printed 21 additional saved projects and controls on both papers, yielding 42 guides spanning 113 pages and another 34 template pages. Five of those projects also ran on the parent commit. These checks confirm that the affected instructions and purchases reach the printed packet. G07 and G08 were exercised separately with pointer and keyboard input.

### Architecture and maintenance judgment

Keep Format 3. The evidence points to multiple answers to the same physical question after the file is read. Consolidate the decisions in this order.

1. **Template orientation and grain.** Keep all valid fits until grain and stock are resolved. Use the resulting physical edge and grain for the template, cutting list and assembly advice. Make the hexagon permutations and the unequal-leg wedge permanent controls for G01–G02.
2. **Exact placed geometry.** Share full-precision shape and position resolution across drag, typed moves and Paste. Use the same analytic curves for containment, identity and intersection tests. Keep display rounding at the output boundary. Exercise G03–G06 through save, reopen and production.
3. **Gesture lifetime.** Tie all cached drag and selection data to the design revision. Test deletion of a different patch during the gesture for G07–G08. Preserve selection-only interaction and cut progress.

The largest explicit branch counts were 16 each in [border instructions](js/assembly-views.js#L254) and [unit recognition](js/edge-fit.js#L25), counting conditionals, loop statements, cases and catches separately from Boolean operators. No failing case justified rewriting those functions wholesale. The four repeated sequences cover [image selection](js/app.js#L201-L205) and [import](js/pattern-import.js#L741-L745), [layout extrema](js/quilt-checks.js#L214-L216) and [yardage](js/yardage.js#L550-L555), [loose layouts](js/pattern-import.js#L516-L521) and [sample generation](js/sample-quilts.js#L46-L54), and two import lists. Share the physical bounds calculation when addressing G03–G06. Keep the quilting-specific rules for clipped tips, angled setting pieces and sewing groups.

**Ruled out.** Converting a continuous band into separate sashing strips changed 16 of 32 directional angles. The [local print convention](QUILT_FORMAT.md#L488-L491) accounts for those turns. The printed allocations agreed and the 96 cornerstone placements were stable. The eight rounded Patchwork Squares warnings also reflect real dimensions. Neither observation counts as a defect.

### Merge decision and limits

**Hold development at 9f1fe3f.** Before merging, reproduce G01–G03 with permanent regressions, correct them and verify the printed outputs against independent dimensions and purchases. Resolve or explicitly accept the residual risks in G04–G08. Repeat the matrix and the live gestures on the candidate revision. No fixes, permanent tests, version changes or merge were made in this review.

The permanent checks can be replayed with `bash tests/check.sh all` and `node tests/sample-production.test.mjs --focus --stock 20 25`. Generated probes and PDF checks ran outside the repository. Chromium on local HTTP covered desktop and phone widths. PDF inspection checks software output. Other engines, physical printers, actual mobile hardware and sewn fabric remain untested.

**Timing for drift only.** Standard production 114.7 s, narrow stock 64.9 s, source reconstruction 26.0 s, coverage 6.1 s, generated stock 4.6 s, static 309.9 s, modules 500.5 s, original prints with controls 416.5 s, enlarged prints 300.7 s, prior challenge batches 443.5 s and 218.7 s. Summed browser section times were 3,800.4 s desktop and 598.5 s phone width. Runs shared the machine. No result was accepted or rejected on elapsed time.

## Historical resolution of F01–F07 from a5c5ef1

**All seven findings are fixed on development.** The three release blockers were addressed first. The merge hold in the historical review below applies to [a5c5ef1](https://github.com/ddeback/QuiltPlanner/commit/a5c5ef19c35f8597b10ce255f07a75c63d240b57). The changes preserve the Format 3 file structure.

### Findings and permanent regression coverage

| Finding | What changed | Verification |
| --- | --- | --- |
| F01 · P1 · Block ownership | [Unit membership](js/unit-membership.js) reserves unrecorded parts by copy when blocks must be assembled separately. Cutting and edge measurement respect the same boundary. | [Assembly tests](tests/assembly-orientation.test.mjs) and a [frame test](tests/feature-layout.test.js) cover freeform and within-copy units. The 24 failing repeats now have zero cross-block pairs. The 21 controls and 45 detached comparisons held. On-point setting pairs still work. |
| F02 · P1 · Clipped wedge | [Template planning](js/template-plan.js) requires a full-size pattern when a clipped cutting line cannot be printed. Finished size stays unmeasured. For equal stock, [drawing selection](js/cut-templates.js) prefers the one that fits the page and keeps the stable reference hand when both fit. | [Physical cut tests](tests/physical-cuts.test.mjs) cover typed, drawn and mixed copies, both ID orders, portrait fit and target search. All 64 oversized cases require a pattern, 128 printable or wider-angle controls verify and 64 displaced controls remain unmeasured. Neither linked ID order offers the unsupported 22¾″ × 9.024″ target. |
| F03 · P1 · Mirrored seams | [Compound assembly](js/compound-assembly.js) resolves mirrored patches, rows and stacks in sewing order. The [chart](js/draft-assembly.js) shows that order, with the correct triangle corners, pressing directions and measurements. | [Assembly tests](tests/assembly-orientation.test.mjs) include asymmetric horizontal and vertical joins. Both reported ¼″ seam examples now read 10½″ at the first join. All 48 direct, 108 saved sashed and 96 transformed plans passed. |
| F04 · P2 · Snap precision | [Layout](js/layout.js) supplies unrounded physical positions for both sides of a drag. [Movement](js/quilt-edits.js) preserves a snap through release and removes only arithmetic noise. | [Fractional motions](tests/domain-model.test.mjs) and [Chromium drags](tests/browser/sections/canvas.py) cover both snap modes. All 3,150 generated returns matched exactly. The Star stayed 32″ square through undo, redo and reload, retaining two cut marks, eight border repeats and one 1¼ yd backing purchase. |
| F05 · P2 · Curved bounds | [Geometry](js/geometry.js) measures extrema along transformed arcs. Selection, grid snapping, overhang checks and [finishing](js/yardage.js) share this calculation. | [Physical cut tests](tests/physical-cuts.test.mjs) cover circles, a reflected quarter circle and binding. All 528 generated cases passed. A rotated 52 1/32″ circle still needs 3½ yd on a 60″ bolt. A true 52″ circle [snapped home](tests/browser/sections/canvas.py) needs 1¾ yd. |
| F06 · P2 · Detached edges | [Production](js/production.js) checks perimeter grain even when there is no assembly chart. Linked charts reuse the result. | [Pinwheel tests](tests/assembly-orientation.test.mjs) preserve the reference and location after unlinking. All 24 bias cases warned and all 18 aligned controls stayed clear. The original C1 warning remains 2½″ from the left. |
| F07 · P2 · Border edges | [Cut allocation](js/cut-allocation.js) checks the outermost border against the completed top. A centre edge handled before adding borders gets its own location and warning. Covered border layers are excluded. | [Border tests](tests/assembly-orientation.test.mjs) cover linked, detached, layered and partially detached borders. Across three patterns, both travel directions and four sides, 48 bias cases warned and 48 aligned controls stayed clear. B2 is identified 6″ from the left in both forms. |

### Cutting, assembly and yardage

The [production matrix](tests/sample-production.test.mjs) ran each design at 100%, 125% and 150%, with ⅛″, ¼″, ⅜″ and ½″ seam allowances in Cut from squares, Sew first and Sew and trim. Both CSVs matched the original sample results at a5c5ef1 byte for byte. The counterexamples above exercise failures that those sample totals alone cannot detect.

| Coverage | Passed | Physical patches | Matched edges | Cut rows | Assembly rows | Fabric purchases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Every file in samples and examples, plus nine edits, 40″ usable width, 10% waste | 936/936 | 202,896 | 58,428 | 15,000 | 1,836 | 2,844 |
| 48″ sampler, linked and loose Sawtooth Star and Pinwheel, 20″ usable width, 25% waste | 180/180 | 26,676 | 7,176 | 1,728 | 432 | 432 |

Separate checks overlap these designs. An independent expansion of the 17 source files at 87.5%, 112.5% and 175% reconciled 43,032 patches, 2,112 cutting rows and 564 purchases across 204 plans. Of those, 196 matched the target. The eight Patchwork Squares warnings were correct. Ruler rounding produces a 32″ × 40″ or 41″ × 51¼″ field at the affected scales, and the finishing calculation used the sewn dimensions. A further 544 plans varied the half-square and flying geese methods, seams, stock, waste and copy count. All 114,752 patches, 63,220 starting cuts for sewing units and 1,504 purchases reconciled.

Generated tests checked 2,880 sewing grids covering eight methods, 180 row and section plans, 80 border plans, 4,500 stock groups and 680 binding plans. All 408 reorder and reopen comparisons and 204 ID permutations preserved the checked production results.

### Verification and merge readiness

The permanent suite gained 16 Node tests and two Chromium drag tests. All 241 Node production checks passed. Static, release and offline checks passed, including 102 cached files. The module graph has 95 modules, zero cycles and 32 modules reachable from production.

The first version of F02 preferred the narrower drawing even when both orientations fit. Three existing module tests caught changes to the reference triangle, its reversed cutting instructions and the shared grain arrow. Frame selection and printing now share one page-fit check. The stable tie-break remains in effect when the candidates have the same printability.

Type checking and all 2,229 Chromium module checks passed, including all 898 cutting checks. On Letter and A4, the 17 originals at ¼″ and the 125% versions at ⅜″ with Sew first produced 68 guides spanning 340 pages. The checks reconciled patch counts, cutting rows, purchases and finishing amounts. Each paper size had 89 original and 116 enlarged linked cut references. The sampler’s unfinished centre and top read 40½″ and 48½″ at the original size, then 50¾″ and 60¾″ at the enlarged size.

All 30 saved challenge projects and controls were checked on both paper sizes. The 60 guides covered 214 pages. PDF text checks confirmed each of the seven corrections, including the printed warning when no pattern is available. All 32 template pages had a 72-point calibration square. No change was made to the file format or release version.

Chromium passed all 1,005 checks across 27 desktop sections and all 497 checks across 14 phone-width sections. To rerun the permanent suites, use `bash tests/check.sh all` and `node tests/sample-production.test.mjs --focus --stock 20 25`. The additional generated cases and PDF comparisons were independent verification runs.

**Earlier merge assessment.** The targeted F01–F07 verification supported merging at the time. The independent review above supersedes that decision. This was targeted remediation and regression testing against the independent review, with no merge to main. Browser testing used Chromium on local HTTP. Real printers, physical sewing, other browser engines and mobile hardware were outside this verification.

**Timing observations for drift.** Standard 113.2 s, narrow 60.1 s, independent reconstruction 30.2 s, coverage 6.7 s, stock 4.0 s, static 205.5 s, modules 438.5 s, original prints with controls 305.0 s, enlarged prints 287.5 s, challenge batches 460.6 s and 214.8 s, desktop 1,442.4 s and phone width 300.2 s. These runs shared the machine. Elapsed time did not affect acceptance.

## Historical independent 12-dimensional review of development · a5c5ef1

**Original decision at a5c5ef1 · Hold the merge to main.** Three blockers remained at that revision. A sewing batch can use pieces from two blocks that the instructions require separately. A manual wedge template can omit the cut that makes it fit its fabric. A mirrored block can tell the quilter to check the wrong width or height. Four further defects affect purchases, cut progress and warnings about stretching exposed edges. **All seven reproduced in saved projects and in Chromium’s Letter and A4 guides.**

Reviewed [a5c5ef1](https://github.com/ddeback/QuiltPlanner/commit/a5c5ef19c35f8597b10ce255f07a75c63d240b57) against the [main merge base at 70b398f](https://github.com/ddeback/QuiltPlanner/compare/70b398f...a5c5ef1), covering 71 commits and 305 changed files. The review included the application outside the latest patch. The scope and independent checks for each dimension were set before execution. The seven findings were open at review time. Their resolutions are recorded above.

**Regression assessment.** All seven failure paths also reproduce on [ea044f1](https://github.com/ddeback/QuiltPlanner/commit/ea044f18fa3cb428f3090cf10c682d4081fb45f5). I found no new failure among these seven attributable to the latest commit. The last two are gaps in the expanded grain checks. The latest change improved one side of each comparison. The earlier resolution below covers the cases tested then.

### Release blockers

#### F01 · P1 · Sewing units cross the boundary between independently assembled blocks

In `freeform.quilt`, four 5″ half-square triangles meet at the centre of a square. Each long edge is on the perimeter. Repeat it 2 × 2 with Cream on top and left, Teal on right and bottom. In both sew-first modes the only four long-edge pairs span adjacent copies. The guide uses eight of the 16 triangles in four 5½″ pressed squares, with no spares. It then asks the quilter to prepare four separate 7.5711″ unfinished blocks before joining the rows. Those pieces cannot be in both assemblies. The warning about missing internal joins leaves the conflicting block order in place.

[Unit membership](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/unit-membership.js#L6-L16) assigns ownership through recorded construction. Two unrecorded parts [compare equal](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/unit-geometry.js#L133-L135) even across copies. [Block instructions](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/assembly-views.js#L87-L93) still assume independent preparation. Scope geometric pairing to the actual assembly partitions, while preserving valid within-copy units and intentional on-point setting pairs. Require zero crossings in the 24 failing repeats. Keep the 21 single-copy or cut-first controls and 45 detached comparisons.

#### F02 · P1 · A clipped template can be certified without a usable cutting outline

Open `acute-typed.quilt`. The 15° wedges have a 9⅜″ base and a ¼″ seam. The guide offers one layer cake square and says to draw each wedge at full size on a 10″ × 3⅛″ blank. An ordinary pointed offset spans `9.375 + 0.25 × (1 + cot 7.5°) = 11.524″`. Even the blank diagonal is only 10.477″. [The drawing clips the tip](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/geometry.js#L159-L166), but the guide gives no location for the flat and no printable template. The clipped shape itself fits.

[Manual drafting](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/template-plan.js#L71-L79) accepts typed dimensions before checking for flats. [Selection of the shared drawing](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/cut-templates.js#L255-L261) breaks ties by ID, which can change [finished-size certification](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/edge-fit.js#L479-L481). Swapping just the IDs in `acute-mixed-a.quilt` and `acute-mixed-b.quilt` flips verified to unmeasured at all four allowances. Equivalent 2 × 2 repeats offer 13 versus zero choices for a 22¾″ × 9.024″ target.

Decide whether the actual cutting line can be reproduced before selecting the wording. Require a pattern unless the guide gives enough information to locate the flat. Require identical status, stock guidance and target choices under ID swaps and typed versus drawn geometry. All 32 oversized typed cases omitted the instruction. All 32 drawn counterparts required a pattern. Keep the 64 printable, 64 wider-angle and 64 displaced controls.

#### F03 · P1 · Mirrored compound blocks report the wrong intermediate size

[The chart](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/draft-assembly.js#L136-L147) says to mirror before piecing. [The joining sequence](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/compound-assembly.js#L59-L92) still accumulates the original order. With ¼″ seams, the first two units of a mirrored 2″, 3″, 7″ row give `7 + 3 + ½ = 10½″` unfinished from the left. `asymmetric-h.quilt` says 5½″. With row heights 2″, 4″, 6″, `asymmetric-v.quilt` says 6½″ after the first top-down join instead of 10½″. A quilter following that check could unpick a correct seam. The final 12½″ checkpoint passes in both cases.

Derive chart order, sewing direction, press direction and running measurements from the same transformed sequence. Recheck the 8 horizontal and 12 vertical failures and 28 upright or symmetric controls. The problem persisted in 72 of 108 sashed layouts. Their 6,204 patch assignments and 3,624 sashing and cornerstone references agreed.

### Other findings at a5c5ef1

#### F04 · P2 · Snapping a grid back into place changes backing and loses a completed cut

In `snap-framed-before-a5c5ef1.quilt`, a 12″ Sawtooth Star has a 5″ border and the quilt was resized to 32″. With the centre grid selected, move left and up 1″ each using Shift and the arrow keys. Drag diagonally back about 1.02″ on each axis until the snap dot appears, then release. The stored size becomes 32.0001″ square and the guide reports it as verified. On a 40″ bolt with 4″ margins it goes from one 40″ length at 1¼ yd to two 40⅛″ lengths at 2¼ yd. Only one of two completed border rows remains matched. Eight 4″ sawtooth repeats no longer fit. Redo and reload retain the error. Returning by keyboard restores all three results.

[Snap points](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/editor.js#L574-L601) combine rounded centres with scaled offsets. The chosen motion of 1.000068…″ becomes [1.0001″](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/quilt-edits.js#L937-L952) and [grows the centre](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/quilt-edits.js#L455-L463). Calculate both snap endpoints from the physical geometry and preserve the exact aligned displacement. Keep strict purchase thresholds for genuine overhangs. Of 3,150 candidate drags, eight overshot on both axes. The five distinct affected configurations all failed the replay. The 32″ case was also reproduced with Chromium mouse input on both revisions.

#### F05 · P2 · Rotating a circle can halve the backing estimate

Compare `circle-52-0.quilt` and `circle-52-2.quilt`. A 52 1/32″ circle centred on a 52″ canvas always projects to its diameter. With 4″ margins it needs 60⅛″ after rounding. On 60″ fabric that means two lengths, 3½ yd and batting wider than a 60″ throw. At 2° the sampled span is `52.03125 × cos 2° < 52`. The outside warning disappears and the estimate becomes 1¾ yd and throw batting. The design is explicitly unmeasured. The defect concerns the fallback purchase and overhang advice.

[Outside checks](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/quilt-checks.js#L34-L40) and [finishing](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/yardage.js#L543-L552) use [display vertices](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/geometry.js#L600-L605). Share analytic bounds of transformed curves, using [arc extrema](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/geometry.js#L870-L891). Of 528 cases, 70 understated backing and batting and 24 missed an overhang. These counts overlap. All 264 contained controls were correct.

#### F06 · P2 · Unlinking the last grid removes a needed bias warning

In `linked.quilt` the 10″ Pinwheel has a directional half-square triangle at 45°. Cut C1 is 4¼″ × 8⅜″. Its 5″ exposed edge projects 3.5355″ onto each grain axis. The linked guide warns at 2½″ from the left. In `loose.quilt` the cut and verified size are unchanged, but the warning disappears. [Assembly returns early](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/assembly-plan.js#L242-L249) before [grain analysis](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/assembly-plan.js#L259-L262). Make the physical check available to purchasing and printing even when there is no grid chart. All 12 linked cases warned and all 12 detached cases missed it. Both forms previously missed all 24. Preserve the 18 aligned controls.

#### F07 · P2 · The exposed edge of a linked pieced border is skipped

Compare `border-linked.quilt` and `border-loose.quilt`. On an 8″ centre with a 4″ sawtooth border, B2 is a 3½″ × 6⅞″ blank with a 45° print. The exposed 4″ edge has 2.828″ components along both grain axes. Only the detached guide warns at 6″ from the left. [Perimeter selection](https://github.com/ddeback/QuiltPlanner/blob/a5c5ef19c35f8597b10ce255f07a75c63d240b57/js/cut-allocation.js#L190-L199) takes the centre bounds and skips border slots. Resolve exposure from actual layer boundaries. Retain any needed warnings for interior joining edges separately. Across sawtooth, flying geese and diamond borders, both travel directions and all four sides, 24 linked warnings were missing and 24 detached warnings appeared. The previous revision missed 40 of 48. Keep all 48 straight-grain controls clear.

### Cutting, assembly and yardage

Every `.quilt` in `samples/` and `examples/` was exercised. [The production matrix](tests/sample-production.test.mjs) used 100%, 125% and 150% sizes, ⅛″, ¼″, ⅜″ and ½″ seams, and Cut from squares, Sew first and Sew and trim. Both CSVs matched the previous verification run. The 180 focus plans use different stock settings. The independent checks below revisit many of the same designs, so their counts should be read separately.

| Designs and settings | Plans passed | Patches | Matched edges | Cut rows | Assembly rows | Fabric purchases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 13 samples, four examples and nine edited layouts, 40″ usable width and 10% waste | 936/936 | 202,896 | 58,428 | 15,000 | 1,836 | 2,844 |
| 48″ sampler, loose and linked Sawtooth Star and Pinwheel, 20″ usable width and 25% waste | 180/180 | 26,676 | 7,176 | 1,728 | 432 | 432 |

**Three checks by hand.** These use the original dimensions, ¼″ seams, Cut from squares, a 40″ bolt, 10% waste and 4″ backing margins. Top purchases are rounded per fabric to eighths of a yard. Backing is rounded to quarters.

| Design | Sewing and cutting arithmetic | Top, binding and standard backing |
| --- | --- | --- |
| 48″ mixed sampler | Three 12″ blocks and two 2″ gaps give 40″. Twelve 12½″ × 2½″ sashes and four 2½″ cornerstones give a 40½″ unfinished centre. Border checks are 48½″ × 40½″ and 48½″ square. The four fabric lengths of 39⅛″, 57¼″, 5¼″ and 5¼″ give 1¼, 1¾, ¼ and ¼ yd. | 3½ yd, ½ yd, 3¼ yd |
| Sawtooth Star | Nine blocks of 17 patches give 153. Nine 7¼″ squares yield 36 quarter triangles. Thirty-six 3⅞″ squares yield 72 half triangles. Add 36 corners and nine centres. Shared ends leave 25″ of Cream and 28½″ of Navy, ⅞ yd each. | 1¾ yd, ½ yd, 2½ yd |
| Pinwheel | Sixteen blocks of eight triangles give 64 triangles per colour. Each colour needs 32 starting squares at 5⅞″, six per strip. Six strips use 35¼″. With waste this is 38.775″, rounded to 1⅛ yd per colour. | 2¼ yd, ½ yd, 2¾ yd |

**Independent expectations.** Area and line sweeps used source coordinates. A separate reader expanded Format 3 pieces directly from JSON. The editor and production modules supplied actual results. The reference calculations used physical membership, opened triangles, integer strip capacity, panel lengths and purchase increments. Reordering and save/reopen checks measure consistency and cannot alone prove the math.

- At 87.5%, 112.5% and 175%, 204 plans accounted for all 43,032 patches, 2,112 cutting rows and 564 fabric purchases. Of these, 196 verified and eight correctly warned about Patchwork Squares. After eighth-inch rounding, its 8 × 10 field uses 4″ or 5⅛″ finished squares and measures 32″ × 40″ or 41″ × 51¼″. Finishing followed the sewn size in all eight.
- Another 544 plans across the 17 files varied four half-square methods, two flying geese methods, scale from 75% to 150%, all four allowances, stock width, waste and one to five copies. All 114,752 patch instances and 1,504 purchases reconciled. The reverse calculation checked 63,220 starting cuts for pre-sewn units.

### Coverage matrix

| Dimension | Evidence and limits |
| --- | --- |
| D01 · Domain ownership and identity | All 408 reorder and reopen comparisons preserved quantities, completion and finishing. Another 204 ID permutations across all 17 files preserved physical allocation, batches and warnings. F01 and F02 require constructed counterexamples. |
| D02 · Geometry and precision | Verified 21,516 placements in 102 scaled layouts with 716 scan intervals. Detected 17 deliberate 1/64″ displacements. A fresh seed gave 25,200 offset variants and rejected 1,008 deliberate contacts. Independent GEOS checks covered 9,900 further variants and 762 controls. The worst four-decimal coordinate clearance loss was 0.000070″. F05 affects world bounds. |
| D03 · Cutting and grain | Across 2,880 generated sewing plans, 6,192 fabric rows and 180,003 starting cuts agreed with batch, spare, opening and purchase math. Also checked 2,016 arc SVGs, 672 fallback cases, 1,296 triangle plans and 648 strip calculations. F02, F06 and F07 affect the directions accompanying the cuts. |
| D04 · Assembly | Reconciled 31,192 placements and 1,348 rows over 180 plans plus 8,992 placements and 4,384 joins in 80 border plans. Final sizes and counts alone missed the sewing sequence errors in F01 and F03. |
| D05 · Yardage, inventory and finishing | Seed `0xa5c5ef1` covered 4,500 stock groups, 22,558 rows, 318,296 strip cuts and 3,600 precut groups. All 55,257 assertions at 16,988 finishing boundaries passed. Checked 340 straight and 340 bias binding plans. F04 and F05 feed incorrect spans into otherwise consistent purchasing math. |
| D06 · Transformations and reuse | Eight square symmetries in 96 framed plans covered 24,576 core patches and 6,144 strips. An independent set of 96 plans covered 32 snapshots, 32 Duplicate or Paste operations and 96 unlinks. Geometry survived. Instructions diverged in F03, F06 and F07. |
| D07 · Editing, locks and history | In 25 histories reaching 8,013 patches, 532 edits each passed Undo, Redo and stale-command checks. Another 27 did nothing and four were refused. The mouse versus keyboard comparison found F04. |
| D08 · File and browser persistence | Checked 584 project and 584 autosave reads. All 76 damaged inputs were refused through file, storage, library and active-project paths, leaving the open project unchanged. All 19 demonstration files reopened without repairs and retained patch order, purchases, check categories and size status after export. This includes the incorrect snap state in F04. |
| D09 · Concurrency | Checked 270 callback orderings, eight simulated and six browser Open outcomes. Each of 18 three-writer IndexedDB races had one winner and two stale writes rejected. Old native drags with reused IDs could not alter the replacement project. |
| D10 · Architecture | Scanned all 95 application modules and the worker. Found 574 direct imports, zero cycles and 32 modules reachable from production. The existing dependency checks passed. The remaining risks concern where physical decisions are made. |
| D11 · Duplicate functionality, branching and bespoke rules | Examined 4,595 function bodies. Three cross-file exact token runs of at least 40 tokens covered image handling, loose layout setup and imports. No matching normalized whole bodies passed the 80-character and 25-token filters. The largest branch counts were 16 in `borderInstructions` and `unitsOf`. The consequential duplication is deciding the same physical fact in different ways. |
| D12 · Browser, release and print | Static, type, release and offline checks passed, including 102 cache entries. All 225 Node checks and 2,229 Chromium module checks passed. Chromium passed 1,003 checks at 1,280 px and 497 at 390 px across 27 desktop and 14 narrow sections. All 17 originals at ¼″ and 125% versions at ⅜″ with Sew first matched the expected top, binding, backing and cut counts on Letter and A4. Their 68 guides covered 340 pages, with 89 original and 116 scaled linked cut references per paper size. |

**Prior fixes under stress.** The previous drag, transformation, perimeter, four-at-a-time, typed-size, polygon, manual-turn and mixed-role checks held. Replays included 126 perimeter variants, eight Irish Chain cases, 108 batch plans, 48 mixed-role cases, 36 exact size returns with 72 near misses, and 94,464 outline comparisons. All 432 focused sewing measurements verified, including 144 half-hexagon cases. All 144 displaced controls remained unmeasured. For the 30 challenge projects, all 60 guides reproduced the expected controls or the documented failures. The one-inch reference squares on all 32 template pages measured 72 PDF points per side.

### Merge decision and next review

Keep the Format 3 project model. The highest-value change is to make one assembly sequence responsible for unit ownership and intermediate measurements (F01, F03). Base template availability on the reproducible cutting line (F02). Share physical coordinates between editing, bounds and finishing (F04, F05). Compute exposed-edge grain from placed cuts independently of whether an assembly chart is present (F06, F07). The evidence supports those focused changes. The saved format already describes the geometry and placements needed to correct these cases.

Before reconsidering the merge, turn the seven counterexamples and their controls into permanent tests. Require independently sewable blocks, reconstructible manual cuts, correct measurements at each join and invariant purchases and grain advice for physically equivalent designs. Repeat the supplied design matrix and compare the visible instructions in both paper formats.

**Scope limits.** One independent state pass stopped early. The replacement checks were run directly, including browser gestures, history, persistence and concurrent writes. Testing used Node 24.22.3 and Chromium 156 on local HTTP, with desktop and narrow viewports. PDF text, selected vector measurements and browser behavior were checked. Physical sewing, printer scaling, real mobile hardware and other browser engines remain unverified.

**Timings for drift only.** Standard 97.8 s, narrow 42.3 s, independent source reconstruction 20.1 s, source coverage 3.8 s, stock checks 3.8 s, static 198.3 s, modules 459.2 s, original prints plus controls 287.9 s, challenge batches 474.6 s and 287.0 s. Scaled prints took 158.4 s. The combined browser run took 1,866.3 s. Section durations summed to 2,979.6 s on desktop and 539.9 s on narrow screens. These sums include parallel work. Runs shared the machine. Elapsed time played no part in the decision.

## Historical resolution of the independent review at ea044f1

**No remaining merge blocker was found in the tested scope.** The eight reported defects have targeted regression coverage on `development`. The separate half-hexagon measurement gap is closed. No merge has been performed. The findings below describe the tested working tree based on [ea044f1](https://github.com/ddeback/QuiltPlanner/commit/ea044f18fa3cb428f3090cf10c682d4081fb45f5). The earlier hold decision further down this page refers to that original revision.

### Changes and evidence

| Finding | Resolution | Regression evidence |
| --- | --- | --- |
| E01 · P1 · Drop after Open | [Library drags](js/app.js) carry the identity of the originating page and project generation. The [editor](js/editor.js) checks both before resolving a local ID. Replacement clears gestures, queued movement and tracked touches. | On delayed Open, neither a fabric with a reused ID nor a shape from the previous quilt changed the new drawing, history or saved project. Fresh drops still work. The [canvas tests](tests/browser/sections/canvas.py) include release of an old pointer during a new gesture. |
| E02 · P1 · Midpoint loses grain | [Perimeter recognition](js/cut-allocation.js) recovers straight runs on the circular sewing line without editing the template. It checks the original exposed edge even when a pressed unit consumes the patch. | All 126 variants matched, including all 44 previous misses. All eight Irish Chain On Point cases matched. The 8″ side on a 6⅝″ blank now has a bias warning. [Turn, reflection, transfer and kink tests](tests/assembly-orientation.test.mjs) |
| E03 · P1 · Conflicting four-at-a-time directions | [Triangle recipes](js/cut-triangles.js) specify which side follows straight grain for each method and member. [Assembly](js/assembly-plan.js) and the shopping checks use the same edge assessment, including plain fabric. | All 24 four-at-a-time layouts identify the bias and all 84 controls avoid the contradiction. For the 8″ example, the two 6⅞″ blanks are unchanged. All four exposed corners are named. [Methods, mixed fabrics and interior batches](tests/assembly-orientation.test.mjs) |
| E04 · P2 · Restoring a finished size | [Canvas sizing](js/quilt-edits.js) subtracts the borders at physical precision and removes only floating-point noise. No backing threshold or border fit tolerance changed. | 18 two-axis and 18 width-only returns preserved repeat fit and progress. All 72 intentional ±1/64″ deviations were rejected. In Chromium the 28″ sampler still needed 1 yd on a 36″ bolt, 36″ square batting and seven 4″ repeats. Both ticks matched after reload. [Regression](tests/domain-model.test.mjs) |
| E05 · P2 · Rotation preview | [Movement and rotation](js/editor.js) render the prepared proposal, including affected copies outside the selection. Release submits that proposal. Invalid turns restore the original drawing. | All 159 rendered placements agreed with release in the targeted probes. The [canvas](tests/browser/sections/canvas.py) and [block](tests/browser/sections/blocks.py) checks include shared edits, a rejected turn, cancellation, stale edits and history. |
| E06 · P2 · Polygon traversal | [Offset cleanup](js/geometry.js) follows the first geometric collapse as the allowance grows, resolves simultaneous collapses together and keeps the longer side of a closing slot. The independent clearance check still rejects unsafe results. | No stock or availability differences in 94,464 reversal pairs. All 224 transformed projects verified and all 224 displaced controls lost verification. Every traversal of the first example needs a 5¼″ × 4½″ blank on ¼ yd. The second fits one charm. [Geometry](tests/geometry.test.js) and [purchases](tests/physical-cuts.test.mjs) |
| E07 · P2 · Missing manual turn | [Manual directions](js/production.js) retain the physical cutting reference and orientation for both typed dimensions and point-by-point drafting. | All 384 stock calculations agreed. Both sets of 96 oversized templates include the 45° turn, 192 printable controls keep the arrow and 128 displaced controls fail certification. The trapezoid spans 11.2071″ upright and 7.9246″ on each turned axis, fitting the listed 8″ blank. [Regression](tests/physical-cuts.test.mjs) |
| E08 · P3 · Mixed-grid role | [Cut allocation](js/cut-allocation.js) checks recorded unit membership before inferring a role. An exposed Pinwheel half keeps its cut, chart and print direction. A true bias edge still gets a warning. | All 48 neighbor comparisons matched across eight poses and three angles. The 12 biased halves in each layout kept their warnings, with no false setting labels. [Regression](tests/assembly-orientation.test.mjs) |

**Rotation policy.** Whole linked blocks stay in their cells. Loose patches turn around the selection centre. A mixed 180° turn can still place patches on top of one another. Its preview now shows the same overlap and 144 square inches of uncovered space as the committed layout. The guide still flags the overlap. Refusing every such edit would also disallow deliberate layering.

**Half hexagons.** [Angled fit](js/angled-fit.js) reconstructs both slants and flats from actual strip trim height, long-edge spacing and seam allowance. For finished rise h and allowance s, each slant measures 2h/√3. Subtract 2√3 × s from the long cut to get the finished base, then subtract one slant to get the short flat. All 72 plain strip cases and 72 directional counterparts verified across typed, drawn, linked and detached forms. Both returned five target choices. All 144 displaced controls in the geometry run stayed unmeasured. The [permanent test](tests/physical-cuts.test.mjs) rejects bad spacing, short trim and a displaced join.

**Duplication.** [Draft assembly](js/draft-assembly.js) now resolves each block’s placements, frame core and physical cuts once for both grid and [compound charts](js/compound-assembly.js). Chart checkpoints use the same recipe as the assigned cut. Independent comparisons covered 96 transformed plans with 24,576 core patches and 6,144 frame strips, 180 row plans with 31,192 placements and 80 border plans with 4,384 joins. The [system map](ARCHITECTURE.md) follows the new dependencies. The graph has 95 application modules and a separate worker, 574 direct imports, 32 modules on the production path and no cycles. The repeated frame lookup disappeared from the duplicate scan.

### Verification

The [sample suite](tests/sample-production.test.mjs) used 100%, 125% and 150% sizes, ⅛″, ¼″, ⅜″ and ½″ seams, and all three cutting and sewing modes. The two production CSVs match the audited revision byte for byte. They check quantities. The separate packet tests below check the revised text. Counts reflect repeated tests of the same designs.

| Population | Plans passed | Patches | Matched edges | Cutting rows | Assembly rows | Fabric purchases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 13 samples, four examples and nine edited layouts at 40″ usable width with 10% waste | 936/936 | 202,896 | 58,428 | 15,000 | 1,836 | 2,844 |
| 48″ sampler and loose and linked Sawtooth Star and Pinwheel at 20″ usable width with 25% waste | 180/180 | 26,676 | 7,176 | 1,728 | 432 | 432 |

- **Independent math.** For all 17 files, a separate reconstruction from Format 3 checked 204 more plans at 87.5%, 112.5% and 175% with the same four seam allowances and varying bolt widths, margins, waste and methods. It accounted for 43,032 physical patches, 2,112 cutting rows and 564 top purchases. Of these plans, 196 hit the target and eight correctly warned about rounding. For Patchwork Squares, 80 squares at 3.9375″ round up to 4″, yielding 32″ × 40″. At 5.0625″ they round up to 5⅛″, yielding 41″ × 51¼″. Recalculating backing and binding from those finished sizes confirmed the warnings and purchases. A further 680 finishing cases covered straight and bias binding, with and without stock assigned.
- **Stress checks.** Another reconstruction checked 21,516 placement coordinates across six scales and detected the intentional displacement in every file. The stock generator covered 4,500 groups and 318,396 strip cuts. All 17,016 finishing boundary cases agreed with integer arithmetic. All 25,200 seeded offsets cleared the requested seam and 1,008 deliberate contacts failed the independent distance check. A separate GEOS check confirmed 40,824 projecting-tip outlines.
- **Rendered output.** On Letter and A4, 34 original-size production guides matched the expected cut counts, top purchases, both backings and binding across 76 Letter pages and 73 A4 pages. Each paper size included all 89 expected linked cutting references. A deliberate gap kept the control unmeasured. Another 25 challenge projects produced 50 guides and 18 template sets. Packet text confirmed the new instructions. The sampled calibration squares measured 72 × 72 PDF points.
- **Repository and browser checks.** Static checks, offline assets, release stamping, type checks and 225 production tests passed. Chromium passed 2,229 module checks, 1,003 desktop checks at 1,280 px and 497 narrow-screen checks at 390 px. The desktop run was interrupted after 13 complete sections. The saved output accounted for 482 checks. The totals include the clean rerun of the controls section, the remaining 14 desktop sections and all 14 phone sections. The first 13 sections have text logs only. The resumed sections recorded no unexpected console messages or timed-out waits. The full [storage test](tests/store-edits.test.js) now checks both a numerical no-op and Undo of a real 0.00001″ change. The original expectation discarded that change. A [tooltip check](tests/browser/sections/controls.py) had sampled a fresh hover on a replacement button. It now observes the removed button before the next pointer event. Disabling tooltip cleanup in a disposable copy failed the check at both widths, and restoring cleanup passed at both.
- **Drift observations.** Standard 117.0 s, narrow stock 45.5 s, extra source plans 19.1 s, source geometry 4.5 s, full sample PDFs 242.7 s, challenge PDFs 508.6 s, static checks 220.1 s, module suite 323.4 s, desktop controls rerun 81.4 s, resumed desktop and phone sections 819.9 s. Overlapping runs shared the machine. No timing threshold determined acceptance.
- **Limits.** Verified using local HTTP, Chromium and digital output. Physical print scaling, fabric behavior, sewing and other browser engines remain untested. The ¼″ clearance in the focused SVG examples rounds as low as 0.249952″ in the printed coordinates. Exact geometry met the requested allowance within numerical precision.

## Historical independent 12-dimensional review of development · ea044f1

**Hold the merge to main.** Three findings block release. A drag started in another project can change the quilt just opened. Two verified designs give physically impossible grain instructions. The stock arithmetic for those two designs is correct. The quilter cannot follow the packet as written.

[Reviewed revision](https://github.com/ddeback/QuiltPlanner/commit/ea044f18fa3cb428f3090cf10c682d4081fb45f5) · [Development compared with main](https://github.com/ddeback/QuiltPlanner/compare/70b398fd135ba34395a7a9590f09fac45515937a...ea044f18fa3cb428f3090cf10c682d4081fb45f5). The local and remote development tips matched at intake. The review covers the application, worker, files, generated outputs and editor workflows. The scope was set before testing. Production runs used an archive of the commit. Separate reviewers challenged shape construction, assembly and project state. Comparisons with [70d980e](https://github.com/ddeback/QuiltPlanner/commit/70d980eabd5ac26821cd2b443a3e6641984a0479) distinguish newly observed failures from regressions.

**Eight findings.** Seven reproduce on the earlier revision. E08 is a new labeling regression. E06 also has a newly visible refusal because the clearance guard now rejects an unsafe outline. Keep that guard. The permanent checks for R01–R08 still pass on their original scenarios. The recommendation here supersedes the earlier readiness assessment. No application or test changes were made.

### Findings and required regression checks

| ID | Impact | Reproduction and cause | What must hold |
| --- | --- | --- | --- |
| **E01 · P1** | A drop edits a different project | Start opening a second file, start a library drag before the read finishes, then drop after replacement. The [fabric drag](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/app.js#L162-L168) and [shape drag](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/app.js#L74-L80) carry local IDs. The [drop handler](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/editor.js#L148-L171) resolves them against the new project. | A replaced project's drag must leave drawing, selection, history and saved state unchanged. Test both drag types with reused IDs and a valid drag begun after replacement. |
| **E02 · P1** | An unchanged edge loses its bias warning | On an unlinked on-point layout with a 45° print, add a midpoint on the straight outside edge of a side setting triangle, save and reopen. [Recognition](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/cut-allocation.js#L102-L110) requires exactly three points. [Assembly](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/assembly-views.js#L364-L366) treats a missing warning as evidence of straight grain. | Recover actual straight runs across collinear vertices. Preserve the result under transfer, turns and reflection. Reject a genuine kink as a triangle. |
| **E03 · P1** | Two sections give opposite grain instructions | Sew plain setting corners into four-at-a-time half-square triangles. [Sewing](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/sewing-instructions.js#L121-L128) correctly identifies bias. [Allocation](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/cut-allocation.js#L119-L136) skips plain fabric and [assembly](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/assembly-views.js#L364-L366) instructs straight grain. | Resolve the cutting method of each exposed member. Give bias handling or offer a compatible method. An unrelated four-at-a-time batch inside the quilt must leave the perimeter advice unchanged. |
| **E04 · P2** | Restoring dimensions increases the shopping list | Resize the 44″ sampler to 28″. Set 36″ usable width and 4″ margins. In Finished size change each axis to 28½″ and back to 28″. [Canvas sizing](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/quilt-edits.js#L37-L54) rounds the centre before the borders are added back. | Keep full physical precision through the [inspector](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/inspector.js#L252-L264), save and reopen. Restore purchases, repeat fit and both progress matches. Keep rejecting real excess. |
| **E05 · P2** | A turn can stack blocks on one side | In a 24″ × 12″ top, unlink the left Nine Patch and keep the right Log Cabin linked. Select all and drag the rotation handle 180°. [Preview](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/editor.js#L662-L675) uses one pivot. [Release](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/editor.js#L706-L710) keeps [linked copies in their own cells](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/blocks.js#L735-L748). | Show the prepared edit including every affected copy, or refuse it consistently. Compare every previewed centre with release, Undo, Redo and reopening in loose, linked and mixed selections. |
| **E06 · P2** | Drawing order changes template stock or availability | Reverse one polygon or start at its third vertex on the same 6″ × 4″ top. The [offset routine](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/geometry.js#L194-L230) removes the first collapsing edge it encounters. [Blank sizing](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/cut-templates.js#L27-L42) inherits that choice. | Resolve competing collapses by geometry. Test cyclic starts, both windings and rigid transforms. Require equivalent purchasing and full clearance or consistent refusal. |
| **E07 · P2** | A blank works only with an omitted turn | At ¼″ seams, put a plain 4″ top × 10″ base × 3″ high trapezoid at 45°. The [typed manual method](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/template-plan.js#L69-L76) selects dimensions alone. [Instructions](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/production.js#L87-L106) skip the grain turn used to size the 8″ square blank. | Keep orientation wherever it determines physical fit, including plain stock. Compare equivalent typed and drawn shapes above and below printable page size. |
| **E08 · P3** | A Pinwheel half is called a setting triangle | Put two 10″ Pinwheels side by side with a 45° print on the first upper half. Replace the right block with a saved on-point Nine Patch. A [centre-wide flag](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/edge-fit.js#L305-L349) enables [perimeter inference](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/cut-allocation.js#L125-L136) on the unchanged left block. | Use known construction before inferring a role. Keep true bias information and use neutral edge wording when the role is unknown. Check the same patch with both neighbors. |

### Evidence behind the priorities

- **E01.** A controlled file read let a native Chromium drag outlive Open. Outgoing Red and incoming Green shared the ID `fabric-cream`. Dropping Red changed the incoming Navy patch to Green. The shape variant added a nineteenth patch. Both changes created an Undo step and survived save and reload from IndexedDB. Fresh drags worked. This demonstrates a possible write across projects. The experiment controls ordering and cannot estimate frequency. The change was recoverable through Undo.
- **E02.** The outside sewing line of a 16″ × 8″ on-point Nine Patch runs from 4″ to 12″. An 8″ line fits a 6⅝″ square on the selected diagonal because its projection is 4√2″ on each axis. It cannot fit straight. The printed template still shows the diagonal. All 44 biased midpoint cases lost the warning. The other 82 controls agreed. In Irish Chain On Point at original size, `piece-0230` has a 14.1421″ side and a 10⅞″ square blank. The corner `piece-0238` has two 7.0711″ legs and a 5⅝″ × 11¼″ blank. Both lost the warning. Six Irish Chain controls agreed.
- **E03.** Set four 4″ half-square triangles as an hourglass on point with four plain corner triangles. At a ¼″ seam each fabric needs a square of side 4½√2 + ½ = 6.86396″, rounded up to 6⅞″. The two diagonal cuts put all eight exposed 4″ legs on the bias. All 32″ of perimeter are affected. The contradictory text appeared in 24/24 four-at-a-time plans and 0/84 controls on three grids at four seams. Membership and stock agreed across 1,800 patches. No contradiction appeared in the 34 original-size runs of the supplied designs with this method selected.
- **E04.** The centre should be 36 × 28 ÷ 44 inches. Rounding it to 22.9091″ makes the full top 28.00000909″. The display still reads 28″. [Backing](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/yardage.js#L692-L704) correctly responds to the stored excess. One 36″ panel at 1 yd becomes two 36⅛″ panels at 2¼ yd. Minimum batting grows from 36″ to 36⅛″ square. One checked row stops matching. Seven 4″ sawtooth repeats are refused with “0″ left over. Add 4″”. In 18 selected sizes with usable width equal to target plus 8″, 17 lost exact repeat fit and one tick match, nine gained a panel. All 36 deliberate ±1/64″ errors failed fit as expected.
- **E05.** The preview exchanged the blocks. Release moved only the loose block across the centre, leaving 144 square inches empty. The guide warned about overlap. With both blocks linked, all 18 centres finished 12″ from their preview positions without a guide warning. All 18 detached centres matched. This is a preview defect regardless of which rotation policy is preferred.
- **E06.** In a complete top at ¼″ seams, the same Azure patch required either 4¾″ × 4½″ on one charm or 5¼″ × 4½″ on ¼ yd. Both exact offsets cleared the seam. Another pair switched from printable to requiring an external pattern. The older reversed candidate had only 0.241025″ clearance. Across 24,192 deliberately tight angular pairs, 1,101 changed availability and another 666 changed rounded stock despite two accepted outlines. Of those 666, 263 changed charm fit. These deliberately selected shapes cannot establish how often this happens in normal use.
- **E07.** Upright cutting width is 10 + 2 × ¼ × (1 + √2) = 11.2071″. Even the suggested 10″ layer cake is too small upright. Rotated spans are 7.9246″ on both axes. The stock is sufficient when turned. All 96 oversized typed cases omitted the turn, all 96 equivalent drawings supplied it and 192 smaller templates included the grain arrow. All 128 displaced controls failed certification.
- **E08.** The Pinwheel chart and appendix correctly assign C1 to the Pinwheel with a final print angle of 135°. The new warning calls it a setting triangle. This affects the role, while the bias itself is real. Twelve of 24 mixed variants were mislabeled. The other 12 mixed cases, all 24 two-Pinwheel controls and all 48 prior-version cases were clear.

### Cutting, assembly and yardage across all supplied designs

The [production matrix](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/tests/sample-production.test.mjs) ran at 100%, 125% and 150%, each with ⅛″, ¼″, ⅜″ and ½″ seams in cut-first, sew-first and sew-first-with-trimming modes. That is 36 runs per design. Both result CSVs match the prior review byte for byte. The comparison checks for drift. Independent calculations are essential because unchanged output can repeat an old error.

| Population | Plans | Physical patches | Matched edges | Cut rows | Assembly rows | Fabric purchases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 13 samples, four examples, nine edited layouts at 40″ usable width and 10% waste | 936/936 | 202,896 | 58,428 | 15,000 | 1,836 | 2,844 |
| 48″ sampler, loose and linked Sawtooth Star and Pinwheel at 20″ usable width and 25% waste | 180/180 | 26,676 | 7,176 | 1,728 | 432 | 432 |

A separate calculation started from the **17 supplied Format 3 files**. It expanded the physical IDs, fabric assignments, part areas, sashing and border quantities directly from JSON. At 87.5%, 112.5% and 175% with all four seams, it cycled through five width and waste settings, different margins and triangle methods. All **204** runs consumed exactly the expected 43,032 patches once across 2,112 cutting rows. The 564 top purchases agreed with independent rounding of strip demand. The area check is a lower bound on fabric demand. Separate yield, joining and stock tests below check the strip estimates.

- **196** matched design size. Eight Patchwork Squares plans correctly warned about ruler rounding. Each of the 8 × 10 squares finishes at 4″ instead of 3.9375″ or at 5⅛″ instead of 5.0625″. Those tops finish at 32″ × 40″ or 41″ × 51¼″. A separate recalculation of all eight confirmed the warning, cut counts and use of the as-cut size for backing and binding.
- A second geometry reconstruction compared **21,516 placements** at six scales against source polygons. It checked 716 intervals in horizontal and vertical sweeps and separately clipped convex polygons against each other and the top. Shifting the first patch by 1/64″ changed the coverage test in all 17 designs. The largest placement difference was under 0.00014″. Diamond Tumbling Blocks has small slivers at rounded source coordinates. Pairwise overlap totaled 0.01951 square inches, with at most 0.02076 square inches uncovered on a 1,247.076-square-inch top. The residuals occur along thin strips at rounded edges. All expected pieces were present.
- All **34 original-size guides** at the supplied settings matched patch and cutting-row counts, top purchases, binding and both backing amounts on Letter and A4. The 76 Letter and 73 A4 pages included all 89 expected references in linked allocation appendices per paper size. A deliberately gapped layout remained unmeasured on both. Another **38 guides and 14 template sets** from 19 challenge projects confirmed the findings and controls on both paper sizes. The Nine Patch template calibration square measured 72 × 72 PDF points. Its actual cut outline spans about 6.5103″ on each axis.

### Twelve-dimensional coverage and limitations

| Area | Independent check and outcome |
| --- | --- |
| D01 · Domain ownership | Tracked grid cells, identity, order, fabric, lock and cut progress over 16 generated histories and one 26 × 26 mixed layout reaching 8,013 patches. All 361 accepted changes survived stale-command, Undo and Redo checks. Three refused moves and 15 no-ops were distinguished from commits. |
| D02 · Geometry and coverage | 4,200 seeded simple polygons in six forms yielded 24,980 offsets with full clearance and 220 withheld. The independent distance test caught 996 deliberate contacts. All 144 repeated-corner cases and 144 clean or collinear controls verified. All 144 displacements stayed unmeasured. **E06** remains. |
| D03 · Cutting, precision and grain | Checked 2,016 curve SVGs, 1,296 half-square triangle plans and 648 strip-yield cases against analytic dimensions. The checks for stock dimensions agreed. Equivalent outlines, manual drafting and method-specific grain exposed **E02, E03, E06 and E07**. |
| D04 · Assembly and instructions | 180 plans covered 31,192 placements and 1,348 rows. Another 80 border plans covered 8,992 placements, 4,384 joins and 560 size matches. Charts and counts agreed. The packet text and role checks exposed **E02, E03 and E08**. |
| D05 · Yardage and finishing | Fresh seed `0xea044f1` tested 4,500 stock groups, 22,668 cutting rows, 318,396 strip cuts and 3,600 precut groups. Integer arithmetic at exact thresholds and ±0.00001″ agreed in 17,016 finishing cases. Another 680 plans covered straight and bias binding, assigned and unassigned. **E04 and E06** change the inputs to these calculations. |
| D06 · Transforms and transfer | Eight square symmetries across 96 framed plans covered 24,576 core patches and 6,144 frame strips. Another 80 framed Pinwheel transfers checked 480 manual drawings and 320 directional exceptions. Final placement and print checks passed. A preview can still disagree with the final transform in **E05**. |
| D07 · Editing and history | Eight additional histories covered 191 commits, 382 Undo and 382 Redo operations. All 38 exact sashing cases fit, all 38 deliberate errors failed, and 76 reads preserved results. The earlier translation check requires agreement with the prepared linked edit, which can move a shared part twice. **E04 and E05** test other entry points. |
| D08 · Files and persistence | 393 project reads and 393 storage record reads preserved the generated states. All 76 malformed variants were rejected at each of four entry points. These paths share parsing code. Reload preserved the unintended results of **E01, E04 and E05**. |
| D09 · Concurrent ownership | All 270 assignment callback orders and eight Open scenarios passed. In 18 staggered three-tab rounds, one writer won each round and the other 36 submissions were held. All six serial writer orders also preserved the winner. Native drag payloads escaped these checks in **E01**. |
| D10 · Architecture | The worker and 95 modules were inventoried. All 95 were reachable from the app, with 577 direct import relationships, no cycles and 32 modules in production. The calculation remains isolated from editor and active store. Several callers still decide the same domain fact independently. |
| D11 · Branching, duplication and bespoke rules | Scanned 4,574 functions and callbacks. No duplicate normalized bodies met the 80-character and 25-token filters. Four cross-file token runs reached 40 tokens outside generated samples. Reviewed the high-branch paths and the underlying decisions below. No additional dead branch was demonstrated. |
| D12 · Browser and output | All 214 focused Node tests and 2,228 Chromium module checks passed. TypeScript, startup, synchronization, dependency graph, offline manifest and release-stamp checks passed. Chromium passed 989 desktop checks in 27 sections at 1280 px and 497 phone checks in 14 sections at 390 px. The first desktop run lacked the Git history needed by the storage section. The count replaces its partial results with all 75 checks from a successful replay in a full checkout of the same revision. The printed checks above used Chromium over local HTTP. |

### Architecture and disposition

1. **Own grain and construction at physical allocation.** E02, E03, E07 and E08 all depend on knowing the physical edge, role, chosen method and orientation before rendering. A directional-print warning is insufficient to describe grain on plain fabric. Feed the same facts to the guide, manual instructions and assembly. Distinguish straight, bias and unresolved. Keep individual technique rules in the cutting recipes.
2. **Preserve equivalent geometry.** E04 and E06 have separate remedies. Keep physical precision at the canvas boundary and remove traversal dependence from offset selection. Keep strict backing and clearance checks. Relaxing them would admit real shortages. The plain half-hexagon measurement gap remains separate. All 72 strip cases declined certification and all 72 directional template counterparts verified. The first scratch replay expected a rounded 1.7321″ where the calculation retained √3″. Repeating with the exact physical value resolved that assertion. It did not close the half-hexagon gap.
3. **Make gestures project-owned transactions.** E01 needs project identity from drag start through drop. E05 needs the preview and commit to consume one proposal. Preserve the constraints that keep linked copies in cells. Showing only a free rotation before applying those constraints hides the outcome.
4. **Limit cleanup to proven duplication.** [Compound charts](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/compound-assembly.js#L102-L112) and [draft charts](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/draft-assembly.js#L219-L228) repeat the framed-core lookup. A shared placement helper would reduce drift. The other long matches involve image scaling, loose-layout setup and imports. [Border wording](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/assembly-views.js#L255-L279) and [unit recognition](https://github.com/ddeback/QuiltPlanner/blob/ea044f18fa3cb428f3090cf10c682d4081fb45f5/js/edge-fit.js#L25-L89) each contain 16 branch points by the scan. That count alone does not establish a defect or justify a rewrite.

**Before reconsidering main**, close E01–E03 and rerun the exact negative controls at the browser and packet boundaries. Resolve E04–E07 or explicitly accept their purchase, drafting and editing risks. E08 is a lower-priority wording error. Carry the reproductions into permanent tests during remediation. Conventional sample success alone would miss all three blockers.

**Drift record.** Standard 70.1 s, narrow stock 45.4 s, extra source plans 49.9 s, source geometry 7.2 s, full sample PDFs 412.6 s, adversarial PDFs 399.3 s, module suite 498.3 s and static checks 179.3 s. Desktop 1,707.1 s, separate storage replay 277.2 s and phone 305.7 s. Overlapping runs shared the Cloud machine. Times are observations only.

**Limits.** These counts overlap and do not describe defect frequency. PDF text and selected vectors were checked digitally. There was no physical print calibration, fabric cutting or sewing. Chromium and simulated viewport results do not establish behavior on other browser engines or real mobile hardware. Generated histories and schedules are finite.

## Historical resolution of R01–R08 from the independent review of 70d980e

**Decision for development.** All eight reproductions have permanent regression coverage. The two production blockers are resolved. The evidence below supports merging this revision on the scope reviewed. No merge was performed. The separate plain half-hexagon measurement gap remains open.

### Changes in dependency order

1. **Validate geometry before cutting.** Cutting and sewn-size checks use the same placed sewing vertices. The offset has to enclose the sewing line with the requested clearance. Layout edits, border fitting, target search and finishing retain physical dimensions. Display rounding and explicit purchase increments stay at their respective boundaries.
2. **Preserve physical placement through sewing.** Cut allocation checks original outside edges, including one remaining leg of a corner. Grouping a triangle into a pressed unit cannot erase its grain warning. A manual directional drawing uses the same orientation that sized its stock, with references assigned after the cutting rows are ordered.
3. **Preview the proposed edit.** A move that edits a shared part uses the prepared project for all affected copies and submits that proposal on release. Ordinary translation retains the direct drawing path. Touch deletion compares the finger to the start of the press, independently of snap and the number of move events.

### Findings closed

| Finding | Corrected behavior and evidence | Permanent checks |
| --- | --- | --- |
| R01 · P1 | A collapsed edge retains the clipped tip. The 6″ × 4″ pair now puts the cut at x = 5.3982″, with the sewing point at x = 5.1000″. Fabric A needs a 5½″ × 4½″ blank and ¼ yd. The 5″ charm is insufficient. Letter and A4 confirm the cut extends past the seam. Unsafe offsets require a pattern and cannot certify the size. | [Offset geometry](tests/geometry.test.js) and [stock, drawing and certification](tests/physical-cuts.test.mjs) |
| R04 · P2 | Adding 2″ sashing to the resized 32″ sampler fits nine 4″ repeats. Removing it restores eight. All 38 valid cases fit after both edits, all 38 real 1/64″ errors were refused, 76 file reads and 38 undo/redo pairs agreed. Both completed rows survived in all five progress cases. | [Layout precision](tests/laying.test.js), [block edits](tests/blocks.test.js) and [sampler progress](tests/domain-model.test.mjs) |
| R05 · P2 | The 28″ top plus two 2″ gaps and two 4″ margins needs one 40″ panel. Both guides now specify 1¼ yd through unlinking and reopening. All 28 paired comparisons agreed. None of 160 backing boundary cases undercounted panels. A genuine excess still buys a second panel. The 48″ sampler resized to 32.025″ retained the same 0.0063″ joining warning in both forms, as at 70d980e. | [Backing, batting and target boundaries](tests/domain-model.test.mjs) |
| R07 · P2 | All 144 repeated-vertex cases and 144 ordinary or collinear controls verified. All 144 displaced controls stayed unmeasured. A duplicated corner created by dragging a midpoint on the board kept the same four cuts and five target choices after reopening. | [Linked, detached and scaled outlines](tests/angled-coverage.test.mjs) |
| R02 · P1 | Both exposed Irish Chain corners now identify the cut and location. Detached hourglass triangles retain the warning. All 321 reuse plans and 1,536 grain cases agreed with independent expectations, including 768 straight-grain controls. | [Exposed legs, mirrors, sewing groups and Pinwheel controls](tests/assembly-orientation.test.mjs) |
| R03 · P2 | All 14 off-axis manual cases give numeric sewing points with the print upright. The 37° and 323° C1 instructions differ on screen and both paper sizes. The smaller control still prints a pattern and grain arrow. | [Print-relative coordinates and printable control](tests/assembly-orientation.test.mjs) and [typed dimensions](tests/domain-model.test.mjs) |
| R06 · P2 | The mixed Nine Patch drag now previews the original centre at 8″, the actual result of moving its grid and editing its shared part. All 18 centres matched release and storage in eight orientations. Escape restores every affected copy. A separate replay checked Undo, Redo and reload. | [Rendered positions and selection](tests/browser/sections/canvas.py) |
| R08 · P2 | Thirty 1 px moves 20 ms apart retain four corners. Returning to the origin keeps deletion cancelled. Cancelling restores the original coordinates. A stationary long press removes just the touched corner. | [Controlled touch gestures](tests/browser/sections/builder.py) |

### Production verification

Each design ran at **100%, 125% and 150%**, with **⅛″, ¼″, ⅜″ and ½″** seams in cut-first, sew-first and sew-first-with-trimming modes. The audited CSV results at 70d980e and the corrected results are byte-identical for both populations. The edited failure cases above are essential because the original sample matrix alone missed them.

| Population | Plans passed | Physical patches | Matched edges | Cutting rows | Assembly rows | Fabric purchases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All 13 samples, four examples and nine edited layouts · 40″ usable, 10% waste | 936/936 | 202,896 | 58,428 | 15,000 | 1,836 | 2,844 |
| 48″ sampler plus loose and linked Sawtooth Star and Pinwheel · 20″ usable, 25% waste | 180/180 | 26,676 | 7,176 | 1,728 | 432 | 432 |

- **Independent controls.** GEOS checked 20,412 projecting tips in each winding for validity, containment and full seam clearance. All 40,824 passed. The underlying calculations also passed 20 isolated mitre cases, two 4,500-group stock runs with distinct seeds, 680 finishing cases, 72 finished-size targets and 408 ordering and file comparisons. These populations overlap.
- **Printed output.** Local Chromium produced 34 original-size sample guides at a ¼″ seam. All 76 Letter and 73 A4 pages were checked as packets against the CSVs. Both formats retained all 89 expected linked cut references and matched top, binding and both backing figures. A gapped control remained unmeasured. Separate exports verified the corrected tip and backing. All 18 directional guides warned about the exposed bias. All 16 template pages retained the scale square and arrow. The manual coordinates reconstructed both selected angles within 0.001° and the 12″ legs within 0.0001″.
- **Repository checks.** All 214 tests passed across the four focused Node suites, along with TypeScript and 2,228 Chromium module assertions. Static checks passed for syntax, sample synchronization, module boundaries, startup, release stamping and offline caching. The graph has 95 application modules and no cycles. The production calculation reaches 32 modules. Chromium over local HTTP passed 101 desktop builder and canvas checks and 42 phone checks for the production packet and mixed grids. The final 75-check canvas rerun passed.
- **Drift record.** Standard sample matrix 37.6 s, narrow stock 13.6 s, sample PDF packets 131.3 s, separate directional packets 133.4 s, desktop gestures 278.0 s, final canvas rerun 161.6 s, phone checks 29.8 s, static checks 118.2 s and module checks 161.7 s. Runs overlapped in the shared environment. Timings are observations only.
- **Limits.** Plain half-hexagon strip plans still declined measurement in 72/72 generated cases. All 72 corresponding directional templates verified. Stock, trim and yield agreed. This conservative limitation is outside R01–R08. Existing saved measurements are preserved. The checks do not reconstruct precision previously lost in a saved file. Four-decimal SVG output can round the allowance by about 0.000034″ in the tip controls. Browser and PDF measurements cannot establish printer calibration, physical grain or sewn accuracy.

## Historical independent twelve-dimensional review · 70d980e

**Hold the merge to main.** Two production blockers remain. One template places a sewing point outside the cutting line and recommends stock that cannot hold it. After certain block edits the guide tells the quilter to keep the grain straight on edges that its templates put on the bias. Six more defects affect manual drafting, border fit, backing purchases, placement, size verification and touch editing. The separate half-hexagon limitation is a coverage gap.

**Scope.** [Development at 70d980e](https://github.com/ddeback/QuiltPlanner/tree/70d980eabd5ac26821cd2b443a3e6641984a0479) against [the main merge base](https://github.com/ddeback/QuiltPlanner/tree/70b398fd135ba34395a7a9590f09fac45515937a), 305 changed files. The review covered the entire shipped application, including the service worker. The coverage matrix was set before execution. Three independent investigations covered geometry, physical instructions and edit histories. Integration checks covered the complete sample set, purchasing, persistence, release behavior and rendered output. The review changes documentation only. The earlier reports below describe their respective revisions.

**Regression assessment.** All six original F01–F06 reproductions now pass. The 936 standard and 180 narrow-stock results are byte-identical to the recorded CSVs at 84a5248 and e09f61b. The earlier conclusion that all three shared causes were resolved was too broad. For example, F01 covered a detached centre but missed an exposed corner after two centres are joined. The review reproduced R01–R07 or their underlying calculations at 84a5248, and the touch handler for R08 is unchanged since then. The offset routine at the main merge base also lost both tested tips. That comparison tested the geometry routine alone. R02 and R03 also reproduce at c4bd211. No finding here has been isolated to the six-fix series. The decision concerns the behavior that would ship today.

### Coverage matrix and results

Each row names the invariant and the evidence used to challenge it. Counts overlap. Generated boundary cases measure whether a failure is reproducible, not its prevalence in quilts.

| ID | What should hold | Evidence and exceptions |
| --- | --- | --- |
| D01 | Each patch retains its owner, slot, order, construction and fabric. | Replayed 12 editing histories, 18 Studio sequences and a dense mixed grid reaching 6,245 patches. All 483 history pairs agreed. The separate mixed-selection failure R06 is reproduced faithfully on reload. |
| D02 | Cut outlines enclose seams and equivalent outlines give the same measured size. | 5,868 independent geometry and sewing controls passed. New tests covered 20,412 projecting tips, 20 isolated mitres, 432 shape representations and 144 displaced controls. See R01, R07 and the half-hexagon gap. |
| D03 | Each physical patch is cut once with sufficient stock, trim and correct grain. | Checked all three triangle methods, 960 equivalent outlines and 120 corner-unit cases. Additional print-space checks covered 1,104 sewing vertices and 1,104 cut vertices. R01–R03 affect specific templates and instructions. |
| D04 | The assembly instructions account for physical orientation, joins, sashing and borders. | 180 mixed layouts with 31,192 placements, 80 border plans with 8,992 references and 560 size checks, plus 192 new two-layer plans. Five deliberate chart errors were caught. The new setting tests exposed R02 and R03. |
| D05 | Whole-strip yield, stock, waste and finishing determine each purchase. | Both stock seeds passed, including the 4,500 new groups detailed below. All 680 sample finishing amounts agreed after separately checking 40 rounded Irish Chain spans. R01 affects stock input and R05 changes panel count. |
| D06 | Transforming, transferring or scaling equivalent designs preserves production. | 96 orientation plans matched 24,576 core and 6,144 frame placements. Checked 64 paired frame transfers, 240 linked inverse sequences, 270 detached sequences, 72 enlargements and 2,376 scale comparisons. Edited layouts exposed R02 and R04–R06. |
| D07 | The commit matches its preview and history preserves each permitted edit. | Sixteen new histories with 384 attempted edits gave 383 commits and one unchanged assignment. All 766 undos, 766 redos, 383 stale proposals and 32 lock refusals behaved as expected. See R04, R06 and R08. |
| D08 | Files, My blocks, stored projects and progress survive a round trip. | 408 order and reopen comparisons across 17 files, 32 saved-block round trips and 68 refusals across two readers for 34 corruptions. R04 leaves a saved completion key unmatched. |
| D09 | An obsolete writer or delayed callback cannot silently replace newer work. | Chromium exercised all six save orders in three tabs, then 18 concurrent rounds with 54 submissions. Exactly one writer won per round and 36 stale writes stayed blocked. Six delayed Open outcomes matched expectations. Each of the 12 stale attempts in the ordered tab test remained held through Undo and reload. |
| D10 | The production calculation is isolated and shared decisions have one owner. | All 95 app modules reachable, 571 imports, 32 modules in the production calculation. The dependency check found zero cycles. Production has no import path to the active store, editor, sample files or rendering code. Several consumers still decide which geometry is authoritative. |
| D11 | Complex decisions and duplicate implementations have identifiable responsibilities. | Scanned 4,557 functions and callbacks across the modules and worker. Inspected the high-branching paths and five long repeated token spans. See the architecture assessment. |
| D12 | Actual editing, printing and offline behavior agree with the model. | Chromium over local HTTP, desktop and phone widths, unmodified release checks, Letter and A4. Confirmed R01–R08 at the browser or print boundary. Suite details and limits below. |

### Production blockers

#### R01 · P1 · A template can cut through the sewing line

A 6″ × 4″ top made from two custom pieces verifies with a ¼″ seam. The first piece gets one 5″ charm and a 5″ × 4½″ blank. The print SVG puts its rightmost sewing point at **5.100″** and the cut at **5.000″**. The blank ends before the sewing point. The 4.85″ sewing span alone needs at least 5.35″ along that axis with both allowances. The only notice is informational. Both Letter and A4 PDF vector paths extend beyond the solid cut.

- **Reproduce in Draw** on a 6″ board with ⅛″ snap. Use (5.375, 2.375), (5, 1.5), (5, 4.5), (0.5, 4.5), (0.5, 0.5), (5, 0.5). Close, place, choose charm stock and print with a ¼″ seam. This simpler single-piece example puts the point at 5.125″ in a 5″ cut. It does not fill the canvas. The two-piece example above removes that ambiguity.
- **Cause.** [js/geometry.js:194–209](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/geometry.js#L194-L209) removes a collapsed segment. [js/geometry.js:289–292](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/geometry.js#L289-L292) accepts a simple polygon without proving that it encloses the sewing line with the allowance. [js/cut-templates.js:27–42](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/cut-templates.js#L27-L42) and [js/cutting-templates.js:55–64](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/cutting-templates.js#L55-L64) use the reduced outline.
- **Evidence and release check.** Among 20,412 simple polygons in one family, 4,199 missed a necessary right-edge bound. Sewing crossed outside in 927 and touched the cut in another 1,258. All 20 isolated angle controls passed. A slightly longer projection correctly rejects the charm. Require containment, clearance, stock fit and agreement between the SVG and purchase. Withhold an unsafe cut when no reliable offset is available.

#### R02 · P1 · Bias edges receive straight-grain assembly instructions

Two operations lose the identity of a setting triangle. The guide then says to keep the straight grain on the outside. The finished-size check still verifies. The fault is the instruction and its absent warning.

1. **Repeat and mirror.** In Irish Chain On Point, assign a directional photo to the top-right corner (`piece-0239`) at 45°. Resize to 18″ wide, repeat the whole selection twice across and mirror the second block horizontally. Cuts C2 and C1 occupy the top edge from 15″ to 18″ and 18″ to 21″. Each exposes one biased leg. Neither gets the warning. A 90° control is straight. A smaller 4½″ Nine Patch reproduction has a leg of 4.5 / √2 inches with 2¼″ components on both fabric axes. Of 320 generated placements, 64 missed the warning entirely, 32 named only one of two cuts and 224 agreed.
2. **Unlink a mixed hourglass.** Use three quarter-square triangles and one half-square triangle in a 4√2″ hourglass, set once on point. Put a 45° print on the upper-left setting triangle. Unlink and reopen. The warning vanishes although each 4″ exterior leg still projects 2√2″ along both fabric axes. The 3½″ × 6⅞″ blank cannot hold both 4″ legs straight. All 192 affected detached cases missed the warning, including 120 with printable templates. The other 1,344 configurations behaved as expected.

[js/angled-fit.js:88–99](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/angled-fit.js#L88-L99) requires a long side or both short legs on the perimeter. [js/edge-fit.js:71–85](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/edge-fit.js#L71-L85) can also pair the triangle into a pressed unit before [js/angled-fit.js:118–131](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/angled-fit.js#L118-L131) examines the remaining pieces. [js/cut-allocation.js:100–129](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/cut-allocation.js#L100-L129) then lacks the affected placements and [js/assembly-views.js:364–366](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/assembly-views.js#L364-L366) gives the opposite advice. **Release check.** Resolve each relevant exposed segment from the original physical placements before grouping. Match warnings to cut and location across saved, linked, detached and mirrored forms. Keep straight, interior and ordinary half-square controls clear. Both smaller failures reproduced in Letter and A4 guides.

### Other actionable defects

#### R03 · P2 · Manual directional templates omit the angle needed to draw them

Use a 12″ Nine Patch, two across on point, with a directional top side triangle. Compare Print angles 37° and 323°. The five-page guides have identical extracted text and no printable pattern. The 6 mm silhouette changes. At 37° the outline measures 14.51733″ × 12.72846″ and fits the 14⅝″ × 12¾″ stock. Drafted upright it spans 18.17767″ × 9.08883″ and will not fit. The bias warning offers a change of angle but omits the selected value. The original Irish Chain file reproduces this after assigning the directional print to `piece-0230`.

[js/production.js:87–101](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/production.js#L87-L101) returns a dimension label before the orientation instructions and [js/template-plan.js:69–72](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/template-plan.js#L69-L72) accepts it for manual drafting. All 14 relevant off-axis manual cases lacked numeric directions. Include the print-relative angle or oriented sewing coordinates against the cut reference, including handedness. Test both directions and a printable small control. The calculated blank is sufficient **at the selected orientation**.

#### R04 · P2 · Sashing rounds the centre and breaks exact border fits and progress

Resize the 44″ sampler to 32″. Add 2″ sashing and try to add a 4″ sawtooth repeat outside all borders. Two gaps make 36″, exactly nine repeats. Chromium displays 36″ but reports 4″ left over and suggests adding 0″. Removing the sashing also loses the original eight-repeat fit. Undo restores it.

[js/laying.js:33–36](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/laying.js#L33-L36) rounds the entire grid span. [js/borders.js:243–255](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/borders.js#L243-L255) stores 30.1818″ and the two side borders bring the width to 35.999981818″. [js/border-pattern.js:77–89](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/border-pattern.js#L77-L89) correctly rejects a remainder. The removal path at [js/borders.js:570–575](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/borders.js#L570-L575) also retains the drift. In 36 of 38 cases the valid fit was refused both after adding and after removing. In all five progress tests, one of two checked rows no longer matched its saved trim key. Preserve the calculated centre through both edits. Restoring only the exact spans recovered 38/38 fits. All 38 genuine 1/64″ discrepancies remained rejected.

#### R05 · P2 · Unlinking a border can change the backing order by a yard

Resize the 44″ sampler to 28″, add 2″ sashing, use 40″ fabric and 4″ backing margins. Unlink the border and reopen. Both versions verify and have identical top cuts and trims. The backing order changes from **2¼ yd to 1¼ yd**. The intended top is 28 + 2 × 2 = 32″. With both margins it needs one 40″ panel. R04 creates the initial excess of 0.00000909″. The physical difference is negligible. The extra yard is material.

[js/edge-fit.js:491–495](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/edge-fit.js#L491-L495) uses the measured outer layer while borders are linked and the rounded [js/laying.js:268–281](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/laying.js#L268-L281) dimensions without borders. [js/yardage.js:690–702](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/yardage.js#L690-L702) rounds the resulting backing need up to the next eighth inch. Eight of 16 deliberately boundary-aligned sashed cases changed orders. Even without sashing, 32.00004″ test inputs for the 44″ and 48″ samplers change purchases after unlinking. Use the same full-precision production span regardless of linkage, with one arithmetic-noise rule. Check both sides of each panel threshold and require equal purchases for equal cuts. Preserve real excess. A global increase in fit tolerance would mask genuine geometry errors.

#### R06 · P2 · A linked patch moves differently from the drag preview

Paste Nine Patch from Block library and duplicate it. Click the duplicate centre, Shift-click the original centre to select its whole block and drag 1″ right. Chromium shows the original centre at x = 6″, previews 7″ and commits 8″. That leaves a 1″ gap and a 1″ overlap. Undo, redo and reload preserve the respective states.

[js/editor.js:623–636](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/editor.js#L623-L636) and [js/editor-stage.js:653–667](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/editor-stage.js#L653-L667) show one displacement. [js/quilt-edits.js:941–945](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/quilt-edits.js#L941-L945) translates the grid and edits its shared part. [The existing combined-edit test](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/tests/quilt-edits.test.js#L1436-L1445) intentionally covers both operations. The defect is the preview disagreement. Across 64 movement cases the centre moved twice in 16, stayed put in 16 and moved diagonally in 32. All 32 single-owner or unlinked controls passed. Derive the preview from the proposed physical placements. Compare every selected patch before and after release in all eight orientations.

#### R07 · P2 · Repeated outline points disable otherwise valid size choices

Drag a midpoint of a 4″ drawn square onto its endpoint. Repeat twice across and down. The editor accepts the shape and supplies four correct 4½″ squares at a ¼″ seam. The repeated point and cutting row survived a Chromium reload. A 10″ finished target loses all five choices, including the 1″ border. All 144 repeated-point cases became unmeasured. All 144 clean or collinear controls verified.

[js/cut-recipes.js:39–45](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/cut-recipes.js#L39-L45) recognizes the cleaned rectangle. [js/edge-fit.js:32–45](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/edge-fit.js#L32-L45) and [js/angled-fit.js:65–70](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/angled-fit.js#L65-L70) inspect the raw vertex count. Use one geometric normalization for both paths, preserving meaningful curve endpoints. Test an adjacent duplicate, a repeated closing point, a distinct collinear point and a displaced seam. All 144 displaced controls across the two shape families remained unverified.

#### R08 · P2 · A slow touch drag can delete a corner

In Draw, turn snap off and close a four-point outline. On a 12″ board displayed at 360 px, move a noninitial vertex 1 px every 20 ms for 30 steps. Chromium delivered 30 moves covering 1″. The app removed the corner before release. Two shorter cancellation controls retained four points.

[js/builder.js:321–325](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/builder.js#L321-L325) compares each move with the previous position and immediately replaces it. Small steps leave the 550 ms long-press deletion in [js/builder.js:346–354](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/builder.js#L346-L354) armed. Cancel removal once displacement from the start exceeds the gesture tolerance and keep it cancelled even if the pointer returns. Test a slow drag, stationary long press, return drag and cancellation. The controlled clock reproduces the app's gesture semantics independently of machine speed.

### Coverage gap outside the eight defects

**Half-hexagon strip cuts lack finished-size measurement.** A side-2″ half hexagon and two 1″ × √3″ triangles tile a 4″ × √3″ rectangle. At ¼″ seams the 2¼″ strip trims to √3 + ½ inches and the base spans 4 + √3 / 2 inches. Stock, trim and yield were correct in 72 plain cases. All 72 remained unmeasured while the same geometry in directional templates verified. For a 2 × 2 repeat with a 1″ border, the same 10″ × 5.4641″ target offered zero versus five choices. [js/angled-fit.js:13–30](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/angled-fit.js#L13-L30) lacks a corresponding path for [js/cut-recipes.js:182–201](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/cut-recipes.js#L182-L201). This is a conservative refusal. Universal certification is not promised. Add support separately with an independent projection test.

### Cutting, assembly and yardage across all supplied designs

Every design ran at **100%, 125% and 150%** with **⅛″, ¼″, ⅜″ and ½″** seams in **cut first, sew first and sew first with trimming**. Each population below counts plans, including variants of the same quilt.

| Population | Result | Patch observations | Matched edges | Cutting rows | Assembly rows | Fabric purchases |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 13 samples, four examples and nine edited layouts · 40″ usable, 10% waste | 936/936 | 202,896 | 58,428 | 15,000 | 1,836 | 2,844 |
| 48″ sampler and loose and linked Sawtooth Star and Pinwheel · 20″ usable, 25% waste | 180/180 | 26,676 | 7,176 | 1,728 | 432 | 432 |

The standard run included 324 border layers, 1,944 sewing groups, 144 template observations and 180 file round trips. The nine edits covered two sampler variations, two linked blocks and five pieced-border patterns. Informational notices appeared for templates in 36 plans and unusual dimensions in 16. A pass checks physical assignments, independent dimensions and quantities where supported. It cannot establish that every sentence in every possible edited packet is correct.

**Original-size purchasing reference.** Cut first, ¼″ seam, 40″ usable width, 10% waste and 4″ backing margins. All amounts are yards. Top is the sum of separate fabric purchases. The two backing columns are alternatives. The wide option uses 106″ usable width.

| Supplied design | Finished inches | Patches | Cut rows | Top | Binding | Standard backing | Wide backing |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Card Trick](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/card-trick.quilt) | 48 × 48 | 384 | 8 | 3½ | ½ | 3¼ | 1¾ |
| [Churn Dash](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/churn-dash.quilt) | 36 × 36 | 153 | 5 | 1¾ | ½ | 2½ | 1¼ |
| [Half Log Cabin](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/half-log-cabin.quilt) | 40 × 40 | 144 | 9 | 1⅞ | ½ | 2¾ | 1½ |
| [Hunter's Star](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/hunters-star.quilt) | 48 × 48 | 384 | 4 | 3 | ½ | 3¼ | 1¾ |
| [Irish Chain On Point](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/irish-chain-on-point.quilt) | 42.4264 × 42.4264 | 241 | 5 | 2¼ | ½ | 3 | 1½ |
| [Log Cabin](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/log-cabin.quilt) | 36 × 48 | 108 | 9 | 2⅛ | ½ | 2½ | 1¼ |
| [Nine Patch](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/nine-patch.quilt) | 36 × 48 | 60 | 3 | 1⅞ | ½ | 2½ | 1¼ |
| [Ohio Star](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/ohio-star.quilt) | 36 × 36 | 189 | 4 | 1¾ | ½ | 2½ | 1¼ |
| [Patchwork squares](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/patchwork-squares.quilt) | 36 × 45 | 80 | 2 | 1¾ | ½ | 2½ | 1¼ |
| [Pinwheel](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/pinwheel.quilt) | 40 × 40 | 128 | 2 | 2¼ | ½ | 2¾ | 1½ |
| [Rail Fence](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/rail-fence.quilt) | 36 × 48 | 144 | 3 | 1⅞ | ½ | 2½ | 1¼ |
| [Sawtooth Star](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/sawtooth-star.quilt) | 36 × 36 | 153 | 4 | 1¾ | ½ | 2½ | 1¼ |
| [Tumbling Blocks](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/samples/tumbling-blocks.quilt) | 34.641 × 36 | 377 | 7 | 2⅛ | ½ | 2½ | 1¼ |
| [Mixed block sampler 44″](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/examples/Mixed-sampler-44.quilt) | 44 × 44 | 163 | 28 | 3 | ½ | 3 | 1½ |
| [Mixed block sampler 48″](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/examples/Mixed-sampler-48.quilt) | 48 × 48 | 179 | 30 | 3½ | ½ | 3¼ | 1¾ |
| [Mixed block sampler](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/examples/Mixed-sampler.quilt) | 36 × 36 | 159 | 26 | 2⅜ | ½ | 2½ | 1¼ |
| [Tumbling Cubes · HST](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/examples/Tumbling-HST.quilt) | 36 × 36 | 540 | 5 | 2⅜ | ½ | 2½ | 1¼ |

**Spot checks at the worktable.** The 48″ sampler has three 12″ blocks and two 2″ gaps across a 40″ centre. Its two 4″ side borders bring the total to 48″. The ¼″ seam gives 40½″ and 48½″ unfinished checkpoints. Five 40″ binding strips with four diagonal 2½″ joins yield only 190″ against 204″ required, so the packet needs six. Sawtooth Star recovers eight 3½″ Cream squares from the ends of two 7¼″ strips, leaving 28 for three more strips. This uses 25″ before waste. Pinwheel needs 32 starting squares of 5⅞″ per color, six across the fabric and six strips per color. The resulting 35¼″ plus 10% rounds to 1⅛ yd per color.

**Independent checks.** The replay compared projected strip and template dimensions, curved outlines, seam extensions, triangle starts, coverage and Snowball measurements. Separate finished-size searches yielded 1,368 options in 72 searches. All 72 selected outputs reopened and verified. All 36 displaced targets were refused. The old 32 setting-grain controls and 32 sashing and corner-style controls still pass. R02 goes beyond those examples.

The new stock seed `0x70d980e` checked 22,660 cutting rows, 317,132 strip cuts, 28,323 uses of shared stock, 786 allocations of stock on hand, 3,600 precut groups, 24,835 strip joins and 4,500 finishing cases. The arithmetic enumerated feasible stock splits and whole strips instead of using the planner's purchase total as the expected value. Seed `0x84a5248` also passed.

The 680 additional finishing combinations crossed 17 designs, five binding supplies, two grains and four seam settings with varying widths, waste and margins. Direct panel enumeration and binding calculations agreed on the purchases. The initial dimension check stopped 40 Irish Chain cases at 42.4264″ versus 30√2″. Those cases were rerun using the unrounded reference and all 40 purchases agreed. In a separate 160-case test aligned to panel thresholds, 60 very small positive excesses disappeared in the displayed span used for backing. R05 shows why the source of that span matters.

### Architecture, duplication and branching

The Format 3 ownership model and isolation of production calculations held under history, reorder and corruption probes. **Keep the model.** The maintenance problem is how each consumer reconstructs a physical shape, its role or its dimensions. The changes with the highest leverage are narrow.

1. **Validate geometry before it becomes a cut.** Give cutting and certification the same normalized sewing outline. Check the offset against that outline independently of the renderer. Preserve full precision through layout, finishing and progress keys. Round at display or at an explicit ruler or purchase increment. R01, R04, R05 and R07 are distinct failure paths.
2. **Keep placement identity through grouping.** The allocation for each original patch needs its role, exposed segments and oriented outline even when the patch belongs to a pressed unit. Use those data for grain checks, printable templates, manual directions and assembly. Apply the same grain check after unlinking. This addresses R02 and R03.
3. **Use the proposed edit for the preview.** A gesture has a starting state and a proposed result. Calculating the preview separately from the committed placement permits R06. Comparing successive events instead of the gesture origin permits R08. Test what a quilter sees as well as the saved model.

**Duplicated functionality.** A normalized syntax scan found no identical full function bodies at 80 source characters and 25 tokens or more. A separate exact-token scan of hand-written JavaScript files found five cross-file spans of at least 40 tokens. They cover [js/angled-fit.js:92–94](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/angled-fit.js#L92-L94) and [js/compound-joins.js:18–20](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/compound-joins.js#L18-L20) for edge orientation, [js/compound-assembly.js:99–105](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/compound-assembly.js#L99-L105) and [js/draft-assembly.js:216–222](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/draft-assembly.js#L216-L222) for chart name and definition lookups, [js/app.js:203–207](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/app.js#L203-L207) and [js/pattern-import.js:741–745](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/pattern-import.js#L741-L745) for image resizing, [js/pattern-import.js:516–521](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/pattern-import.js#L516-L521) and [js/sample-quilts.js:46–54](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/sample-quilts.js#L46-L54) for constructing a loose centre and its drawing order, and one import list. Share a predicate only where tolerance, coordinate system and intent agree. The conflicting physical answers above deserve priority over textual similarity.

**Branching and bespoke code.** [js/edge-fit.js:26–87](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/edge-fit.js#L26-L87) and [js/assembly-views.js:255–279](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/assembly-views.js#L255-L279) each contain 16 decision sites under the scan's definition, counting loops and conditional expressions. The deepest paths reached six in [js/quilt-edits.js:691](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/quilt-edits.js#L691) and [js/app.js:457](https://github.com/ddeback/QuiltPlanner/blob/70d980eabd5ac26821cd2b443a3e6641984a0479/js/app.js#L457). Inspection and static checks established no unreachable branch safe to delete. Geometry-specific rulers, setting triangles, frame assembly and bias binding warrant domain logic. Avoid spreading new special cases by sample name. Keep independent test arithmetic separate from production logic.

### Executed checks and limits

- **Local checks.** All 189 Node tests passed across domain, orientation, angled coverage and physical cuts. The configured TypeScript checks and all 2,226 Chromium module assertions passed. Static checks passed for syntax, sample synchronization, module boundaries, startup, release stamping and offline caching.
- **Browser suites.** Counting each section once after isolated reruns, **974/974 desktop checks** across 27 sections and **497/497 phone checks** across 14 applicable sections passed. The first 1,280 px run recorded 954 passes, two touch assertions that failed before the builder section stopped, and a canvas wait. The first 390 px run passed all 497 checks with a Block Library wait. Isolated runs passed all 22 builder, 64 canvas and 24 phone library checks with no outstanding waits or unexpected console messages. The cause of the initial failures was not established. R08 is a separate controlled drag.
- **Printed samples.** Chromium produced 34 guides for all 17 supplied designs at original size and a ¼″ seam, with 76 Letter and 73 A4 pages. Each format contained all 89 expected linked cut references. The top, binding and both backing amounts matched the checked CSVs. A separate gapped row stayed unmeasured on both sizes.
- **Adversarial print checks.** Nine placement cases yielded 18 guides and 14 template packets across the two paper sizes. All 16 template pages carried a 1″ vector test square. Independent vector measurements matched exterior edge lengths within 0.000125″ and angles within 0.001011°. That confirms the orientation errors described in R02. The two manual variants lacked the angle on both paper sizes. Separate template captures confirmed R01 and both backing totals in R05 appeared on Letter and A4.
- **Drift only.** Elapsed times in this shared environment were 113.2 s for the standard matrix, 54.6 s for narrow stock, 6.7 s for the new stock probe, 180.9 s for fresh histories and 222.4 s for the targeted template and backing browser run. The module run took 969.9 s, static checks 307.7 s and the sample packet script 563.0 s. Full desktop and phone passes took 35m40s and 18m11s respectively. The isolated sections took 180.6 s, 94.4 s and 59.8 s in the order listed above. Jobs overlapped. Elapsed time did not decide readiness.
- **Limits.** Browser coverage used Chromium 156 on loopback HTTP. File chooser automation, simulated touch and generated PDFs cannot certify physical touch hardware, printer calibration, grain in real fabric or sewn accuracy. Generated inputs cover the stated families. Arbitrary custom curves, all possible edit orderings and other browser engines remain outside the evidence.

Repeat the checked-in suites from the project root with the browser dependencies installed. The accompanying evidence archive contains the new probes, Format 3 fixtures, both CSVs, screenshots, PDF examples and rerun logs. The probes have not been added to the permanent suite.

```sh
bash tests/check.sh static production modules
node tests/sample-production.test.mjs --focus --stock 20 25
python3 -B tests/browser/run.py all --width 1280
python3 -B tests/browser/run.py all --width 390
```

**Reassessment.** Require a safe template or an explicit refusal for R01, accurate per-cut grain instructions for both R02 paths, and matching stock and placement results for R03–R08. Promote the counterexamples and negative controls to permanent regression tests, then repeat the full matrix and inspect the resulting packets. No fixes or merge were performed.

## Historical resolution of the six coordinated findings at e09f61b

**F01–F06 are fixed on [development at e09f61b](https://github.com/ddeback/QuiltPlanner/tree/e09f61b667c7823489008ca56f6ac53ffda94ace).** Both production blockers have permanent regression tests. All 1,116 sample and variant cases passed. Their recorded dimensions, counts, purchases and notice codes match the two CSVs from 84a5248 byte for byte. Those designs already passed before the fixes. The boundary cases below demonstrate what changed.

### Three shared decisions, in implementation order

1. **Sewing geometry and edits** (b3237e0, 109f8ba). [Design outlines](js/geometry.js) supply measurement, cutting, finishing and selection bounds. [Group edits](js/quilt-edits.js) transform source positions. A pointer gesture rounds one displacement for the selection. Keyboard steps retain their full precision. Grid fit remains strict.
2. **Stock and trim** (8476614, a9d3a7b). [Cut recipes](js/cut-recipes.js) use the same retained outline for rectangle recognition and the placed edge angle. [Sewing-unit recognition](js/cut-plan.js) measures the clipped base in its local axes and honors its own exact-cut policy. Corner patches still have to fit.
3. **Physical cuts in the packet** (4d3307f, e09f61b). [Cut allocation](js/cut-allocation.js) identifies setting positions, their cut references and final print angles. [Perimeter checks](js/angled-fit.js) recover exterior edges after detachment. [Buying notes](js/purchase-views.js) read the actual border layer and its joined cuts.

### Resolution and permanent tests

| ID | Result | Evidence |
| --- | --- | --- |
| F02 · P1 | Fixed · [template dimensions and backing](tests/physical-cuts.test.mjs#L68) | At 1×, 2× and 10×, eight 4.00008″ sewing widths require two panels and 2¼ yd. The 4″ control needs one panel and 1¼ yd. The displaced control remains unverified. The forty-piece gapped row is now unmeasured. |
| F03 · P2 | Fixed · [detached block reuse](tests/domain-model.test.mjs#L301) and [exact motion](tests/quilt-edits.test.js#L414) | Grid-fit losses fell from 82 to 0 in 144 inverse transformations and from 90 to 0 in 126 fractional-width tests. All 72 enlargements retained cuts, purchases and certification. A 7⅞″ Ohio Star keeps its construction after rotation, drag, history and reopening. A truly oversize block is still refused. |
| F04 · P2 | Fixed · [equivalent square outlines](tests/physical-cuts.test.mjs#L163) | Disagreements fell from 192 to 0 in 960 comparisons of typed, diamond, polygon, kite and drawn squares. A 4.504″ square on point at a ¼″ seam needs a 5⅛″ blank trimmed to 5.004″. A 5″ charm is too short. Controls cover two orientations of the same shape in one quilt. |
| F05 · P2 | Fixed · [exact Snowball bases](tests/physical-cuts.test.mjs#L260) | All 120 method, order and dimension comparisons passed. Twenty exact 4.504″ bases need ½ yd, with an unfinished row of 90.58″ at a ¼″ seam. Exact corner patches alone cannot confer that policy on the base. Rectangular and on-point units are covered. |
| F01 · P1 | Fixed · [setting grain](tests/assembly-orientation.test.mjs#L91) | All 16 bias placements warned with a position and cut reference. All 16 straight placements stayed clear. A warning preserves the chosen print and explains how to realign it before cutting. Tests include several cuts on one fabric, detachment, reopening and repeating a saved centre. |
| F06 · P2 | Fixed · [border layers](tests/assembly-orientation.test.mjs#L211) and [loose joins](tests/cutting-guide.test.js#L639) | Conflicts fell from 8 to 0 across 32 sashing and corner cases. Joining sashing leaves mitre allowances alone. Only a joined butted border gets the note, with its layer and references, even when both corner styles share a fabric. |

**Integration findings.** The first combined run failed 24 diamond-border cases in the sew-first methods. Projected dimensions picked up floating-point noise, and rounded corner placements could enlarge a reconstructed Snowball base. Measuring the base itself and removing arithmetic noise fixed both without loosening the sample assertions. Additional probes caught loss of precision on a return drag and a missing warning after transferring an on-point centre through My blocks. The three follow-up commits and their regression tests are included above.

### Production and independent verification

| Population | Result | Evidence |
| --- | --- | --- |
| 40″ usable, 10% waste | 936/936 | All 13 samples, four examples and nine edited layouts. Checked 202,896 patch observations, 58,428 matched edges, 15,000 cut rows, 1,836 assembly rows, 324 border layers and 2,844 fabric purchases. |
| 20″ usable, 25% waste | 180/180 | The 48″ sampler and both linked and loose Sawtooth Star and Pinwheel. Checked 26,676 patch observations, 1,728 cut rows, 432 assembly rows and 432 fabric purchases. |
| Independent math | 5,868 controls passed | Projected widths, offsets, curves, seams, coverage, Snowball, half-square, hourglass and flying geese calculations. Separately, 72 finished-size searches yielded 1,368 choices. All 72 selected results reopened and verified. All 36 displaced targets were refused. |

Both production runs used 100%, 125% and 150% sizes, ⅛″, ¼″, ⅜″ and ½″ seams and all three methods (cut first, sew first and sew first with trimming). The original-size hand checks for the sampler, Sawtooth Star and Pinwheel below still apply.

- **Assembly and transformations.** All 96 pose plans matched 24,576 core and 6,144 frame placements. The checks also covered 31,192 placements across 180 mixed layouts, 8,992 references and 560 checkpoints across 80 border plans, 64 paired frame transfers and 240 linked inverse sequences. Five deliberate changes to chart labels or placements were all detected.
- **Stock and persistence.** Independent arithmetic checked 4,500 fabric groups, 312,745 cuts, 24,874 strip joins and 4,500 finishing cases. All 2,376 equivalent-scale comparisons agreed. The 408 reopen and order comparisons across the 17 files found no changes in quantities, purchases or saved progress.
- **Local checks.** The four Node suites passed 189 tests. Static checks passed, including sample synchronization, release stamping, the offline cache and the module graph. The graph has 95 modules, no cycles and 32 modules in the production calculation.
- **Browser checks.** Type checks and all 2,226 Chromium module assertions passed. Targeted desktop checks for cutting, blocks and mixed grids passed 173/173 at 1,280 px. Blocks and mixed grids passed 51/51 at 390 px. Neither run reported console messages. In the Ohio Star workflow the picker allowed placement after zero, one and four turns.
- **Paper output.** At original size and a ¼″ seam, the 17 supplied designs yielded 34 packets with 76 Letter pages and 73 A4 pages. Top, binding and both backing amounts matched the CSVs. All 89 expected linked cut references appeared on each paper size. Separate PDF checks confirmed the setting warning and straight-grain control, template backing and equivalent square trims on Letter and A4. Letter checks confirmed Snowball stock and mitred cuts with both styles of sashing. The gapped stress row stayed unmeasured on both paper sizes.

Run the permanent regressions and sample checks from the project root with Chromium available.

```sh
bash tests/check.sh static production modules
node tests/sample-production.test.mjs --focus --stock 20 25
```

The independent generators, CSV comparisons and PDF captures were separate review probes. The permanent tests above exercise the six failures and their controls.

**Timings for drift only.** On the shared host, standard production took 107.2 s, narrow stock 64.1 s, static checks 207.0 s, browser modules 440.1 s, desktop 397.4 s, phone 151.6 s and the all-design PDF run including the stress row 209.7 s. Jobs overlapped. No duration determined pass or fail.

**Scope of closure.** The six findings and their three shared causes are resolved. No remaining blocker from this review was reproduced on the corrected code. The browser checks used Chromium over HTTP and targeted the affected workflows. This pass did not repeat all twelve audit dimensions or every browser section. PDF text checks cannot certify physical printer scaling or sewing accuracy. No merge to main was performed.

## Historical coordinated review at 84a5248

**Original decision at 84a5248 · Hold the merge.** The resolution above supersedes this decision. All 1,116 sample and variant runs passed. Generated cases exposed **two production blockers and four additional defects**. F01 makes the printed grain instruction impossible to follow. F02 can verify a gapped row and can change the backing order by a yard for identical sewing lines. F03–F06 affect block reuse, precut selection, exact Snowball bases and mitred-border advice.

The review covered the [frozen development tree](https://github.com/ddeback/QuiltPlanner/tree/84a5248c16b9a7e1817560022034883bd35c6649). **All six failures also reproduce on [c4bd211](https://github.com/ddeback/QuiltPlanner/tree/c4bd2115c4d8616de8ad65aaed21b626ae65bb61)**, immediately before the 20 remediation commits. They are gaps in the earlier review. No new regression was isolated in those commits. This report records the pre-fix behavior.

The important gap in prior testing was **equivalence**. A linked block passed four turns, but its detached copy could fail. A diamond passed the cutting test, but a kite with the same four corners could fail it. Comparing two calculations that both start from rounded canvas coordinates can miss a shared error. The tests below vary the representation while holding the intended quilt constant.

### Coverage matrix

The twelve dimensions, populations and checks were defined before running the probes. Three independent investigations covered physical math, assembly and edit histories. The integration pass checked inventory, purchases, persistence, browser behavior, printed packets and earlier revisions. Each finding has one ID across all affected rows. Counts below are cases or observations, often overlapping.

| ID | Scope and expected behavior | Evidence and exceptions |
| --- | --- | --- |
| D01 | Domain ownership. Every patch, block part, drawing slot and fabric belongs to the intended design. | 35 edit sequences including a 24 × 24 mixed grid with up to 6,245 patches. Identity and ordering checks held. Detached geometry can lose construction in F03. |
| D02 | Geometry. Sewing lines, offsets, coverage and finished dimensions must agree at different scales. | 5,868 generated math controls passed. All 1,368 proposed sizes in 72 searches matched independent dimensions. Rectangular templates disagree in F02. |
| D03 | Cutting. Stock must fit each working piece at the selected grain, seam and method. | Checked 15,000 standard cut rows. Separate threshold and directional tests exposed F01, F04 and F05. |
| D04 | Assembly. Directions, placements, corners, charts and joins must match the cut pieces. | 96 pose plans, 180 mixed layouts, 80 border plans and 64 paired frame transfers passed their placement checks. F01 and F06 contradict the instructions on paper. |
| D05 | Yardage. Reconstruct usable cuts, quantities, on-hand splits, binding, batting and backing purchases. | 4,500 generated fabric groups and finishing cases passed. F02, F04 and F05 change the dimensions supplied to purchasing. F06 misstates what the purchase includes. |
| D06 | Transforms. Inverse operations must preserve the quilt, reuse and production. | 240 linked inverse sequences passed. 82 of 144 detached cases lost grid fit in F03. 2,376 ordinary scale comparisons passed. F02 fails near a threshold. |
| D07 | Editing. Reuse, variations, replacement, unlink, delete, lock, Undo and Redo must preserve unaffected work. | 569 edits with history replay and 49 protected edit refusals behaved as expected. Reproduced F03 through My blocks in Chromium. |
| D08 | Format 3, saved blocks, browser storage and progress. Reopening must preserve valid state and reject damage. | 601 file and storage comparisons, 590 production comparisons and 34 corruptions rejected by both readers. F03 survives reopening because the damaging change happens before saving. |
| D09 | Delayed work and competing writers. A late callback must respect project, selection and dialog ownership. | Exercised existing Open, image, picker, export and storage tests. Six three-tab save orders preserved the first successful quilt and palette. No new ownership failure reproduced. |
| D10 | Architecture. Trace module reachability, calculation isolation and ownership of shared decisions. | 95 application modules, 571 import relationships, zero cycles. The 32-module calculation stays isolated. Three divided responsibilities explain the six failures. |
| D11 | Duplication, branches and bespoke behavior. Check repeated decisions as well as similar text. | Scanned application modules and the worker. Four substantial repeated token ranges. No independently confirmed dead branch. See the ownership review below. |
| D12 | Delivery. Check editor, printed guide, desktop, phone and offline behavior against the plan. | Chromium over HTTP, two viewport widths and Letter/A4 output. Confirmed F01–F06 through the UI or delivered guide. Browser results and limits follow below. |

### Confirmed findings

P1 identifies an instruction or certification that can make the intended result impossible. P2 identifies a reproducible editing, stock or guidance error with a narrower trigger or a visible warning. The generated populations deliberately target boundaries. Their failure rates do not estimate the percentage of users affected.

#### F01 · P1 · A setting triangle cannot satisfy the printed grain instruction

Repeat a 4½″ Nine Patch 2 × 2 on point with ¼″ seams. Assign a directional print to the top side setting triangle and set **Print angle** to 45°. Cut C1 specifies a 5⅜″ square. The outside sewing edge runs 4½″ across and 4½″ up the fabric. It measures √(4.5² + 4.5²) ≈ 6.364″, longer than either axis of the blank. The direction to keep straight grain outside is physically impossible with that cut. The finished-size check still passes because it measures length.

[The plan](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/assembly-plan.js#L62-L66) records the presence of triangles. [The guide](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/assembly-views.js#L364-L365) gives them all the same instruction. At 0° the edge fits the 7⅝″ × 3⅞″ blank. Across four side and four corner positions, all 16 tests at 45° or 135° conflicted and all 16 at 0° or 90° agreed. Both print sizes show the conflict.

**Required check.** Resolve each exterior edge in fabric coordinates. Before cutting, identify the affected position and cut reference if the requested print conflicts with straight grain. Keep the selected print orientation until the quilter changes it. Recheck all 32 placements and both print formats.

#### F02 · P1 · Template measurement can certify the wrong width and change backing

Make an 8 × 8 field of squares with a 45° directional print. A 4.00008″ side at 1× and a 2.00004″ side at 2× give the same 4.00008″ template sewing line. The finished width is 32.00064″. With 4″ extra at each edge, 40.00064″ crosses the 40″ backing threshold. The 1× file verifies and requests two panels totaling 2¼ yd. The 2× file reports a mismatch at 32″ and requests one panel totaling 1¼ yd. The physical difference at this threshold is minute. The purchase difference is a full yard.

A separate stress case at the supported 1,000× scale verifies 160″ for forty 3.96″ sewing widths totaling 158.4″, even while warning about uncovered area. The pieces have 4″ pitch and cannot close the gaps. This is a synthetic extreme. Ordinary 4″ controls verified and a displaced ⅛″ patch prevented verification.

[The rectangular unit check](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/edge-fit.js#L38-L61) restores exact design geometry only when given a rotary width. [The template path](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/edge-fit.js#L73-L74) omits that argument and scales four-decimal canvas coordinates. [Directional templates](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/cut-recipes.js#L276-L294) and [coverage](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/quilt-checks.js#L33-L38) retain the design geometry.

**Required check.** Use full-precision sewing outlines for measurement and coverage. Derive finishing quantities from the same dimensions. Require equal status and backing at 1×, 2× and 10×, retain the displaced control and refuse to verify the gapped row.

#### F03 · P2 · Rotating an unlinked block prevents reuse in its own grid

Repeat Ohio Star twice across, resize the quilt to 15¾″, unlink the right copy and select its 21 patches. Rotate 90°, save to **My blocks** and place over the left cell. Both labels say 7⅞″. The saved block measures 7.87505″ instead of 7.875″, loses its inferred 3 × 3 construction and is refused. Four turns followed by reopen still fail. With no turn it fits. At 24″ it fits after four turns as well. Chromium reproduced all three 15¾″ outcomes.

A 2.625″ quarter-square unit has a centre offset of 0.65625″. [The cell view](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/layout.js#L215-L220) rounds this to 0.6563″. [The group transform](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/quilt-edits.js#L845-L858) uses source positions for linked parts and rounded positions for detached parts. [The write](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/quilt-edits.js#L645-L655) persists the error. [Extraction](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/block-library.js#L80-L101) measures the changed positions and [grid placement](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/grid-edits.js#L119-L125) correctly rejects the result.

**Required check.** Transform every selection in its full-precision source frame and convert back once. Keep strict grid matching. All 144 cases fit before the edit. Six designs at eight widths lost fit after 30 of 48 four-turn cycles, 22 of 48 double horizontal reflections and 30 of 48 double vertical reflections. A second population using fractional ruler widths lost fit in 90 of 126 trials, including the Ohio Star example. In a separate enlargement test, 50 of 72 changed from verified to unmeasured. Cut quantities and purchases stayed the same there. Check reuse, construction and verification together after history and reopen.

#### F04 · P2 · Equivalent squares on point can select undersized precuts

At a ¼″ seam a 4.504″ square on point requires 5.004″ before sewing. A typed square, diamond and custom outline specify a 5⅛″ blank trimmed to 5.004″ and ¼ yd when a charm will not fit. A four-sided regular polygon and midpoint kite with the same corners consume one 5″ charm. An additional 45° turn reverses which path applies the precision policy. This is a narrow tolerance boundary with a change of stock type.

[The angle calculation](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/cut-plan.js#L183-L212) reads the first retained edge only for custom and diamond shapes. [The rectangle recognizer](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/cut-recipes.js#L233-L249) accepts other outlines too. REM-03 corrected the diamond case but left this difference.

**Required check.** Decide tilt from the same retained, placed edge used to recognize a rectangle. Compare the five representations at four seams, three scales, four turns, both mirror states, both exactness settings and five offsets around the snap threshold. 192 of 960 comparisons disagreed, confined to the polygon and kite within the snap tolerance. Explicit exact-cut controls agreed.

#### F05 · P2 · Sewing first discards the exact Snowball base size

Use a generated row of twenty 4.504″ Snowball bases marked `exactCut`, each with four 1¼″ corners and a ¼″ seam. Cutting first requests 5⅛″ blanks and ½ yd for fabric A. Both sew-first methods call for twenty 5″ charms. Each base needs 5.004″. The row finishes 0.08″ short and the unfinished checkpoint is 90½″ against 90.58″ required. The mismatch warning is correct. The associated shopping list still cannot produce the target. This case explicitly sets the flag on the base.

[Rectangle reconstruction](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/cut-plan.js#L346-L360) snaps both dimensions regardless of [the Format 3 cutting policy](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/QUILT_FORMAT.md#L294).

**Required check.** Carry exactness from the base through unit recognition, trimming, purchases and certification. Of 120 comparisons, 32 changed the target and 16 undershot it. A 4.506″ control correctly preserves 5.006″. Check all three methods and both patch orders.

#### F06 · P2 · Joined sashing makes a mitred border read as butted

Use twelve 12″ Nine Patches in a 4 × 3 layout with 2″ continuous sashing, ¼″ seams, 40″ usable fabric width and one 3″ mitred border. Sashing A1 needs a join at 54½″. The buying notes say joined border strips were counted with butted corners and advise allowing an extra 3″ for mitres. B1 and B2 are already 63″ × 3½″ and 49″ × 3½″ for a 60″ × 46″ quilt. Assembly and yardage already allow the extra length. Substituting cornerstones removes the misleading advice without changing the border.

[The purchase guide](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/purchase-views.js#L20) treats any joined row lacking a mitre flag as a butted border. [The resulting advice](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/purchase-views.js#L57-L62) contradicts [the actual border plan](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/assembly-views.js#L239-L247).

**Required check.** Scope advice to the actual border layer and cut reference. Exercise continuous sashing and cornerstones, two grid widths, four seams and both corner methods on screen and in print. Eight of 32 cases conflicted. Include one quilt mixing both border methods in the regression set.

### Verification record

**All 13 sample files and four examples passed the standard production checks.** Nine edited layouts covered longer sampler ends, a feature block, linked Sawtooth Star and Pinwheel and five pieced borders. Each design ran at 100%, 125% and 150%, with ⅛″, ¼″, ⅜″ and ½″ seams, cutting first, sewing first and sewing first with trimming.

| Population | Result | What was checked |
| --- | --- | --- |
| 40″ usable width, 10% waste | 936 of 936 | 202,896 patch observations, 58,428 matched edges, 15,000 cut rows, 1,836 assembly rows, 324 border layers, 2,844 fabric purchases and 180 round trips. |
| 20″ usable width, 25% waste | 180 of 180 | The 48″ sampler, loose and linked Sawtooth Star and loose and linked Pinwheel. Same sizes, seams and methods. |
| Earlier revision | 936 rows identical | Compared the new standard CSV byte for byte with the retained c4bd211 CSV. This covers dimensions, counts, yardage and notice identifiers. It cannot establish prose or diagram accuracy. |

The [sample checks](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/tests/sample-production.test.mjs#L99-L199) reconstruct seams and patch usage from placed outlines. [Finishing and assembly checks](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/tests/sample-production.test.mjs#L467-L555) evaluate backing orientations, binding, batting and placement separately. A loose design can legitimately have no linked row plan. The 1,116 runs are combinations of settings across 26 designs.

At original size, cutting first with a ¼″ seam and 10% waste, quantities in yards were as follows. The wide backing option assumes 106″ usable from a nominal 108″ bolt.

| Quilt | Patches | Cut rows | Top | Binding | 40″ backing | Wide backing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 48″ mixed sampler | 179 | 30 | 3½ | ½ | 3¼ | 1¾ |
| 36″ Sawtooth Star | 153 | 4 | 1¾ | ½ | 2½ | 1¼ |
| 40″ Pinwheel | 128 | 2 | 2¼ | ½ | 2¾ | 1½ |

#### Three checks a quilter can reproduce

- **48″ sampler.** Three 12″ blocks and two 2″ sashes give 40″. The 4″ border adds 8″. With a ¼″ seam, the packet should show 40½″ and 48½″ unfinished checkpoints. The 204″ binding target includes 12″ beyond the perimeter. Five 40″ strips joined diagonally at 2½″ lose 10″ in four joins and yield 190″. Six strips are required.
- **Sawtooth Star.** Nine 7¼″ Cream squares fit five and four on two 40″ strips. The 3¾″ and 11″ ends are each 7¼″ deep. Two rows of 3½″ squares recover two and six squares respectively. The remaining 28 require three more strips. This uses 25″ in total. Adding 10% and rounding up to an eighth of a yard gives ⅞ yd of Cream.
- **Pinwheel.** Each color supplies 64 triangles cut from 32 squares of 5⅞″. Six fit across 40″, so each color requires six strips or 35¼″. Adding 10% gives 38.775″. Rounding each purchase up to an eighth gives 1⅛ yd per color. Units square up to 5½″ unfinished.

#### Independent and generated checks

- **Geometry and sewing.** Closed-form dimensions, projected slicing, offset-line intersections and membership checks covered 1,512 angled cuts, 1,536 polygon and grain offsets, 1,152 circular cases, 324 half-square units, 72 coverage cases, 216 Snowball controls and 1,056 hourglass and geese cases. All 5,868 controls passed. Threshold probes for F02, F04 and F05 were separate. The eight-at-once reference calculation was corrected to convert area ratio to side ratio before counting results.
- **Assembly.** Independently composed square symmetries matched 24,576 core and 6,144 frame placements. Sixteen pose encodings represent eight distinct symmetries. Mixed layouts matched 31,192 placements in 1,348 rows. Border checks reconciled 8,992 references and 560 checkpoints. Deliberately changing a chart reference, print angle, mirror direction, turn label or physical centre triggered all five expected failures.
- **Stock and finishing.** Seed `0x84a5248` generated 22,233 cut rows, 312,745 cuts including 27,078 using shared remnants, 3,600 precut groups, 776 splits with stock on hand and 24,874 joined-strip calculations. Integer eighth-inch arithmetic and subset sums checked whole-strip feasibility, rounding and finishing. This establishes feasibility for supplied cuts. It cannot catch an incorrect input dimension by itself or prove globally optimal packing.
- **Target sizes and scale.** Nine Patch, Sawtooth Star and Pinwheel with zero to two border layers returned 1,368 options across 72 searches. The first choice of each reopened and verified. The 36 displaced targets were rejected. Across 22 default shape types, 3,168 plans yielded 2,376 equivalent-scale comparisons with equal stocks, keys and purchases.
- **State and storage.** 408 reopen and order comparisons over 17 files preserved quantities, purchases and completion marks. Each of 34 damaged cases was refused by both readers. The dense 24 × 24 case included linked, independent and empty cells. In Chromium, three tabs started from a common revision. All six serial release orders preserved the winning quilt and palette together after reload. All 12 stale writers remained blocked through Undo. This does not simulate a browser crash during a write.

#### Browser and release checks

- **Automated suites.** The four Node suites passed 105 checks. Static and release checks passed. Browser module tests passed 2,224 assertions. Chromium 156 over local HTTP passed 974 checks at 1,280 px and 497 at 390 px with zero failed checks or unexpected browser console messages. The phone run excluded 13 desktop-only sections. The local test server logged nine closed connections while writing responses during the offline section. All 19 offline assertions passed.
- **Print for every supplied design.** At the original dimensions and ¼″ seam, Chromium rendered 34 packets across the 17 source designs on Letter and A4. The 76 Letter pages and 73 A4 pages contained the expected top, standard and wide backing, and binding quantities. Across the four linked examples, all 89 expected cut references were present in the allocation appendices on each paper size. The 13 loose samples have no linked appendix.
- **Additional checks.** Separate runs checked 82 selected text and measurement matches, compared paired Snowball and border PDFs, captured the gapped row at both page sizes and exercised the Ohio Star picker. The first PDF probe looked for a reference field absent from raw cut rows. Its empty list was discarded. The 89-reference check above enumerates each fabric letter and row number. Browser printing used the app's print action with a headless PDF capture. Offline tests exercised an unmodified release alongside the interactive harness.

**Timings for drift only.** The shared cloud host ran some jobs concurrently. Standard production took 122.4 s, narrow stock 41.0 s, static checks 323.8 s, module tests 428.4 s, desktop 1,448.6 s, phone 340.3 s and the 17-design print pass including the stress row 268.5 s. No timing threshold affected the decision.

### Architecture, functional duplication and branch review

Keep the current module boundaries and the quilting-specific math. The three corrections below address the repeated decisions that produced observable failures. None requires a new file format or a wholesale rewrite.

| Order | Shared decision | Scope and evidence needed for closure |
| --- | --- | --- |
| 1 | Authoritative sewing geometry and source coordinates | F02 and F03. Use the design outline and stored positions for edits, coverage and measurement. Keep drawing precision local to rendering. Re-run scale, inverse, placement and displaced-seam controls. |
| 2 | Exact stock and trim policy | F04 and F05. Let geometric recognition supply placed edges and preserved exactness to every cutting method. Re-run all representation and method comparisons before checking purchasing. |
| 3 | Physical cut allocation in instructions | F01 and F06. Carry grain, cut reference, role and border layer into the packet. Recheck setting slots and joined sashing against actual cuts in both print formats. |

The [module check](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/scripts/check-module-dag.mjs) and a separate import walk found all 95 application modules reachable from the entry point. The worker was scanned separately. No cycle or path from production into the live store, samples, editor or presentation was found.

- **Repeated implementation.** No complete normalized body matched the scan filter of at least 80 source characters and 25 tokens. Four cross-file runs shared at least 40 exact tokens outside generated sample data. [Compound charts](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/compound-assembly.js#L99-L123) and [draft charts](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/draft-assembly.js#L216-L239) independently look up names, definitions, framed cores, placements and cut allocations. A common packet context would reduce repeated work. Keep their different sewing algorithms separate. The other runs cover canvas setup, loose-layout initialization and imports. There is no independent defect associated with those matches.
- **Branching.** The syntax inventory contains 4,551 functions and callbacks. [Unit measurement](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/edge-fit.js#L26-L95) and [border instructions](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/assembly-views.js#L255-L279) each contain 16 branch, loop, case or catch sites excluding nested functions. Chained conditions contribute to depth in [selection classification](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/quilt-edits.js#L689) and [application handling](https://github.com/ddeback/QuiltPlanner/blob/84a5248c16b9a7e1817560022034883bd35c6649/js/app.js#L457). Selected static diagnostics and manual review did not establish an unreachable branch. No runtime branch coverage percentage was measured.
- **Bespoke behavior.** Rhombus slicing, stitch-and-flip, setting pieces and curved offsets need technique-specific calculations. The maintainability risk is deciding that an outline is rectangular in one module but inferring its tilt by shape name elsewhere, or inferring a border from any joined strip. F04 and F06 supply concrete counterexamples.

### What remains unproven

The generators sampled supported operations and deliberate boundary cases. They did not exhaust all polygon topologies, every edit ordering or arbitrary photographs. A 32 × 32 stress setup exceeded the one-edit piece limit. The dense test used 24 × 24 instead. Sawtooth Star uses compound construction and was excluded from square-unit Studio editing tests. It remained in production, sizing and frame tests. Linked and detached equality is a consistency check. Printed text and PDF checks cannot establish physical template scale, ink clipping on a particular printer, fabric stretch or sewing accuracy. Browser tests used Chromium. Safari and Firefox remain untested here.

**Original exit criteria at 84a5248.** Keep development separate from main. Preserve the six failing examples and their passing controls as regressions before implementing the three changes above. Require evidence for each finding and repeat the production checks on one revision. The sample totals alone would have missed all six.

## Five-pass remediation of c4bd211

The [audited development tree](https://github.com/ddeback/QuiltPlanner/tree/c4bd2115c4d8616de8ad65aaed21b626ae65bb61) had two reproducible ways to change what a quilter cuts or buys without warning. A polygon could inherit a curved template's completed mark. A late image upload could repaint linked patches after Undo. Both now have replay tests. The table tracks 25 findings from the five passes through 20 commits. The remaining report item, P4-04, is a negative control described below.

**Before cutting an existing quilt, recheck saved template rows.** Old template keys could refer to two different cutting lines. The guide leaves those marks unchecked. Compare the actual pieces, grain and notches against the current guide before marking them complete again. The project remains Format 3.

### Resolution and evidence

| Commit | Audit IDs | Change and verified behavior |
| --- | --- | --- |
| REM-01 | P1-05 | Clean outlines at placed scale. The enlarged step keeps six vertices and 23 in². Changing the order of different scales cannot change the 4½″ × 1½″ blanks. |
| REM-02 | P1-04, P4-01 | Include analytical sewing and cutting paths and notches in template identity. Circle to polygon clears the tick, Undo restores it, Redo and reopen leave it clear. |
| REM-03 | P1-03 | Read the first retained edge and placed orientation for squares on point. A 6.37″ diagonal needs more than a 5″ charm at a ¼″ seam, even with a repeated starting vertex. |
| REM-04 | P1-01 | Group angled cuts by ruler operations and working dimensions. Equivalent placements share a strip of capacity 18, a ¼-yard purchase and one quantity-two mark. |
| REM-05 | P1-02 | Use the exact trimmed height and long edge for half hexagons. Test all four seam allowances and reconstruct all four sewn sides. Shape parameters, placed vertices and analytical curves determine stock and guide measurements. |
| REM-06 | P2-03, P2-04 | Match equivalent solid colour spelling and absent or null custom parameters. Reuse keeps two linked copies, one Cream stock and zero additional purchase. Distinct stocks remain separate. |
| REM-07 | P2-01 | Save only changed fabric fields and preserve untouched names. A ⅛″ repeat survives preview, rename, history, export and browser reload. |
| REM-08 | P2-02 | Share mitre, border count and remaining canvas limits across edit and file checks. Reject a 2″ × 3″ mitre and a 21st border before a write. Check revision, Undo, stored size and reload. |
| REM-09 | P2-06 | Correct schema promises for order, shape references, reserved IDs and generated slots. Three structurally valid files with missing or unknown references are refused by the reader. |
| REM-10 | P3-05 | A committed library addition gets a receipt even if the next list read fails. Retry only reads. Both the picker and Studio save once. |
| REM-11 | P3-02 | Capture Open and fabric choices at launch. A second Open retires the first even on cancel. An outgoing photo cannot enter an incoming quilt. |
| REM-12 | P3-01, P4-02 | Separate library addition from permission to paint the original targets. Reorder completions, change selection, edit a shared shape and exercise Undo and Redo. Eight Cream patches and zero additional purchase survive reload. |
| REM-13 | P3-03 | Block titles and colour entries participate in replacement approval. Declining preserves the active dialog and text, including incomplete colour input. |
| REM-14 | P3-04 | Save controls belong to their picker session. Duplicate submission is suppressed. Late success or failure leaves a reopened title and its controls alone. |
| REM-15 | P4-03 | Compare protected geometry in forward edits and history. A false layout flag cannot resize, reorder or replace a used shape. Fabric and print edits remain undoable under lock. |
| REM-16 | P3-06 | Share the pending persistence request. Concurrent additions produce one request. Existing permission or a newly written marker produces none. A failed status query permits a later retry. |
| REM-17 | P3-07 | A submitted export owns its original snapshot. Reverse the encoder completions and check filenames, PNG dimensions, open state and controls. |
| REM-18 | P3-08, P5-01 | Cancel keeps a pattern draft. Approved Open and New clear the crop, options, previews and callbacks. Each installed and pending URL is revoked once. Late pattern and block file selections cannot replace a new session. |
| REM-19 | P5-02, P5-03 | Closing the guide and Studio releases generated DOM, draft history and listeners. Cycle each 20 times, reopen in the same task, print and check a single Undo. |
| REM-20 | P2-05 | Reflect the saved step in the inspector. Repeated keyboard moves preserve 1/16″, 1/64″ and 0.123456″ in source coordinates. Reload and explicitly select a preset. |

### Adversarial recheck

- **Representation and production** — Counterexamples used dimensions on opposite sides of a stock increment, duplicated corners, mirrored placements and equivalent geometry authored at different scales. A 3″, 4″, 7″, 4″ trapezoid at 1,000× can no longer share a half-hexagon mark. A 2.025″ rhombus at 60° requires 2⅜″ stock at a ¼″ seam whichever representation is used. A 4.5″ circle fits a charm. A 4.50001″ circle does not.
- **Contracts and persistence** — Tested structural acceptance separately from project acceptance. A shape or fabric name containing whitespace must survive an untouched editor save. Reserved identifiers and extra generated slot keys have explicit rejection behavior. The edit boundary also rejects a border stack that would force a smaller centre on reopen.
- **Async control flow** — Delayed reads, decodes, block writes and export callbacks were released out of order. An unchanged ID after resizing a referenced shape was insufficient to protect the selected patch. The fix compares the shape geometry too. A rename and an unrelated library addition leave the assignment valid.
- **State and replay** — Checked the complete file before and after 78 locked fabric and placement edits with Undo and Redo. A malformed internal call with 1.5 charm squares remains a negative control (P4-04). The HAVE editor refuses the fraction. Direct callers of the low-level guide writer must supply validated values.
- **Resource lifetime** — Counted URL revocations, retained guide nodes and active handlers. The 48″ sampler's 1,203 guide nodes fell to zero on close. A replacement project opens with Import disabled and no prior picture. These observations do not establish a browser heap bound.

### Verification on development

The first run with unrounded typed geometry exposed a gap in the Irish Chain On Point source. Its rounded setting triangle dimensions left 0.00052 in² uncovered at original size. The updated example uses a 10√2-inch block diagonal, half that length for the corner setting triangles, and three diagonals for the centre. The existing coverage threshold is unchanged. All 36 combinations passed the focused replay and the full production rerun. The file and the bundled sample retain the exact reference coordinates. A separate assertion checks the canvas at its displayed precision.

| Check | Verified result |
| --- | --- |
| Standard stock | 936/936 production plans at 40″ usable width and 10% waste. All 13 samples, 4 examples and 9 edited layouts at 100%, 125% and 150%. Each size used ⅛″, ¼″, ⅜″ and ½″ seams with cut-first, sew-first and sew-and-trim methods. |
| Independent checks | 202,896 patch checks, 58,428 matched edges, 15,000 cutting rows, 1,836 assembly rows, 324 border layers and 2,844 fabric purchases. Binding, batting and both backing widths checked on every standard plan. |
| Baseline comparison | All 936 cases matched c4bd211 on dimensions, patch and cut-row counts, top yardage, binding, both backing totals and notices. Separate adversarial cases require changed answers. |
| Reduced stock | 180/180 at 20″ usable width with 25% waste for the 48″ sampler and loose and linked Sawtooth Star and Pinwheel. |
| Format 3 reload | 408/408 across all 17 files at 100% and 125%, four seam allowances and three cutting methods. Identical cut rows, assembly data and HTML, dimensions, required fabric and purchases. All 4,224 row marks restored. |
| Domain and modules | 63 domain stress tests, 8 orientation tests, 22 angled-coverage tests, 12 physical-cut tests and 2,224 Chromium module checks passed. Static, sample bundle, offline cache, release and configured TypeScript checks passed. |
| Commit sequence | Exported each revision independently. All 20 passed the module graph, whitespace and physical-cut checks present at that step. The final graph has 95 modules, zero cycles and 32 modules reachable from production. |
| Desktop, 1280 px | 974 passed, zero failures and no unexpected console messages. The full run began before the final precision edits. The affected sample workflow passed all 43 checks when rerun on the final code. |
| Phone, 390 px | 497 passed, zero failures and no unexpected console messages on the final code. The harness excludes 13 desktop-only sections at this width. |

The independent check of library edits preserved a line break in a fabric name and leading and trailing spaces in a custom shape name. Saving the records, placing the original design and reloading preserved both names and the purchase list. No extra block definition was created.

**Timing observations.** Wall times on the shared cloud host were 129.2 s for standard stock, 49.0 s for reduced stock, 110.2 s for reloads, 115.7 s for static checks, 383.7 s for browser modules, 1,776.8 s for desktop and 361.3 s for phone. Some suites ran concurrently. These measurements track drift only.

**Limits.** The Chromium runs used local HTTP and controlled callbacks. Native file choosers, browser permission prompts, printer scaling and physical sewing still need real-world checks. A synthetic subscriber that moves a target synchronously during a photo assignment can make a second pending assignment inherit the move. No built-in subscriber does this. Revisit the assignment guard before introducing a subscriber that edits targets during notification.

**Decision.** All 20 remediation steps passed their checks. The five-pass recheck found no remaining blocker in the shipped workflows. The branch is ready for merge review. No merge or deployment was performed.

## Production and data integrity review against b4dad49

This pass addresses the 14 numbered findings and two additional inconsistencies in the [reviewed development build](https://github.com/ddeback/QuiltPlanner/tree/b4dad49351b96960295b551e05a98c736e07d142). The case numbers follow that review. Format 3 remains the only project format. The [system map](ARCHITECTURE.md), [domain rules](DOMAIN.md) and [file contract](QUILT_FORMAT.md) describe the changes.

**Recheck earlier marks on trimmed cuts.** The old key could represent two different targets, even after a resize. The guide leaves those rows unticked. Compare the piece with the current target before ticking it again. No project conversion is required.

### 1. Establish physical dimensions before rounding stock

| Case | Resolution and regression check |
| --- | --- |
| 01 · On-point squares changed after saving a drawing | [Recipe selection](js/cut-plan.js) uses the placed edge including the drawing's own tilt and flips. The [31⅞″ Nine Patch](tests/domain-model.test.mjs) keeps all 117 squares at 3⅛″ trimmed to 3.0043″ and the ⅞ yd Cream and ⅝ yd Navy purchases. [Directional checks](tests/guide-direction.test.js) reverse placement order and rotate an on-point drawing back upright. |
| 06 · Parallel slices cut too wide | [Strip recipes](js/cut-recipes.js) compute the perpendicular spacing separately from stock height. For a 4″ base at 45° with ¼″ seams, spacing is 4 × sin(45°) + ½″, displayed as 3.3284″. Eight fit across 40½″. The [gauge test](tests/guide-templates.test.js) checks 48 pieces, six strips and ½ yd. The [34″ × 12″ panel](tests/angled-coverage.test.mjs) verifies at all four seam allowances. Restoring the old oversized spacing prevents verification. |
| 12 · Manual Pinwheel lost ⅛″ across the row | [Template sizing](js/cut-templates.js) retains 169.125 ÷ 26 inches per leg. [Printed and manual guides](tests/domain-model.test.mjs) agree on 6.5048″ per leg and the 7.0048″ unfinished unit. For oversized custom polygons the guide gives sewing-line coordinates for up to eight corners, including Snowball. When the pattern cannot print and the outline cannot be drafted from the guide, [size certification](js/edge-fit.js) is withheld. [Tests](tests/guide-templates.test.js) compare the same stepped shape at two scales, then remove a usable cutting line. |
| 14 · Fractional print angles changed required stock | [Directional recipes](js/cut-recipes.js) preserve the print angle used for placement. The [0.499° and 0.501° cases](tests/guide-direction.test.js) both require a 40⅛″ × 4⅞″ blank and flag the 40″ width shortfall. A straight print still fits. |

### 2. Share physical identity across cutting, shopping and progress

| Case | Resolution and regression check |
| --- | --- |
| 02 · Two batches for five units | [Measurements](js/measurements.js) normalize computed dimensions for identity only. [Sewing groups](js/cut-plan.js) retain fabric roles. The [border-detachment test](tests/domain-model.test.mjs) produces one eight-at-a-time batch and three spares whether detached before resizing or kept linked. Two A squares and one B square are needed. The B square on hand covers it. |
| 03 · A changed cut inherited a tick | [Progress](js/production.js) distinguishes actual trim, print constraints and seam. [Resizing 48 blocks](tests/domain-model.test.mjs) clears the mark on 576 cuts when the target moves from 1.0306″ to 1.0315″. [Progress tests](tests/guide-progress.test.js) cover a rectangular trim on a square blank, a new target equal to an old rounded value, harmless calculation noise and the saved key length limit. |
| 07 · Drawing order changed the purchase | [Free templates](js/cut-templates.js) choose a stable frame using the [stock limits](js/fabric-stock.js) shared with yardage. A common grain takes priority. Incompatible stocks get separate frames. [Reordering and reopening](tests/domain-model.test.mjs) preserve one 5″ charm, zero to buy and the mark. A charm and jelly roll requiring different frames get two patterns. |
| 13 · Mirrored cuts counted face up | [Outline matching](js/cut-templates.js) checks face-up symmetry before rounding a typed outline. [Both slants](tests/domain-model.test.mjs), 0.025″ and 0.03″, produce one face-up and one turned-over cut with the correct sewing line. |
| A · Binding counted two ways | The [assigned row](js/yardage.js) supplies its binding plan to [finishing and the stock summary](js/guide-materials.js). A 12″ top with an assigned fat quarter calls for four 20″ strips throughout. [Tests](tests/guide-materials.test.js) check that the summary uses the same plan. |

### 3. Check pressed units and every layer in its own frame

| Case | Resolution and regression check |
| --- | --- |
| 04 · Sew-first Pinwheel lost its on-point assembly | [Pressed edge checks](js/angled-fit.js) now account for rotated sewing units. [Linked and detached Pinwheels](tests/angled-coverage.test.mjs) verify at 42.4264″ finished and 42.9264″ unfinished with ¼″ seams in all three methods. Setting-triangle and grain directions remain visible even when a displaced seam requires a design-target label. |
| 05 · Linked diamond border failed a valid size | [Border checks](js/border-fit.js) validate each run between corners and each corner in place. All three methods give an 18″ top and ⅜ yd of each fabric for a 12″ Nine Patch with a 3″ border, attached and detached. [Negative controls](tests/angled-coverage.test.mjs) shift seams and whole repeats, shrink a corner and introduce an incompatible cut. |

The [border pattern definitions](js/border-pattern.js) supply the picker and packet with their supported styles and names. Sewing directions remain specific to the technique. Tests exercise each of the five choices in both directions and check the rendered joining instructions.

### 4. Protect an unread browser project

| Case | Resolution and regression check |
| --- | --- |
| 08 · A failed initial read allowed replacement without warning | [Persistence](js/project-persistence.js) distinguishes an unknown revision from an unversioned record. [Status](js/storage-status.js) tells New and Open when confirmation is required and when only reload can resume saving. [Chromium upgrade tests](tests/browser/sections/files_and_storage.py) fail the initial open, restore storage, cancel, retry, confirm and race a second writer. The original project and palette survive cancellation. Another tab's newer revision wins. |

### 5. Enforce the same rules in authoring, storage and recovery

| Case | Resolution and regression check |
| --- | --- |
| 09 · An unavailable photo created an inaccessible saved block | [My blocks](js/saved-blocks.js) validates the snapshot with the file, photo and block readers before writing. [Browser checks](tests/browser/sections/files_and_storage.py) verify no row is created, and a previously unreadable entry can be downloaded intact or removed without placement or damage to the quilt. |
| 10 · Deletion refusal was silent | [Library removal](js/app.js) prepares the change before confirmation, checks again on commit and explains the refusal. [Both shapes in a feature grid](tests/browser/sections/shapes.py) give unlink guidance and preserve the file. |
| 11 · A fabric named off removed setting triangles | [Fabric controls](js/quilt-tools.js) and [block settings](js/blocks.js) use special values outside the identifier alphabet. [Chromium](tests/browser/sections/change_layout.py) leaves all eight triangles alone on an unchanged selection of `off` and assigns them correctly to `mixed`. |
| B · Typed geometry could change on reopen | [Typed shape construction](js/geometry.js) supplies the builder, edit validation and file reader. [Edit tests](tests/store-edits.test.js) reject unsupported 75° diamonds and 3″ squares supplied with 5″ points before committing. |

### Evidence and remaining limits


| Check | Result |
| --- | --- |
| [Shipped production plans](tests/sample-production.test.mjs) | 612/612 over all 13 samples and four examples. Each used 100%, 125% and 150% size, seams of ⅛″, ¼″, ⅜″ and ½″, and cut first, sew first and sew first with trim. The suite checks the finished size, patch coverage, cutting, assembly, fabric purchases and finishing. |
| Edited layouts and alternate stock | 324/324 for longer ends, a feature, two linked layouts and five pieced borders at 40″ usable width with 10% waste. Another 540/540 for the 48″ sampler and loose and linked Sawtooth Star and Pinwheel at 20″/25%, 36″/0% and 42″/15% width/waste. |
| Totals | 1,476 plans with 282,924 patch placements, 20,184 cut rows, 3,132 assembly rows and 4,140 fabric-purchase records. All four result CSVs matched b4dad49 byte for byte. The 23 review files were separately reopened and their production plans inspected for the changed workflows. |
| Independent arithmetic | 348 plans at 100%, 106.25% and 137.5%, four seam allowances, zero failed arithmetic assertions. Checks included area, assignment, cut dimensions, parent counts, purchases, assembly, backing and binding. All 16 mismatches were Patchwork Squares at nonstandard scales. Eight 4⅞″ finished squares make 39″ against a 38¼″ design. The other 332 verified. |
| Linked versus detached | 576 pairs agreed on compared cuts, quantities, trim, fabric totals, sizing status and finishing. Checked 1,728 linked assembly rows. 384 verified, 186 agreed on a mismatch and six agreed on an unmeasured result. A 30.035″ Sawtooth Star still mixes 2½″ snapped parts with unsnapped 5.0058″ units. The [negative control](tests/angled-coverage.test.mjs) keeps that combination uncertified. |
| Angled and precut stress | Irish Chain on point and diamond Tumbling Blocks each verified 100/100 over 25 widths from 24″ through 144″ with four seams. Another 352 precut plans checked 6,764 strips. All 2,112 marks survived 204 unchanged-settings round trips. |
| State and scale | [Model tests](tests/domain-model.test.mjs) include a 1,024-copy mixed grid, repeated edits, file and browser round trips and malformed records. Additional probes covered 150 undo entries, 210 array/Set comparisons, 168 batch comparisons, 42 unlink/reopen orders, 9,441 placed patches, 10,000 strip rows and rendering with 1,000 fabrics. |
| Static and module checks | 93 domain, orientation and angled-coverage tests. 2,212 Chromium module checks. The static suite covers module boundaries, sample synchronization, offline resources and release stamping. |
| Browser workflows | The first desktop run passed 391 of 392 checks in 12 sections. The one failed assertion tried to change an immutable fabric. The test now replaces that record to exercise the inspector with the intended text. All 165 checks passed on rerunning files and storage, shapes and layout changes. All 30 packet checks passed at 390 px. A separate 79-check run covered the five border choices, feature removal, fabric IDs, block recovery and interrupted upgrade. The selections overlap. |

**Review of the result**

- The dependency check found 95 modules, zero cycles and 32 modules reachable from the production calculation. The import scan counted 568 direct declarations. The canvas, cutting guide, assembly checkpoints and fabric list still derive from one Format 3 project.
- The most important duplication was in the decisions about stock, cut equivalence, measured seams and replacement. Each now has a shared implementation. The syntax scan still highlights branching in the border dialog, layer resolution, sashing and draft decoding. It also found one small repeated key guard in [the sample picker](js/sample-picker.js) and [UI utilities](js/ui.js). No separate correctness issue was demonstrated in those branches. The square-cube sample and Irish Chain extraction retain their local construction rules.
- The review caught a regression during implementation. Withholding verification for every oversized custom shape with more than four corners also rejected a correct Snowball. The final guide supplies all eight coordinates. Tests require both an intact, verified Snowball and rejection of displaced corners. The pattern test covers a stepped outline at two scales, a missing cutting line and a more complex shape requiring a source pattern.
- The sample matrix does not establish that every custom quilt can be certified. Templates with no usable cutting line or insufficient drafting directions still require a full-size pattern. Physical fabric, printer calibration and sewn results were outside the software checks.

**Elapsed times for drift**. On the shared cloud machine the 936-plan matrix took 2m 25.5s. Alternate stock runs took 1m 4.9s, 1m 0.1s and 1m 4.4s. Independent arithmetic took 32.8s and linked comparisons 1m 10.5s. Model tests took 2m 39.3s, browser modules 6m 2.1s, the first desktop selection 20m 48.6s, the three-section rerun 3m 28.1s and the phone packet 31.2s. Several checks ran concurrently. Elapsed times did not determine acceptance.

## Data structures and state review against 2ab5af9

All twelve findings from [the reviewed revision](https://github.com/ddeback/QuiltPlanner/tree/2ab5af9ef5867f160dd495f12f7df0153f9f8647) have fixes and regression coverage. The design retains one serializable Format 3 document. Ownership of mutable records, selection membership and physical cutting work were the main sources of mistakes.

**For existing projects**, recheck marked long rectangles. Older marks on rectangles that could require joins lacked enough information to prove which lengths were cut. The guide ignores those ambiguous marks. An unchanged whole cut keeps its new mark across widths that still accommodate it.

### 1. Keep physical cuts, fabric stock and geometry consistent

| Finding | Change and evidence |
| --- | --- |
| 1 · A different cut inherited a checkmark | [Production](js/production.js) identifies whole and joined work separately, including segment lengths, repeats, join style and trim. [Progress tests](tests/guide-progress.test.js) reopen the 44″ sampler at 40″ usable width with 40″ + 5″ checked. Neither a single 44½″ cut at 45″ nor 22″ + 22″ + 1½″ at 22″ inherits that mark. Count changes remain visible. Duplicate keys fit the 200-character limit. |
| 2 · Returning to yardage split the block and its stock | [Fabric records](js/record-checks.js) and [library matching](js/patch-library.js) treat explicit yardage and the omitted default alike. [Reusing Nine Patch](tests/grid-edits.test.js) after a fat-quarter round trip keeps one definition, two fabrics and 18 patches. The yard of Cream on hand covers the ¼ yd requirement. Different units still stay separate. |
| 3 · A rename changed the cut | The [shape editor](js/builder.js) reuses the original points when the board outline is unchanged. The [Chromium test](tests/browser/sections/shapes.py) preserves the 4.00504″ square, 4⅝″ blank and 4.50504″ trim through rename and reopen. Redrawing still replaces the geometry. |

### 2. Use one interpretation of selection and record types

| Finding | Change and evidence |
| --- | --- |
| 4 · A Set could delete the entire grid | [Edit membership](js/quilt-edits.js) includes unchanged selected parts and each actual removal. [Removing a linked copy](tests/quilt-edits.test.js) leaves nine of 18 patches for either input. All 210 comparisons of arrays and Sets agreed, including combined selections. |
| 5 · Invalid types passed edits and failed on reopen | [Shape](js/geometry.js) and [fabric](js/record-checks.js) type checks require a string before property lookup. [Validation tests](tests/domain-model.test.mjs) reject single-element array tags during edit preparation. |
| 6 · Sashing counted as linked block parts | The [inspector](js/inspector.js) counts linked members, grid slots and independent pieces separately. [Chromium](tests/browser/sections/grids.py) reports one linked part and one outside piece for the Nine Patch plus strip selection. |

### 3. Share immutable libraries across history

**7 · Undo copied every outline.** [Store](js/store.js) and [history](js/project-history.js) share frozen library records and replace changed entries. ID lookups expire with the library. A stale photo reference cannot repopulate the current image cache. [History tests](tests/store-history.test.js) exercise sharing and isolation. [Fabric tests](tests/store-edits.test.js) cover a changed image under the same ID. A separate Chromium run checked 300 undo and redo transitions after 195 mixed edits, including decoded pixels and persisted reload.

The original 630,121-byte fixture has 16 outlines of 1,000 vertices each. After 150 grid toggles and forced collection, the additional Node heap measured 249,426,200 bytes before and 37,472 bytes in the repeat run. All 150 undos worked. This is an observed heap difference on one fixture. A changed outline still needs its own history record.

### 4. Batch edits by the record that owns the change

**8 · Eliminated repeated whole-group work.** [Grid edits](js/quilt-edits.js) check complete ownership groups together. [Block edits](js/blocks.js) combine writes by definition and part, and promote shapes from all selected grids together. [Regression tests](tests/blocks.test.js) include repeated writes and drawing order. The baseline comparison matched 168 edit outcomes and 42 unlink and reopen orders.

| Rail Fence stress case | Earlier work | After batching |
| --- | ---: | ---: |
| Remove 4,641 sashing slots | 21,538,881 slot visits | 4,641 visits |
| Clear fabric on 4,800 parts | 23,040,000 part visits | 4,800 visits in one pass |
| Detach 256 grids | 256 preparations covering 393,216 patch positions | One preparation covering 1,536 positions |

### 5. Bound preview retention and remove unnecessary repeated work

| Finding | Change and evidence |
| --- | --- |
| 9 · Discarded previews stayed alive | [Layout](js/layout.js) limits reuse to 64 recent outlines and four combinations per library. After 200 discarded border previews, the live 44″ sampler retained four combined arrays instead of 200. Dropping the source released all four. [Eviction tests](tests/layout.test.js) preserve exact dimensions and active views. |
| 10 · Template matching built every rotation | [Template matching](js/cut-templates.js) chooses a canonical starting point and walks corner indices in both directions. Two equivalent 1,000-point outlines still give one cut row. Joined key text fell from 123,283,000 characters to 123,283 and rotated point arrays disappeared. [Cut tests](tests/cut-plan.test.js) and 32,982 comparisons covered rotation, mirror, grain, stock and progress. Geometric fitting can still require quadratic comparisons. |
| 11 · Strip sharing copied every remaining candidate list | [Yardage](js/yardage.js) walks the existing order and keeps one ordered recipient list per donor. The [full-width test](tests/yardage.test.js) also ran at 10,000 rows in a separate stress check. It copied zero candidate indices, down from 49,995,000. First-fit searches may still be quadratic when material remains. |
| 12 · Each fabric section recomputed the packet scale and lookups | [Screen and print](js/cutting-views.js) reuse a fabric index and scale for each packet. [Access-count tests](tests/domain-model.test.mjs) cover both outputs. For 1,000 single-row fabrics the total width reads per output fell from 1,005,000 to 6,000 and fabric ID reads from 1,002,000 to 1,000. |

### 6. Verify the production packet and persistence

- The [production matrix](tests/sample-production.test.mjs) passed **1,476 of 1,476** plans. The standard 936 use all 13 samples, four examples and nine edits, at 100%, 125% and 150%, seams of ⅛″, ¼″, ⅜″ and ½″ and all three triangle methods. All 612 combinations of the shipped files verified the requested sewn dimensions. The extra 540 plans cover the 48″ mixed sampler and loose and linked Sawtooth Star and Pinwheel at usable widths of 20″, 36″ and 42″ with 25%, 0% and 15% waste respectively. The four result tables matched the previous run byte for byte.
- Across both sets, checks covered 282,924 patch placements, 20,184 cut rows, 3,132 assembly rows and 4,140 top-fabric purchases, plus finishing supplies. A separate pass marked all 2,112 rows across 204 sample and example settings, wrote and reopened each project and checked the marks, assembly and finishing plans. All marks survived. The 44″ sampler also passed 17 progress checks across setting changes.
- Independent area, stock, allocation, assembly and purchase checks found zero errors across 348 plans. **Sixteen plans correctly warned of a size mismatch.** For example, at 106.25%, Patchwork Squares requests 38¼″ across. With a ¼″ seam, eight 5⅜″ cuts finish at 39″. Eight checks involved the original sample and eight involved a linked grid, across two extra scales. These results matched the reviewed revision.
- All 576 linked and detached comparisons agreed on cuts, finishing and sizing status. The linked plans supplied 1,728 assembly rows. The deliberate fractional-width tests included 384 verified targets, 186 mismatches and six unmeasured Sawtooth Star cases at 30.035″. The same settings produced the same statuses before the changes. Matching plans do not certify those six sizes. Irish Chain on point and diamond Tumbling Blocks each verified across 25 widths and four seam allowances.
- The precut stress run checked 352 plans and 6,764 strips. Comparing 285 packets against the baseline preserved all 963 strip transfers, including 224 donors with multiple recipients and 29 chains. All 285 print outputs and 570 separate diagram and requirements outputs matched byte for byte. The only screen changes were the intended 66 checkbox identifiers in 33 packets.

- Static checks passed with 94 modules, zero cycles and 31 modules in the production calculation. Measurement types and 64 domain and orientation tests passed. The first module run exposed an incorrect test conversion that read a single SVG box instead of the list of boxes. After correcting the test, all 2,203 Chromium module checks passed. The targeted browser run passed 240 checks at 1280 pixels and 30 packet checks at 390 pixels, with zero console errors. Physical printing and sewing were outside this run.

**Timing observations for drift** · Elapsed seconds on shared compute were 122.3 for the standard matrix, 31.9 / 53.5 / 52.0 for alternate stocks, 30.4 for arithmetic checks, 70.8 for linked comparisons, 24.2 for the marked project round trips, 88.4 for packet comparison, 209.0 for static checks, 88.6 for domain and orientation, 131.8 for the final Chromium module run and 486.5 / 21.9 for desktop and phone checks. Workloads overlapped. No elapsed time determined acceptance.

**Disposition** · All twelve findings are resolved on development. No regression surfaced in the tested production outputs. The existing fractional-size warnings above still apply. Retain the checks on physical cutting work and ownership when changing stock rules or editing tools.

## Eleven fixes following the 6192f64 review

The [reviewed revision](https://github.com/ddeback/QuiltPlanner/tree/6192f64823c55dbfd64e8d7ac15178bcfdc44e36) passed the shipped quilts. The review found nine defects in development and two more that also affected main. All eleven have regression tests. The fixes keep Format 3.

| Finding | Resolution and verification |
| --- | --- |
| 1 · Undersized drawn rectangles | [Rectangle recipes](js/cut-recipes.js) apply the same exact-cut policy to typed and drawn sides, including a rotated print. [Redrawing a detached piano key](tests/domain-model.test.mjs) still calls for 32 blanks at 5⅛″ × 2⅞″, trimmed to 5.004″ × 2.752″. Each 5″ charm falls short. The purchase stays at ½ yd. |
| 2 · Inspector blank too small | [Cut planning](js/cut-plan.js) records the patches consumed by sewing units once. The inspector and guide use that membership to group loose templates. [Both sew-first modes](tests/guide-templates.test.js) quote 6⅜″ × 4⅞″ for the loose clipped square. Cut-first still quotes 4½″ square for the pair. |
| 3 · Lost shape during Open | [Replacement approval](js/app.js) checks for an open shape, block, fabric or pattern draft when reading finishes. [Cancelling Open](tests/browser/sections/plan.py) keeps the outgoing quilt, the shape name and all four editable corners. A layout preview can still close when a file opens. |
| 4 · Unrelated patches change layers | [Grid edits](js/grid-edits.js) replace the affected units in each copy’s own drawing slots. [Splitting one square](tests/block-draft.test.js) keeps the other three IDs and their order relative to a loose overlay. The 23 × 23 Nine Patch needs 1,058 new triangles. The edit limit stays unchanged. |
| 5 · Repainting resets a print | [Block Studio](js/block-draft.js) matches the original members by unit, pose and fabric. [Repainting the secondary triangle](tests/block-draft.test.js) preserves the primary print’s 90° angle, 125% zoom and ¾″ offset in all four copies. Both physical cut references survive reopening. |
| 6 · Detached checkerboards cannot interchange | [Border placement](js/laying.js) keeps exact centres. [Grouping](js/blocks.js) measures typed shapes from their parameters. [Adjacent groups](tests/block-library.test.js) retain 3⅓″ square Studio definitions after resizing the 18″ design to 20″ and detaching. [Enlarging to 300″](tests/pieced-borders.test.js) also retains verified dimensions. Matching tolerances are unchanged. |
| 7 · Missing single-patch directions | [Row instructions](js/assembly-views.js) use the physical cut and final print direction for both a single patch and a framed core. [All four turns](tests/assembly-orientation.test.mjs) give distinct picture-free directions in each layout. |
| 8 · Missing template joins | [Draft assembly](js/draft-assembly.js) gets the joins from recorded construction and actual sewing assignments. [Directional templates](tests/draft-assembly.test.js) retain the Pinwheel long-edge join and 5½″ pressed check, and the Ohio Star short-edge pairs and 4½″ check. Unverified dimensions still call for a test block. |
| 9 · Hidden purchase change | [Material comparisons](js/guide-materials.js) track the total requirement and additional purchase separately. In the [40½″ Nine Patch preview](tests/browser/sections/plan.py), Cream stays at 1⅛ yd overall. With 1 yd on hand, the new strips increase the purchase from ⅛ yd to ¼ yd. |
| 10 · Precut order can waste fabric | [Yardage](js/yardage.js) and [production](js/production.js) use the same widest-first order. The [screen and print tests](tests/cutting-guide.test.js) fit two 12″ and two 3½″ strips on two fat quarters, and two 1½″ and two 1″ cuts on two jelly roll strips. The old order needed three of each. [Saved strip ends](tests/strip-pictures.test.js) point to the final cut numbers. |
| 11 · Old tick survives a grain change | [Template planning](js/cut-templates.js) records grain relative to the sewing outline for [progress matching](js/production.js). The [reopened 5⅝″ × 5″ template](tests/guide-progress.test.js) loses its tick when turned from 15° to 75°. An equivalent quarter-turn retains the tick. Reordering mirrored pieces preserves the physical cuts. |

**Saved progress** · Earlier free-template marks lack grain information. Recheck those cuts before marking them complete. Directional templates already encode their print axes. Other cutting marks retain their existing identity.

### Verification of the eleven fixes

- The [production matrix](tests/sample-production.test.mjs) passed all 936 cases for 13 samples, four examples and nine edited layouts. The combinations cover 100%, 125% and 150% scale, ⅛″ through ½″ seams in eighths, and all three triangle methods. Checks included 202,896 patches, 15,000 cutting rows, 1,836 assembly rows and 2,844 fabric purchases.
- Another 540 cases covered the 48″ sampler, Sawtooth Star and Pinwheel with 20″, 36″ and 42″ usable widths and 25%, 0% and 15% waste respectively. All four CSV reports matched the reviewed revision byte for byte. The edited counterexamples above exercise behavior outside those reports.
- Separate checks covered 348 plans, 61,392 assignments and 912 fabric purchases. Sixteen off-ruler Patchwork Squares cases correctly flagged size mismatches. All 576 linked and detached comparisons agreed. Irish Chain On Point and diamond Tumbling Blocks each verified at 25 widths with four seam allowances.
- Stress checks covered 352 additional precut plans. Following the displayed rows one strip at a time fit the purchase in every case, including 268 plans with shared stock. All 109 saved-end references pointed to their source. The checks included 58 binding rows. Template checks covered 144 free placements, 168 directional placements and 48 equivalent outlines plus both missing-arrow cases.
- Assembly checks compared 21,760 polygons across 384 row diagrams. The 17 Chromium packets contained 76 Letter pages. Cutting row counts and purchases for the top, binding and standard backing matched the matrix. Loose quilts without linked rows retain layout guidance. Separate screen and PDF checks verified the two precut orders and the change in grain on the same blank.
- Static checks, measurement types, 61 domain and orientation tests and 2,186 Chromium module checks passed. Desktop guide and packet tests passed 60 checks. The phone packet passed 30. Tests used local HTTP and browser-generated PDFs. Physical printing and sewing remain untested.
- The first nine fixes also passed 5,120 drawn-rectangle checks, 100 Studio edits and 63 planning checks at each of 1280 and 390 pixels. Approving a delayed Open loaded Nine Patch and retired the draft. The final build passed a replay of the eight scripted counterexamples.

**Timing observations in seconds** · Standard matrix 66.4, alternate stock runs 30.3 / 38.0 / 40.2, independent arithmetic 29.3, linked comparisons 43.7, sample PDF export 183.4, static checks 58.0, domain and orientation 70.4, Chromium modules 279.5, desktop and phone guide checks 258.4 / 52.9. Runs overlapped. Times are recorded for drift only.

**Disposition** · All eleven findings are resolved on development. No remaining blocker surfaced in these checks. Recheck older free-template ticks as described above.

## Follow-up on the seven findings against 0c41ddc

The [reviewed revision](https://github.com/ddeback/QuiltPlanner/tree/0c41ddc4b6f5c6a725c4778a5a4d75970a316cbf) passed the original sample matrix. The failures appeared in edited designs. Each now has a permanent regression test. The project file format remains unchanged.

| Finding | Resolution and verification |
| --- | --- |
| 1 · Continuous seam drift | [Edge fit](js/edge-fit.js) measures accumulated error between shared endpoints. A 100-copy Nine Patch now reports the 150⅝″ and 150½″ unfinished lengths and refuses an exact target. Tests cover both axes, cancellation and gaps. [Tests](tests/domain-model.test.mjs) |
| 2 · Mirrored framed chart | [Draft and compound assembly](js/draft-assembly.js) compose the core and placement mirrors. The 90° Card Trick now instructs a top-to-bottom mirror before the turn, putting C1 left of centre. Tests compare the chart instructions with the final patch coordinates. [Tests](tests/assembly-orientation.test.mjs) |
| 3 · Equivalent rhombuses | [Strip recipes](js/cut-recipes.js) use one calculation for all three representations. At 41″ usable width and ¼″ seam, sixteen 4″ diamonds at 45° require two 3⅜″ strips trimmed to 3.3284″. Each yields eight and the fabric purchase is ¼ yd. [Recipe tests](tests/cut-plan.test.js) and [packet tests](tests/domain-model.test.mjs) |
| 4 · Exact cuts in Block Studio | [Draft reading](js/draft-units.js) and [rebuilding](js/block-draft.js) keep part cutting requirements. The browser download retained four of four flags. Reusing the variation preserved all 80 exact squares. Replacing one cell with two triangles still produced a verified 40⅛″ row. [Tests](tests/block-draft.test.js) |
| 5 · Grain and precut fit | [Template cutting](js/cut-templates.js) measures the cutting line in the shared grain direction before pricing stock. The 45° template needs a 6″ × 3⅛″ blank. The packet warns that a 5″ charm is too small and prices yardage. The inspector and guide use the same group. [Tests](tests/guide-templates.test.js) |
| 6 · Multicolour assembly | [Draft assembly](js/draft-assembly.js) resolves recorded units independently of the editor palette. Each of 16 quarter-triangle recolours keeps the Ohio Star charts. Oversized units retain a placement diagram with a stock warning. [Tests](tests/assembly-orientation.test.mjs) |
| 7 · Reuse after resizing | [Library matching](js/patch-library.js) allows floating-point noise only in scaled block measurements. Across 288 round trips, reapplying the saved design preserved one definition, every patch ID and subsequent linked recolouring. Real geometry, cutting policy, print, construction and fabric-stock differences remain distinct. [Tests](tests/grid-edits.test.js) |

### Verification of the seven fixes

- The [production matrix](tests/sample-production.test.mjs) passed 936 cases covering 13 samples, four examples and nine edited layouts at 100%, 125% and 150%. Each ran with ⅛″, ¼″, ⅜″ and ½″ seams and all three triangle methods. The 48″ sampler, Sawtooth Star and Pinwheel passed another 540 cases across three additional width and waste settings. All four CSV outputs matched the reviewed revision byte for byte.
- Separate checks covered 348 plans, 61,392 patch assignments, 912 fabric purchases and 192 grid assemblies. Sixteen off-ruler Patchwork Squares cases correctly flagged mismatches. All 576 linked and detached comparisons agreed. A separate exhaustive comparison on 5,000 generated seams matched the accumulated-error calculation.
- Irish Chain On Point and diamond Tumbling Blocks retained verified status over 25 widths and four seam allowances each. A placement check compared 21,760 polygons across 384 diagrams. The module map covers all 94 modules and all 98 illustrated imports were checked.
- Chromium generated 17 sample packets with 76 Letter pages. Cut-row counts and the top, binding and standard backing purchases matched the production matrix. Eleven additional PDFs covered the problem designs and controls. A final comparison against the PDF build matched both guide and template markup for all 27 designs. No physical printing or sewing was performed.
- Static checks, measurement types, 52 domain tests, 6 assembly orientation tests and 2,162 Chromium module checks passed. The targeted desktop run passed 92 checks for planning, the production packet and printed instructions. An intermediate run exposed failures in unmarked charts and oversized drafts. The final suite passed after both corrections.

**Timing observations in seconds** · Standard matrix 98.8, alternate stock runs 21.2 / 21.4 / 14.2, independent arithmetic 24.2, linked comparisons 41.9, sample PDF export 143.5, static checks 66.0, Chromium modules 125.4, desktop checks 120.7, combined domain and chart tests 19.8. Concurrent cloud runs can vary. Durations did not determine acceptance.

## Follow-up on the eleven findings against de597b4

**All eleven findings are resolved in the working tree. Their regression tests pass.** The reviewed commit [de597b4](https://github.com/ddeback/QuiltPlanner/tree/de597b492155b4cbede7228c990c40541816957a) still has the original defects. Keep that revision off `main`. The changes here clear the three production blockers. This assessment covers the corrected files, including the [forward-only Format 3 release notice](CHANGELOG.md#unreleased).

| Finding | Resolution and verification |
| --- | --- |
| 1 · Shifted Snowball corner | [Unit geometry](js/unit-geometry.js) matches both ends of each clipped seam, its outer corner and the cut leg lengths. A 0.01″ shift now yields zero exact-size suggestions in all three methods. The aligned control verifies. [Tests](tests/domain-model.test.mjs) |
| 2 · Rectangles printed as squares | [Measurements](js/measurements.js) preserve both stock and trim axes. The eight-patch example prints 10⅛″ × 10″ stock, four per strip on 40″ fabric. Directional placement reverses the axes. Also tested equal stock with unequal trims and a stitch-and-flip base. [Guide](tests/cutting-guide.test.js) · [Recipes](tests/recipe-goldens.test.js) |
| 3 · Short trapezoid edge | [Edge fit](js/edge-fit.js) and compound assembly share the four-corner test. A 36″ × ½″ band shortened by 1⁄16″ or ⅛″ on one edge stays unmeasured. The rectangular control verifies. [Tests](tests/domain-model.test.mjs) |
| 4 · Angled-strip capacity | [Recipes](js/cut-recipes.js) supply the trimmed cutting geometry to the allocator and [diagrams](js/cutting-svg.js). Purchases retain full strip height. A 45° diamond fits 38″ fabric. All 120 independent 60° diamond comparisons matched. [Yardage](tests/yardage.test.js) · [Pictures](tests/strip-pictures.test.js) |
| 5 · Fractional repeat widths | [Border preparation](js/borders.js) preserves exact pieced widths. The 49″ sampler takes ten sawtooth units per side. A newly added 1⅓″ border around 48″ takes 36. Both survive reopening. [Tests](tests/pieced-borders.test.js) |
| 6 · Directional draft charts | [Draft and compound charts](js/draft-assembly.js) group copies by physical cut and print pose. Turning one Nine Patch stripe changes the printed key. Verified 528 references and directions across 48 custom cases and six picture-free Letter and A4 packets. [Tests](tests/draft-assembly.test.js) |
| 7 · Unverified block preview | [Library](js/block-picker.js), layout preview and [guide](js/cutting-views.js) use the production size result. Two 3–4–5 triangles show a 4″ × 3″ design and a test-block warning, linked or loose. [Browser](tests/browser/sections/block_library.py) · [Guide](tests/target-size.test.js) |
| 8 · Locked undo | [History](js/project-history.js) preserves identity maps. A part called `construction`, `fabricId` or `fill` no longer allows a locked swap to be undone or redone. Fabric-only edits remain reversible. [Tests](tests/store-history.test.js) |
| 9 · Missing fabric | [Assembly](js/assembly-plan.js) counts the plain cell with fabric ID `"null"` and the unassigned cell separately, one each. [Tests](tests/assembly-plan.test.js) |
| 10 · Block labels | [Block names](js/block-math.js) reserve all literal names before numbering repeated designs. Two Stars alongside literal Star (#1) and Star (#3) get distinct labels. [Tests](tests/assembly-plan.test.js) |
| 11 · Mixed-grid limit | The [README](README.md) now describes the 500-grid limit. The 32 × 32 checkerboard reopens as one grid, with 512 placements of each design. [Tests](tests/grid-edits.test.js) |

### Production and release evidence

- The [production matrix](tests/sample-production.test.mjs) passed **1,476 cases**. In 936 cases the 13 samples, four examples and nine edited layouts ran at 100%, 125% and 150%, using ⅛″, ¼″, ⅜″ and ½″ seams in three cutting modes. The remaining 540 cases varied fabric width and waste for the 48″ sampler, Sawtooth Star and Pinwheel. All matrix purchase totals matched the prior run.
- A separate calculation checked 61,392 patch assignments, 912 fabric purchases and 192 grid assemblies across 348 plans. It found 332 verified sizes and 16 correctly flagged off-ruler Patchwork Squares layouts. Linked and detached versions agreed in 576 additional comparisons, including six unmeasured layouts. Irish Chain on point and diamond Tumbling Blocks each verified at 25 widths and four seam allowances.
- Printed cut-row counts, top yardage, binding and backing matched for all 17 shipped designs across 76 Letter pages. Loose samples have no recorded assembly sequence. The four linked examples have row plans. Physical printer scale, pressing and fabric stretch remain untested.
- Static checks, strict type checks, 49 domain tests and 2,150 Chromium module tests passed. Affected desktop and phone sections passed 143 and 113 checks respectively. An extra run of the desktop-only guide script at phone width tried to fill a folded field. Opening settings first verified that all 14 strip diagrams fit at 120″ fabric width on the sampler and Tumbling Blocks.

**Why the purchases changed.** The additional 120 diamond cases exposed eight smaller purchases, one each for Rust and Ink navy in four configurations. For a 60° strip trimmed to width `t`, the first angled end uses `t / √3` and each diamond advances `2t / √3`. Multiply the strip count by the untrimmed stock height before applying waste and rounding to eighths of a yard.

| Scale · seam · usable width · waste | Stock → trim | Pieces per strip | Strips for 120 | Purchase per fabric |
| --- | --- | --- | --- | --- |
| 100% · ¼″ · 40″ · 15% | 2¼″ → 2.2321″ | 14 → 15 | 9 → 8 | ¾ → ⅝ yd |
| 100% · ⅜″ · 36″ · 0% | 2½″ → 2.4821″ | 11 → 12 | 11 → 10 | ⅞ → ¾ yd |
| 125% · ⅛″ · 36″ · 0% | 2½″ → 2.4151″ | 11 → 12 | 11 → 10 | ⅞ → ¾ yd |
| 125% · ⅜″ · 36″ · 0% | 3″ → 2.9151″ | 9 → 10 | 14 → 12 | 1¼ → 1⅛ yd |

**Saved progress.** Recheck cuts before marking corrected rows complete. A project saved with every row ticked at de597b4 retained 2 of 7 ticks on Tumbling Blocks, 0 of 1 on the near-square example and 30 of 30 on the resized sampler. The affected cutting keys changed. The project format stays at version 3.

**Architecture.** The [system map](ARCHITECTURE.md#system-map) has 96 checked links. All 94 modules are listed once, with 556 direct imports, zero cycles and 31 modules reachable from production. The duplicate-body scan found no identical named implementations across files above 35 non-space characters. It cannot rule out equivalent logic written differently. Repeat placement and grid extents still calculate related coordinates independently. The Irish Chain sample adapter still reconstructs upright geometry. Neither produced a separate regression during these checks.

**Recorded seconds for drift.** Static 95.6, domain 24.1, Chromium modules 138.1, standard matrix 45.6, focused widths 13.9 / 19.0 / 16.0, desktop 231.7, phone 70.7, printed packets 155.7. Runs overlapped. Timings have no pass or fail threshold.

## Independent acceptance review of Format 3

This earlier review and its merge decision are superseded by the eleven-finding follow-up above.

**All seven reported findings are addressed.** The three merge blockers were R1, R2 and R5. The [merge assessment](#5-merge-decision) includes the limits of what a production packet can verify.

Reviewed the changes on `development` starting from [2e80e85](https://github.com/ddeback/QuiltPlanner/tree/2e80e85a199cc0699fb77673c42ad21689675d48), with [70b398f](https://github.com/ddeback/QuiltPlanner/tree/70b398fd135ba34395a7a9590f09fac45515937a) as the merge base on `main`. Separate reviewers tried to reproduce the failures and find counterexamples in the corrected code. The second pass extended coverage to complete sewing units, placement across grids, double reflections, backing widths and generated patches.

### 1. Findings and resolutions

| Finding | Change | Verification |
| --- | --- | --- |
| R1 · Resolved · A turn erased linked construction | [Group edits](js/quilt-edits.js) use the source selection to measure movement. [Part conversion](js/block-math.js) transforms that displacement into the copy’s local axes. [Construction checks](js/block-construction.js) preserve the clockwise order of a reflected hourglass and still reject broken geometry. | A 3 × 2 Nine Patch resized to 37″ retains its exact 37/18″ corner centre, chart and ability to resize to 50″. Lost charts fell from 97 to 0 in 600 Nine Patch turns and from 78 to 0 in an overlapping 252-turn sweep of seven designs. The additional 256 turns across straight and on-point grids all survived resize to 66″. All 30 Ohio Star rotations and reflections of four triangles survived reopening and resizing. |
| R2 · Resolved · Growing a grid hid a foreground patch | [Copy allocation](js/edit-core.js) assigns fresh IDs in drawing order. A library snapshot carries its own order. A local block uses the first matching linked cell in its destination grid, then another grid, then definition order if none remains. [Placement](js/grid-edits.js) preserves occupied drawing positions. | A saved red square over blue stayed visible in all three copies after growth and reopen. Local and library placement into a second grid now agree. Checked 384 edits across 2,224 linked cells, including numeric part IDs, interleaved patches and local overrides. |
| R5 · Resolved · Startup could overwrite surviving photos | [Persistence](js/project-persistence.js) distinguishes first use from a lost project. [Restore](js/project-files.js) detects missing manifest entries. The browser holds writes and offers a download until confirmed New or successful Open. A stale revision still blocks replacement. | 27 checks in real Chromium included healthy first use and reload, missing project, missing photo, unused missing fabric, no fabric rows, revision only and library only. Edits, canceled dialogs, invalid Open and downloads left surviving records intact. Confirmed replacement reopened cleanly. |
| R3 · Resolved · Print direction disappeared without the picture | [Cut allocation](js/cut-allocation.js) supplies physical references and angles for frames, sashing, cornerstones, plain blocks, compound charts and borders. [Assembly labels](js/assembly-plan.js) distinguish two reflections from a geometrically equivalent turn when the print differs. | A reversed upright now identifies the cut and 270° instead of 90°. Checked horizontal strips, cornerstones, nested frames, 16 frame poses and a near-upright imported copy. Letter and A4 PDFs retained the references and angles without a picture. |
| R4 · Resolved · Fractional bolt widths could produce short joins | [Join instructions](js/cut-instructions.js) identify full-width strips. The [header](js/cutting-views.js), [backing directions and shopping list](js/purchase-views.js) retain the usable width. | With 20.05″ usable and ¼″ seams, five full strips less four ½″ joins give 98¼″. Five backing panels less four 1″ joins give 96¼″. An independent sweep reconstructed 445,341 joins, including 16,070 full-strip cases. |
| R6 · Resolved · Accepted edits could fail to reopen | [Shared checks](js/record-checks.js) verify definition IDs, names, parts and referenced shapes. [Edit preparation](js/edit-core.js) validates poses and print placement before publication. Grids reject reserved or duplicate IDs, stale membership and invalid spans. New image records require dimensions. | The original nine malformed proposals were all refused, up from three. An injected ID collision left both original colours unchanged and both saves readable. Additional checks cover null spans, invalid zoom on generated slots and incomplete image edits. All 138 valid edit cases survived both readers. |
| R7 · Resolved · The print check could read an empty packet | [HAVE handling](js/cutting-guide.js) avoids publishing a duplicate save on redraw. The [browser test](tests/browser/sections/guide_buy.py) reads the synchronous packet, checks it after redraw and extracts the focused amount from an actual PDF. | Four formerly failing synthetic runs passed. A second review checked 20 print events and 12 Chromium PDFs with focused amounts. No blank physical printout was established in the original review. |

Permanent regression coverage includes [domain edits and production packets](tests/domain-model.test.mjs), [grid reuse](tests/grid-edits.test.js), [partial storage recovery](tests/store.test.js), [edit publication](tests/store-edits.test.js), [image records](tests/store-files.test.js) and [join text](tests/cutting-guide.test.js). The larger independent sweeps used disposable probes outside the application.

### 2. Cutting, assembly and purchases

The [production suite](tests/sample-production.test.mjs) passed all **1,476 cases**. The standard matrix ran the 13 samples, four downloadable examples and nine edited layouts at 100%, 125% and 150%, all four allowances from ⅛″ through ½″, and all three triangle methods. The focused matrix added 540 cases at 20″ with 25% waste, 36″ with 0% and 42″ with 15%. It exercised the 48″ sampler plus loose and linked Sawtooth Star and Pinwheel. All four exported CSVs matched the pre-fix baseline byte for byte. The combined checks covered 282,924 patch uses, 20,184 cutting rows, 3,132 assembly rows and 4,140 fabric purchases.

A separate calculation checked **348 plans** at original size, 106.25% and 137.5% across all four seam allowances, using individual cuts. It covered the 17 shipped designs and 3 × 3 repeats of the 12 reusable sample blocks. It used the placed outlines and the packet’s strip inventory. For triangles, offsetting the seam lines enlarges the inradius by the allowance, so each edge grows by the ratio of new to old inradius. This checks the required blank independently of the recipe formulas. It also checked rectangle allowances, angled strip heights, assignment of 61,392 patch uses, stock area, 912 purchase amounts, both backing orientations, binding coverage and 192 linked assembly grids. It did not independently optimize every strip layout. The [sample suite](tests/sample-production.test.mjs#L269-L343) also checks strip capacity, sharing and placement.

- **332 verified, 0 unmeasured, 16 mismatched.** No independent assertion failed. All 24 formerly unmeasured sample plans now verify. Off-ruler Patchwork Squares repeats correctly reported different sewn dimensions. For example, an 8 × 10 layout drawn at 38¼″ × 47.8125″ with ¼″ seams uses 5⅜″ square cuts and finishes at 39″ × 48¾″. Finishing used the latter size. A passing check here can mean the app correctly warned the quilter.
- **Assembly coverage.** All 13 original samples are loose patches. Their seam coverage and cutting destinations were checked. They have no stored assembly sequence. All 12 library repeats produced grid rows. Nine also produced an internal piecing chart. Rail Fence, Log Cabin and Half Log Cabin require the quilter to plan the internal sequence. The original diamond Tumbling Blocks has no library repeat. The Tumbling Cubes example uses squares and half-square triangles in a separate linked design.

#### Diagonal seams and printed guides

The follow-up to [315e0b9](https://github.com/ddeback/QuiltPlanner/tree/315e0b990c98dc453881d4c69e1185c4034fcf7c) removes the two outstanding sample verification gaps. The original fit check required rectangular units. Both designs leave diagonal edges outside those units.

- **Irish Chain on point.** Three 10″ block diagonals give 30√2″, or 42.4264″ square. At ¼″ seams the raw centre should measure 42.9264″ square. Tilted patches and setting triangles retain their trim targets. Rounding five 2.1213″ patches to 2⅛″ would lengthen a block edge by about 0.0184″. At a quilt width of 48.01″, snapping the three outside runs to 16″ would also lose 0.01″. The [setting chart](js/cutting-charts.js), linked layout, detached pieces and shipped file now preserve the diagonal.
- **Tumbling Blocks with diamonds.** The finished centre is 20√3″ × 36″. At ¼″ seams the raw centre measures 35.141″ × 36½″. A 2¼″ stock strip used without trimming makes a 2.0207″ diamond side. For a 2″ side, trim the strip and cut the slices at √3 + ½″, or 2.2321″ perpendicular to each edge. Yardage covers the full stock. The other strip targets are 1.5387″ for half diamonds and 2.4821″ for equilateral triangles. The four corner pieces use a full-size template.
- **Verification.** [Angled fit](js/angled-fit.js) checks cut and trim dimensions against the placed outline. [Edge fit](js/edge-fit.js) checks the complete opposing runs on every seam, including the four outer edges. A new [regression suite](tests/domain-model.test.mjs) exercises two border layers, gaps, repeated or shifted patches, divergent diagonal endpoints, short stock, incorrect trims and missing trim targets. Distinct sewing lines must stay distinct even when their stock blanks match. Changing the strip trim or template identity may leave a previously ticked row unchecked.
- **Independent checks.** Across 25 widths from 24″ to 144″ and all four seam allowances, both designs passed all 200 size checks after file round trips. A verified edge does not imply that every patch fits the chosen fabric width. The regular matrix also checked cutting, assembly and purchases for both samples at 100%, 125% and 150% in all three triangle modes. The [finishing check](tests/sample-production.test.mjs) uses the design diagonals and side lengths because the extrema of four-decimal vertices can drift when scaled.
- **Paper output.** A browser check exposed a second condition that hid the calculated assembly checkpoint on loose quilts. The guide now follows the production plan. In the original-size Letter PDFs, both guides include the quilt image, trim instructions and finished and unfinished checkpoints in three pages each. The two-page template PDF has a 1″ calibration square on both sheets. The measured gauge widths were 1.53857″, 2.23210″ and 2.48210″. A second run on A4 with ⅜″ seams produced the expected 43.1764″ square and 35.391″ × 36¾″ unfinished centres. All six gauge measurements across the two paper sizes were within 0.00011″ of their calculated widths. See [cutting directions](CUTTING_METHODS.md#on-point-blocks-and-60-diamonds).

#### Purchase references for the shipped designs

Original size, ¼″ seams, individual cuts, 40″ usable width, 10% waste. Top, binding and backing are separate yard amounts. Choose one backing width.

| Quilt | Patches | Cutting rows | Top | Binding | Regular backing | 106″ backing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Card Trick](samples/card-trick.quilt) | 384 | 8 | 3½ | ½ | 3¼ | 1¾ |
| [Churn Dash](samples/churn-dash.quilt) | 153 | 5 | 1¾ | ½ | 2½ | 1¼ |
| [Half Log Cabin](samples/half-log-cabin.quilt) | 144 | 9 | 1⅞ | ½ | 2¾ | 1½ |
| [Hunter’s Star](samples/hunters-star.quilt) | 384 | 4 | 3 | ½ | 3¼ | 1¾ |
| [Irish Chain on point](samples/irish-chain-on-point.quilt) | 241 | 5 | 2¼ | ½ | 3 | 1½ |
| [Log Cabin](samples/log-cabin.quilt) | 108 | 9 | 2⅛ | ½ | 2½ | 1¼ |
| [Nine Patch](samples/nine-patch.quilt) | 60 | 3 | 1⅞ | ½ | 2½ | 1¼ |
| [Ohio Star](samples/ohio-star.quilt) | 189 | 4 | 1¾ | ½ | 2½ | 1¼ |
| [Patchwork Squares](samples/patchwork-squares.quilt) | 80 | 2 | 1¾ | ½ | 2½ | 1¼ |
| [Pinwheel](samples/pinwheel.quilt) | 128 | 2 | 2¼ | ½ | 2¾ | 1½ |
| [Rail Fence](samples/rail-fence.quilt) | 144 | 3 | 1⅞ | ½ | 2½ | 1¼ |
| [Sawtooth Star](samples/sawtooth-star.quilt) | 153 | 4 | 1¾ | ½ | 2½ | 1¼ |
| [Tumbling Blocks (diamonds)](samples/tumbling-blocks.quilt) | 377 | 7 | 2⅛ | ½ | 2½ | 1¼ |
| [Mixed sampler 44″](examples/Mixed-sampler-44.quilt) | 163 | 28 | 3 | ½ | 3 | 1½ |
| [Mixed sampler 48″](examples/Mixed-sampler-48.quilt) | 179 | 30 | 3½ | ½ | 3¼ | 1¾ |
| [Mixed sampler 36″](examples/Mixed-sampler.quilt) | 159 | 26 | 2⅜ | ½ | 2½ | 1¼ |
| [Tumbling Cubes (HST)](examples/Tumbling-HST.quilt) | 540 | 5 | 2⅜ | ½ | 2½ | 1¼ |

#### Four checks by hand

- **48″ sampler.** Three 12″ blocks and two 2″ sashes span 40″. Two 4″ borders bring it to 48″. The nine blocks, 12 strips, four cornerstones and four border pieces account for 159 + 12 + 4 + 4 = 179 patches. At ¼″ the unfinished block, centre and top are 12½″, 40½″ and 48½″. Cream, Navy, Terracotta and Mustard use 39⅛″, 57¼″, 5¼″ and 5¼″ of strips. Applying the greater of 2″ or 10% per fabric and rounding up to eighth yards gives 1¼ + 1¾ + ¼ + ¼ = 3½ yd.
- **Sawtooth Star.** Nine stars need 36 geese. Nine 7¼″ Cream squares cut twice supply 36 goose triangles. Thirty-six 3⅞″ Navy squares cut once supply 72 wings. Add 36 Cream corners and nine Navy centres. After sharing strip ends, 25″ Cream and 28½″ Navy each round to ⅞ yd with waste.
- **Pinwheel.** Sixteen blocks need 64 triangle squares. Each colour supplies 32 starting squares at 5⅞″. Six fit across 40″, so six strips use 35¼″ per colour. With waste that rounds to 1⅛ yd each.
- **Snowball.** The separate fixture has a 10″ Snowball beside a triangle square, repeated eight times. At ¼″, stitch-and-flip needs eight 10½″ bases and 32 corner squares at 3″, plus four 10⅞″ starts per colour for the adjacent units. Sharing ends uses 42¾″ Cream and 21¾″ Navy, giving 1⅜ yd and ¾ yd. Individual cuts use 1¾ yd Cream. Across widths 20″, 30″ and 40″, four seams and three methods, all 108 loose, linked and detached packets agreed within each setting.

### 3. Architecture, duplication and complexity

Keep the definition, placement and derived-view model. The important architectural change is that precise source geometry, layer order, physical cut placement and structural checks have shared owners across operations. [The system map](ARCHITECTURE.md#system-map) and domain directory describe the boundaries.

- **Dependencies.** 94 application modules, 554 direct imports and zero cycles. The 31-module production calculation has no path to the active store, editor or sample data. All 93 system map arrows match imports. Every application module is listed once by domain.
- **Duplication.** No identical named function bodies across files above 35 non-space characters in the syntax-tree scan. That check cannot establish behavioral equivalence. Comparing local and imported placement, flipped and rotated copies, edit and restore, and picture-free screen and paper output exposed the additional cases above.
- **Branching.** Among 4,401 functions, the highest counts were 16 in [border instructions](js/assembly-views.js) and 15 each in [cut details](js/cut-instructions.js), [border setup](js/border-dialog.js), [sashing changes](js/borders.js) and [pieced border edits](js/pieced-borders.js). These count conditional branches, loops, cases and catches separately in each function. Keep explicit decisions for different physical joins. No dead path was demonstrated by those counts.
- **Bespoke code.** Seam geometry, strip sharing, setting triangles, draft order and frame recognition are domain rules. The [sample extraction conventions](js/block-library.js) stay outside production. Turning the records into mutable classes would leave the cross-operation invariants to solve.

### 4. Workflow stress and data integrity

The table records the initial seven-fix review. The diagonal follow-up is recorded separately below.

| Exercise | Result |
| --- | --- |
| Compound editing | 48 paths with 468 operations covering sashing where supported, borders, resizing, turning, flipping, fabric placement, detaching and reopening. No failures in these paths. |
| Reuse and deletion | 42 ordered pairs of the seven 12″ designs, 504 mixed-grid edits, 126 expected refusals over independent cells and 116 shape deletion cases passed. |
| Whole-grid unlinking | 576 paired comparisons over 12 blocks, eight widths, two allowances and three methods. Purchases, stock cuts, fitting status and finishing agreed. This tests consistency, including cases where both states warned. |
| Frames and layers | 96 nested frame cases passed. Twenty four-layer plans covered five pieced styles and four seams, 160 joins, 3,104 placements and 1,056 directional angles. Hand dimensions and cut references agreed. The app verified 16 and left four unmeasured. |
| Files | 51 checked-in projects, 13 block downloads and two documentation examples passed both the schema and project reader. All 17 shipped quilts passed a normal file and simulated IndexedDB round trip. |
| Static and model checks | The 27 sample generation checks, module graph, headless invariants, 100-file offline cache check, release checks and targeted type checking passed. All 39 domain tests passed, including 35 repeated resizes on each of four designs. |
| Application modules | 2,131 passed in Chromium. Geometry 229, design 473, cutting 854, editor 254 and storage 321. An earlier run caught an exception when a mixed selection included a patch that could not move. The edit now refuses the entire selection without changing the quilt. |
| Phone | All 399 applicable checks passed at 390 px with no unexpected console messages or expired waits. The other 13 sections run at desktop width. |
| Desktop | The full 1280 px run on an integration build passed 850 of 854 checks. Only the offline section failed. Its corrected replay passed all 19 checks, with zero unexpected console messages or expired waits. All 24 sections passed across the runs. |
| Desktop follow-up | All 199 checks passed on the revised source at 1280 px across editing, mixed grids, the block library, plan, production packet and printed instructions. These overlap the full desktop suite. |

**Offline upgrade test.** The first desktop run failed four assertions in one release upgrade. The [test](tests/browser/sections/offline.py) had continued after a wait expired and counted the first worker taking control as an upgrade. Delaying one icon response by seven seconds reproduced all four failures. The page, entry script and nested cutting recipes still showed release A. The test now requires an activated controller for A and a distinct activated controller for B before taking the browser offline. With the same delayed response all four checks passed for B. No service worker or release code changed.

#### Diagonal follow-up results

- Static checks passed, including 27 sample generation tests, 101 cached files, type checking and the module graph. All **46 domain tests** and **2,136 Chromium module checks** passed.
- Six desktop sections covered shapes, controls, blocks, the sample picker, guide output and printed instructions. The first run caught the obsolete half-diamond instruction. Replacing that assertion with the three trim widths and the centre checkpoint exposed the hidden checkpoint. The corrected sample section passed all 43 checks. Across the six sections, 229 checks passed with the corrected replay. These were targeted reruns. The earlier phone and full desktop results above are historical.
- The unlink comparison repeated all 576 pairs with matching purchases and fit status. These include deliberately mismatched and unmeasured layouts. In the 348 independent production plans, the only size warnings were the 16 off-ruler Patchwork Squares cases described in section 2.
- Elapsed seconds on the shared cloud runner were 128.4 for static checks, 58.9 for the domain tests, 137.5 for the final browser module run, 72.9 for the standard matrix, 29.5 / 22.5 / 28.5 for the focused matrices, 40.4 for the independent plans, 61.7 for the unlink comparison and 8.0 for the 200 size checks. These measurements track drift only.

### 5. Merge decision

**Ready to merge to `main` for the reviewed Format 3 scope.** The three blocking failures no longer reproduce. The second review also confirmed that invalid feature spans and negative print zoom leave the original project intact. A valid 125% zoom and 180° rotation survived file and autosave restoration. No further merge blocker was identified. This assessment leaves the branches separate.

**Production limits.** Keep finished-size warnings visible. Off-ruler mismatches in section 2 still need a quilter’s judgment. Unsupported seam angles, curves and incomplete coverage can still prevent verification. The strip gauges cover widths up to 7″. A loose sample has no recorded piecing order. The PDF checks establish what Chromium sent to paper sizes Letter and A4. No fabric was cut or sewn, and no physical printer scale, pressing or fabric stretch was measured.

**Measurements for drift.** Node 24.22.3 and Chromium 156 ran on four shared cloud CPUs. Some runs overlapped. Durations were recorded without acceptance thresholds.

| Run | Elapsed seconds |
| --- | ---: |
| Static checks / domain / browser modules | 284.0 / 98.9 / 491.2 |
| 936 standard cases / focused 20″, 36″ and 42″ | 200.8 / 69.6 / 55.4 / 82.3 |
| Independent geometry and purchases / unlink comparisons | 24.9 / 46.4 |
| Desktop integration / phone / six revised desktop sections | 2,278.4 / 918.2 / 487.6 |
| Delayed worker before and after the harness change / final offline section | 56.5 / 76.8 / 175.2 |

---

## Previous Format 3 follow-up

The results below record the previous implementation review. The independent acceptance decision above supersedes it.

**Format 3 follow-up on `development`** · Compared with `96b7b05` · [Architecture and system map](ARCHITECTURE.md) · [Domain model](DOMAIN.md) · [File format](QUILT_FORMAT.md)

The eight findings from the sample review and the seven earlier concerns are addressed below. This is a forward-only change. An older project cannot be opened or converted in this build. A refused browser record stays untouched until the user replaces it. No merge to `main` is part of this work.

## Eight findings from the Format 3 review

| Finding | Resolution | Evidence |
| --- | --- | --- |
| 1. Linking a Snowball changed the fabric purchase | [Unit membership](js/unit-membership.js) separates actual compound units while letting the residual patches of one copy form stitch-and-flip corners. [Unit geometry](js/unit-geometry.js) supplies the recognizer to cutting and block construction. | [Snowball test](tests/domain-model.test.mjs) compares loose, linked, reopened and detached cuts, warnings and purchases at widths 20, 30 and 40″. Eight copies at the original width still call for 1⅜ yd of cream in Sew first. |
| 2. A rounded border could be certified at the wrong size | [Border fit](js/border-fit.js) measures each layer against the pressed inner top. [Edge fit](js/edge-fit.js) supplies a single result for target selection, assembly, binding and backing. A patch outside the centre prevents verification. | [Layer tests](tests/domain-model.test.mjs) cover 4″ and 4.002″ sides and ends, cumulative narrow errors, a second layer, fixed mitre templates and overlapping patches. Both sets of identical 32″ cuts now call for one 40″ backing panel and 1¼ yd. Only the drawing they match is verified. |
| 3. Resize lost construction and charts | [Layout](js/laying.js) and [block geometry](js/block-math.js) use exact local coordinates. [Resize](js/resize-design.js) requires the proposed edit to retain its construction. Regrouping measures actual placements. | [Feature tests](tests/feature-layout.test.js) retain all nine units and the chart through 48 → 96 → 48″. [Library tests](tests/block-library.test.js) cover Sawtooth Star and Card Trick after detaching, saving, scaling and reopening. |
| 4. Locked Undo could fail after painting | [Edit writeback](js/quilt-edits.js) changes only moved axes. Unchanged local coordinates survive fabric or print changes in centre and independent cells. | [History tests](tests/domain-model.test.mjs) check a locked quilt through paint, Undo, Redo and enlargement, including the 36 → 40″ Nine Patch. |
| 5. Selecting a surviving plain patch threw | [Quilt tools](js/quilt-tools.js) share the definition check for selection and the whole-quilt panel. A pieced grid can have a plain patch without a block to change. | The alternating 3 × 3 Nine Patch leaves four selectable plain patches before and after reopening. |
| 6. Deleting one design detached others | [Grid edits](js/mixed-grids.js) promote a compatible surviving definition before deciding whether a grid can be dissolved. A feature spanning several cells cannot set a single cell’s dimensions. | The imported on-point A, B, B test retains both B placements, IDs, construction and order through file and browser saves. |
| 7. An edit could hide a generated slot | [Layout validation](js/layout.js) checks the actual sashing, setting triangle and border keys as well as ID uniqueness. Apply compares drawn IDs with order. [Record checks](js/layout-checks.js) refuse missing or conflicting references before installation. | Renaming a slot while keeping its ID fails Apply, Open and browser restore. The 48″ sampler keeps 179 visible IDs. [Malformed record tests](tests/domain-model.test.mjs) also check cells, counts, poses, spans, local coordinates and stale construction. |
| 8. The format described incompatible rounding rules | [The specification](QUILT_FORMAT.md#borders) distinguishes stored coordinates, canvas precision, pressed sizes and stock rounding. All layer styles use full intermediate lengths. | A 12″ centre and two 1.00002″ layers yield 16.00008″, displayed as 16.0001″. [Layout tests](tests/laying.test.js) exercise fractional strip positions and the on-point lattice. |

## Earlier model review

| Concern | What changed and how it was checked |
| --- | --- |
| 1. Pending fields crossed project boundaries | [Open](js/store.js) resolves pending input against the outgoing project and checks the request and edit generation. [Browser tests](tests/browser/sections/files_and_storage.py) exercise width, Make and on-hand changes during delayed Open, cancellation, acceptance, retired fields and reload. A separate check exercised width Undo and Redo. |
| 2. An unavailable picture could erase original bytes | [Fabric assets](js/fabric-assets.js) track decode status separately. A valid encoded image survives a grey placeholder, retry and unrelated edits. A controlled policy blocking both inline and blob images preserved the original 1,051-character data URL through reload. Restoring permission displayed the original 40-pixel image. Malformed image records still have separate structural checks. |
| 3. Adding a frame discarded the inner plan | [Frame layers](js/block-math.js) reference individual strip IDs and retain the core pose and construction. [Feature](tests/feature-layout.test.js) and [section](tests/section-assembly.test.js) tests include nested frames, arbitrary part names, orientation and reuse. A supplementary run checked 288 pose, resize and reopen combinations. |
| 4. Unit inventories lacked assembly order | [Compound joins](js/compound-joins.js) validate rows and vertical stacks. [Printed instructions](js/compound-assembly.js) resolve their physical cuts and placement. [Tests](tests/assembly-plan.test.js) reject incorrect stacks, IDs, coverage and positions. A supplementary run checked 864 Sawtooth Star, Card Trick and Churn Dash cases and 16,704 printed references. |
| 5. A stale photo could enter print | [Guide printing](js/cutting-guide.js) retires obsolete pictures and waits for the current packet. [Packet tests](tests/browser/sections/guide_packet.py) compare a delayed photo against a fresh export and change the design during print decoding. Native browser Print can omit an image that is still loading. |
| 6. Directional border cuts could not be located | [Border assembly](js/border-assembly.js) tracks print orientation and cut references per strip, corner and repeat, including exceptions with the picture disabled. [Border tests](tests/border-assembly.test.js) and a supplementary 120-case comparison checked five patterns, both directions and 8,832 references. |
| 7. Several modules owned the same decision | [Tagged cells](js/grid-cells.js) have one representation through editing and persistence. Structural errors no longer generate replacement patch IDs. Cutting and block authoring share triangle recognition. Both selection and Whole quilt choose the [pieced border editor](js/border-dialog.js) for a patterned layer. The browser check covers preview, Apply and Undo. |

## Final multiaxis assessment

- **Correctness.** A convenient triangle batch does not prove that the individual seams meet. A shifted hourglass with a compensating gap and overlap stays unmeasured in all three methods. A fixed mitre template must fit the prior pressed layer, even when an overlong strip could be trimmed to fit.
- **Architecture.** Local definition IDs, physical patch IDs and placement intent have separate roles. A flattened view is derived from these records. Production receives a snapshot without a dependency on the active store, sample data, editor or presentation layer. The dependency graph has 93 application modules, 549 direct imports and no cycles. Production reaches 30 modules. All 92 import arrows in the [system map](ARCHITECTURE.md#system-map) match source imports, and its directory lists each module once by domain.
- **Functional duplication.** Point conversion, seam tolerance, rectangular coverage, generated slot maps and compound recognition now have shared owners. A syntax-tree scan of JavaScript modules, startup and the service worker found no identical named function bodies across files above 35 non-space characters. The behavioral comparisons also check equivalent workflows that use different code.
- **Branching.** Scanned 4,320 functions and callbacks in the application modules. Reviewed branch-heavy paths including border editing, measuring layers, selecting a sewing method and laying repeated cells. Separated patch assignment from border replacement, and single-layer fit from the accumulation of dimensions. Pattern-specific instructions remain explicit so a quilter can follow a particular unit.
- **Bespoke code.** Triangle and corner construction, cut allocation, on-point settings, frame geometry and stock packing remain domain code. No recipe looks up a sample name to decide how a patch is cut. Freeform geometry without an established join plan can still need a hand-planned sewing sequence.
- **Data integrity.** Invalid cells, slot keys, order and construction fail before replacement. A grid’s local origin and its visible places must both be representable. Empty positions have their own tag. Removing a design preserves unrelated copies. Browser recovery retains unavailable image data.

## Verification and remaining limits

The production matrix exercises 13 samples, four examples and nine edited layouts. Each is measured at 100%, 125% and 150%, with ⅛″, ¼″, ⅜″ and ½″ allowances, using individual cuts, Sew first and Sew first with trimming. The default usable width is 40″ with 10% waste. Focused cases also use 20″ with 25%, 36″ with 0% and 42″ with 15%. Loose Sawtooth Star and Pinwheel samples have no stored join order. The matrix checks that they do not invent one and verifies the assembly rows on equivalent linked grids of 3 × 3 stars and 4 × 4 pinwheels. The Snowball is a separate constructed regression fixture. The [domain tests](tests/domain-model.test.mjs) check it at 36 combinations, alongside repeated resizes and file and browser round trips.

At the smallest size in each row, using ¼″ seams, individual cuts, 40″ usable width and 10% waste, these are the separate purchase totals.

| Quilt | Tested widths | Patches | Top | Binding | Regular backing | 106″ backing |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Mixed sampler | 48, 60, 72″ | 179 | 3½ yd | ½ yd | 3¼ yd | 1¾ yd |
| Sawtooth Star | 36, 45, 54″ | 153 | 1¾ yd | ½ yd | 2½ yd | 1¼ yd |
| Pinwheel | 40, 50, 60″ | 128 | 2¼ yd | ½ yd | 2¾ yd | 1½ yd |

Across the 51 checked-in projects, all default cutting rows and purchase totals match the previous revision. Of 4,903 patches, six in the [on-point fixture](tests/gate/fixtures/onpoint.quilt) move by one displayed step, 0.0001″. For example, the second patch’s exact X is 5√2″, which rounds to 7.0711″. Recovering the copy centre from its first rounded patch had produced 7.0710″.

### Verification record

- **Production.** The [sample suite](tests/sample-production.test.mjs) passed 936 standard and 540 additional stock cases. Together these checked 282,924 patch uses, 20,184 cutting rows, 3,132 assembly rows and 4,140 fabric purchases. For 720 cases the suite also compared the preview, applied layout and reopened file. All four CSV reports matched the saved baseline from `96b7b05` byte for byte.
- **Editing.** All 33 domain tests passed, including 576 comparisons of linked blocks with the middle copy detached. A separate 384-case exercise covered turning, reflecting, detaching and regrouping at four block sizes. It checked construction and assembly after reopening and resizing.
- **Files.** All 51 project files, 13 block downloads and two worked examples passed the Format 3 JSON Schema and the application reader. The four downloadable quilts regenerated exactly. Every single-block project reimported and exported unchanged.
- **Application.** Static checks, the import graph, release stamping, offline cache checks and strict type checks passed. The browser module suite passed all 2,115 checks across geometry (229), design (468), cutting (853), editor (254) and storage (311).

- **Browser workflows.** Chromium 156 passed 399 phone checks at 390 px. The first 1,280 px desktop run passed 828 checks and failed six. The three affected sections passed all 129 checks on rerun with one worker. Counting each section once gives 852 passing desktop checks across 24 sections. No console errors or unresolved waits remained.
  - [File and storage](tests/browser/sections/files_and_storage.py) checks caught missing diagnostic detail for an unknown block and zero-width sashing. The reader again explains each refusal. A test still translated the live cells before comparison. It now compares the actual cells with the saved and exported ones.
  - [Print placement](tests/browser/sections/panel.py) exposed a cancelled slider preview that stayed on the canvas. [The inspector](js/inspector.js) now retires the preview with its input handlers. Escape restores the stored print without adding Undo history.
  - In [the shape builder](tests/browser/sections/builder.py) a touch deleted a corner before the drag began, which also prevented closing the triangle. The complete section passed on rerun without a change to the gesture or its test. This was consistent with a long press during the concurrent run.

### Measurements for drift

With the browser runs finished, Node 24.22.3 built each production plan three times to warm up, then 15 times in rotation. Median times for `production.build` exclude file reading, layout setup and screen drawing. They do not measure a quilter’s wait.

| Default design | Patches | Median build |
| --- | ---: | ---: |
| 48″ sampler | 179 | 18.58 ms |
| Sawtooth Star, loose | 153 | 10.04 ms |
| Sawtooth Star, linked | 153 | 9.61 ms |
| Pinwheel, loose | 128 | 8.39 ms |
| Pinwheel, linked | 128 | 8.35 ms |

Several suites ran concurrently on the cloud machine. Wall times were 3 min 40 s for domain tests, 13 min 44 s for the four production runs including CSV comparisons, 7 min 22 s for modules, 25 min 16 s for desktop, 6 min 35 s for its three-section rerun and 6 min 46 s for phone. The runners also recorded 54 module and 44 UI measurements in the local [timing history](tests/README.md#timing-history). No timing determined acceptance.

These are software checks. They cannot establish fabric stretch, pressing technique or printer calibration. Framed cores retain their charts. Direct draft editing inside a frame is unavailable. Before printing a full-size template, check its calibration square. A physical trial of a framed Pinwheel and a Sawtooth Star remains a useful independent check.

## Prior assessments

These entries document the stated commits. The current decision is at the [top of this review](#quiltplanner-development-review).

## Review priorities

Base merge decisions on production correctness, preservation of work, usable workflows and architecture. Record durations for drift separately. No elapsed-time threshold currently has supporting user evidence or release authority. [Test policy and history](tests/README.md#what-can-block-a-merge).

The former five-second cache check inferred a cache hit from a six-second server delay. The replacement withholds the response and checks the actual editor state, service worker and release versions. See S6 for recovery when a partially deployed module prevents startup.

## Historical functional duplication and merge assessment

**Superseded recommendation for the earlier commit.** All six steps are complete. See the [merge assessment](#6-merge-assessment) for verification scope and remaining custom code.

Reviewed against [development at dc2e9bf](https://github.com/ddeback/QuiltPlanner/tree/dc2e9bf05a82494830766a54325cdb886ebbc1ae). Include functional duplication in every application review. Trace a quilter's action through preview, Apply, save and reopen, then compare the cutting guide, assembly plan, printed instructions and shopping list. Check for different implementations deciding the same thing even when their names and code look different.

### 1. Application audit

Covered all 86 JavaScript modules, the inline startup module and service worker. The audit followed measurements and identity through sample loading, shape and block design, layout, storage, production and export. It also compared browser controls that expose the same operation.

A separate source scan found ten groups of identical named function bodies across files before consolidation and none afterwards. It compared bodies longer than 35 non-whitespace characters after stripping whitespace. That scan misses rules written with different formulas. Comparing actual workflows exposed the defects below.

### 2. Conflicting decisions

| Reproduction | Previous result | Verified result |
| --- | --- | --- |
| [Load Pinwheel](tests/sample-quilts.test.js) with an unused, drawn 5″ right triangle in the library | 64 templates and 2 yd per fabric | 32 squares and 1⅛ yd per fabric. The custom triangle stays in the library. |
| [Unlink an on-point Pinwheel](tests/blocks.test.js) with a drawn outline matching a side setting triangle | Cream increased to 2 yd and the triangles became templates | The two 15½″ squares and the 1½ yd purchase survive unlinking. |
| [Add or change a mitred border](tests/quilt-tools.test.js) on the 48″ sampler at 2.004″ with a ¼″ seam | The dialog called for 2½″ strips, too narrow to trim to 2.504″ | The dialog and cutting guide both require 2⅝″ blanks. Ordinary strips still take 2½″. |
| [Replace a picture](tests/browser/sections/shapes.py) while a previous image is decoding | The old result could be imported, or an older image could overwrite a newer one | Import waits for the new picture. Only the latest image controls the preview. |
| [Switch from My blocks to Samples](tests/browser/sections/block_library.py) before storage reports an error | A delayed storage error appeared over Samples | Only a failure for the current choice is shown. The regression test reproduced the old error before the fix. |

### 3. Shared rules and editing operations

| Decision | Authority and boundaries |
| --- | --- |
| Block identity | [Block math](js/block-math.js) looks up local IDs. [Patch import](js/patch-library.js) reconciles detached designs. [Generated shapes](js/edit-core.js) require matching type, parameters and points. A [legacy diamond library](tests/sample-quilts.test.js) keeps existing shapes and gains the three missing typed diamonds once. |
| Geometry and validation | [Laying](js/laying.js) owns grid extents and sashing counts. [Block math](js/block-math.js) checks block counts and square eligibility. [Edit validation](js/edit-core.js) checks canvas bounds and gathers slot IDs. [Borders](js/borders.js) supplies the strip range to [finished-size search](js/target-size.js). Restore still checks unrounded extents and handles damaged records separately. |
| Cutting and assembly | [Measurements](js/measurements.js) rounds stock. [Edge fit](js/edge-fit.js) identifies size warnings. [Frame assembly](js/section-assembly.js) uses the verified strips. [Guide fields](js/guide-fields.js) formats the same trim targets for cutting and sewing. |
| Purchases | [Yardage](js/yardage.js) owns join loss, trim placement, and purchase rounding. Top and binding purchases round up to eighth yards, available fabric rounds down and backing uses quarter yards. [Materials](js/guide-materials.js) supplies the same quantity and minimum wording to the guide and allocation table. |
| Browser operations | [Layout previews](js/layout-dialog.js) validate proposed changes and disable Apply when invalid. [UI helpers](js/ui.js) handle the latest choice in each file picker, SVG creation and common controls. [Export](js/export.js) writes both project and block downloads. |

### 4. Overlapping workflows

- **Resize and Find a finished size** serve different sewing decisions. Resize scales the design. Find a finished size preserves block dimensions, adjusts sashing and borders, and changes counts only on request.
- **Samples, library, Repeat and Arrange** let the quilter start a quilt, reuse a design, create linked copies or move individual cells. The [shared sample list](js/block-picker.js) omits whole-quilt choices in tools requiring a single block. Arrange retains its interactive cell map.
- **Sashing, borders and feature frames** occupy different parts of the quilt. Frame widths now accept the same inch fractions as other tools. Zero removes an optional frame. Continuous sashing and short strips with cornerstones keep their distinct assembly steps.
- **Save, My blocks and autosave** protect different work. Keep project history, detached block snapshots and browser recovery separate. The cutting packet and shopping list share purchases while retaining different detail.

### 5. Production evidence

[Production checks](tests/sample-production.test.mjs) passed 1,476 cases. The 936 primary cases covered 13 samples, four examples and nine edited layouts. They checked 202,896 patches, 15,000 cut rows, 1,836 assembly rows and 2,844 fabric purchases. Another 540 cases varied usable fabric width and waste.

The 720 reference cases below are included in that total. Each ran cut first, sew first and sew then trim at ⅛″, ¼″, ⅜″ and ½″ seams. The fabric settings were 40″ with 10% waste, 20″ with 25%, 36″ with 0% and 42″ with 15%.

| Reference quilt | Finished sizes | Cases | Assembly evidence |
| --- | --- | ---: | --- |
| [48″ mixed sampler](examples/Mixed-sampler-48.quilt) | 48″, 60″, 72″ | 144 | Nine blocks, three rows, sashing, cornerstones and borders |
| [Sawtooth Star](samples/sawtooth-star.quilt) | 36″, 45″, 54″ | 288 | Loose and linked cuts and fabric totals agree. Linked copies form three rows. |
| [Pinwheel](samples/pinwheel.quilt) | 40″, 50″, 60″ | 288 | Loose and linked cuts and fabric totals agree. Linked copies form four rows. |

Each reference case compared preview, applied design and reopened project. Loose samples have unit sewing guidance. Row-by-row assembly requires the linked layout. The five CSV reports matched the baseline byte for byte. The full guide comparison checked 276 joined-strip instructions before excluding the new internal `join.trim` field. All other guide data and all 15 resized project snapshots matched. A separate check of the picker against file loading passed 324 comparisons and 432 round trips with fresh and modified libraries.

The sashing calculation agreed with both former formulas across 20,000 count combinations, with 450 laid grids and with 2,695 placements of spanning features. Independent checks of expected seams, strip capacity and yardage remain in the tests so that an application mistake cannot change its own expected answer.

### 6. Merge assessment

**Superseded by the model stress review above.** No outstanding cutting, assembly, yardage or project-integrity defect was reproduced in the reviewed changes. The review compared the application with [main at 70b398f](https://github.com/ddeback/QuiltPlanner/tree/70b398fd135ba34395a7a9590f09fac45515937a) with specific regression checks for this consolidation.

- **Structure.** [The system map](ARCHITECTURE.md#system-map) lists each module once by domain. All 77 arrows match direct imports. The full graph has 503 direct imports and no cycles. The calculation still reaches 26 modules and remains independent of the active editor, sample catalogue, storage and presentation.
- **Local checks.** Syntax, generated samples, module linking, type checks, project conversion, offline cache and release stamping passed. Chromium passed 2,066 module tests. The full desktop run passed 829 checks. The final desktop design and image-import run passed 275 checks, including the new stale-error case. The phone run passed 393 checks at 390 px. Counts from overlapping runs are reported separately. Durations are recorded for drift only.
- **Packaged app.** A local Pages build with no test hooks opened over HTTP and then reopened offline under its service worker. All three reference files showed the expected cut rows and top purchases at four seams. The sampler showed three block rows and two sashing rows with the correct unfinished size. All three downloads preserved patch counts and the selected seam.
- **Remaining custom code.** Keep distinct policies for directional stock, setting triangles, spanning features, specialised sample geometry and file recovery. The two IndexedDB stores have similar upgrade handlers. Sharing their blocked-open cleanup can wait until a storage change warrants it. Retain separate project revision checks and block snapshot semantics.

This assessment covers local Chromium, phone emulation and calculated sewing results. Hosted CI, physical device testing and sewing a physical sample were outside this verification. Pushing to `development` leaves the published Pages build unchanged.

## Follow-up to the merge review at 765b17f

| Finding | Status | Regression check |
| --- | --- | --- |
| 1. An unused shape can change a frame | Fixed | [Frame strips](js/feature-block.js) require exact typed dimensions. Both an identical custom outline and a nearly matching rectangle leave the [Nine Patch cuts and assembly](tests/section-assembly.test.js) unchanged after reopening. |
| 2. A finished-size option can sew short | Fixed | [Loose and sew-first flying geese](js/cut-plan.js) share geometric recognition. All three methods [refuse the 82⅛″ layout](tests/target-size.test.js) with a 78″ sewn center and accept the 82″ layout. Missing and overlapping triangles cannot establish the measured fit. |
| 3. A rotated border patch has no assigned location | Fixed | [Border assembly](js/border-assembly.js) identifies directional exceptions by edge, position, cut reference and orientation. [Piano-key tests](tests/border-assembly.test.js) cover uniform repeats and 90° and 180° turns on screen and in print. |
| 4. A mixed grid splits after resizing | Fixed | [Joining and restoration](js/mixed-grids.js) compare unrounded sides proportionally. [Edit validation](js/edit-core.js) refuses incompatible members. The [90″ round trip](tests/mixed-grids.test.js) preserves the grid, drawing and size tool. |
| 5. Replacement can hide an appliqué | Fixed | [Cell replacement and linked draft rebuilds](js/grid-edits.js) reuse each copy's drawing positions. [Layer tests](tests/grid-edits.test.js) cover occupied and empty cells, preview, apply, reopen and undo. |
| 6. A narrow template lacks the requested arrow | Fixed | [Assembly](js/assembly-views.js) follows the actual [template grain result](js/template-plan.js). [Screen and print tests](tests/assembly-plan.test.js) check both an arrow and the upright-page fallback. |

Verified all six cases in local Chromium. Static and type checks passed, along with 2,056 module checks, 332 desktop design and cutting checks, and 171 phone checks covering blocks, the library, mixed grids, planning and samples. The full Star now reports measured short edges. An incomplete Star retains a general warning. On the 51″ sampler both pre-trim discrepancies disappear after trimming.

All 1,476 production cases passed. The recorded results matched the baseline across 936 primary and 540 additional fabric-setting cases. The 720-case subset for the 48″ sampler, Sawtooth Star and Pinwheel covered three sizes, four seam allowances, three triangle methods and four usable-width and waste settings. Timing observations are for drift only.

## Application branching review

Reviewed all 86 JavaScript modules, the service worker and the inline startup module against [development at 71872d0](https://github.com/ddeback/QuiltPlanner/tree/71872d0202054b6cb36debc2d29f6d8f61b67aa0). Changed 23 application modules. The project format, cutting rules and seam options stay the same.

| Measure across application code | Before | After |
| --- | ---: | ---: |
| Functions with three nested `if` levels | 9 | 0 |
| Deepest `if` nesting | 3 | 2 |
| Deepest combined control flow, including loops and catches | 5 | 4 |
| Most `if` statements in a function | 17 | 12 |
| Deepest conditional expression | 4 | 3 |
| Longest chain of `if` and `else if` conditions | 5 | 5 |
| Highest cyclomatic complexity | 51 | 28 |
| Highest cognitive complexity | 42 | 25 |

The syntax scan counts each function separately and treats `else if` alternatives as siblings. The complexity scores come from ESLint 9.39.5 and SonarJS 3.0.7. Use these numbers to locate decisions worth reading. They do not measure correctness or response time.

### Changes by workflow

| Area | What changed and why |
| --- | --- |
| [Target size](js/target-size.js) and [replacement](js/grid-edits.js) | Size search builds one patch-count table for the 48″ sampler, down from 25 for the same 24 choices. Apply still checks current dimensions and capacity. A 12 × 12 checkerboard checks the two candidate designs against the grid size once each, down from 144 comparisons. Individual placements still account for pose, drawing order and added pieces. |
| [Mixed grids](js/mixed-grids.js), [selection](js/quilt-edits.js) and [block turns](js/block-math.js) | Restore ordinary cells before validating a spanning feature against its neighbours. Prevent two parents claiming the same child. Share the selection decision and avoid copying unchanged pieces. Keep rotation and reflection checks explicit. |
| [Sashing](js/laying.js), [frames](js/borders.js) and [border patterns](js/border-pattern.js) | Separate strip placement, cornerstones and border changes. Each border pattern supplies its own spacing and parts. Retain stable piece IDs and distinct side and end dimensions. |
| [Yardage](js/yardage.js) and [cut allocation](js/cut-allocation.js) | Skip duplicate orientations for squares. Reuse the fitted column counts when sharing strip ends. Preserve directional fabric, precut limits, joins and the order in which fabric is used. |
| [Cut instructions](js/cut-instructions.js), [assembly views](js/assembly-views.js) and [border assembly](js/border-assembly.js) | Separate mutually exclusive choices from notes that can apply together. Keep trim, grain, mitre and joining instructions when the same row needs more than one. |
| [Canvas](js/editor.js), [drawing](js/builder.js) and [inspector](js/inspector.js) | Separate gesture selection from ongoing pointer movement. Keep pinch, cancellation, vertex removal and closure distinct. Stop checking the shared fabric as soon as the selection is known to be mixed. |
| [Image import](js/pattern-import.js), [curves](js/geometry.js) and [export](js/export.js) | Sample interior pixels once, preserve colour tie-breaking and separate palette reduction from merging specks. Share arc decisions and drawing paths so straight and degenerate edges keep their treatment on screen and in export. |
| [Project storage](js/project-persistence.js) | Chromium rejected a reopen while clearing site data during testing. Separate opening from connection management. After a forced close, concurrent saves share one retry if opening fails with `AbortError` or `UnknownError`. Never repeat a transaction. Reset the revision only after the new store opens successfully. |

### Dead branches and decisions retained

Removed the uncalled link helpers in [blocks](js/blocks.js), an unused render binding and grid calculation in the [editor stage](js/editor-stage.js), an overwritten corner assignment in [the builder](js/builder.js) and redundant module checks in the editor and [worker notifications](js/ui.js). In yardage, every caller supplies the remaining stock. Only a positive take reaches `leftAfterTake`, which guarantees at least one cut fits per column. Removed the unused fallback and impossible zero-capacity branch.

The final lint scan found no further unreachable statements, duplicate conditions or branches, unused locals or dead assignments under the selected rules. Static analysis cannot establish reachability for every possible saved design.

Keep the five-way [keyboard menu](js/app.js) and [guide click](js/cutting-guide.js) dispatchers readable in priority order. The 12 checks in `detailText` mostly add independent instructions. Combining those checks into a single choice would drop information. [Edge matching](js/edge-fit.js) must advance two runs without skipping a gap. [Draft decoding](js/draft-units.js) and [pieced borders](js/pieced-borders.js) still distinguish valid shapes, poses and reusable pieces. Revisit those functions when adding a new seam or shape rule.

### Production verification

The [production matrix](tests/sample-production.test.mjs) exercised cutting, assembly and yardage across 13 samples, four examples and nine edited layouts. The default 936 cases checked 202,896 patches, 15,000 cut rows and 1,836 assembly rows. Three additional fabric settings contributed 540 more cases. All 1,476 passed, and the output CSVs matched the baseline byte for byte.

| Reference quilt | Finished sizes tested |
| --- | --- |
| Mixed sampler | 48″, 60″, 72″ |
| Sawtooth Star, loose and linked | 36″, 45″, 54″ |
| Pinwheel, loose and linked | 40″, 50″, 60″ |

For each size, the runs covered ⅛″, ¼″, ⅜″ and ½″ seams and three triangle methods. The usable fabric widths and waste allowances were 20″ with 25%, 36″ with 0%, 40″ with 10% and 42″ with 15%. Loose and linked plans agreed for both Star and Pinwheel.

Additional comparisons against the baseline matched 7,000 fabric plans with 38,994 individual rows, 510 screen and print guides, 420 border layouts, 2,695 sashing spans, 225 curve cases and 288 image imports. These comparisons detect changes in behaviour. The production assertions separately check that pieces, cuts, assembly and purchases reconcile.

### Application verification

Static checks passed. The dependency graph has zero cycles and the production calculation still reaches 26 modules. All 2,043 module checks passed, including [three storage regressions](tests/store.test.js) covering simultaneous saves, a second disconnect, permission and version errors, and a newer revision saved in another tab.

The Chromium runs covered 825 desktop and 389 phone-width checks. The first runs exposed the interrupted reopen, a tooltip visibility failure and waits for the service worker and mixed-grid reload. The [storage check](tests/browser/sections/files_and_storage.py) now observes the native connection close and the [mixed-grid check](tests/browser/sections/mixed_grid.py) requires the editor to finish starting. All affected sections passed on rerun. The tooltip failure did not reproduce. Results combine the full runs and focused reruns, with durations recorded separately.

## Context7 review follow-up

**24 findings fixed and six refactors complete on development.** The IDs below refer to the full-application [4e0f6c5 review baseline](https://github.com/ddeback/QuiltPlanner/tree/4e0f6c5e3e4ce09be79a04169512cd217e4059d8). The earlier reviews record their own baselines. This work keeps Format 2, variable seam allowances and the static GitHub Pages release process.

**For existing projects**, check previously completed template rows again. Older marks that omit the blank dimensions remain in the file. They cannot safely identify the stock that was cut. An unchanged cut keeps its new checkmark when the fabric is renamed.

### Preserving work and recovering the editor

| ID | Status | What changed and how to check it |
| --- | --- | --- |
| S1 | Fixed | [Open](js/store.js) tracks the durable edit generation from the file read through decoding and confirmation. [Browser cases](tests/browser/sections/files_and_storage.py) cover a later edit, progress, Undo, cancelling, competing opens and reload. |
| S2 | Fixed | [Block Studio](js/block-studio.js) refreshes uploaded fabrics by ID. The [draft test](tests/browser/sections/block_library.py) keeps the name, pieces and undo history. A replaced source cannot overwrite linked copies. |
| S3 | Fixed | [Edit validation](js/edit-core.js) checks every retained definition. The [unplaced default](tests/resize-design.test.js) refuses scale 1,024 without changing history. Scale 1,000 reopens without repair. |
| S4 | Fixed | [Paste](js/paste-preview.js) prepares the same project as Apply. Placing a second Nine Patch beside a sawtooth border shows the refusal before submission. The [dialog test](tests/browser/sections/plan.py) corrects the placement and checks Apply and Undo. |
| S5 | Fixed | [Resize](js/quilt-tools.js) distinguishes an off-ruler blank from a sewn-size discrepancy. The [18½″ Nine Patch](tests/quilt-tools.test.js) can reach its target after trimming. |
| S6 | Fixed | [Startup](index.html) catches failed imports and boot rejections outside the application module graph. The [staged release test](tests/browser/sections/offline.py) keeps Retry keyboard accessible, verifies the previous release offline and then installs the complete update. |

### Production and block reuse

| ID | Status | What changed and how to check it |
| --- | --- | --- |
| Q1 | Fixed | [Edge fitting](js/edge-fit.js) preserves exact trims after unlinking a piano-key border, saving the run and reusing it. [Twenty keys](tests/border-assembly.test.js) finish at 40.1″ × 4.01″. |
| Q2 | Fixed | [Template grouping](js/cut-templates.js) separates 5″ and 5⅛″ blanks in [either order](tests/guide-direction.test.js). The larger circle triggers a charm warning and a yardage estimate. Congruent free templates can still turn or flip. |
| Q3 | Fixed | The [progress key](js/production.js) includes the grouped stock even for one template. Changing the [print angle](tests/guide-direction.test.js) from 9.803° to 9.815° retires the tick. Renaming the fabric preserves it. |
| Q4 | Fixed | [Allocation](js/cut-allocation.js) carries the blank, raw cut, shape, template, print direction and sewing target into [assembly](js/assembly-views.js). [Screen and print cases](tests/assembly-plan.test.js) distinguish a 19⅛″ × 12½″ blank from its 20½″ × 2½″ strip and cover mitred trapezoids. |
| Q5 | Fixed | [Target search and Apply](js/target-size.js) both reject measured discrepancies that persist after trimming. The [62⅛″ × 64⅛″ Cubes case](tests/target-size.test.js) has a ⅛″ mismatch. Unverified choices are labelled design targets. |
| Q6 | Fixed | [Mitred strips](js/measurements.js) preserve corner tails and trim across the proper axis. The [31 15/16″ top](tests/assembly-plan.test.js) requires a 2 9/16″ width trim from 2⅝″ stock. The backing reflects that trim. |
| Q7 | Fixed | [Stitch and flip](js/cut-triangles.js) calls for trimming the raw base before adding corners. The [7.4″ square](tests/recipe-goldens.test.js) starts at 7.9″ after trimming. A 41¾″ usable width supplies one binding strip and 41½″ takes two. |
| Q8 | Fixed | [Strip planning](js/yardage.js) checks both ends after redistribution. The [10″ mitred border](tests/yardage.test.js) needs 23″ of clearance per end. On a 40″ bolt the guide replaces the inadequate fat quarters with two 28¾″ segments per edge and 2⅝ yd in total. |
| Q9 | Fixed | [Resize](js/resize-design.js) checks the block actually placed in each cell. A [turned square feature](tests/resize-design.test.js) on a rectangular grid resizes from 36″ × 24″ to 72″ × 48″ and reopens intact. |
| Q10 | Fixed | [Writing](js/cutting-page.js) and [reading](js/record-checks.js) use the same tick limits. [The count test](tests/guide-progress.test.js) keeps 1,000,000 and explains why 71 × 71 × 200 cuts cannot be marked in one row. |

### Keyboard, tablet and printed output

| ID | Status | What changed and how to check it |
| --- | --- | --- |
| U1 | Fixed | [Confirmations](js/ui.js) focus Cancel and suppress repeated activation. [Holding Enter on New](tests/browser/sections/files_and_storage.py) leaves the saved quilt intact. A separate activation can still start a new project. |
| U2 | Fixed | [Template packing](js/template-plan.js) counts caption lines and adds continuation pages. [Letter and A4 PDFs](tests/browser/sections/printed_instructions.py) retain both faces and all counts for 78 fabrics with 1″ calibration marks. Long template titles may shorten to keep page numbers visible. |
| U3 | Fixed | [Print styles](css/styles.css) wrap long names in the production packet. The [PDF test](tests/browser/sections/printed_instructions.py) checks the last quantity and strip arithmetic on both paper sizes. |
| U4 | Fixed | [The toolbar](css/styles.css) adapts to the space inside the canvas. [Hit tests](tests/browser/sections/access.py) reach the buttons at 761, 768, 812 and 838 pixels. |
| U5 | Fixed | [The canvas](js/editor.js) opens a keyboard picker with Enter. [Tests](tests/browser/sections/access.py) select one patch, multiple patches and a linked block. Single-letter commands apply only with canvas focus. |
| U6 | Fixed | [Progress controls](js/cutting-views.js) include a fabric and letter in their accessible names, including on loose quilts with identical cuts. [Keyboard checks](tests/browser/sections/access.py) distinguish Cream and Navy. |
| U7 | Fixed | [Inspector redraws](js/inspector.js) preserve keyboard focus and the next tab stop after changing a checkbox. [The browser test](tests/browser/sections/access.py) checks the resulting focus. |
| U8 | Fixed | [Toolbar buttons](js/app.js) announce pressed state. [Export](index.html) uses a radio group. [The browser test](tests/browser/sections/access.py) confirms one selected format as the choice changes. |

### Six refactors in order

1. **Editing.** [Piece edits](js/quilt-edits.js) classify edits and deletions once, check linked copies and slots before publishing, and reconcile removed IDs with the drawing order. `applyPiecesChange` went from 102 lines with 25 `if` statements to 22 lines with two.
2. **Quilt checks.** [Seam analysis](js/quilt-checks.js) shares spatial searches between corners, passing edges and strip neighbours. The vertex and seam-density checks now separate geometric tests from sewing advice.
3. **Assembly.** [Block rows](js/assembly-plan.js) validate the layout, consume each patch once, identify blocks and frames, then build row diagrams or feature sections. `blockRows` went from 99 lines with 26 `if` statements to 21 lines with four.
4. **Production packet.** The former 1,032-line renderer now separates [cutting instructions](js/cut-instructions.js), [purchases](js/purchase-views.js) and [screen and print layout](js/cutting-views.js). The inspector and guide share the same cutting instructions.
5. **Geometry.** [Offset calculations](js/geometry.js) share straight edges and flat corners. Arc offsets, line-to-arc intersections, cusp handling and notch placement have separate functions. `offsetBulgeWire` went from 103 lines to 14.
6. **Test organization.** [Guide fixtures](tests/guide-fixtures.js) support 13 files grouped by task. [Storage fixtures](tests/storage-fixtures.js) support seven store and worker files. [Canvas tests](tests/browser/sections/canvas.py) share a [gesture driver](tests/browser/canvas_driver.py). Comparison before and after the split preserved the 385 guide registrations, 301 storage cases and 90 canvas functions and classes. New checks were added separately.

The integration pass also separated [keyboard commands by focus](js/app.js), isolated the [drawing preview](js/builder.js) and shared [fabric normalization](js/record-checks.js) across creation, editing and reopening. The [checked measurement contracts](js/measurements.js) cover rectangle stock, template blanks, border cuts and sewn units. Project guidance now consistently describes relative JavaScript modules, local assets and HTTP or HTTPS.

A syntax-tree scan of application JavaScript and the service worker found that the longest `if` / `else if` chain fell from 21 branches to five. The deepest nested `if` fell from four levels to three, counting an `else if` as a sibling and starting fresh inside each function. [Piece edits](js/quilt-edits.js) and [geometry](js/geometry.js) are still the two largest handwritten modules at 1,095 and 1,050 lines. These measurements help locate related decisions when the rules change.

### Production and integration evidence

| Reference quilt | Finished sizes | Patches | Cut first | Sew first | Sew and trim |
| --- | --- | ---: | ---: | ---: | ---: |
| Mixed sampler | 48″, 60″, 72″ | 179 | 3½ yd | 3⅞ yd | 3⅞ yd |
| Sawtooth Star | 36″, 45″, 54″ | 153 | 1¾ yd | 1¾ yd | 1⅞ yd |
| Pinwheel | 40″, 50″, 60″ | 128 | 2¼ yd | 2¼ yd | 2¼ yd |

The yardages above sum the separately rounded top fabrics at the first listed size, ¼″ seams, 40″ usable width and 10% waste. Backing and binding are separate. The [production verifier](tests/sample-production.test.mjs) checks both along with batting, strip supply, unit yields, edge matches and assembly checkpoints.

- **Full production matrix.** 936 cases passed across 13 samples, four examples and nine edited layouts. The run covered 202,896 patch checks, 15,000 cutting rows, 1,836 assembly rows, 4,428 sashing slots and 2,844 fabric purchases. The CSV matched the 4e0f6c5 baseline byte for byte.
- **Reference quilts.** 720 cases passed, including 180 from the full matrix. The three sizes, four seam allowances (⅛″, ¼″, ⅜″ and ½″) and three methods ran at usable width and waste pairs of 20″ and 25%, 36″ and 0%, 40″ and 10%, and 42″ and 15%. The 720-row CSV matched the 4e0f6c5 reference export byte for byte. Across both runs there were 1,476 distinct configurations. Preview, Apply and reopen agreed. Loose and linked Star and Pinwheel cuts and purchases matched. Linked copies provided assembly rows. [Reproduction commands](tests/README.md#reproduce-a-cutting-list).
- **Project files.** The nine production fixtures and six additional files from the original review opened without repairs. After exporting and reopening, all 15 reproduced their printed guide text.
- **Join arithmetic.** A separate numeric sweep checked both ends in 2,127,928 mitred join configurations across 11 widths and all four seam allowances, including diagonal joins and widths between ruler marks.
- **Architecture.** The [system map and directory](ARCHITECTURE.md#system-map) account for 86 modules. All 67 illustrated arrows are direct imports. The complete graph has 503 imports, zero cycles and 26 modules reachable from production. Production remains independent of the store, rendering and sample data.
- **Local verification.** Sample synchronization passed 27 cases and Format 1 conversion passed 24. The strict measurement type check, offline cache inventory of 93 files and release stamping passed. All 2,034 module checks passed across geometry (232), design (431), cutting (821), editor (248) and storage (302). Chromium passed 822 desktop checks across 24 sections and 389 phone checks across 11 sections. The desktop total includes a separate 52-check Shapes rerun. Its old keyboard test assumed a second Enter confirmed removal. The updated test checks that Cancel receives focus first and then uses Tab to choose Remove. Timing records are for drift only.
- **Limits.** Local Chromium and PDF measurements cover the browser and paper layouts. Physical sewing, a physical printer, dedicated screen-reader software and live deployment were outside this run. When a directional strip cannot accommodate a safe join, the guide flags its amount as a minimum and advises changing the fabric width or join.

## Code smell review

This section describes the previous round. See the [Context7 follow-up](#context7-review-follow-up) for the latest status.

**All eight defects from the [50406ff baseline](https://github.com/ddeback/QuiltPlanner/tree/50406ff14edb9122433302bc68119d98b81c5922) are fixed on development.** The six refactors below are complete. This section tracks the code smell review separately from the earlier merge review. Project files remain Format 2.

### Eight fixes

| Finding | Result and regression check |
| --- | --- |
| 1. Resize could lose a grid or its sashing on reopen | **Fixed.** [Edit validation](js/edit-core.js) and the reader share dimension limits. In the [Nine Patch stress case](tests/store.test.js), a 1,000″ cell reopens with all 71 pieces. A 1,004″ cell or oversized sashing is refused before the project changes. |
| 2. Directional cuts depended on drawing order | **Fixed.** [Recipe lookup](js/cut-plan.js) keeps the normalized print angle. At 0.499° and 0.501° the [two orders](tests/guide-direction.test.js) both give one rectangle, one template, a width warning and at least ½ yd on 40″ fabric. |
| 3. A resized pieced border changed cuts after saving | **Fixed.** [Layout views](js/layout.js) distinguish exact shape parameters even if labels coincide. The [24″ Pinwheel resized to 24.0001″](tests/pieced-borders.test.js) gives 3″ and 2⅝″ cut widths before and after reopening. The test also resizes back. |
| 4. The guide could promise too small a blank | **Fixed.** [Templates](js/cut-templates.js) use the full cutting outline. A 5.003427″ span needs a 5⅛″ blank and rules out a 5″ charm square. [Tests](tests/guide-direction.test.js) cover exact fits and two nearly identical directional outlines requiring different blanks, in both orders. |
| 5. Preview enabled a change that Apply refused | **Fixed.** [Change blocks and Change border](js/quilt-tools.js) prepare the complete proposed layout. [Both previews](tests/quilt-tools.test.js) disable Apply with the same reason when an outer pieced border would no longer fit. |
| 6. Locked Undo depended on JSON property order | **Fixed.** [History](js/project-history.js) compares layout values while ignoring fabric choices. [Locked fabric changes](tests/borders.test.js) undo and redo after field reordering. Piece order and block identity still matter. |
| 7. Sewing directions rounded a known centre | **Fixed.** [Sewing instructions](js/sewing-instructions.js) preserve precise ruler marks for hourglass and flying-geese units. A 3⅝″ Ohio Star unit shows 1 13/16″ from each side [on screen and in print](tests/guide-trimming.test.js). |
| 8. Damaged palette order could duplicate a fabric | **Fixed.** [Restore](js/project-files.js) consumes each fabric ID once and appends omitted fabrics in order. [Storage tests](tests/store.test.js) cover duplicate and missing IDs and a second restore. |

### Six refactors completed in order

1. **Share edit validation.** [Edit preparation](js/edit-core.js) checks sizes and enclosing borders for proposed trees. Apply rechecks the source revision. File repair remains a separate operation.
2. **Separate stock, sewing and layout measurements.** [Measurements](js/measurements.js) rounds stock outward and distinguishes individual coordinate rounding from joined edges. [Backing tests](tests/yardage.test.js) keep a 32″ top with split border ends on one 40″ panel while counting real overhangs.
3. **Compare records by value.** [Record values](js/record-values.js) supplies structural comparison and carries the source revision without serializing it. [Library matching](js/patch-library.js) stays separate from local identity.
4. **Read block geometry without the editor.** [Draft units](js/draft-units.js) serves assembly and the designer. [Block import](js/block-library.js) uses detached file operations and accepts a browser image reader. [Dependency checks](scripts/check-module-dag.mjs) guard these boundaries.
5. **Share grid facts and count before allocating.** [Grid inspection](js/grid-edits.js) reports the centre and spacing. A feature fits inside an existing pieced border in either construction order. Finished-size search still requires plain borders. [Change blocks](js/blocks.js) rejects 6,264 additions to a single Pinwheel before allocating any IDs.
6. **Share compatibility checks and test commands.** The picker and sample generator share the [sampler frame choices](js/block-layouts.js). The [example checks](tests/headless-invariants.test.mjs) independently compare both downloads with the published 44″ and 48″ quilts. The [converter tests](https://github.com/ddeback/QuiltPlanner/blob/96b7b054e200a2f4fa75e234beddbd88167a6988/tests/upgrade-v1-quilt.test.mjs) compare the standalone tool and application reader on the same damaged fabrics. Both readers preserve direction and purchase unit when a photo fails. [Local and hosted checks](tests/check.sh) use the same groups, including production. [Historical capture](tests/gate/README.md) shares the browser test setup. Timing records are diagnostic only.

### Production verification

[The production verifier](tests/sample-production.test.mjs) passed **936 of 936** cases across 13 samples, four examples and nine edited layouts. Checks covered 202,896 patches, 15,000 cut rows, 2,844 fabric purchases, 1,836 assembly rows, sashing, borders, backing and both binding methods. The output CSV matched the baseline byte for byte. The eight targeted regressions above exercise cases outside the sample matrix.

The 180 reference cases included preview, Apply and reopen. Each size used **⅛″, ¼″, ⅜″ and ½″** seams and all three triangle methods. Loose and linked Star and Pinwheel designs agreed on patch counts, cutting and purchases. Assembly order and sewn dimensions were checked on linked designs. None of the reference cases raised a notice.

The table gives **top fabric only** at the first listed size with ¼″ seams, 40″ usable width and 10% waste. Totals sum the rounded purchase for each fabric. Backing and binding are separate.

| Quilt and tested sizes | Patches | Cut first | Sew first | Sew and trim |
| --- | ---: | ---: | ---: | ---: |
| Mixed sampler, 48″ / 60″ / 72″ | 179 | 3½ yd | 3⅞ yd | 3⅞ yd |
| Sawtooth Star, 36″ / 45″ / 54″ | 153 | 1¾ yd | 1¾ yd | 1⅞ yd |
| Pinwheel, 40″ / 50″ / 60″ | 128 | 2¼ yd | 2¼ yd | 2¼ yd |

Local copies of the verifier repeated the 180 reference cases with three other fabric settings. All 540 passed at 20″ usable width with 25% waste, 36″ with 0% and 42″ with 15%. Including the 180 standard cases above, the three quilts passed 720 comparisons of preview, Apply and reopen. The committed [test command](tests/README.md#reproduce-a-cutting-list) uses 40″ and 10%.

### Application and architecture checks

An export of the staged files installed from the package lock and passed all 2,013 browser module checks. The static suite passed, including 27 sample generation tests, 24 converter cases, the offline inventory and release stamping. All seven diagnostic projects opened in Chromium over local HTTP without repairs.

Chromium passed 773 desktop checks at 1280 px. After consolidating the sampler choices, the two affected desktop sections passed all 30 checks, including the new label check. The full phone run passed 368 checks at 390 px, with 12 desktop-only sections excluded. These were local browser and arithmetic tests. Physical sewing, printing, hosted CI and live deployment were outside this run.

The [system map](ARCHITECTURE.md#system-map) covers 84 modules in 18 aspects. All 62 illustrated arrows match direct imports. The full graph has 489 imports and no cycles. Modules with a path to the active store fell from 40 to 24, counting the store itself. All 26 modules reachable from production remain independent of the store and rendering.

### Separate findings from the earlier merge review

The additional cases raised in this review are now resolved. See S1–S2 and S6 for edits, drafts and release recovery, and Q4–Q9 for border templates, exact sizing, mitres, stitch and flip and turned features.

## 0.8.0 development review

This historical section records the earlier findings and module counts at the revisions identified below. See the [Context7 follow-up](#context7-review-follow-up) for the latest results.

**All six findings from [the pre-merge baseline](https://github.com/ddeback/QuiltPlanner/tree/fc9a13fa8fb4c2f60cec8a05d2a791ac1820bd5a) are fixed.** The [two follow-up findings from the wider review](#wider-review-follow-up) are also fixed on `development`. They concerned damaged fabric images and the order of overlapping pieces.

**Completed in order** — four P1 fixes, two P2 fixes, shared quilting and browser rules, permanent regression tests, production and upgrade checks, then [0.8.0 release preparation](CHANGELOG.md) on `development`. Publishing to Pages is separate.

### Six findings and regression coverage

| Finding | Result | How to verify |
| --- | --- | --- |
| 1 · P1 · Old tab overwrites newer work | Fixed. [Database version 3](js/project-persistence.js) preserves project and fabric stores, prevents writes by old clients and holds writes during a blocked upgrade. The project file remains Format 2. | [Storage workflows](tests/browser/sections/files_and_storage.py) use actual 0.7.1 and 0.7.8 tabs, block and retry the upgrade, and verify the old tab can download edits without overwriting either store. [Store tests](tests/store.test.js) cover two concurrent first saves. |
| 2 · P1 · Editing one draft links a second design | Fixed. [Rebuild linked cells](js/grid-edits.js) retains the edited definition ID and each copy’s pose. Cross-project matching stays in [the patch library](js/patch-library.js). | [Draft tests](tests/block-draft.test.js) edit one “My block” to match another, interleave layers, undo, redo, reopen and recolor. Two independent IDs survive even at the 500-definition limit. |
| 3 · P1 · Section checkpoints contradict the cut list | Fixed. [Assembly planning](js/assembly-plan.js) counts whole sewn units before adding edge allowances. [Section joins](js/section-assembly.js) use the same calculation. | [Section tests](tests/section-assembly.test.js) compare feature, strips, rows, joins, final centre and printed measurements across four seams. The 36¼″ drawing with ¼″ seams gives a 37¼″ unfinished centre and final join. |
| 4 · P1 · An “exact fit” changes the sewn size | Fixed. [Size search and Apply](js/target-size.js) both check the production result before accepting a proposal. | [Target tests](tests/target-size.test.js) reject a border removal that promises 24¼″ but sews to 24½″. A valid 26¼″ option remains available at all four seams. |
| 5 · P2 · A stale script disables the next offline start | Fixed. [Pages](scripts/stamp-release.mjs) embeds integrity values for all 82 scripts and the stylesheet. [Installation](sw.js) fails before activation if a response differs. | [Offline tests](tests/browser/sections/offline.py) return HTTP 200 with stale module bytes, boot the previous cache offline, then retry and boot the new release offline. [Stamping tests](tests/release-stamp.test.sh) compare digests to actual file bytes. |
| 6 · P2 · Stale confirmation removes another saved block | Fixed. [My blocks](js/saved-blocks.js) checks the original key, name and file in the deletion transaction. The picker refreshes after a mismatch. | [Library storage tests](tests/saved-blocks.test.js) reuse a numeric key after clearing storage, exercise same-name entries and race two removals. |

### Remaining bespoke code

The [system map and domain directory](ARCHITECTURE.md#system-map) cover 82 modules in 18 aspects. The current graph has 481 direct imports and no cycles. All 56 arrows in the three system maps correspond to direct imports. Each module appears once in the directory. All 26 modules reached from the production calculation remain independent of the live store, canvas, sample data and rendering. The [dependency check](scripts/check-module-dag.mjs) enforces that boundary.

| Concern | Status and ownership |
| --- | --- |
| Sewn size and identity | Addressed in findings 2–4. [Production cuts](js/production-cuts.js) supplies the verified sewn size. An edit to an existing design preserves its ID even if a second definition looks identical. |
| Frame recognition | Addressed. [Block math](js/block-math.js) owns strip names and expected boxes. [Feature placement](js/feature-block.js) preserves nested layers. Assembly verifies each strip and guides the quilter from the inside out, including turned and mirrored cores. Files that already lost inner IDs cannot reliably regain those directions. |
| Sample-specific behavior | Addressed. [Tumbling Cubes](js/square-cubes.js) supplies geometry and example settings. [The picker](js/block-picker.js) reads help and download labels from metadata. Irish Chain rounding stays in [on-point sample extraction](js/block-library.js). All 14 block and quilt downloads matched the earlier files byte for byte. |
| Change notifications | Addressed. The [canvas](js/editor.js), draft, paste and layout previews use [the same design-change filter](js/store.js). Saving, selection, cutting settings and progress leave a gesture in place. |
| Browser harness | Addressed. [The runner](tests/browser/run.py) instruments only its interactive copy. Offline tests boot the shipped module graph without a test namespace. The visible version and date are independent of the commit stamp on nested imports and the cache. |

### Application-wide verification

These results describe [the build before the two follow-up fixes](https://github.com/ddeback/QuiltPlanner/tree/52c393ebd861066318a3c9f20451d4523a3dfd00). The [follow-up](#wider-review-follow-up) records the reruns.

- **Cutting, assembly and purchasing.** The [independent production verifier](tests/sample-production.test.mjs) passed 936 cases across all 13 sample quilts, four examples and nine edited layouts. It checked 202,896 patches, 15,000 cut rows, 2,844 fabric purchases and 1,836 assembly rows, including sashing, borders, backing and straight and bias binding. Loose layouts were checked for cuts and purchases. Linked layouts were also checked for sewing order and dimensions.
- **Reference quilts.** The 936 cases include 180 preview, Apply and reopen comparisons. The 48″ sampler ran at 48″, 60″ and 72″. Sawtooth Star ran at 36″, 45″ and 54″ and Pinwheel at 40″, 50″ and 60″, each as loose patches and linked blocks. Each size used ⅛″, ¼″, ⅜″ and ½″ seams with cut first, sew first and sew then trim. All 180 matched after reopening, with no notices.
- **Baseline and additional arithmetic.** The full CSV matched the pre-fix results byte for byte at 40″ usable width and 10% waste. Forty cases carried informational notices. Traditional Tumbling Blocks needed templates in 36 cases, and 16 diamond cases had extra rounding, including 12 with both notices. Separate local probes repeated the 180 references with 20″ and 25% waste, 36″ and 0%, and 42″ and 15%. All 540 passed. Five pieced borders also passed 120 whole-inch resizes and 420 cut, trim and purchase comparisons before unlinking, after unlinking and after reopening.
- **Editing and data integrity.** Chromium passed 1,960 checks across geometry, design, cutting, editor and storage. The browser workflows exercise New, Open, import, export, history, lock, uploads, cross-project paste, block placement, gestures, settings and save recovery. The Format 1 converter passed 23 cases. Sample generation passed 27 checks. Measurement types, module linking, offline inventory and release stamping passed locally.
- **Files and import checks.** The [file workflows](tests/browser/sections/files_and_storage.py) verify that invalid identifiers leave the open quilt intact, invalid colors are repaired, and a late file read cannot displace the current project. A separate history probe confirmed that a locked quilt refuses undo and that undo and redo keep the current seam allowance.
- **Interface and output.** All 766 desktop checks at 1280 pixels and 364 applicable phone checks at 390 pixels passed, with no unexpected console messages or timed-out waits. Twelve desktop-only sections ran at 1280 pixels. [Controls](tests/browser/sections/controls.py) covered accessible names, visible focus, keyboard access and returning to the previous control. [Output tests](tests/browser/sections/guide_output.py) checked the 72-point calibration square and unclipped cutting outlines in Letter and A4 PDFs. The uninstrumented size dialog passed eight tests at 1280 and 390 pixels across all four seams. The 24¼″ request showed the 24½″ projection and disabled Apply. The 26¼″ choice applied successfully and the correct dimensions appeared on reopening the dialog.
- **Upgrade.** A local Pages simulation upgraded a 128-patch Pinwheel from [main at 70b398f](https://github.com/ddeback/QuiltPlanner/tree/70b398fd135ba34395a7a9590f09fac45515937a). The project export and saved records survived, the worker cached all 90 URLs with the expected bytes, and two cold starts with the server stopped preserved the quilt and an intervening offline edit.

### Wider review follow-up

Both issues below were reproduced on [52c393e](https://github.com/ddeback/QuiltPlanner/commit/52c393ebd861066318a3c9f20451d4523a3dfd00). Both are fixed.

1. **P2 · Damaged fabric images.** A PNG containing only its eight-byte header passed the file format checks. Export then used the color for unassigned pieces. [Browser image validation](js/fabric-assets.js) now decodes each picture before the file or autosave replaces the current quilt. Open counts a failed decode as a repair and uses grey while retaining the fabric ID, name, purchasing unit and direction. [Block import](js/block-picker.js) refuses that file. [Export](js/export.js) reports an unavailable print by name if the top uses it. An unused print cannot block export.

   [Browser tests](tests/browser/sections/files_and_storage.py) checked a blue Nine Patch print and the same file with the PNG truncated. The valid patch exported as `#154360`. The damaged patch exported as the announced repair color `#bdbdbd`. The library left the open quilt unchanged. [Storage tests](tests/record-checks.test.js) confirmed one repair across two loads. [Delayed reads](tests/store.test.js) cannot overwrite a newer project. [Renderer tests](tests/export.test.js) cover the picture and PDF paths.

2. **P2 · Drawing order of a saved block.** A 12″ background square moved in front of a 6″ red square stayed in front after placing the saved block again. [Grid placement](js/grid-edits.js) now restores the saved part order in the target cell’s existing drawing slots. Other cells can remain interleaved. Reapplying an identical placement makes no edit. Selecting only a local design ID keeps the hand-arranged layers.

   [Placement tests](tests/grid-edits.test.js) cover both an unchanged pose and a turned, mirrored copy, a checkerboard, stable IDs, preview, Apply, one-step Undo and reopening. A separate Chromium export check sampled the centre pixel. It was red originally, blue after bringing the background forward, red after placement, blue after Undo and red when reopening the applied file.

**Production rerun.** The [production verifier](tests/sample-production.test.mjs) passed all 936 cases. The 180 reference cases included the sampler at 48″, 60″ and 72″, Sawtooth Star at 36″, 45″ and 54″ and Pinwheel at 40″, 50″ and 60″. Star and Pinwheel each ran as loose patches and linked grids. All three triangle methods ran with ⅛″, ¼″, ⅜″ and ½″ seams. The checks covered 26,676 patches, 1,728 cut rows, 432 assembly rows and 432 fabric purchases. Preview, Apply and reopen agreed. Both the reference and full CSV results matched the baseline byte for byte.

**Regression rerun.** All 1,966 module checks passed in Chromium when run on their own. In the concurrent run, a 100,000-key input test exceeded the existing one-second storage test limit and the following scale and flip test saw an empty quilt. Both passed unchanged in the standalone run. The type and static checks passed, including sample generation, conversion, module boundaries, offline inventory and release stamping.

**Browser workflows.** Across the focused runs, 237 distinct desktop checks and 101 phone checks passed. Both widths covered the block library, mixed grids, layout tools and the production packet. The 185 initial desktop checks included file handling, browser storage and fabric editing. Those 37 file and storage checks passed again alongside 35 print and guide output checks. The offline section loaded the correct release but missed one time limit in the combined run. All 17 offline checks passed unchanged when rerun on their own.

**Limits.** Chromium checks used local HTTP and emulated phone widths. Physical sewing, printer calibration, screen-reader use, other browser engines and the live Pages deployment were outside this verification. Download unsaved edits from old tabs before closing them during the upgrade.

## Architecture improvements on development

**All six architecture changes are complete.** The earlier merge hold applied to [`b36e2c6`](https://github.com/ddeback/QuiltPlanner/tree/b36e2c6d92b9917df68c9054b72b677b64a0a7b9). [`30e38bd`](https://github.com/ddeback/QuiltPlanner/commit/30e38bda9357ff5f6a412fbb79cd7f580063cd7e) addressed its six defects and two maintenance gaps. The [item-by-item follow-up](#development-review-follow-up) links the fixes and regression cases for delayed project and draft changes, border precision and purchasing, repeat sizing, Pinwheel warnings, recolored assembly, reusable frames and sample fabric roles. This work keeps those fixes in place.

| Order | Completed change | What protects the quilter |
| --- | --- | --- |
| 1 | [Centralize design edits](js/store.js) | The store checks a proposal's starting revision at Apply. A previous project, an undo or a later design edit invalidates the proposal. [Tests](tests/quilt-edits.test.js) also verify that marking a cut complete leaves a valid preview usable. |
| 2 | [Calculate production once per project snapshot](js/production.js) | Cutting, allocation, assembly and purchases share the planned rows and sewn measurements. Hiding a warning leaves the [68″ unfinished row](tests/assembly-plan.test.js) and its backing calculation intact. |
| 3 | Separate [persistence](js/project-persistence.js), [history](js/project-history.js), [files](js/project-files.js) and [fabric images](js/fabric-assets.js) | [Save tests](tests/store.test.js) cover an immediate reload after a 40″ to 55″ Pinwheel resize, a second edit during a write, and a failed save that preserves the quilt and undo history for retry. |
| 4 | [Share measurement rules](js/measurements.js) | The app distinguishes finished, unfinished, ruler and trim dimensions. TypeScript checks the measurement module during development. [Piano-key cases](tests/border-assembly.test.js) preserve a 2.005″ finished repeat through all four seam allowances. |
| 5 | Separate [assembly](js/assembly-views.js) and [allocation](js/allocation-views.js) rendering from the calculations | The screen and print guide render the same production result. [Template planning](js/template-plan.js) supplies the geometry before the drawing code runs. |
| 6 | [Load native JavaScript modules](js/app.js) | Each module imports its dependencies by name. Only tests use the old `Q` namespace. [Dependency checks](scripts/check-module-dag.mjs) found 82 modules, zero cycles and 26 modules in the calculation, with no dependency on the editor, browser storage, sample catalogue or rendering code. |

### Production and integration checks

- **180 of 180 reference cases passed.** The [production verifier](tests/sample-production.test.mjs) checked the 48″ sampler at 48″, 60″ and 72″, Sawtooth Star at 36″, 45″ and 54″, and Pinwheel at 40″, 50″ and 60″. Star and Pinwheel each ran as loose patches and linked blocks. Every layout ran with ⅛″, ¼″, ⅜″ and ½″ allowances and all three triangle methods. Preview, Apply and reopen agreed. No guide warnings appeared.
- **Output comparison against `30e38bd`.** The 180 reference CSV rows and the printable guide HTML matched byte for byte. The HTML comparison used an empty swatch styling callback in both versions. It covers the generated instructions and tables, excluding browser print layout and fabric image rendering.
- **936 of 936 production cases passed** across 26 designs, including the references. The verifier checked 202,896 patches, 15,000 cut rows, 2,844 fabric purchases and 1,836 assembly rows.
- **The original border defects were retested separately.** Five border styles retained their repeats, patch order and dimensions at every whole inch from 49″ through 72″ (120 cases). At seven widths across all four seams and three triangle methods, cuts, trim targets and purchases matched before unlinking, after unlinking and after reopening (420 comparisons).
- **Local checks passed.** Chromium passed 1,942 module checks. The desktop and phone workflow suites passed 760 and 364 checks respectively, counting the reruns of the affected sections. The measurement type check, 27 sample generation checks, 23 converter cases, module linking, offline inventory and release stamping passed.

### Regressions found and fixed during this work

- **Sashing and block swaps.** The revision check initially rejected a temporary layout that joined adjacent grids. The temporary copy now carries the starting revision without adding a field to the quilt file. The [mixed-grid workflow](tests/browser/sections/mixed_grid.py) joins the nine blocks, adds sashing, checks all 179 patches of the 48″ sampler, removes and restores sashing, then reopens the quilt. A stale swap still fails.
- **Offline module URLs.** The worker originally cached the correct file under an unversioned URL. It now fetches JavaScript and CSS using the same version stamp as the page. All 15 [offline checks](tests/browser/sections/offline.py) passed, including the version of a nested cutting module. A separate Chromium upgrade from `30e38bd` retained the sampler, its seven block definitions, a border and the saved fabrics across two offline restarts and an offline edit.

Development status limits the impact of a regression on published users. A wrong cut, an overwritten project or a stale offline copy still matters during development. The checks used local HTTP and simulated Pages deployments. A browser can stop a pending write if it is forcibly closed. Keep a saved quilt file and check a physical test block and printer calibration before cutting fabric.

## Development review follow-up

All six recommendations from the review of [`b36e2c6`](https://github.com/ddeback/QuiltPlanner/commit/b36e2c6d92b9917df68c9054b72b677b64a0a7b9) have been implemented. The six defects and two maintenance limitations are listed below. Earlier reviews retain their original test counts.

| Order | Status | Change and regression evidence |
| --- | --- | --- |
| 1. Protect the active quilt | **Fixed** | [Open](js/app.js) dismisses stale tools and confirmations. [Layout previews](js/layout-dialog.js) and paste use the same design-change notification. The [delayed file test](tests/browser/sections/plan.py) opens Pinwheel during a 48″ × 52″ sampler preview, tries the old Apply button and checks the complete file after autosave and reload. All 128 Pinwheel pieces survive. |
| 1. Protect the active draft | **Fixed** | [Block studio](js/block-studio.js) locks editing during a save and checks which draft owns the completion. Cancel and Escape remain available. Delayed success, rejection and a second click cannot close or overwrite the next draft. |
| 2. Keep cuts stable through unlink and paste | **Fixed** | [Patterned patches](js/layout.js) retain [exactCut](QUILT_FORMAT.md) when promoted into the library. [Cut planning](js/cut-plan.js) applies that precision per patch. [Regression cases](tests/border-assembly.test.js) compare cuts, trim targets and purchases after unlink, paste and reopen. |
| 2. Resize whole border repeats | **Fixed** | [Shared layer dimensions](js/laying.js) and [proportional resizing](js/resize-design.js) keep intermediate lengths at full precision. All 120 combinations of width and border style passed. [Nested cases](tests/pieced-borders.test.js) cover a second resize, recoloring, turning, adding layers, unlinking an inner border and rejecting real partial repeats. |
| 3. Report triangle sizing drift | **Fixed** | [Edge checks](js/edge-fit.js) measure paired halves and quarter-square units left in the cutting list, including same-fabric pairs. The [Pinwheel tests](tests/resize-design.test.js) check preview, guide and assembly. At 80⅛″ with ¼″ seams, all three methods flag an 80½″ unfinished row against the 80⅝″ target. |
| 3. Honor individual border colors | **Fixed** | [Border assembly](js/border-assembly.js) checks the fabrics actually assigned to each role. With 25 Navy and 23 Cream checkerboard squares the quilter follows each edge's diagram. Regular repeats keep their simple instructions. |
| 4. Retain frame construction | **Complete** | [Assembly](js/assembly-plan.js) recognizes each validated frame by block definition. The [reuse test](tests/section-assembly.test.js) saves a framed Pinwheel, reopens it, repeats it four times and checks the frame at every seam. At ¼″ the core measures 22½″ unfinished, the sides 1½″ × 22½″ and the ends 24½″ × 1½″. Damaged frames lose those instructions. |
| 5. Remove sample-specific lookups | **Complete** | [Block metadata](samples/index.json) and [sampler roles](samples/sampler.json) supply repeat geometry and fabrics. The [generator](scripts/sync-samples.mjs) checks the library and reopens the 44″ and 48″ downloads before writing. [Tests](tests/sync-samples.test.mjs) rename Mustard to Maize and reject missing roles, invalid repeats and absent blocks. |
| 6. Broaden production verification | **Complete** | [The verifier](tests/sample-production.test.mjs) compares preview, Apply and reopen for five reference layouts. Both loose and linked Star and Pinwheel versions must produce the same cuts and purchases. Linked Star gives three assembly rows, linked Pinwheel four, and the sashed sampler has three block rows plus two sashing rows. |

### Production results

The [three-quilt comparison](#checks-on-the-three-reference-quilts) shows the yardage for cut-first triangles. The [architecture guide](ARCHITECTURE.md#worked-designs-and-verification) compares all three triangle methods at ¼″ seams.

- **180 of 180 reference cases passed.** Five layouts × three sizes × four seams × three triangle methods. The checks covered 26,676 patches, 1,728 cut rows, 432 purchases and 432 assembly rows. No reference case produced a guide warning.
- **936 of 936 cases passed across 26 designs.** This includes the 180 above. The verifier checked 202,896 patches, 15,000 cut rows, 2,844 fabric purchases and 1,836 assembly rows. Each case also checks finishing supplies, including backing and binding.
- **120 of 120 proportional resizes passed.** Starting from the 48″ sampler, each of five 4″ border styles was tested at every whole inch from 49″ to 72″. The old implementation refused 80 cases. The repeat fit tolerance is unchanged.
- **420 additional comparisons** covered all five styles at 48.12″, 49″, 50″, 50½″, 53″, 61″ and 71″ across all four seams and three triangle methods. Unlinking and reopening preserved the cuts and purchases. Several widths still need trimming or a test block. Matching purchase totals alone cannot establish that a row will fit.

For the 48.12″ piano-key case, 20 keys each finish at 2.005″ to span 40.1″. At a ¼″ seam the cut is 2⅝″ wide with a 2.505″ trim target. Cream remains 1⅝ yd after unlink. At ⅜″ it stays at 2 yd. The previous implementation changed these purchases to 1¾ yd and 1⅞ yd respectively.

### Verification and limits

- **Browser tests.** All 1,933 module checks passed. During integration, 758 desktop and 364 phone workflow checks passed with no console messages or timed-out waits. After adding coverage for a pending Unlink confirmation, the desktop planning section passed all 44 checks.
- **Files and dependencies.** All 27 sample generation and 23 conversion checks passed. Twenty project files passed independent schema validation, including a detached border saved to My blocks. The 71 application modules have no dependency cycles or forward references. The offline cache includes 78 files.
- **Installation.** Chromium reported no manifest or installability errors for the local development build. The block library reopened offline after the first online visit.

These checks ran locally. A physical test block and a printed calibration square remain appropriate before cutting fabric. Older readers may drop the optional precision field on detached pieces. A file that depends on rounding an intermediate dimension to hide an incomplete repeat can fail the fit check. Keep a backup of the original project.

## Architecture review

See the [development architecture and design guide](ARCHITECTURE.md) for the current data flow, module boundaries, production calculations, example yardage and maintenance commands.

### Final architecture improvements

All three items identified after [`f2b6e95`](https://github.com/ddeback/QuiltPlanner/commit/f2b6e9531bf3c50670b3ba4f2ca765ea4f264762) are complete on `development`.

| Order | Status | Implementation and evidence |
| --- | --- | --- |
| 1. Separate cutting progress | **Complete** | [The store](js/store.js) emits `cut-progress` for a checkmark change alone. The guide redraws while the editor retains its inspector, fabric tiles and focus. Combined changes to progress and stock still refresh amounts. [Store tests](tests/store-guide.test.js) and [browser checks](tests/browser/sections/guide_packet.py) cover clearing, editing copies and assigning binding. |
| 2. Synchronize sample quilts | **Complete** | [One tracked Node command](scripts/sync-samples.mjs) regenerates the offline picker from 13 source quilts. [Local checks](tests/check.sh), [test workflow](.github/workflows/test.yml) and [Pages](.github/workflows/pages.yml) call its read-only check directly. [22 tests](tests/sync-samples.test.mjs) replace the two shell tests that needed untracked Python tools. They exercise stale data, reordered cards, missing files, invalid patches, unexpected guide checks and regeneration. |
| 3. Keep the legacy converter independent | **Complete** | [23 converter cases](https://github.com/ddeback/QuiltPlanner/blob/96b7b054e200a2f4fa75e234beddbd88167a6988/tests/upgrade-v1-quilt.test.mjs) include the isolated CLI and comparisons with the app for common settings, sewing choices, stock and saved marks. The tests exposed a binding mismatch. [The converter](https://github.com/ddeback/QuiltPlanner/blob/96b7b054e200a2f4fa75e234beddbd88167a6988/scripts/upgrade-v1-quilt.mjs) now retains bias and omits default or invalid binding values just as the app does. |

### Verification after the three changes

- **Reference quilts.** All 108 cases passed for the 48″, 60″ and 72″ sampler and the loose and linked 36″, 45″ and 54″ Sawtooth Star. Four seam allowances and three triangle methods covered 17,460 patches, 1,584 cut rows, 288 fabric purchases and 288 assembly rows. Each case compared preview, Apply and reopening. See [the cut-first table](#checks-on-the-three-reference-quilts) and [all three methods at ¼″](ARCHITECTURE.md#worked-designs-and-verification).
- **Assembly checks.** [The verifier](tests/sample-production.test.mjs) counts four flying geese per Star in both sew-first modes. It reconstructs a Star row from the actual corner and centre cuts, subtracting both allowances at each join. Loose and linked layouts agree on cuts and purchases. Only linked Stars have a three-row assembly plan.
- **Extra sizes.** A local comparison matched loose and linked Star cuts and purchases in 48 pairs at 36.03″, 36½″, 42¼″ and 48⅛″. At 36.03″, rounding can make the sewn width 0.03″ shorter. [Edge checks](js/edge-fit.js) now flag smaller rectangles even when triangles interrupt the edge. All 24 affected outputs warned. [Guide tests](tests/cutting-guide.test.js) check the warning on screen and paper. The calculation still uses the existing 0.005″ ruler tolerance.
- **Regression checks.** The full matrix passed all 900 cases. All 1,911 browser module checks passed. The 71 application modules have no dependency cycles or forward references. The offline manifest covers all 78 assets.
- **Browser workflows.** All 190 selected desktop checks passed at 1280 px and all 74 selected phone checks passed at 390 px. Desktop checks covered the guide, inspector, purchases, printing and sample picker. Phone checks covered the production packet and samples, including the collapsed settings and retaining progress after assigning binding. Checks ran locally in Chromium. Paper calibration and actual sewing need physical verification.

## Earlier architecture review

The baseline was [`c2b6ca0`](https://github.com/ddeback/QuiltPlanner/commit/c2b6ca0443764fc4e31ed65a0b6e756b77451fbd) on `development`. **Implemented** means the change is in this source tree with local regression coverage. Deployment to GitHub Pages is separate.

### Implemented changes

| Priority and area | Reproduced problem | New behavior and evidence |
| --- | --- | --- |
| High · cutting dimensions | In a 36½″ Sawtooth Star, loose squares lacked the trim targets shown for linked copies. Sewing all three repeats at the rounded sizes would add ⅝″ across the quilt. | [Rectangle recipes](js/cut-recipes.js) carry unfinished targets. [Screen and print](js/cutting-views.js) both say to trim the 36 small squares to 3.5417″ and the nine large ones to 6.5833″ at a ¼″ seam. An independently verified uniform layout can still report its size as cut. [Tests](tests/cutting-guide.test.js) |
| High · angled cuts | Two 16″-high parallelograms with slants of 15¾″ and 16¼″ were grouped under a single 45° rotary cut. | [Rotary recipes](js/cut-recipes.js) use the [physical drift limit](js/cut-measures.js) for typed diamonds and parallelograms. Both off-angle cuts need distinct templates. The exact 45° cut still uses a strip. [Tests](tests/cut-plan.test.js) |
| High · sashing and yardage | A 40½″ sash cut lengthwise was incorrectly marked for joining. A fat quarter could need joins that assembly omitted. | [Yardage](js/yardage.js) plans each fabric once per calculation. [Cut allocation](js/cut-allocation.js) links the planned row to each physical patch. [Assembly](js/assembly-plan.js) uses those joins and identifies individual affected rows. [Tests](tests/assembly-plan.test.js) |
| High · binding progress | Five 40″ strips could stay checked when the resized quilt needed five 50″ strips. | [Progress keys](js/cutting-page.js) include both strip dimensions. Older straight-binding marks lack the length and remain stored but unchecked. Recheck those strips before marking them complete. [Tests](tests/cutting-guide.test.js) |
| High · autosave | A stale tab could save the 179-piece sampler over Pinwheel while leaving Pinwheel’s palette. | [The store](js/store.js) checks a revision for the project and fabrics inside one IndexedDB write transaction. A stale tab pauses autosave and offers a file download. Both tabs need the updated code. The database and project formats are unchanged. [Interleaving tests](tests/store.test.js) |
| High · opening files | An earlier file read could finish last and replace the new quilt. A delayed photo could recolor a later selection. | [File handlers](js/app.js) invalidate earlier reads when the project changes. A photo only applies to the original selection. [Quilt tests](tests/browser/sections/files_and_storage.py) and [fabric tests](tests/browser/sections/fabric.py) |
| High · block reuse | Updating an untouched Ohio Star changed all 42 patch IDs in its two copies. Joining grids could leave an unused definition and make the library reject the app’s own file. | [Local draft edits](js/block-draft.js) map units to original parts. With unchanged unit types, edits preserve drawing order, design ID and patch IDs. Changing the unit structure still constructs new placements. [Mixed grids](js/mixed-grids.js) share one default and reference rule across joins, edits and reading. [Draft](tests/block-draft.test.js), [join](tests/mixed-grids.test.js) and [undo tests](tests/browser/sections/plan.py) |
| Medium · feature blocks | Alternating layouts hid a supported feature action, while a section layout accepted an update only to refuse it at submission. | [The inspector](js/inspector.js) accepts complete grids with plain cells. [Draft preview and commit](js/grid-edits.js) share the same linked-copy check. A feature layout can still save a variation. [Tests](tests/feature-block.test.js) |
| Medium · print and export | Browser Print could be blank, a caption could take a separate sheet, and zero-width photo metadata produced invalid SVG sizes. | [One print surface](js/print-area.js) owns orientation and cleanup for pictures, guides, charts and templates. [Export](js/export.js) captures the quilt before decoding and shares [fabric dimensions](js/geometry.js) with both SVG views. [Print tests](tests/browser/sections/controls.py), [export tests](tests/export.test.js) |
| Medium · interaction | Menu arrows moved patches, the inspector lost focus after one key, and Apply left the phone sheet covering the quilt. | [More and fabric choices](js/app.js) handle their own keys. [Repeatable controls](js/inspector.js) retain focus. [Messages](js/ui.js) follow the active dialog. [Layout tools](js/layout-dialog.js) share the completion callback for focus and fit. [Controls](tests/browser/sections/controls.py) and [plan tests](tests/browser/sections/plan.py) |

### Follow-up review before commit

The follow-up review found six issues. All six have regression coverage in this change.

| Area | Finding and resolution |
| --- | --- |
| Saved quilts | **Fixed.** An early name edit could replace a saved quilt that predated revision tracking with an empty project. [Startup](js/app.js) holds input until the first read completes. A [delayed database test](tests/browser/sections/files_and_storage.py) loads the 48″ sampler with no revision, attempts an edit, then saves and reopens all 179 pieces. |
| Cutting and assembly | **Fixed.** A whole charm or layer cake square could carry conflicting instructions. The inspector also suggested trimming a full repeat that the assembly plan used as cut. [The guide and inspector](js/cutting-views.js) now use the same sizing decision. [Screen, print and selection tests](tests/cutting-guide.test.js) |
| Cutting progress | **Fixed.** A patch trimmed to 4.91″ stayed checked when the layout changed to use the full 5″ square. [Row keys](js/cutting-page.js) now distinguish those cuts. Check any older marks that lack the required trim dimensions. |
| Mixed blocks | **Fixed.** A temporary grid join could renumber two blocks called Star in the assembly instructions. [Assembly](js/assembly-plan.js) keeps the design numbers from the original cutting list. [Sampler test](tests/assembly-plan.test.js) |
| Linked edits | **Fixed.** Updating an untouched draft could add empty fill objects. [The updater](js/block-draft.js) preserves omitted fills. [Ohio Star test](tests/block-draft.test.js) |
| Photo imports | **Fixed.** An unsuccessful Open could silently cancel an upload. [File handlers](js/app.js) now cancel pending photos only after the project changes. [Browser tests](tests/browser/sections/fabric.py) |

### Verification and limits

- The [production matrix](tests/sample-production.test.mjs) passed all 900 cases. It covered 25 designs at three sizes, four seam allowances and three triangle methods. It checked 198,288 patches, 14,928 cut rows, 2,772 fabric purchases, 1,692 assembly rows and 108 save/reopen cases. The [reference quilt table](#checks-on-the-three-reference-quilts) below gives the cut-first amounts.
- The [36½″ Sawtooth Star test](tests/cutting-guide.test.js) checks trim targets on screen and on paper. A separate local comparison matched the loose and linked stars after saving and reopening at 36½″, 42¼″ and 48⅛″ across all 12 seam and triangle-method combinations per size. Cut counts, dimensions, written rows and fabric amounts agreed. All three linked block rows remained in the assembly plan.
- A local 48″ sampler check opened the three editable block designs unchanged, then tried all 34 individual cell recolors. Each edit preserved IDs and drawing order. All 179 patches and seven library designs survived reopening.
- Chromium kept the picture and caption on one page for both orientations, Letter and A4, using both browser Print and the app button.
- A three-page Chromium test reproduced the autosave conflict and reopened Pinwheel with its own palette. The stale sampler remained downloadable. Clearing site data and reopening an older database were checked separately.
- The earlier focused browser runs passed 235 checks at 1280 px and 102 at 390 px. Both widths covered the [sampler layout](tests/browser/sections/plan.py), [production packet](tests/browser/sections/guide_packet.py), and [keyboard controls](tests/browser/sections/controls.py). Desktop runs also covered [file handling and recovery](tests/browser/sections/files_and_storage.py), the inspector, the fabric library and [offline updates](tests/browser/sections/offline.py).
- All 1,909 browser module checks passed. The [module manifest](scripts/module-manifest.mjs) now covers 71 scripts with zero cycles or forward references. All 78 offline assets are listed. These are local checks. Physical sewing, paper scale and other browsers still require independent verification.

## Previous integration review

**All findings and recommendations from the previous review were closed through [`525b7fc`](https://github.com/ddeback/QuiltPlanner/commit/525b7fcce3ef0a75017a74bfa9788bdee81c0a89).**

| Review area | Status | Included in |
| --- | --- | --- |
| [Integration defects](#defects-reproduced-during-integration) | **4 of 4 fixed** | [`9d71a12`](https://github.com/ddeback/QuiltPlanner/commit/9d71a1262a982e513dd053ba251812b848299c63) |
| [Follow-up findings](#pre-push-review-of-the-four-refactors) | **2 of 2 resolved** | [`525b7fc`](https://github.com/ddeback/QuiltPlanner/commit/525b7fcce3ef0a75017a74bfa9788bdee81c0a89) |
| [Refactoring recommendations](#recommended-order) | **4 of 4 complete** | [`525b7fc`](https://github.com/ddeback/QuiltPlanner/commit/525b7fcce3ef0a75017a74bfa9788bdee81c0a89) |

## Defects reproduced during integration

| Status | Impact | Original defect | Correction and verification |
| --- | --- | --- | --- |
| **Fixed** | High · placement | Rotating a patch in a 26″ Ohio Star moved its center from 25.6667″ to 11.6667″ on both axes. | [`copiesOf`](js/blocks.js#L735) uses the base grid spacing so the feature block expands only once. The [rotation test](tests/feature-block.test.js#L25) checks that the center stays put at both the first and an offset position. |
| **Fixed** | High · cutting | On a 36″ Pinwheel center with a 1⅛″ piano-key border, 64 untrimmed keys would produce a 40½″ unfinished run instead of 36½″. The adjoining triangles provided no straight edge to check. | [`borderDrift`](js/edge-fit.js#L234) checks each measurable run independently. The [Pinwheel test](tests/border-assembly.test.js#L16) confirms the guide flags the excess and tells the quilter to trim the short side to 1 1/16″ at a ¼″ seam. |
| **Fixed** | Medium · sizing | The size finder missed a 24¾″ square made from four 12″ blocks because ¾″ sashing was absent from the presets. | [`options`](js/target-size.js#L68) searches the remaining allowed ⅛″ increments after the presets. The [sizing test](tests/target-size.test.js#L97) applies ¾″ sashing and confirms the exact size without a border. |
| **Fixed** | Medium · reopening files | One loose piece with a missing shape prevented the entire quilt preview from loading. | [`picture`](js/block-picker.js#L17) skips the missing outline. The [preview test](tests/browser/sections/plan.py#L14) checks that all 179 valid patches remain visible. The [guide still warns about the missing shape](tests/quilt-checks.test.js#L21). |

## Pre-push review of the four refactors

The follow-up review found two additional issues in the five design workflows. Both were resolved in `525b7fc`.

- **Fixed · undersized cuts after resizing.** Resizing a 48″ sampler with a 4″ piano-key border to 48.12″ produces twenty 2.005″ keys per side. At a ¼″ seam, cutting each key at 2½″ would leave the run ⅒″ short. [Recipe lookup](js/cut-plan.js#L166) preserves the exact repeat. The [rectangle recipe](js/cut-recipes.js#L173) gives a 2⅝″ cut and a 2.505″ trim target, producing the required 40.6″ unfinished run. Screen and print guides, assembly measurements and purchases matched after reopening at all four seam allowances. [Regression tests](tests/border-assembly.test.js#L33) also cover directional keys, checkerboard and sawtooth.
- **Corrected · project format documentation.** The pieced-border explanation interrupted the [sashing table](QUILT_FORMAT.md#sashing). The table is intact and the [Borders section](QUILT_FORMAT.md#borders) now documents the pattern fields and patch keys together.

## Recommended order

All four recommendations were implemented in the order below. The [refactoring checklist](FEATURE_PRIORITIES.md#refactoring-checklist) records the results at each step.

| Priority | Status | Recommendation | What changed and how it was checked |
| --- | --- | --- | --- |
| 1 | **Complete** | Prepare edits once | [Preview and Apply](js/edit-core.js#L305) use the same preparation function as the [sampler](js/block-layouts.js#L28). The [writer](js/quilt-edits.js#L21) handles locks and undo. All 108 reference cases matched across preview, committed project and reopened file for placement, cuts and purchases. |
| 2 | **Complete** | Share physical layout positions | [Layout](js/layout.js#L268) supplies ordered positions, patch IDs, dimensions and roles to drawing, [assembly](js/assembly-plan.js#L45), [edge checks](js/edge-fit.js#L15) and [cut allocation](js/cut-allocation.js#L38). The [independent coverage check](tests/sample-production.test.mjs#L126) compares positions with actual outlines and detects missing or repeated patches. |
| 3 | **Complete** | Separate calculations, instructions and controls | The guide and previews share [material summaries](js/guide-materials.js#L83). [Printable sewing steps](js/sewing-instructions.js) are separate from [interactive controls](js/cutting-views.js). [Material tests](tests/guide-materials.test.js) and [recipe tests](tests/recipe-goldens.test.js) cover purchases, half-square pairs, quarter squares, directional prints and templates. All 144 reference guides matched the earlier output byte for byte. |
| 4 | **Complete** | Generate module lists from one source | The [manifest](scripts/module-manifest.mjs) drives the [generated script lists](scripts/sync-modules.mjs) for the app, offline cache and browser tests. Node tests read it directly. The checks confirmed dependency order for 70 scripts, offline coverage for 77 files and GitHub Pages release stamping. |

## Verification

The [production verifier](tests/sample-production.test.mjs) passed **900 of 900 cases** on `525b7fc`. It checked 13 samples, four examples and eight additional layouts at 100%, 125% and 150% with four seam allowances and three triangle methods.

### Checks on the three reference quilts

The latest 180-case verification produced this table. Figures are top fabrics in yards, using cut-first triangles, 40″ usable width and 10% waste. Each fabric is rounded separately. Binding and backing are separate purchases. The full check uses all three triangle methods.

| Quilt | Finished size | ⅛″ seam | ¼″ seam | ⅜″ seam | ½″ seam |
| --- | --- | ---: | ---: | ---: | ---: |
| Mixed sampler | 48″ | 3¼ | 3½ | 4 | 4⅛ |
| Mixed sampler | 60″ | 4¼ | 4⅝ | 5 | 5¾ |
| Mixed sampler | 72″ | 5½ | 6⅜ | 6¾ | 7½ |
| Sawtooth Star | 36″ | 1⅜ | 1¾ | 2 | 2⅜ |
| Sawtooth Star | 45″ | 2 | 2⅜ | 2⅞ | 3 |
| Sawtooth Star | 54″ | 2⅞ | 3⅜ | 3⅞ | 4⅛ |
| Pinwheel | 40″ | 1¾ | 2¼ | 2½ | 3 |
| Pinwheel | 50″ | 3 | 3¼ | 3½ | 3½ |
| Pinwheel | 60″ | 3½ | 4¼ | 4½ | 4¾ |

The original Star is a collection of 153 loose patches. A second case groups the design into nine linked blocks. The verifier compares their patches, cuts and purchases, then checks the assembly rows on the linked design. Run `node tests/sample-production.test.mjs --focus` to repeat the 108 cases.

### Evidence by area

- **Quilt math and assembly.** The production verifier checked 900 combinations on 25 designs. It accounted for 198,288 patches, 14,928 cut rows, 1,692 assembly rows, 4,428 sashing and cornerstone positions and 324 border layers. A missing or repeated physical slot fails the check even when the total patch count matches.
- **Yardage and print.** Checks covered 2,772 fabric purchases, both backing widths, batting, straight binding and bias binding. At the three reference sizes the original sampler and Star produced 144 byte-identical screen and print guides before and after refactoring. The two reference quilts had no guide warnings. The wider set also exercises templates and informational ruler-rounding notices.
- **Editing and storage.** All 108 reference cases compared previews, committed layouts and reopened files. Conversion checks covered 14 Format 1 scenarios. The editor keeps locks and undo in the writer. Preparation runs without changing the project.
- **Structure and delivery.** The [ordered manifest](scripts/module-manifest.mjs) supplies 70 scripts. The graph check found no cycles or forward references. The offline check accounted for 77 files. A scratch test verified the generator rejected six damaged inventories and regenerated each of the three lists exactly. Pages release stamping still works.
- **Interaction and accessibility.** The layout dialog has a default heading before it takes the active tool’s name. Grid checks include Arrange blocks and verify focus when editing is enabled and when locked. All 28 planning interactions passed at both 1280 px and 390 px. The local Chromium suite passed 1,890 functional checks. The initial full desktop run flagged several UI expectations and browser timeouts. All 12 flagged desktop checks passed on focused reruns. The phone run passed all 334 checks.

The checks ran locally in Chromium and Node. They do not establish physical printer scale, seam accuracy on a sewing machine or screen reader behavior.

## Earlier review of the five design workflows

The original review covered changes from the default-branch merge base `70b398f` through `1bef64a` and the five workflows in `9d71a12`. One placement affects the saved project, canvas, cutting list, sewing order and fabric purchases. The four completed refactors above keep these results consistent while preserving the existing quilting rules.

**Historical baseline.** The first run passed 864 production cases and 1,868 Chromium module checks. Seven edited sampler files passed independent JSON schema validation. Adding the linked Sawtooth Star brought the production matrix to the [current 900 cases](#verification).

At original size with ¼″ seams, 40″ usable width and 10% waste, the top fabric totals are as follows. Fabric purchases round up separately. Binding and backing are separate.

| Design | Patches | Cut from squares | Sew first |
| --- | ---: | ---: | ---: |
| Mixed sampler, 48″ | 179 | 3½ yd | 3⅞ yd |
| Sampler with 26″ Pinwheel | 115 | 3⅜ yd | 3⅜ yd |
| Sampler with sawtooth border | 259 | 3⅜ yd | 3⅝ yd |
| Sawtooth Star, 36″ | 153 | 1¾ yd | 1¾ yd |
| Tumbling Cubes, 36″ | 540 | 2⅜ yd | 2⅜ yd |

The personal Cloud preview served the application modules together in one page after the original multi-request page showed inactive controls. The user confirmed that the bundled version responded. The original browser request log was unavailable, so the exact cause remains unconfirmed. The repository and GitHub Pages source still use separate files.

## Safety criteria

- **Quilt math** — Keep finished measurements separate from unfinished sewing checkpoints and ruler-rounded cuts. A 12″ finished unit measures 12½″ unfinished at ¼″ seams and 12¾″ at ⅜″ seams. Leave variable seams enabled.
- **Cutting and purchases** — Cross-check actual pieces against guide rows and each fabric separately. A matching total can hide an omitted fabric or an extra strip. Keep binding and alternative backing widths distinct.
- **Editing and storage** — Check cancel, one-step undo, linked copy identity, version 2 import and export, and behavior on malformed files. Use a copy of the project with older releases.
- **Usability and accessibility** — Exercise keyboard placement, phone controls, error messages, exact-size choices and the printed guide. A passing browser check cannot certify a physical seam, printer scale or screen reader behavior.
- **Test design** — Keep independent sample arithmetic in [the production verifier](tests/sample-production.test.mjs). Use the smaller [workflow cases](tests/production-priorities.test.js) for changes to a quilt and the [browser workflow](tests/browser/sections/plan.py) for input, navigation and undo.
