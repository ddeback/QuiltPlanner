# QuiltPlanner architecture and design

**Branch** `development` · **Project file** Format 2 · **Runtime** Static browser application served over HTTP or HTTPS

A quilter can use the same block in several places, resize the quilt, and change how triangles are made. The editor, shopping list, cutting guide, assembly diagrams and printed packet must continue to describe the same quilt. Two design decisions make that possible.

1. **Store the construction of the quilt.** Keep block definitions, placements, sashing, borders and drawing order. Derive the visible patches and finished dimensions from those records.
2. **Plan cuts across the whole quilt.** Calculate stock by fabric, then trace each cut back to its destination. A block can show its share of a cut without causing a second fabric purchase.

Read [Project files](QUILT_FORMAT.md) for the data contract, [Cutting methods](CUTTING_METHODS.md) for technique choices, [Design system](DESIGN.md) for visual conventions and [Review](REVIEW.md) for findings and verification.

## Runtime and data flow

The diagram follows one project from opening a file through printing and saving. See [the calculation](js/production.js) for the production result and [the store](js/store.js) for edits.

```mermaid
flowchart TD
    File["Format 2 file or browser autosave"] --> Read["Record and layout checks"]
    Read --> Store["Project store"]
    Tools["Editor, block library and quilt tools"] --> Edit["Proposed edit"]
    Store --> Edit
    Edit --> Prepare["Validate and lay out the proposal"]
    Prepare --> Preview["Preview"]
    Prepare -->|Apply| Store
    Store -->|Current layout view| Canvas["Canvas and inspector"]
    Store -->|Patches, fabrics and settings| Cut["Cut recipes and sewing groups"]
    Cut --> Fit["Edge checks and sewn size"]
    Cut --> Stock["Strips and precuts by fabric"]
    Fit --> Guide["Production result"]
    Stock --> Guide
    Guide --> Buy["Fabric needed, on hand and to buy"]
    Guide --> Allocate["Cut references and assembly plan"]
    Store -->|Linked rows and borders| Allocate
    Buy --> Packet["On-screen and printed packet"]
    Allocate --> Packet
    Store -->|Save| File
```

[GitHub Pages](.github/workflows/pages.yml) publishes the app shell, local scripts, styles, icons, manifest and service worker. The browser performs all design and production calculations. There is no application server, remote quilt database or account. Browser storage belongs to the current origin. A Cloud preview and a published Pages site have separate libraries. A downloaded `.quilt` file moves a project between them.

[App startup](js/app.js) wires the controls and loads the most recent project. Input stays inactive until the first database read resolves, so an early edit cannot overwrite a saved project with the empty startup state. The editor observes the initial load to fit the quilt. The storage banner, repair notices and controls then reflect the opened project.

### Where a change belongs

| Responsibility | Primary code | Boundary |
| --- | --- | --- |
| Definitions, measurements and placement | [Geometry](js/geometry.js), [block math](js/block-math.js), [layout](js/layout.js) | Work in inches. Derive patch outlines and positions independently of display zoom. |
| Project validation and saves | [Record checks](js/record-checks.js), [layout checks](js/layout-checks.js), [store](js/store.js) | Decode, validate, track history and persist. Report repairs to the caller. |
| Editing and reuse | [Edit core](js/edit-core.js), [quilt edits](js/quilt-edits.js), [grid edits](js/grid-edits.js), [block library](js/block-library.js) | Propose and validate a change before publishing it to the store. |
| Production calculations | [Cut plan](js/cut-plan.js), [edge fit](js/edge-fit.js), [yardage](js/yardage.js), [assembly plan](js/assembly-plan.js) | Consume project data. Keep these calculations runnable in Node without a browser. |
| Output and interaction | [Guide controls](js/cutting-page.js), [guide views](js/cutting-views.js), [guide dialog](js/cutting-guide.js), [print area](js/print-area.js) | Separate quantities from wording, focus, navigation and the browser print lifecycle. |

[App startup](js/app.js) is the one browser entry point. Each module names its dependencies in relative imports. The generated import map in [index.html](index.html) stamps every dependency for the same release, even when a file imports another file several levels down. The [service worker](sw.js) fetches and caches scripts and styles under those same stamped URLs, so a module keeps its release URL offline. The [manifest](scripts/module-manifest.mjs) groups modules for tests. Only the browser test fixtures expose the old `Q` namespace.

## Blocks, grids and edits

