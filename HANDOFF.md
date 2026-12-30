# QuiltPlanner development handoff

## Forward-only development — Format 3 only

Use [Format 3](QUILT_FORMAT.md) exclusively for quilt files, saved blocks and browser storage. Use the current Format 3 samples, examples and fixtures for development and verification.

- No legacy support, backward compatibility, conversion or migration. This applies to the app and standalone tools.
- Leave older files and archives alone. Do not search for, repair or convert them. Use the current Format 3 equivalent.
- Reject unsupported formats without overwriting saved work. Treat that rejection as expected behavior.

## Where to resume

Continue on `development`. Release `v0.8.0` (`bca1bc0`) shipped to GitHub Pages from `main` with fixes for G01–G08 and partial-curve overlap. [REVIEW.md](REVIEW.md) records the verification and earlier findings under their original revisions.

## What to check

- **Browser saves.** Run `python3 tests/browser/run.py autosave --width 1280` and repeat at width 390. Reload while typing a name and immediately after pressing Enter. Confirm the saved quilt and fabrics are unchanged apart from the name. An unsupported browser save must stay intact until the quilter confirms New or Open.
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
