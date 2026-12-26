# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **New visitors to the public site** (confirmed by the user, 2026-12-09): people who found Quilt Designer on the web, may be new to quilting, and have never used the app. "Beginner" features and help are judged by this reader.
- **The user's family** (confirmed): experienced quilters who use the app to plan real quilts. They mitre border corners, cut bias binding, use a 60° ruler, and cut from fat quarters and precuts. The cutting guide was built for them.

Both read on a laptop at a desk and on a phone or tablet at the cutting table.

## Product Purpose

Quilt Designer lets you design a quilt in your browser: arrange shapes, try your own fabrics at true scale, and get a cutting guide that says what to cut and how much fabric to get. Nothing is uploaded; your quilts stay on your device. (Wording confirmed by the user, 2026-12-09.)

Success is a quilter who cuts fabric from the guide and the pieces fit.

## Positioning

The whole app is a set of static files that runs in a browser with no account, no server and no upload, including from a copy opened from disk. Quilts and fabric photos live in the browser and in `.quilt` files the quilter saves.

## Operating Context

- Design at a screen; cut at a table from the printed guide or from a phone.
- Measurements are in inches. Shape sizes are finished sizes; the cutting guide adds the seam allowance.
- Fabric is bought by the yard, as fat quarters, or as precuts (charm pack, layer cake, jelly roll).
- The hosted site is GitHub Pages; it can be added to a home screen and works offline once opened.

## Capabilities and Constraints

- Capabilities are listed in `README.md` (Features) and `CHANGELOG.md`; the `.quilt` file is specified in `QUILT_FORMAT.md`.
- The app runs entirely in the browser. Serve its own files over HTTP or HTTPS. Use relative native JavaScript modules with no runtime build step or external services. See [Architecture](ARCHITECTURE.md) and [Development](README.md#development).
- Terminology is fixed by `GLOSSARY.md` (quilt file, saved quilt, piece, finished size, cut size, triangle to trim, cut a little large, join).
- Amounts in the guide are estimates that round up; the app says to check them before cutting.
- Undecided: one word or two for a fabric's "photo" and a pattern's "picture".

## Brand Commitments

- Name: **Quilt Designer** everywhere (decided 2026-12-08).
- Credit: the project grew from IllusiveBagel/QuiltPlanner; credit only, no licence file.
- Assets: `icons/icon.svg`, `.github/screenshot.png`.
- Voice: plain words, the glossary's terms, no jargon a new quilter would not know without an explanation.

## Evidence on Hand

- The running app and its eight sample quilts (`samples/`).
- `README.md`, `CHANGELOG.md`, `QUILT_FORMAT.md`, `GLOSSARY.md`.
- No testimonials, user counts or reviews exist. Do not invent any. "Free" is not a confirmed claim.

## Product Principles

1. The quilter's work never leaves their device unless they save a file and move it.
2. A number the quilter cuts from must be right, or the app says it is unsure.
3. A beginner can follow it; an experienced quilter is not slowed down.
4. Works on the phone at the cutting table as well as at the desk.

## Accessibility & Inclusion

Keyboard use and screen-reader labels are maintained in the app; a full keyboard pass of the shape library is parked. No formal standard has been set by the user.