A project holds shape and fabric libraries plus a construction tree made of `blocks`, `layout` and `order`. The centre contains loose pieces and grids. Border layers surround the centre. A linked cell connects a definition's local part IDs to the visible patch IDs for that copy. Plain cells and unlinked pieces can share the same grid. [Layout view](js/layout.js) derives the flat pieces, generated shapes and quilt dimensions used by the editor and production calculations.

- **Reuse across projects.** [Block library](js/block-library.js) reads a source project without replacing the current one. A captured block carries its shapes, fabrics and placement. [Patch library](js/patch-library.js) and the paste code resolve them against the destination. A saved block is an independent snapshot. Editing the source quilt later leaves the destination intact.
- **Edit linked copies.** [Block drafts](js/block-draft.js) support squares, half-square triangles and hourglass units. A fabric change or turn that preserves the unit structure reuses part identities and drawing order. A structural change can require new placements. Saving a variation keeps existing copies unchanged.
- **Mix designs.** [Mixed grids](js/mixed-grids.js) can combine compatible rectangular placements. It stores the mixed arrangement using compatible member grids in Format 2. A real join retains every definition still referenced by a default or a cell. A temporary assembly join uses the original definition numbering so that two blocks with the same name keep their cutting-list references.

A tool builds a proposal with `editCore.changeWith` against the current design revision. `editCore.prepare` validates a candidate for preview. When the user chooses Apply, `quiltEdits.applyChange` goes through the store. It checks the layout lock and revision before preparing and publishing the new design. A temporary mixed grid keeps its starting revision when a tool copies the project. That revision stays out of the saved file. A rejected proposal changes neither history nor storage. Opening a project, undoing, redoing or changing a design invalidates older proposals. Checking a cutting row leaves the design revision alone. A paste resolves its temporary shapes and fabrics first and then binds the proposal to the destination quilt.

The [sample catalogue](samples/index.json) supplies finished repeat widths, any on-point extraction and the default feature design. A continuous field can omit a rectangular repeat by specifying `block: null`. The [sampler recipe](samples/sampler.json) selects nine library placements and a source fabric ID for each frame role. The generator builds the library and reopens both sampler downloads before it replaces the offline bundle.

## From a patch to a production packet

Call `production.build(project)` for the complete result. It includes fabric rows, strip allocations, assembly, finishing supplies, checks and the verified sewn size when one can be established. The inspector and resize preview can request only the relevant stages from [production cuts](js/production-cuts.js). Each sewn unit retains the IDs of the patches it consumes on one top, independently of the number of copies and batch spares.

The result carries `asCut` separately from the list of warnings. Suppressing a message cannot change the expected width of a row. Where the cuts do not prove a full top size, the result leaves that field empty. The [module check](scripts/check-module-dag.mjs) rejects dependencies from production into storage, sample data or rendering.

### Cutting and sewing

[Cut recipes](js/cut-recipes.js) describe ruler cuts, diagonal cuts, strips and templates. [Cut plan](js/cut-plan.js) groups compatible patches and recognizes units that can be sewn together. The selected method determines starting shapes, batch counts, spares and trim instructions. A geometric triangle in the quilt may use a share of a larger starting square.

**Finished size** is the dimension after assembly. **Unfinished size** includes the two outer seam allowances. **Starting cut** may be larger to allow rounding or trimming. A 12″ finished block with a ¼″ seam should measure 12½″ before joining. With a ⅜″ seam it should measure 12¾″. Inside that block every join consumes two seam allowances.

The [typed measurement rules](js/measurements.js) allow measurements within 0.005″ of a ruler eighth to snap to that mark where applicable. A rounded rectangle requiring an exact trim carries a target in its recipe. Pieced-border patches carry `exactCut` through unlinking, copying, saving and reuse in a block. The same library shape can still be rounded normally elsewhere. [Border sizes](js/laying.js) retain full intermediate dimensions for quilts with pieced layers so proportional scaling preserves whole repeats. [Edge fit](js/edge-fit.js) checks the accumulated length of adjoining runs. Only a verified uniform repeat can supply an alternative complete size from untrimmed cuts. An unresolved mismatch needs a visible warning. Preserve the distinction between the design target and the measured edge in the inspector, guide and assembly plan.

For example, a Star drawn at 36.03″ can produce 3″ and 6″ finished squares after snapping. A cut-first plan may have triangles interrupting every outer edge. In that case the app warns about the smaller patches without predicting a complete sewn size. Make a test block before cutting the rest.

### Yardage and stock

