# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-07

The first numbered version.

### Added

- **Design:** a quilt canvas with a shape library and your own shapes: drag, snap, rotate, mirror,
  copy and undo, with a lock for a finished layout.
- **Design:** add a border or sashing, or resize the whole quilt, each as one undo step.
- **Fabrics:** photos of your own fabric or solid colours, with print scale, angle and position set
  per piece.
- **Import:** turn a picture of a grid-based quilt pattern into pieces.
- **Cutting guide:** what to cut from each fabric and how much to get, by the yard, in fat quarters
  or in precuts, with backing, binding, batting, checks before you cut and printing.
- **Output:** export PNG, JPEG or a one-page PDF, or print.
- **Saving:** autosave in the browser, `.quilt` files, and a warning when saving fails.
- **Everywhere:** runs from disk, on phones and tablets, and offline from the hosted site. The Quilt
  panel shows the version and its date.

### Changed

- The cutting guide asks for less fabric by the yard, offers one backing length fewer where that
  still fits, names a packaged batting size, and says to cut setting triangles large and trim them.

### Fixed

- The offline copy no longer mixes files from two releases.
- PDF captions keep accented letters and curly quotes.

### Security

- Opening a `.quilt` file can no longer run script.

[Unreleased]: https://github.com/ddeback/QuiltPlanner/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/ddeback/QuiltPlanner/releases/tag/v0.1.0
