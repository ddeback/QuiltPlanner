# QuiltPlanner architecture and design

**Branch** `development` · **Project file** Format 3 · **Runtime** Static browser application served over HTTP or HTTPS

A quilter can use the same block in several places, resize the quilt, and change how triangles are made. The editor, shopping list, cutting guide, assembly diagrams and printed packet must continue to describe the same quilt. Two design decisions make that possible.

1. **Store the construction of the quilt.** Keep block definitions, placements, sashing, borders and drawing order. Derive the visible patches and finished dimensions from those records.
2. **Plan cuts across the whole quilt.** Calculate stock by fabric, then trace each cut back to its destination. A block can show its share of a cut without causing a second fabric purchase.

Read [Domain rules](DOMAIN.md) for ownership and invariants, [Project files](QUILT_FORMAT.md) for the data contract, [Cutting methods](CUTTING_METHODS.md) for technique choices, [Design system](DESIGN.md) for visual conventions and [Review](REVIEW.md) for findings and verification.

## System map

Start with the [module directory by domain aspect](#modules-by-domain-aspect) to locate a change. Use the maps below to find its callers and dependencies. The [runtime diagram](#runtime-and-data-flow) follows a quilt through the application.

**An arrow means the source module directly imports the destination module.** These maps show selected paths through the 98 modules in [`js/`](js/). The [page](index.html) loads `app.js`. The [service worker](sw.js) runs separately and caches the page, scripts and styles. The two browser databases hold the active project and the independent My blocks library.

### Application, editing and storage

```mermaid
flowchart TD
    app["app.js"] --> editor["editor.js"]
    app --> block_studio["block-studio.js"]
    app --> store["store.js"]
    app --> ui["ui.js"]
    block_picker["block-picker.js"] --> ui
    pattern_import["pattern-import.js"] --> ui
    app --> cutting_guide["cutting-guide.js"]
    editor --> quilt_edits["quilt-edits.js"]
    block_studio --> quilt_edits
    block_studio --> block_draft["block-draft.js"]
    block_studio --> saved_blocks["saved-blocks.js"]
    saved_blocks --> block_library["block-library.js"]
    saved_blocks --> fabric_assets["fabric-assets.js"]
    fabric_assets --> project_files
    block_draft --> grid_edits["grid-edits.js"]
    grid_edits --> edit_core["edit-core.js"]
    quilt_edits --> edit_core
    quilt_edits --> store
    edit_core --> record_checks["record-checks.js"]
    edit_core --> record_values["record-values.js"]
    project_history["project-history.js"] --> record_values
    block_draft --> draft_units["draft-units.js"]
    store --> project_history
    store --> project_files["project-files.js"]
    store --> project_persistence["project-persistence.js"]
    project_persistence --> reload_checkpoint["reload-checkpoint.js"]
    project_files --> layout["layout.js"]
    cutting_guide --> cutting_page["cutting-page.js"]
    cutting_page --> production["production.js"]
```

A draft can update the current quilt through `quilt-edits.js` or become a separate library entry through `saved-blocks.js`. Undo belongs to the active project. Removing a library entry leaves copies already placed in quilts intact.

### Blocks, sashing and quilt size

```mermaid
flowchart TD
    block_picker["block-picker.js"] --> block_library["block-library.js"]
    arrange_blocks["arrange-blocks.js"] --> grid_edits["grid-edits.js"]
    block_library --> patch_library["patch-library.js"]
    grid_edits --> patch_library
    arrange_blocks --> block_picker
    feature_dialog --> block_picker
    patch_library --> layout["layout.js"]
    feature_dialog["feature-dialog.js"] --> feature_block["feature-block.js"]
    feature_block --> grid_edits
    target_dialog["target-dialog.js"] --> target_size["target-size.js"]
    target_size --> grid_edits
    block_library --> project_files["project-files.js"]
    border_dialog["border-dialog.js"] --> pieced_borders["pieced-borders.js"]
    border_dialog --> border_pattern
    pieced_borders --> borders["borders.js"]
    target_size --> borders
    target_size --> laying
    borders --> laying
    grid_edits --> laying
    target_size --> blocks["blocks.js"]
    grid_edits --> mixed_grids["mixed-grids.js"]
    blocks --> mixed_grids
    borders --> mixed_grids
    grid_edits --> grid_cells["grid-cells.js"]
    mixed_grids --> grid_cells
    blocks --> block_construction["block-construction.js"]
    block_construction --> compound_joins["compound-joins.js"]
    block_construction --> unit_geometry["unit-geometry.js"]
    compound_joins --> unit_geometry
    block_construction --> draft_units["draft-units.js"]
    project_files --> layout_checks["layout-checks.js"]
    layout_checks --> block_construction
    mixed_grids --> layout
    layout --> block_math["block-math.js"]
    block_math --> orientation["orientation.js"]
    block_construction --> orientation
    quilt_edits["quilt-edits.js"] --> orientation
    orientation --> geometry["geometry.js"]
    layout --> laying["laying.js"]
    laying --> border_pattern["border-pattern.js"]
```

The inspector asks each tool whether it can use a complete linked grid. A feature replaces cells inside the existing frame. Finished-size search can adjust only plain borders. Both tools use the centre and spacing from `gridEdits.completeGrid`.

A stored block definition describes one design. Each grid cell gives a copy its pose and patch IDs. A feature covers several cells. Sashing fills the remaining spaces. The same `layout.js` placements supply the drawing and the production calculation. The [pieced-border patterns](js/border-pattern.js) supply style choices and assembly labels. Instructions for sewing each technique remain in [assembly views](js/assembly-views.js).

### Cutting, purchasing and assembly

```mermaid
flowchart TD
    cutting_page["cutting-page.js"] --> production["production.js"]
    cutting_page --> cutting_views["cutting-views.js"]
    cutting_page --> cut_instructions["cut-instructions.js"]
    cutting_views --> cut_instructions
    cutting_views --> purchase_views["purchase-views.js"]
    purchase_views --> guide_materials["guide-materials.js"]
    cutting_views --> allocation_views["allocation-views.js"]
    allocation_views --> guide_materials
    cut_instructions --> sewing_instructions["sewing-instructions.js"]
    cutting_views --> assembly_views["assembly-views.js"]
    assembly_views --> assembly_plan["assembly-plan.js"]
    assembly_views --> draft_assembly["draft-assembly.js"]
    draft_assembly --> draft_units["draft-units.js"]
    draft_assembly --> compound_assembly["compound-assembly.js"]
    compound_assembly --> compound_joins["compound-joins.js"]
    draft_assembly --> cut_allocation
    production --> assembly_plan
    production --> quilt_checks["quilt-checks.js"]
    quilt_checks --> patch_contact["patch-contact.js"]
    patch_contact --> geometry["geometry.js"]
    patch_contact --> measurements["measurements.js"]
    production --> production_cuts["production-cuts.js"]
    production --> guide_materials["guide-materials.js"]
    production --> template_plan["template-plan.js"]
    assembly_plan --> section_assembly["section-assembly.js"]
    assembly_plan --> border_assembly["border-assembly.js"]
    assembly_plan --> cut_allocation["cut-allocation.js"]
    production_cuts --> layout["layout.js"]
    yardage --> layout
    production_cuts --> edge_fit["edge-fit.js"]
    production_cuts --> cut_plan["cut-plan.js"]
    production_cuts --> yardage["yardage.js"]
    guide_materials --> yardage
    yardage --> fabric_stock["fabric-stock.js"]
    cut_templates --> fabric_stock
    edge_fit --> template_plan
    assembly_views --> border_pattern["border-pattern.js"]
    edge_fit --> angled_fit["angled-fit.js"]
    edge_fit --> border_fit["border-fit.js"]
    cut_plan --> unit_geometry["unit-geometry.js"]
    edge_fit --> unit_geometry
    edge_fit --> unit_membership["unit-membership.js"]
    cut_plan --> unit_membership
    cut_plan --> cut_recipes["cut-recipes.js"]
    cut_recipes --> cut_triangles["cut-triangles.js"]
    cut_recipes --> cut_templates["cut-templates.js"]
    cut_plan --> cut_templates
    template_plan --> cut_templates
    cut_templates --> orientation["orientation.js"]
    cut_triangles --> orientation
    cut_allocation --> cut_triangles
    draft_assembly --> orientation
```

For example, a wrong strip count starts in `yardage.js`. A correct strip count sent to the wrong block points to `cut-allocation.js`. For a wrong join measurement, compare the sewn result in `edge-fit.js` with the checkpoints from `assembly-plan.js` and `section-assembly.js` before changing the diagram.

## Modules by domain aspect

Each module has one primary home below. **Bold module links** identify the 34 modules reached from `production.js`, including the entry itself. They calculate a packet from a project snapshot without importing the active store, editor, sample catalogue or browser views. The [test manifest](scripts/module-manifest.mjs) groups files by test environment, so a quilting task can span several of its groups.

[Quilt construction](#quilt-construction) · [Cutting, sewing and purchases](#cutting-sewing-and-purchases) · [Editing and project storage](#editing-and-project-storage) · [Application and example content](#application-and-example-content)

### Quilt construction

| Domain aspect | Module | Responsibility |
| --- | --- | --- |
| Geometry and measurements | **[`geometry.js`](js/geometry.js)** | Build outlines, transform points and measure placed shapes |
|  | **[`shape-labels.js`](js/shape-labels.js)** | Name shapes and label their dimensions |
|  | **[`measurements.js`](js/measurements.js)** | Convert finished and unfinished measurements and round ruler cuts |
|  | **[`orientation.js`](js/orientation.js)** | Compose and invert turns and reflections, transform offsets and resolve nested chart mirrors |
|  | **[`block-math.js`](js/block-math.js)** | Calculate grid geometry, block poses and setting triangles |
| Placement and coverage | **[`layout.js`](js/layout.js)** | Derive placements, patch IDs and drawing order from the construction tree |
|  | **[`laying.js`](js/laying.js)** | Measure grid spans, count sashing and place patches, strips and border layers |
|  | **[`mixed-grids.js`](js/mixed-grids.js)** | Join adjacent grids and check fit, pose, placement IDs and feature coverage |
|  | **[`grid-cells.js`](js/grid-cells.js)** | Resolve each occupant and distinguish a local block reference from a library snapshot |
|  | [`compound-joins.js`](js/compound-joins.js) | Build and validate rectangular rows and vertical stacks from local sewing units |
|  | [`block-construction.js`](js/block-construction.js) | Create sewing units when authoring a block and check their geometry on read and edit |
|  | **[`quilt-checks.js`](js/quilt-checks.js)** | Detect uncovered areas, overlaps and patches outside the top |
|  | **[`patch-contact.js`](js/patch-contact.js)** | Measure contact between placed patches using straight sides, disks and circular cutouts |
| Drafting and reusing blocks | [`draft-units.js`](js/draft-units.js) | Read saved square and triangle units and provide patch poses to the block designer and assembly diagrams |
|  | [`block-draft.js`](js/block-draft.js) | Convert squares, half-square triangles and hourglasses into editable definitions |
|  | [`block-studio.js`](js/block-studio.js) | Paint a draft, save a variation or update linked copies |
|  | [`patch-library.js`](js/patch-library.js) | Match copied shapes, fabrics and definitions to the destination quilt |
|  | [`block-library.js`](js/block-library.js) | Extract a complete block from a selection, sample or project file |
|  | [`block-picker.js`](js/block-picker.js) | Browse, preview, download and place library entries |
|  | [`saved-blocks.js`](js/saved-blocks.js) | Persist My blocks independently of the open project |
| Repeats and mixed layouts | [`blocks.js`](js/blocks.js) | Repeat a definition, change the grid or unlink copies |
|  | [`grid-edits.js`](js/grid-edits.js) | Place, move, swap, fill and replace linked cells |
|  | [`arrange-blocks.js`](js/arrange-blocks.js) | Choose cells and preview arrangement changes |
|  | [`feature-block.js`](js/feature-block.js) | Fit one design across multiple cells and optionally add a frame |
|  | [`feature-dialog.js`](js/feature-dialog.js) | Choose the feature footprint and preview displaced blocks |
| Sashing and borders | [`borders.js`](js/borders.js) | Add, replace, remove or unlink sashing and plain borders |
|  | **[`border-pattern.js`](js/border-pattern.js)** | Calculate repeat counts, units, corners and shortfalls |
|  | [`pieced-borders.js`](js/pieced-borders.js) | Construct a border layer from a chosen repeat |
|  | [`border-dialog.js`](js/border-dialog.js) | Preview the pattern, direction and corner fabrics |
| Finished size | [`resize-design.js`](js/resize-design.js) | Scale the design and preview its cut dimensions |
|  | [`target-size.js`](js/target-size.js) | Search block counts, sashing and border widths for a target |
|  | [`target-dialog.js`](js/target-dialog.js) | Compare proposed layouts and material changes |

### Cutting, sewing and purchases

| Domain aspect | Module | Responsibility |
| --- | --- | --- |
| Production planning | **[`production.js`](js/production.js)** | Build the complete guide for a project snapshot |
|  | **[`production-cuts.js`](js/production-cuts.js)** | Share cut, fit and stock calculations with previews |
|  | **[`unit-geometry.js`](js/unit-geometry.js)** | Recognize sewn triangle units using their placed outlines and common seams |
|  | **[`border-fit.js`](js/border-fit.js)** | Check pressed side strips, ends, mitres and pieced layers against their inner top |
|  | **[`angled-fit.js`](js/angled-fit.js)** | Recover pressed sides from angled cuts and project their outlines onto common seam lines |
|  | **[`edge-fit.js`](js/edge-fit.js)** | Compare sewn lengths and report verified, mismatched or unmeasured dimensions |
|  | **[`unit-membership.js`](js/unit-membership.js)** | Resolve each part of a sewing unit to one physical patch in one placement |
| Cutting techniques | **[`cut-plan.js`](js/cut-plan.js)** | Group patch cuts and sewing units across the quilt |
|  | **[`cut-measures.js`](js/cut-measures.js)** | Measure outlines and check ruler tolerances and print orientation |
|  | **[`cut-recipes.js`](js/cut-recipes.js)** | Select straight, angled, directional or template cuts |
|  | **[`cut-triangles.js`](js/cut-triangles.js)** | Determine starting squares, yields and grain on exposed triangle edges |
|  | **[`cut-templates.js`](js/cut-templates.js)** | Construct seam outlines and grain lines |
| Fabric and yardage | **[`fabric-stock.js`](js/fabric-stock.js)** | Supply usable widths, precut sizes and blank fit to templates and yardage |
|  | **[`yardage.js`](js/yardage.js)** | Plan strips, join trims, precuts, purchase increments, backing, batting and binding |
|  | **[`guide-materials.js`](js/guide-materials.js)** | Compare stock on hand with requirements and purchases |
|  | **[`cut-allocation.js`](js/cut-allocation.js)** | Trace grouped cuts to physical patches and border strips |
|  | **[`guide-fields.js`](js/guide-fields.js)** | Share fabric labels, placed outlines and strip measurements |
| Assembly | **[`assembly-plan.js`](js/assembly-plan.js)** | Plan block orientation, rows, sashing and unfinished checkpoints |
|  | **[`section-assembly.js`](js/section-assembly.js)** | Partition a feature layout, identify frames and order joins |
|  | **[`border-assembly.js`](js/border-assembly.js)** | Describe the actual fabric sequence and construction of pieced borders |
|  | [`compound-assembly.js`](js/compound-assembly.js) | Describe each recorded row, stack, orientation and cut reference for a placed block |
|  | [`draft-assembly.js`](js/draft-assembly.js) | Resolve placed cores and cuts once for both chart types and draw gridded units |
|  | [`sewing-instructions.js`](js/sewing-instructions.js) | Write sewing steps for the chosen cutting method |
| Production packet | [`cutting-guide.js`](js/cutting-guide.js) | Control the guide dialog, settings and print actions |
|  | [`cutting-page.js`](js/cutting-page.js) | Connect the calculated guide to progress, stock and page views |
|  | [`cutting-views.js`](js/cutting-views.js) | Compose the screen and printed packet from the same guide |
|  | [`cut-instructions.js`](js/cut-instructions.js) | Describe cuts, joins, trims and sewing for the guide and inspector |
|  | [`purchase-views.js`](js/purchase-views.js) | Present fabric requirements, finishing supplies, on-hand stock and the shopping list |
|  | [`cutting-svg.js`](js/cutting-svg.js) | Draw scaled cuts and strip diagrams |
|  | [`allocation-views.js`](js/allocation-views.js) | Display cut destinations and subcut instructions |
|  | [`assembly-views.js`](js/assembly-views.js) | Draw the assembly diagrams and display checkpoints |
|  | [`cutting-charts.js`](js/cutting-charts.js) | Display and print cutting reference tables |
| Templates and export | **[`template-plan.js`](js/template-plan.js)** | Decide which templates fit and where to place them |
|  | [`cutting-templates.js`](js/cutting-templates.js) | Render full-size pages and the calibration square |
|  | [`print-area.js`](js/print-area.js) | Prepare and clear the shared browser print area |
|  | [`export.js`](js/export.js) | Download quilt and block files and render pictures for printing or export |

### Editing and project storage

| Domain aspect | Module | Responsibility |
| --- | --- | --- |
| Applying changes | [`edit-core.js`](js/edit-core.js) | Build and validate proposals and derive preview layouts |
|  | [`quilt-edits.js`](js/quilt-edits.js) | Apply design changes and handle copying, pasting and fabric assignment |
|  | [`layout-dialog.js`](js/layout-dialog.js) | Compare layouts and manage Apply and Cancel |
|  | [`quilt-tools.js`](js/quilt-tools.js) | Collect sizes and choices for repeat, border, sashing and resize tools |
|  | [`paste-preview.js`](js/paste-preview.js) | Preview a copied selection in its new quilt |
| Project history and saves | [`record-values.js`](js/record-values.js) | Compare structured project values and identify the design revision behind an edit |
|  | [`store.js`](js/store.js) | Own the active quilt, check proposal revisions and notify observers |
|  | [`project-history.js`](js/project-history.js) | Record undo and redo snapshots and enforce layout locks |
|  | [`project-persistence.js`](js/project-persistence.js) | Coordinate IndexedDB transactions, pending writes and revision checks |
|  | [`reload-checkpoint.js`](js/reload-checkpoint.js) | Hold one tab-local project during reload and check ownership before removing it |
|  | [`storage-status.js`](js/storage-status.js) | Display save failures, storage use and recovery choices |
| Quilt files and validation | [`project-files.js`](js/project-files.js) | Read and write Format 3 projects and browser records |
|  | **[`record-checks.js`](js/record-checks.js)** | Validate and normalize pieces, fabrics, shapes and settings |
|  | [`layout-checks.js`](js/layout-checks.js) | Validate the saved construction tree and its links |
| Canvas, fabric and drawing | [`editor.js`](js/editor.js) | Handle selection, gestures, snapping and transformations |
|  | [`editor-stage.js`](js/editor-stage.js) | Draw the SVG canvas, overlays, viewport and value view |
|  | [`inspector.js`](js/inspector.js) | Present quilt, placement and fabric controls |
|  | [`builder.js`](js/builder.js) | Draw or edit basic and freeform shapes |
|  | [`pattern-import.js`](js/pattern-import.js) | Convert an image grid into editable shapes and colours |
|  | [`colour-picker.js`](js/colour-picker.js) | Select colours and edit swatches |
|  | [`fabric-assets.js`](js/fabric-assets.js) | Decode fabric images and release temporary URLs |

### Application and example content

| Domain aspect | Module | Responsibility |
| --- | --- | --- |
| Startup and shared controls | [`app.js`](js/app.js) | Start the application and connect keyboard, toolbar and mobile controls |
|  | [`ui.js`](js/ui.js) | Share file request checks, SVG elements, dialogs, swatches and worker update status |
|  | [`markup.js`](js/markup.js) | Escape values inserted into HTML and SVG |
| Samples and demonstrations | [`samples.js`](js/samples.js) | Generate starter fabric prints |
|  | [`sample-quilt-files.js`](js/sample-quilt-files.js) | Supply generated sample projects and catalogue metadata offline |
|  | [`sample-quilts.js`](js/sample-quilts.js) | Prepare sample facts, thumbnails and project edits |
|  | [`sample-picker.js`](js/sample-picker.js) | Browse and load sample quilts |
|  | [`block-layouts.js`](js/block-layouts.js) | Build the mixed sampler, define its download sizes and suggest a free location for a block |
|  | [`square-cubes.js`](js/square-cubes.js) | Construct the Tumbling Cubes repeat and its example quilt |

## Runtime and data flow

The diagram follows one project from opening a file through printing and saving. See [the calculation](js/production.js) for the production result and [the store](js/store.js) for edits.

```mermaid
flowchart TD
    File["Format 3 file or browser autosave"] --> Read["Record and layout checks"]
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

The recovery script in [index.html](index.html) imports [app.js](js/app.js) through the release map and awaits `boot()`. While the editor is inert, a failed import, missing export or rejected boot opens a native modal containing Retry. Retrying reloads the page without clearing caches or project data.

[App startup](js/app.js) is the one browser entry point. Each module names its dependencies in relative imports. The generated import map in [index.html](index.html) stamps every dependency for the same release, even when a file imports another file several levels down. The [service worker](sw.js) fetches and caches scripts and styles under those same stamped URLs, so a module keeps its release URL offline. The [manifest](scripts/module-manifest.mjs) groups modules for tests. Only the browser test fixtures expose the old `Q` namespace.

## Blocks, grids and edits

A block definition owns local parts and optional sewing units. Each unit references parts by ID. A definition with no recorded construction stays freeform when saved, opened or pasted. Drafting and grouping a new selection can create units. Editing a part that breaks the geometry invalidates its construction. A saved file claiming an impossible relationship is refused.

**Definition and placement.** A definition owns each part’s local position, turn and reflections. The cell owns the copy’s orientation. [Orientation](js/orientation.js) applies the local mirrors before the clockwise turn. `compose(copy, part)` expresses the part in the quilt. A mirrored copy reverses the part’s turn. The inverse takes an edit back to the definition. The two flip flags stay separate because the print follows the turn. A nested chart uses the core’s axes for the mirror and reserves the final block turn for placement.

**Physical measurements.** [Layout](js/layout.js) resolves the stored coordinates of a selection or a whole design through `placedGeometry`. Its `view()` pairs those positions with the exact top dimensions. A proposed edit can replace one axis without losing the precision of the other. Its `bounds()` can include a complete linked frame. Its `readable()` measures only patches whose outlines survive cleanup at their placed scale. Repeat, the border tools and the finishing estimate use this distinction. [Production cuts](js/production-cuts.js) resolves the placement before calculating cuts and sewn fit and shares it with perimeter and quilt checks.

**Patch overlap.** [Quilt checks](js/quilt-checks.js) use the analytic bounds from [geometry](js/geometry.js) to find pairs that might overlap. Both the placement preview and the production guide use [patch contact](js/patch-contact.js) to measure those pairs. The guide reports a stack separately. A proposed placement also needs to detect a stack against an existing patch.

A quarter circle is the part of its placed square inside a disk. A Drunkard’s Path piece is the part outside the disk at the cutout corner. The contact calculation intersects the square frames, clips straight edges to the circles and includes circle crossings and arc extrema. It checks the narrowest width against 0.01″. The number of vertices used to draw the curves has no role in this test.

For a cutout, a separating tangent keeps a convex region on the fabric side of the circle. The calculation uses the surviving corners and crossings to bound that region. When a single tangent is inconclusive, it narrows the range of possible tangent directions. A relaxed bound can rule out a region. Only contact at an actual tangent can establish overlap. Straight concave outlines can split into several thin parts, so the existing mean thickness check also counts their combined area after subtracting the cutout.


[Group edits](js/quilt-edits.js) measure a linked selection from its source positions. [Part conversion](js/block-math.js) transforms only the displacement into local coordinates. Turning about a patch’s centre leaves the exact centre intact. Reflecting a complete hourglass reverses the clockwise order of its four triangles, preserving the first ID and checking the resulting geometry again.

The [cell record](js/grid-cells.js) has the same four variants in memory, in a project file and in browser storage. Every linked instance owns its definition ID, pose and map of part IDs to physical patch IDs. The grid default supplies spacing and the design for new copies. Deleting the default promotes a compatible surviving placement. A plain patch, independent group or empty cell has no linked definition. A separate placement intent distinguishes local references from imported snapshots.

[DesignScale](js/measurements.js) scales dimensions and local positions together. Derive the next ratio from the measured width across all layers. Round the displayed quilt size once. Stock rounding, trim targets and seam allowances belong to the production calculation.

[New copies](js/edit-core.js) map part IDs to fresh physical IDs in drawing order. A saved block carries its own order. For a local design, use the first matching linked cell in the destination grid, then the first matching cell elsewhere in the quilt. The definition supplies the fallback if no copy survives. Replacing a cell retains its drawing positions relative to unrelated patches.

A project holds shape and fabric libraries plus a construction tree made of `blocks`, `layout` and `order`. The centre contains loose pieces and grids. Border layers surround the centre. A linked cell connects a definition's local part IDs to the visible patch IDs for that copy. Plain cells and unlinked pieces can share the same grid. [Layout view](js/layout.js) derives the flat pieces, generated shapes and quilt dimensions used by the editor and production calculations.

- **Reuse across projects.** [Block library](js/block-library.js) reads a source project without replacing the current one. A captured block carries its shapes, fabrics and placement. [Patch library](js/patch-library.js) and the paste code resolve them against the destination. A saved block is an independent snapshot. Placing it over the same design restores its part order within that copy’s existing drawing slots. A local design ID carries no explicit order or pose. Editing the source quilt later leaves the destination intact.
- **Edit linked copies.** [Block drafts](js/block-draft.js) match each square, half-square triangle or hourglass to its original unit. Surviving parts keep their IDs, cut policy and drawing positions. A member with the same fabric and orientation also keeps its print settings. [Grid edits](js/grid-edits.js) assign new physical IDs only to replacement parts and insert them at the old unit’s positions in each copy. Changing the number of divisions replaces the whole block interior. Saving a variation leaves existing copies unchanged.
- **Mix designs.** [Mixed grids](js/mixed-grids.js) can combine compatible rectangular placements. A mixed grid occupies one record. Each saved copy names its own definition. A real join retains every definition still referenced by a default or a cell. A temporary assembly join uses the original definition numbering so that two blocks with the same name keep their cutting-list references.

[Grid geometry](js/laying.js) keeps the exact extent when checking a saved layout. When an edit sets the centre size, it rounds each full span once. A span contains all the cells and one fewer gap than cells. The sashing editor, finished-size solver and file preflight use `sashingCount` without allocating any strips. File preflight subtracts the seams inside a valid spanning feature with cornerstones. Tests compare these counts with the strips actually placed. Detaching borders keeps the calculated centres. [Geometry](js/geometry.js) derives measurement outlines from typed dimensions or custom vertices so that drawing precision cannot change the size of a repeated block.

[Layout](js/layout.js) keeps a view with its live layout object. It also reuses up to 64 recent generated outlines and four combinations of shapes per source library. Exact dimensions distinguish outlines with the same rounded display ID. An evicted preview can be rebuilt from the document. Cache eviction leaves active and undo views intact.

[Shape promotion](js/edit-core.js) reuses a generated shape only when its type, parameters and points all agree. This applies to sample and picture imports, frames, repeats and unlinking. A drawn outline can look like a triangle cut from a square while requiring a template. Only explicitly drawn shapes use outline matching. Typed and drawn rectangles share the same rule for `exactCut`, including cuts aligned to a directional print.

The [edit validator](js/edit-core.js) and [record reader](js/layout-checks.js) share [definition identities, part references and library checks](js/record-checks.js) as well as grid membership, feature coverage, slot keys and drawing order. A complete order cannot legitimize a patch assigned to an unknown strip location. The edit also compares the visible IDs with that order. Reject new invalid poses, print transforms and missing image dimensions before publishing a change. The reader can still recover damaged saved values.

[Record comparisons](js/record-values.js) preserve the order of arrays and ignore the order of object properties. The layout lock compares positions, drawing order and referenced shapes while allowing fabric-only edits. Only reconciliation of detached records in [the patch library](js/patch-library.js) can disregard an incoming record ID when matching equivalent materials, shapes or blocks. For saved blocks only, allow arithmetic noise in scaled width, height, part positions and scale. Keep part IDs, order, cut policy, construction, fabrics and print placement exact.

The [layout dialog](js/layout-dialog.js) prepares and compares proposed feature blocks, pieced borders and finished sizes. Invalid choices clear the proposed result and disable Apply. Arrange blocks uses the same validation with an interactive grid.

A tool builds a proposal with `editCore.changeWith` against the current design revision. `editCore.prepare` validates a candidate for preview. When the user chooses Apply, `quiltEdits.applyChange` goes through the store. It checks the layout lock and revision before preparing and publishing the new design. A temporary mixed grid keeps its starting revision when a tool copies the project. That revision stays out of the saved file. A rejected proposal changes neither history nor storage. Opening a project, undoing, redoing or changing a design invalidates older proposals. Checking a cutting row leaves the design revision alone. A paste resolves its temporary shapes and fabrics first and then binds the proposal to the destination quilt.

[Selection edits](js/quilt-edits.js) use physical patch IDs for membership and the quilt's order for drawing. A strip and its cornerstones belong to the same sashing group. The inspector counts those slots separately from linked block parts. A batch validates each affected group together. [Block edits](js/blocks.js) collect repeated writes by definition and part before rebuilding the parts list. Detaching whole grids promotes their shapes in one proposal and keeps the original drawing order.

The [sample catalogue](samples/index.json) supplies finished repeat widths, any on-point extraction and the default feature design. A continuous field can omit a rectangular repeat by specifying `block: null`. The [sampler recipe](samples/sampler.json) selects nine library placements and a source fabric ID for each frame role. The picker and generator use the same [sampler frames](js/block-layouts.js) for the finished size, border and sashing. The generator builds the library, verifies each finished side and reopens the downloads before replacing the offline bundle. Tests compare the downloads with the published example files.

## From a patch to a production packet

Call `production.build(project)` for the complete result. It includes fabric rows, strip allocations, assembly, finishing supplies, checks and the verified sewn size when one can be established. The inspector and resize preview can request only the relevant stages from [production cuts](js/production-cuts.js). Each sewn unit retains the IDs of the patches it consumes on one top, independently of the number of copies and batch spares.

The result carries `asCut` separately from the list of warnings. Suppressing a message cannot change the expected width of a row. Where the cuts do not prove a full top size, the result leaves that field empty. The [module check](scripts/check-module-dag.mjs) rejects dependencies from production into storage, sample data or rendering.

### Cutting and sewing

[Geometry](js/geometry.js) reconstructs typed outlines and analytical curves from their parameters. Drawn shapes retain their vertices. For curved patches, `pieceWorldBounds` measures the extrema of the transformed arcs, including points between preview vertices. Selection bounds, grid snapping, overhang warnings and finishing estimates use those same extrema. Apply cleanup tolerances in placed inches. Cache a cleaned outline by shape and scale. Compute ruler dimensions, blanks and stock capacity before any display rounding. A half hexagon uses the purchased strip height for yardage and its trimmed height and long edge for cutting.

[Template identity](js/cut-templates.js) includes the sewing and cutting paths, arc direction, and registration notches. [Production](js/production.js) includes that identity in progress keys. A curve and straight segments connecting its samples therefore receive separate drawings and cut marks.

The layout view keys generated shapes by exact dimensions and construction flags. A display label cannot determine which recipe to use. [Measurements](js/measurements.js) keeps the precision of a single drawn coordinate separate from the allowance for aligning several joined edges. A single rounded position can extend half a drawing step past the canvas. Backing uses the canvas edge in that case and includes larger overhangs.

Rectangles, mitred strips and templates all use `measurements.stockSize` to round outward from exact stock dimensions. Directional lookups use the normalized print angle. Each grouped template key includes its stock dimensions, even when there is only one drawing. Free templates normalize the axes. If the stock dimensions differ, only a congruent rotated or mirrored free outline can share a drawing. A directional print keeps its own axes. The common grain fixes the cutting orientation. When no grain is required, the choice among congruent paper frames depends on fit and dimensions and remains stable across changes in drawing order. The stock planner and template selector use [the same precut limits](js/fabric-stock.js). Mirror symmetry uses the original typed geometry or actual drawn outline. A precise manual pattern needs scaled dimensions or the sewing-line coordinates of a simple polygon with at most eight corners. A template that cannot print and lacks sufficient drafting information prevents size certification.

[Cut recipes](js/cut-recipes.js) describe ruler cuts, diagonal cuts, strips and templates. [Cut plan](js/cut-plan.js) groups compatible patches and recognizes units that can be sewn together. The selected method determines starting shapes, batch counts, spares and trim instructions. A geometric triangle in the quilt may use a share of a larger starting square. When the inspector measures a shared template, it excludes the patches already assigned to sewing units across the quilt. Only the remaining outlines determine the grain and blank size.

**Finished size** is the dimension after assembly. **Unfinished size** includes the two outer seam allowances. **Starting cut** may be larger to allow rounding or trimming. A 12″ finished block with a ¼″ seam should measure 12½″ before joining. With a ⅜″ seam it should measure 12¾″. Inside that block every join consumes two seam allowances.

A typed finished width or height changes the canvas. Subtract the two border spans at full precision. Only remove floating-point subtraction noise. The displayed centre measurement must never feed the next border, progress key or fabric purchase.

[Layout](js/layout.js) resolves the same source positions for unlinking in centre coordinates and snapping in quilt coordinates. At the start of a drag the [editor](js/editor.js) computes both sets of snap points from those positions and the design outlines. [Quilt edits](js/quilt-edits.js) preserve the aligned displacement through preview and release. Free pointer movement still rounds the displacement to drawing precision.

The [typed measurement rules](js/measurements.js) allow measurements within 0.005″ of a ruler eighth to snap to that mark where applicable. A rounded rectangle requiring an exact trim carries a target in its recipe. On-point setting triangles and pieced-border patches carry `exactCut` through unlinking, copying, saving and reuse in a block. Block Studio retains this policy for each surviving part. A replacement unit fills the same exact cell. A new grid starts with ordinary ruler cuts. The same library shape can still be rounded normally elsewhere. [Border sizes](js/laying.js) retain full intermediate dimensions for every layer so proportional scaling preserves whole repeats. [Edge fit](js/edge-fit.js) checks the accumulated length of adjoining runs. A uniform repeat can supply a size from untrimmed cuts. Other top measurements require consistent opposing runs and supporting units. [Border fit](js/border-fit.js) checks the two pressed sides against the inner height, both ends against the extended width, and every layer against the layer inside it. A difference between the measured strips and their design can change the checkpoints and backing estimate without rescaling the centre. A centre patch extending into a border prevents certification. An unresolved mismatch needs a visible warning. Preserve the distinction between the design target and the measured edge in the inspector, guide and assembly plan.

For squares and rectangles the physical direction of the edge after mirroring and rotation determines whether the trim must retain exact dimensions. This includes a square drawn on point in its own local coordinates. A square instruction requires both equal stock sides and equal sewing targets. Setting triangles keep their block diagonal. For a diamond with finished side `a`, acute angle `θ` and seam `s`, the perpendicular cutting width on both axes is `a × sin(θ) + 2s`. A diamond by diagonals, one by side and angle, and an equal-sided parallelogram share this calculation. A directional print still distinguishes opposite slants. [Strip recipes](js/cut-recipes.js) round stock outward for purchasing. Capacity and strip diagrams use the trimmed height for the first angled cut and the perpendicular slice width for each subsequent cut. [Template planning](js/template-plan.js) groups printable gauges by trim width and references the affected rows. A parallelogram with base `b` requires perpendicular spacing `b × sin(θ) + 2s`, independently of the strip height. Separate gauges can set these two measurements.

Before measuring a template as a rectangle, [edge fit](js/edge-fit.js) requires all four distinct corners to match its bounding box. For stitch-and-flip units, each clipped edge of the base must meet one triangle at both endpoints. Its legs must match the cutting recipe and run along the boundary. A batch suggestion alone cannot establish the finished size. The block preview and cutting packet use the same `sewnSize` status and display the measurement warning for unmeasured layouts.

When rectangular units leave patches unaccounted for, [angled fit](js/angled-fit.js) projects the pressed edges and the reversed centre boundary onto lines at multiples of 15°. It checks each cut against its placed outline. For a half hexagon it reconstructs the two sloping edges from the trimmed strip height and both flats from the long-edge spacing and seam allowance. [Edge fit](js/edge-fit.js) compares opposing runs between common endpoints, including one long edge joined to several shorter ones. At shared endpoints, the difference between the two accumulated sewn lengths gives the drift. The range of that drift measures the worst mismatch between any two shared endpoints, even if the ends of the row align. Gaps and overlapping pieces interrupt the run. Every interior seam and all four outer runs must agree within the existing 0.0005″ join tolerance. The same projection checks individual pressed units, the centre and the four runs between the corners of each pieced layer. Each frame accounts for its patches exactly once. The corners must fill their own squares. The verified centre then enters the same layer checks as a rectangular grid. Unsupported directions, curves, gaps or ambiguous overlaps leave the centre uncertified. A loose layout gets a centre checkpoint without inferred block rows.

For example, a Star drawn at 36.03″ can produce 3″ and 6″ finished squares after snapping. A cut-first plan may have triangles interrupting every outer edge. In that case the app warns about the smaller patches without predicting a complete sewn size. Make a test block before cutting the rest.

### Yardage and stock

[Unit geometry](js/unit-geometry.js) resolves the physical endpoints before batching. For half-square triangles each partner must uniquely prefer the other. Freeze the choices before assigning any cuts. A tied seam or competing claims on one patch leave it loose. [Cutting charts](js/cutting-charts.js), the [inspector cutting line](js/cut-instructions.js) and the production calculation use the same precise placements. The drawing order controls which fabric is on top.

[Fabric stock](js/fabric-stock.js) applies the stock tolerance once, in inches, to the available width or required span before division. This keeps accepted arithmetic noise independent of strip width. Joining loss, angled lead-in and purchasing increments remain properties of the technique. The stock tolerance is separate from ruler rounding and finished seam verification.

An assigned binding row carries its plan from [yardage](js/yardage.js) into finishing and the stock summary. Binding in an assigned fat quarter uses its usable length even when full-width yardage is available elsewhere.

[The production calculation](js/production.js) supplies each fabric's rows to [yardage](js/yardage.js). The planner accounts for usable width, directional fabric, precut dimensions, reusable strip ends and any required joins. Mitred joins need clearance at both ends after redistribution. A precut that cannot supply that length triggers a new estimate for the whole fabric by the yard. A free print can be turned down the bolt. An impossible directional cut carries a warning.

[Template cutting](js/cut-templates.js) resolves matching pieces and their shared grain before allocating stock. The blank must contain the cutting line aligned with the grain arrow. A directional print fixes the axes. Without a shared arrow, the printed orientation determines the blank. The inspector uses the same group as the complete guide. Paper dimensions remain in the drawing's axes. For equal stock, prefer a drawing that fits the printable area. A stable ID breaks remaining ties for the paper drawing. Each outline contributes every matching rotation in the required hand. A shared arrow must be an actual bearing that fits every copy within half a degree, allowing a quarter turn for crossgrain. [Perimeter advice](js/cut-triangles.js) compares exposed triangle edges with the allocated cut or print direction. It checks the physical outline after cleanup, including a three-cornered patch entered with an extra point. When a template must be drawn by hand, the same planned turn applies to a typed shape and a point-by-point outline. Both directions identify the cutting row if alignment matters. Neither typed dimensions nor sewing-line points locate a clipped tip. When the drawing cannot be printed, [template planning](js/template-plan.js) requires a full-size pattern for that cut and the finished size remains unmeasured.

[Yardage](js/yardage.js) packs whole strips into precuts from widest to narrowest. Each strip goes into the first open piece with room. The plan compares separate and shared counts before adding the fat-quarter waste allowance. When rows share stock, [production](js/production.js) uses the same strip order for the guide and print packet, including assigned binding. Sorting preserves the order of equal-width strips so that saved ends always follow their sources. Cut references are assigned after sorting.

Each donor row has one ordered list of transfers. A recipient records the source strip and may give its own remaining fabric to another row. References follow the final cut order. [Screen and print](js/cutting-views.js) build one fabric lookup and diagram scale per packet. Neither becomes part of the project.

The stock plan records whether a pieced strip needs trimming at one end or equally at both ends. [Cutting instructions](js/cut-instructions.js) render that decision in the guide and allocation table. The border editor and production recipes use [the same stock rounding](js/measurements.js). A mitred strip retains its full width before the seam allowance is added and the blank is rounded up.

[Cut allocation](js/cut-allocation.js) supplies the physical cut reference and directional print angle for sashing, cornerstones, frames, drafted blocks, compound units and pieced borders. Angles run clockwise from the top of the completed quilt. A double reflection can produce the same outline as a half turn with the print pointing the other way. Draft and compound blocks share [chart grouping](js/draft-assembly.js). Copies with different cut references or print angles get distinct instructions, even when the picture is omitted. A single patch in a row or inside a frame carries its cut reference and final print angle. For loose triangles, recorded construction supplies the joins and verified sewn dimensions supply the pressed checkpoint, even when the pieces use paper templates.

For a top fabric bought by the yard, add the greater of 2″ or the configured waste percentage of the planned length. Divide by 36 and round up to the next ⅛ yd. Apply that calculation once per fabric. Precuts use whole-unit packing. A binding assigned to a top fabric joins that fabric's plan when the stock supports it. [Guide materials](js/guide-materials.js) separates requirements, matching stock, purchases and finishing supplies. Backing options and separate binding have their own allowances. The layout preview compares the gross requirement and the purchase separately because a change in strip width can affect how much fits on hand.

### Assembly and print

[Unit membership](js/unit-membership.js) binds each recorded unit to its placed copy for both cutting and edge measurement. Two identical overlapping copies cannot supply each other’s triangles. Each freeform copy prepared separately for a row or section keeps its own pieces. Geometry can still pair triangles within that copy. Loose patches and unrecorded on-point halves can pair by outline, including a half sewn to a setting triangle. The packet reports `verified`, `mismatched` or `unmeasured` for sewn size. A length check alone cannot establish complete fabric assignment or a feasible sewing sequence.

[Production cuts](js/production-cuts.js) supplies the verified sewn size to [finished-size search](js/target-size.js) and the guide. Removing a border can change whether the listed cuts need trimming. A layout that would sew to 24½″ cannot qualify as an exact fit for 24¼″. Assembly uses the same measurement for blocks, rows, feature sections and the final centre. Drawing coordinates stay in the original layout so the diagrams still line up.

[Cut allocation](js/cut-allocation.js) connects each combined row to the physical patches that consume it. [Assembly](js/assembly-plan.js) uses these references, actual joins, cell orientation, sashing and border order. Assembly checks the grid, consumes every patch ID once, counts the actual block copies and then builds straight rows or feature sections. A template border records its cutting reference, raw shape, print orientation, stock and sewing target separately. Mitred strip trims preserve the corner tails. A stitch-and-flip base is trimmed before attaching corners. Loose patchwork can have valid cuts and purchases without a linked sewing sequence. The app should explain any layout it cannot resolve.

[Production](js/production.js) checks perimeter grain from the allocated cuts even when unlinking has removed the last assembly chart. The assembly plan consumes the same result. If borders remain, the guide distinguishes the centre edge handled before adding borders from the outside edge of the completed top. Each location is measured from its own perimeter. Covered border layers do not supply exposed edges.

[Unit geometry](js/unit-geometry.js) recognizes matching triangles for both definition authoring and cutting. The chosen batch method controls stock allocation and determines which edge of each triangle is on straight grain. [Perimeter checks](js/cut-allocation.js) follow the original exposed edges even when a sewing unit consumes them. A midpoint on a straight edge does not change its direction. An adjacent on-point setting cannot redefine another block's recorded units. Assembly uses these checks for grain advice even on plain fabric. Individual patches in a copy can still form stitch-and-flip corners together. [Compound joins](js/compound-joins.js) represent verified rows and vertical stacks using local part IDs. [The compound chart](js/compound-assembly.js) renders those rows using the same resolved placements as the gridded charts. Incomplete geometry never supplies a speculative row order.

[Frame construction](js/block-math.js) stores the core pose, its part IDs and optional plan, followed by layers in sewing order. Strip roles reference actual parts. Each layer must fit the rectangle inside it. Reframing preserves the previous layers and transforms their roles. [Section assembly](js/section-assembly.js) consumes the resulting plan from the core outward. [Border assembly](js/border-assembly.js) keeps directional placement and cut references for strips, repeats and corners.

[Draft assembly](js/draft-assembly.js) resolves frame cores, copy transforms and physical cuts once for both kinds of chart. Each cut supplies its own recipe and final reference. A valid multicolour hourglass can be charted even when Block Studio cannot edit its palette. Draft and compound charts express a placement mirror in the inner block's coordinates. A quarter turn swaps the mirror axes. [Compound charts](js/compound-assembly.js) already reflect the patches, rows and vertical stacks. The quilter reads them in sewing order. The same sequence determines triangle corners, pressing directions and intermediate dimensions. A regular draft chart tells the quilter when to mirror before sewing. Apply the saved core turn before framing and the final placement turn after framing.

[Assembly views](js/assembly-views.js) draw and describe the planned rows and borders. [Allocation views](js/allocation-views.js) format the distribution of cuts. [Template planning](js/template-plan.js) decides printability, caption space and continuation sheets before [the renderer](js/cutting-templates.js) creates the printable page.

[Print area](js/print-area.js) manages a single print surface and page style. Browser Print and explicit print controls share that surface. [Picture export](js/export.js) captures project state before images finish decoding. [Templates](js/cutting-templates.js) include a calibration square. Check the printed square at actual size before cutting templates. On phones the guide keeps navigation available while settings can collapse.

## Events, saving and recovery

The editor and design previews subscribe through [`store.onDesignChange`](js/store.js). A save status change, selection, cutting adjustment or progress tick leaves a canvas gesture in place. A design change cancels a preview that depends on cached snap targets or linked copies. A free drag can survive an unrelated edit while its original patches remain unchanged. A selection box stays active through Undo and drops deleted IDs from both the current selection and the selection Escape can restore. Loading a project clears the gesture.

| Action | Store notice | Expected effect |
| --- | --- | --- |
| Check, clear or restore cutting rows | `cut-progress` | Persist progress and update the open guide. Keep the inspector controls, fabric tiles and canvas in place. |
| Change seam, copies, binding, sewing method or stock | `cutting` | Recalculate affected figures and guide settings. A batch with both progress and stock still follows this path. |
| Apply a quilt or shape edit | `quilt` or `shapes` | Publish the prepared layout, refresh affected views and record the change. |
| Open or start a project | `load` | Replace the project, reset history and refit. Dismiss outstanding tools and confirmations. Ignore pending photos from the previous project. |
| Autosave succeeds or fails and status changes | `save-status` | Update storage feedback independently of the design. |

Opening a quilt, browsing blocks and replacing a pattern photo each use a separate [request check](js/ui.js). A newer choice supersedes the earlier result and any error it returns. Photo replacement also disables Import while the image decodes. Uploading several fabric swatches has different semantics. Each swatch belongs to the project that accepted the batch.

[Design change notifications](js/store.js) invalidate open previews whenever their layout or libraries change. Each block draft owns its save handler. A delayed success or failure can only affect the draft that initiated the save. Palette additions refresh draft choices by fabric ID. Updating a linked definition requires the original source to remain current.

Cutting progress lives in `quilt.cutDone`. Each opaque key identifies a physical cut and the value records the count. [Measurement keys](js/measurements.js) remove floating-point noise at nine decimal places for grouping cuts, sewing batches and progress. Calculations keep the source dimensions. A square blank trimmed to a rectangle still carries the print constraint. Earlier trim keys rounded to thousandths can match a changed cut, so the new keys distinguish them explicitly. The template blank, grain relative to the sewing outline, trim target and usable binding length all participate in matching. For a joined row, the planner includes the physical segments, join style and trimming. Changing the bolt width preserves a mark only when the required cuts stay the same. A free template uses the resolved grain direction along its edges, accounting for which hand supplies the drawing. A quarter-turn along the other fabric axis preserves the mark. A directional template already records the fixed print axes. Saving and reopening use the same key and count limits. If an older mark lacks required measurements, recheck the cut. Undoing a design edit can bring an earlier matching mark back. The guide provides its own undo for clearing marks.

The store publishes frozen fabric and shape libraries, including parameters and outline coordinates. Passing records to an accepted edit transfers ownership. Make a new record for later changes. Readers resolve the current record by ID through an index held weakly by its library. An older photo with the same ID and different bytes cannot populate the current image cache. Undo and redo share unchanged libraries across up to 150 steps and copy the editable quilt settings separately. Cutting progress stays with the active quilt.

[History](js/project-history.js) owns structural snapshots and lock checks. The store can reject a declared layout edit immediately. For other edits under lock it compares the proposed structure against the same protected fields that govern Undo and Redo. Only historical entries cache the comparison data. [Project files](js/project-files.js) read and write the records. [Fabric assets](js/fabric-assets.js) own temporary browser image URLs. A display failure leaves valid encoded photo data intact for a later load. The rendered guide and print packet are refreshed when pictures become available.

A library drag carries a page identity and the store's project generation. The [editor](js/editor.js) checks both before resolving the shape or fabric ID at drop. Project replacement cancels active pointer gestures too. Rotation previews use the prepared edit, including unselected copies affected by a shared part. A whole linked copy turns inside its cell. Loose pieces rotate about the selection centre.

The [file picker](js/ui.js) captures a request at launch. A late result belongs to the input that launched it. [Browser Open](js/store.js) checks both request identity and edits made during selection, reading and image decoding. It finishes pending input against the outgoing project before deciding whether to ask about replacement. Dialogs that hold unsaved work declare a `data-draft` description. [Replacement approval](js/app.js) checks for these drafts after the file is ready and before closing the outgoing dialogs. The project generation separates fields and asynchronous work across replacements. A late change from the previous project cannot change the new width, quantity or on-hand fabric.

The [editor](js/editor.js) tracks a separate intent to apply an uploaded photo. [Quilt edits](js/quilt-edits.js) resolve the selected pieces, linked copies and referenced shapes. A user can supersede the paint operation while the upload still adds a fabric to the same library. A project change retires both operations.

Dialog state has two lifetimes. Closing the cutting guide or Block Studio releases its rendered content and cancels work for that opening. Pattern Import keeps a crop for the same project. Accepting New or Open clears the draft and releases installed and pending image URLs. An export can finish its captured download after closing. Only its own opening can change the controls.

[Persistence](js/project-persistence.js) distinguishes the newest local edit, the acknowledged generation and the opaque database revision. There is one active writer. Subsequent requests flag the need to save the latest snapshot when the current transaction commits. Changes to the palette accumulate until a matching library revision commits. A dropped connection invalidates the library receipt even during picture decoding. An abort leaves the last complete database snapshot in place and the newer edit pending. Load, explicit flush and connection close wait for the active writer and any queued save.

The store assigns a transient identity to the design. New and Open replace it and reset history. Laying a sample or choosing Replace in Pattern Import also changes the identity, even if the title stays the same. Adding a pattern keeps the current identity. [History](js/project-history.js) restores the previous identity on Undo. The identity stays out of the project file. Renaming creates one undo step. Returning the field to its original value cancels the pending name edit.

When the app becomes hidden it flushes the pending save. Before leaving, the toolbar commits a pending name and requests a save. For a reload, [the checkpoint](js/reload-checkpoint.js) can hold one Format 3 project in this tab’s `sessionStorage`. Only a revision from the same design with the same immutable palette can supply the fabric records. This covers the last committed version and a transaction finishing during navigation. A browser may ask the user to stay if the pending edit lacks a safe recovery path. Photo bytes stay in IndexedDB. An abrupt browser shutdown can still interrupt a save.

On reload, validate the committed project first. Require a matching revision and exact fabric order. Pass the candidate through the normal Format 3 reader and picture validation. Reject partial or repaired candidates. A failed startup read leaves the checkpoint untouched. A recovered project is saved through the same revision check. Only a matching acknowledgement may remove that checkpoint, so an interrupted recovery can be retried. A confirmed revision mismatch or an explicit replacement ends eligibility.

The persistence module writes the project and any changed fabrics in one IndexedDB transaction. It compares the saved revision before writing. A stale tab pauses autosave so the quilter can download its work before reloading. IndexedDB version 3 requires a revision check. Its number is independent of the project file version. A failed initial read leaves the revision unknown. A replacement hold makes New and Open ask before releasing writes. Confirmation permits replacing an unversioned record while a newly saved revision still causes a conflict. A blocked upgrade or conflict holds writes through New and Open until reload. Download any unsaved work before closing older tabs.

The separate [My blocks database](js/saved-blocks.js) survives New and Open. A committed addition owns its success receipt. A failed list refresh offers a read-only retry through the [block picker](js/block-picker.js). New entries go through the same detached file, photo and block checks as placement before any database write. Unreadable rows stay available for download and removal. Removal compares the selected key, name and file contents in the same transaction as the deletion. A key reused for another block causes a list refresh. Clearing browser site data can remove both databases. A project download includes the quilt's own blocks and fabrics, while separately saved library entries need their own backups.

The [Format 3 reader](js/project-files.js) serves downloaded projects, saved library blocks and browser records. An unsupported version is refused. Only a database without a project, revision or fabrics is empty. A missing project with surviving records opens a blank quilt for recovering the library. A missing fabric listed in the project opens the surviving design with a warning. Incomplete and unreadable saves hold writes until the quilter confirms New or successfully opens a replacement. Revision checks still protect work saved in another tab. No migration runs in the browser. See [validation and repair](QUILT_FORMAT.md#validation-repair-and-compatibility).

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

The [dependency checks](scripts/check-module-dag.mjs) protect both calculation and reading. The block library must read a detached file without loading the store. The cutting page and draft reader also stay independent of the edit commands. Browser import passes an image decoder from the picker. Production modules always read the supplied quilt.

| Change | Run from the repository root | What to verify |
| --- | --- | --- |
| Add or rename modules | Update the [domain directory](#modules-by-domain-aspect) and [manifest](scripts/module-manifest.mjs). Run `node scripts/sync-modules.mjs` then `node scripts/check-module-dag.mjs` | Native imports resolve, production stays independent and offline coverage matches the app. |
| Change a sample or its card | `node scripts/sync-samples.mjs` then `node scripts/sync-samples.mjs --check` | Commit the source and generated script together. The picker must work offline. |
| Change a placement, measurement or import rule | `node tests/domain-model.test.mjs` | Repeated resizes, large grids, damaged records and both persistence paths agree. |
| Change chart orientation or patch labels | `node tests/assembly-orientation.test.mjs` | Compare chart directions and physical placements for framed and recoloured blocks. |
| Change measurement rules | `npm ci` then `npm run check:types` | Check measurement types before running the production suite. |
| Change calculations or editing | `bash tests/check.sh static production modules` | Check the full production matrix and browser module results. |
| Change guide behavior or focus | `python3 tests/browser/run.py guide_packet guide_buy` | For phones run `python3 tests/browser/run.py guide_packet --width 390`. Check totals, focused controls and print output. |

[Sample synchronization](scripts/sync-samples.mjs) reads [the ordered index](samples/index.json) and the corresponding source projects. It uses the app reader, layout view and guide checks before writing [the offline bundle](js/sample-quilt-files.js). The [Tumbling Cubes module](js/square-cubes.js) supplies its own geometry, example grid, sewing choices, labels and help. [The picker](js/block-picker.js) reads those fields. [Sample extraction](js/block-library.js) corrects rounding only while turning the on-point Irish Chain sample upright. Expected guide messages stay in the index. Check mode compares exact bytes without executing the bundle. The [Pages workflow](.github/workflows/pages.yml) checks before collecting the app files.

The deployment workflow publishes pushes to `main` and also supports manual dispatch. A push to `development` alone leaves the published application unchanged. [Release stamping](scripts/stamp-release.mjs) displays the version and commit date, keys asset URLs and the offline cache by the first eight hexadecimal characters of the commit ID, and records the SHA-384 digest of each script and stylesheet in [the service worker](sw.js) and the page. The import map and stylesheet integrity metadata let supporting browsers check the page before its own worker takes control. A startup failure keeps the editor disabled and offers Retry. On installation the browser verifies those bytes and the worker checks both page URLs. If a server returns an old module with HTTP 200, the install fails and the previous working cache stays available for offline use. Offline tests and local setup are covered in [Running the checks](tests/README.md).