[The production calculation](js/production.js) supplies each fabric's rows to [yardage](js/yardage.js). The planner accounts for usable width, directional fabric, precut dimensions, reusable strip ends and any required joins. A cut that cannot be planned in the chosen stock needs an explicit fallback or a warning.

For a top fabric bought by the yard, add the greater of 2″ or the configured waste percentage of the planned length. Divide by 36 and round up to the next ⅛ yd. Apply that calculation once per fabric. Precuts use whole-unit packing. A binding assigned to a top fabric joins that fabric's plan when the stock supports it. [Guide materials](js/guide-materials.js) separates requirements, matching stock, purchases and finishing supplies. Backing options and separate binding have their own allowances.

### Assembly and print

[Cut allocation](js/cut-allocation.js) connects each combined row to the physical patches that consume it. [Assembly](js/assembly-plan.js) uses these references, actual joins, cell orientation, sashing and border order. Complete linked layouts can supply rows or sections. Loose patchwork can have valid cuts and purchases without a linked sewing sequence. The app should explain any layout it cannot resolve.

A pair of compatible half-square triangles or a complete hourglass can form a measurable edge even when the fabrics preclude a sew-first batch. The guide measures these units after joining. A framed design retains its verified strip sequence when saved and reused as an ordinary linked block. Border directions follow each edge's diagram if fabric edits break the original repeat.

[Assembly views](js/assembly-views.js) draw and describe the planned rows and borders. [Allocation views](js/allocation-views.js) format the distribution of cuts. [Template planning](js/template-plan.js) decides printability, orientation and page placement before [the renderer](js/cutting-templates.js) creates the printable page.

[Print area](js/print-area.js) manages a single print surface and page style. Browser Print and explicit print controls share that surface. [Picture export](js/export.js) captures project state before images finish decoding. [Templates](js/cutting-templates.js) include a calibration square. Check the printed square at actual size before cutting templates. On phones the guide keeps navigation available while settings can collapse.

## Events, saving and recovery

| Action | Store notice | Expected effect |
| --- | --- | --- |
| Check, clear or restore cutting rows | `cut-progress` | Persist progress and update the open guide. Keep the inspector controls, fabric tiles and canvas in place. |
| Change seam, copies, binding, sewing method or stock | `cutting` | Recalculate affected figures and guide settings. A batch with both progress and stock still follows this path. |
| Apply a quilt or shape edit | `quilt` or `shapes` | Publish the prepared layout, refresh affected views and record the change. |
| Open or start a project | `load` | Replace the project, reset history and refit. Dismiss outstanding tools and confirmations. Ignore pending photos from the previous project. |
| Autosave succeeds or fails and status changes | `save-status` | Update storage feedback independently of the design. |

[Design change notifications](js/store.js) invalidate open previews whenever their layout or libraries change. Each block draft owns its save handler. A delayed success or failure can only affect the draft that initiated the save.

Cutting progress lives in `quilt.cutDone`. Each opaque key identifies a physical cut and the value records the count. A trim target or a straight binding strip's usable length can change the key. If an older mark lacks required measurements, recheck the cut. Undoing a design edit can bring an earlier matching mark back. The guide provides its own undo for clearing marks.

[History](js/project-history.js) owns structural snapshots and lock checks. [Project files](js/project-files.js) encode and decode the records. [Fabric assets](js/fabric-assets.js) own temporary browser image URLs.

[Persistence](js/project-persistence.js) tracks the newest edit separately from the last completed save. An earlier write cannot mark a later edit saved. Loading flushes pending edits first and preserves the open design if the flush fails. Hiding the app starts a pending save, though a browser that is forcibly terminated can interrupt the transaction.

The persistence module writes the project and any changed fabrics in one IndexedDB transaction. It compares the saved revision before writing. A stale tab pauses autosave so the quilter can download its work before reloading. Both tabs must use a revision-aware release. The separate [My blocks database](js/saved-blocks.js) survives New and Open. Clearing browser site data can remove both databases. A project download includes the quilt's own blocks and fabrics, while separately saved library entries need their own backups.

The browser reads Format 2. For Format 1, copy [the standalone converter](scripts/upgrade-v1-quilt.mjs) and run `node upgrade-v1-quilt.mjs old.quilt new.quilt`. The converter only requires Node. [Compatibility tests](tests/upgrade-v1-quilt.test.mjs) pass the same raw field values through the converter and the current runtime. Keep those cases current when a shared rule changes. Format-specific layout repairs stay in the reader for that format.

## Worked designs and verification

