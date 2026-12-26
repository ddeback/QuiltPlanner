# QuiltPlanner multi-axis review

The highest-risk change in this app is adding a new kind of layout. A single placement affects the saved project, canvas, cutting list, sewing order and fabric purchases. This review prioritizes changes that prevent a single edit from giving different results in those places.

## Pre-push review of the four refactors

The changes since `1bef64a` include the five design workflows in `9d71a12` and the [refactoring checklist](FEATURE_PRIORITIES.md#refactoring-checklist). The independent review compared the application with the default branch at `70b398f`, then checked the two unpublished sets of changes separately. It found two issues in the five workflows.

- **Undersized repeats.** A 48″ sampler with a 4″ piano-key border resized to 48.12″ has twenty 2.005″ keys per side. At a ¼″ seam, snapping each unfinished key to 2½″ would leave the run ⅒″ short. [Recipe lookup](js/cut-plan.js) keeps the exact repeat separate from ordinary patches that share its shape. The [rectangle recipe](js/cut-recipes.js) now cuts 2⅝″ and gives a 2.505″ trim target. Joining the twenty trimmed keys uses nineteen ½″ seam pairs and gives the 40.6″ unfinished run. Screen and print guides, assembly measurements and purchases for this resize matched after reopening at all four seam allowances. [Tests](tests/border-assembly.test.js) also cover directional keys, checkerboard and sawtooth.
- **Project format.** The pieced-border explanation divided the sashing table in two. [Borders](QUILT_FORMAT.md#borders) now documents the pattern fields and patch keys together.

### Checks on the two reference quilts

The figures below are top fabrics in yards, using cut-first triangles, 40″ usable width and 10% waste. Each fabric is rounded separately. Binding and backing are separate purchases. The full check uses all three triangle methods.

| Quilt | Finished size | ⅛″ seam | ¼″ seam | ⅜″ seam | ½″ seam |
| --- | --- | ---: | ---: | ---: | ---: |
| Mixed sampler | 48″ | 3¼ | 3½ | 4 | 4⅛ |
| Mixed sampler | 60″ | 4¼ | 4⅝ | 5 | 5¾ |
| Mixed sampler | 72″ | 5½ | 6⅜ | 6¾ | 7½ |
| Sawtooth Star | 36″ | 1⅜ | 1¾ | 2 | 2⅜ |
| Sawtooth Star | 45″ | 2 | 2⅜ | 2⅞ | 3 |
| Sawtooth Star | 54″ | 2⅞ | 3⅜ | 3⅞ | 4⅛ |

The original Star is a collection of 153 loose patches. A second case groups the design into nine linked blocks. The verifier compares their patches, cuts and purchases, then checks the assembly rows on the linked design. Run `node tests/sample-production.test.mjs --focus` to repeat the 108 cases.

### Evidence by area

- **Quilt math and assembly.** The production verifier checked 900 combinations on 25 designs. It accounted for 198,288 patches, 14,928 cut rows, 1,692 assembly rows, 4,428 sashing and cornerstone positions and 324 border layers. A missing or repeated physical slot fails the check even when the total patch count matches.
- **Yardage and print.** Checks covered 2,772 fabric purchases, both backing widths, batting, straight binding and bias binding. At the three reference sizes the original sampler and Star produced 144 byte-identical screen and print guides before and after refactoring. The two reference quilts had no guide warnings. The wider set also exercises templates and informational ruler-rounding notices.
- **Editing and storage.** All 108 reference cases compared previews, committed layouts and reopened files. Conversion checks covered 14 Format 1 scenarios. The editor keeps locks and undo in the writer. Preparation runs without changing the project.
- **Structure and delivery.** The [ordered manifest](scripts/module-manifest.mjs) supplies 70 scripts. The graph check found no cycles or forward references. The offline check accounted for 77 files. A scratch test verified the generator rejected six damaged inventories and regenerated each of the three lists exactly. Pages release stamping still works.
- **Interaction and accessibility.** The layout dialog has a default heading before it takes the active tool’s name. Grid checks include Arrange blocks and verify focus when editing is enabled and when locked. All 28 planning interactions passed at both 1280 px and 390 px. The local Chromium suite passed 1,890 functional checks. The initial full desktop run flagged several UI expectations and browser timeouts. Focused runs verified the corrected controls, keyboard focus, border changes and the guide’s fabric colours.

The checks ran locally in Chromium and Node. They do not establish physical printer scale, seam accuracy on a sewing machine or screen reader behavior.

## Earlier review of the five design workflows

Reviewed the application and its changes from the default-branch merge base `70b398f`, including the development branch through `1bef64a` and the five new workflows in the working tree. The review covered layout geometry, sewing instructions, yardage, saved projects, editing, accessibility, delivery and test structure. An independent read-only pass reproduced four issues. All four were addressed during integration.

**Keep the module boundaries and make targeted refactors.** A rewrite would put the accumulated cutting and yardage rules at risk. Start with grid placement and ruler rounding, where the review reproduced defects. Use the sample matrix as a release check for every extraction.

## Defects reproduced during integration

| Impact | Evidence | Correction and regression test |
| --- | --- | --- |
| High · placement | Turning one patch of a 26″ Ohio Star moved its center from 25.6667″ to 11.6667″ on both axes. The caller expanded an already enlarged cell a second time. | [copiesOf](js/blocks.js#L735) now takes the cell spacing from the base design. [Feature tests](tests/feature-block.test.js) check the first and an offset position. |
| High · cutting | With a 36″ Pinwheel center, 1⅛″ piano keys and a ¼″ seam, 64 cuts rounded to the ruler would produce a 40½″ unfinished run instead of 36½″. The adjacent triangles supplied no straight edge to compare. | [borderDrift](js/edge-fit.js#L235) independently checks each measurable run. The guide instructs the quilter to trim the short side to 1 1/16″. [Test](tests/border-assembly.test.js) |
| Medium · sizing | The solver could miss 24¾″ with four 12″ blocks. A ¾″ gap fits exactly, but it was absent from the presets. | [options](js/target-size.js#L68) keeps familiar choices first and searches the remaining eighth-inch widths. [Test](tests/target-size.test.js) |
| Medium · reopening files | One loose piece with a missing shape stopped the preview for the entire quilt. | [picture](js/block-picker.js#L17) skips that outline and preserves the guide warning, in line with [the saved project format](QUILT_FORMAT.md#L121). [Browser test](tests/browser/sections/plan.py) |

## Verification

The [production verifier](tests/sample-production.test.mjs) starts with placed outlines. It checks coverage and seam joins, reconciles patches with cutting rows and purchases, and checks assembly dimensions for linked designs. The matrix comprises 13 samples, four examples and seven edited projects reopened from saved files. Each runs at 100%, 125% and 150%, with ⅛″, ¼″, ⅜″ and ½″ seams and three cutting methods. All 864 combinations passed.

The Chromium module suite passed 1,868 checks. The planning workflow passed 28 checks each at 1280 px and 390 px. The seven edited sampler files passed independent JSON schema validation. All checks ran locally in the Cloud environment. Physical sewing and printer scaling remain unverified.

At original size with ¼″ seams, 40″ usable width and 10% waste, the top fabric totals are as follows. Fabric purchases round up separately. Binding and backing are separate.

| Design | Patches | Cut from squares | Sew first |
| --- | ---: | ---: | ---: |
| Mixed sampler, 48″ | 179 | 3½ yd | 3⅞ yd |
| Sampler with 26″ Pinwheel | 115 | 3⅜ yd | 3⅜ yd |
| Sampler with sawtooth border | 259 | 3⅜ yd | 3⅝ yd |
| Sawtooth Star, 36″ | 153 | 1¾ yd | 1¾ yd |
| Tumbling Cubes, 36″ | 540 | 2⅜ yd | 2⅜ yd |

The personal Cloud preview served the same application modules together in one page after the original multi-request page showed inactive controls. The user confirmed that the bundled version responded. The original browser request log was unavailable, so the exact cause remains unconfirmed. The repository and GitHub Pages source still use separate files. If introducing a deployment bundle, generate it from the checked module order and run the same workflow against the resulting artifact. Keep the local source readable.

## Recommended order

| Priority | Location | Observation and consequence | Refactoring and acceptance check |
| --- | --- | --- | --- |
| 1 | [Layout preview](js/edit-core.js), [commit](js/quilt-edits.js), [sampler](js/block-layouts.js) | The editor constructs the proposed view for a preview, then assembles it again for validation and commit. The sampler has its own versions. Changes to shape replacement, library cleanup or fabric handling can leave a preview showing something Apply will refuse. | Extract one pure change preparation function. Use it in previews and commit. Keep lock checks and undo in the writer. Compare preview, committed and reopened projects for identical cuts, purchases and placements. |
| 2 | [Layout](js/laying.js), [assembly](js/assembly-plan.js), [edge checks](js/edge-fit.js), [allocation](js/cut-allocation.js) | The drawing knows where each slot goes. Assembly reconstructs strip and cornerstone names and counts. New joins require keeping both descriptions in sync. | Have layout return an ordered list of physical slots with identifiers, finished boxes and roles. Use that list for assembly and fabric allocation. Keep an independent coverage test that visits every physical patch exactly once. |
| 3 | [Guide](js/cutting-views.js), [guide model](js/cutting-page.js), [cut rules](js/cut-plan.js) | Recipe selection, shop quantities, print markup and instructions change for different reasons. The guide renderer also calculates totals and formatting for the editor. | Move purchase and finishing summaries behind a single tested guide API. Split printable instructions from interactive controls. Isolate recipe families one at a time with goldens for HST pairs, quarter squares, directional prints and templates. |
| 4 | [Module inventories](index.html), [offline cache](sw.js), [browser tests](tests/index.html), [module manifest](scripts/module-manifest.mjs) | A new domain module requires synchronized edits in four places. Missing a registration can break offline use or leave a working feature outside the tests. | Generate lists from one ordered manifest, preserving the current script tags and GitHub Pages deployment. Retain the existing dependency order and cache checks. |

## Safety criteria

- **Quilt math** — Keep finished measurements separate from unfinished sewing checkpoints and ruler-rounded cuts. A 12″ finished unit measures 12½″ unfinished at ¼″ seams and 12¾″ at ⅜″ seams. Leave variable seams enabled.
- **Cutting and purchases** — Cross-check actual pieces against guide rows and each fabric separately. A matching total can hide an omitted fabric or an extra strip. Keep binding and alternative backing widths distinct.
- **Editing and storage** — Check cancel, one-step undo, linked copy identity, version 2 import and export, and behavior on malformed files. Use a copy of the project with older releases.
- **Usability and accessibility** — Exercise keyboard placement, phone controls, error messages, exact-size choices and the printed guide. A passing browser check cannot certify a physical seam, printer scale or screen reader behavior.
- **Test design** — Keep independent sample arithmetic in [the production verifier](tests/sample-production.test.mjs). Use the smaller [workflow cases](tests/production-priorities.test.js) for changes to a quilt and the [browser workflow](tests/browser/sections/plan.py) for input, navigation and undo.
