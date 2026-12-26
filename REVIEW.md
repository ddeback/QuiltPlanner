# QuiltPlanner multi-axis review

**All findings and recommendations in this review are closed on `development`.** The status below covers the code through [`525b7fc`](https://github.com/ddeback/QuiltPlanner/commit/525b7fcce3ef0a75017a74bfa9788bdee81c0a89). Deployment to GitHub Pages is a separate step.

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