**[48″ mixed sampler](examples/SAMPLER-48.md).** Three 12″ blocks plus two 2″ sashing strips give a 40″ centre. Adding 4″ borders on both sides gives 48″. The centre has three block rows and two sashing rows. The 179 patches include seven distinct block designs and nine placements. In either sew-first mode the single Sawtooth Star supplies four flying geese from one batch.

**[Sawtooth Star](samples/sawtooth-star.quilt).** The sample has 153 loose patches. The verifier also places the block nine times in a 3 × 3 linked grid. Both versions need the same cuts and purchases. The linked version adds three assembly rows. At 36″ with ¼″ seams the two corner squares measure 3½″ each before joining and the centre measures 6½″. Subtract four seam allowances to get a 12½″ unfinished block. Joining three gives a 36½″ unfinished row. In sew-first modes, nine batches supply 36 flying geese.

**[Pinwheel](samples/pinwheel.quilt).** The 40″ sample contains 128 triangles. Its 4 × 4 linked counterpart makes 64 half-square triangle units. At ¼″ seams each 5″ finished unit measures 5½″ before joining. Two units make a 10½″ unfinished block. Four blocks make a 40½″ unfinished row. The same calculation uses the selected seam at every size.

The table gives **yards for top fabrics** at ¼″ seams, 40″ usable width, 10% waste and one quilt. Each fabric is rounded separately. Binding and backing are separate. Changing the sewing method can change a purchase even when the finished drawing stays the same.

| Design | Finished width | Cut first | Sew first | Sew and trim |
| --- | ---: | ---: | ---: | ---: |
| Sampler | 48″ | 3½ | 3⅞ | 3⅞ |
| Sampler | 60″ | 4⅝ | 5 | 5⅛ |
| Sampler | 72″ | 6⅜ | 6⅝ | 6⅝ |
| Sawtooth Star | 36″ | 1¾ | 1¾ | 1⅞ |
| Sawtooth Star | 45″ | 2⅜ | 2⅜ | 2½ |
| Sawtooth Star | 54″ | 3⅜ | 3⅜ | 3⅜ |
| Pinwheel | 40″ | 2¼ | 2¼ | 2¼ |
| Pinwheel | 50″ | 3¼ | 3¼ | 3¼ |
| Pinwheel | 60″ | 4¼ | 4¼ | 4¼ |

See the [four-seam comparison](REVIEW.md#checks-on-the-three-reference-quilts) for cut-first figures at ⅛″, ¼″, ⅜″ and ½″. Generate all 180 combinations locally with the command below. Each case compares the prepared, applied and reopened project and independently checks cuts, assembly where linked, and fabric purchases.

```sh
node tests/sample-production.test.mjs --focus --csv /tmp/reference-quilts.csv
```

## Maintaining the application

| Change | Run from the repository root | What to verify |
| --- | --- | --- |
| Add or rename modules | `node scripts/sync-modules.mjs` then `node scripts/check-module-dag.mjs` | Native imports resolve, production stays independent and offline coverage matches the app. |
| Change a sample or its card | `node scripts/sync-samples.mjs` then `node scripts/sync-samples.mjs --check` | Commit the source and generated script together. The picker must work offline. |
| Change a common import rule | `node tests/upgrade-v1-quilt.test.mjs` | Converter output matches the current reader for shared fields. The isolated CLI still works. |
| Change measurement rules | `npm ci` then `npm run check:types` | Check measurement types before running the production suite. |
| Change calculations or editing | `bash tests/check.sh static production modules` | Check the full production matrix and browser module results. |
| Change guide behavior or focus | `python3 tests/browser/run.py guide_packet guide_buy` | For phones run `python3 tests/browser/run.py guide_packet --width 390`. Check totals, focused controls and print output. |

[Sample synchronization](scripts/sync-samples.mjs) reads [the ordered index](samples/index.json) and the corresponding source projects. It uses the app reader, layout view and guide checks before writing [the offline bundle](js/sample-quilt-files.js). Only card text and sample data ship. Expected guide messages stay in the index. Check mode compares exact bytes without executing the bundle. The [Pages workflow](.github/workflows/pages.yml) checks before collecting the app files.

The deployment workflow publishes pushes to `main` and also supports manual dispatch. A push to `development` alone leaves the published application unchanged. During release the workflow stamps asset URLs and the offline cache with the commit. [The service worker](sw.js) keeps assets from different releases separate. Offline tests and local setup are covered in [Running the checks](tests/README.md).
