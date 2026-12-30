# QuiltPlanner development handoff

## Where to resume

The work on `development` after `9f1fe3f` addresses G01–G08 and the remaining partial-curve overlap defect. The project format is still [Format 3](QUILT_FORMAT.md). The next decision is whether to merge to `main`. Run an independent review of the updated branch first. [REVIEW.md](REVIEW.md) starts with the latest verification and keeps earlier findings under their original revisions.

## What to check

- **Linked blocks.** The definition owns the local parts. The placement owns its turn and reflection. [Orientation](js/orientation.js) composes them for editing and assembly. Check a mirrored, rotated copy after an edit, undo and reopen.
- **Measurements.** [Layout](js/layout.js) resolves placed geometry. Check that moving a grid away and back leaves the same dimensions, cutting instructions and fabric purchases. Compare directional pieces in the guide with their actual placement.
- **Curved seams.** [Patch contact](js/patch-contact.js) measures in placed inches. A shared seam or a contact up to 0.01″ deep is allowed. A deeper overlap should appear in both preview and production, with both patches retained for cutting. Check a quarter circle against a Drunkard’s Path cutout in both drawing orders.

## Reproduce verification

Install the prerequisites in [the test guide](tests/README.md). Run these commands from the repository root.

```sh
bash tests/check.sh all
node tests/sample-production.test.mjs --focus --stock 20 25
```

The full run includes all samples and examples at three sizes, four seam allowances and three triangle methods. The second command checks the 48″ sampler, Sawtooth Star and Pinwheel with narrower fabric. Compare cuts, assembly and yardage against independent calculations. Record times for drift. Elapsed time alone does not decide merge readiness.
