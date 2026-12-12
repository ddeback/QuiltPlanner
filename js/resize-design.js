/* Resize design: works out the change that scales the whole quilt to a new width, and the preview of the sizes it makes.
 * Pure functions of the quilt state; no DOM, no store. All lengths are in inches. */
(function (Q) {
  'use strict';

  // A typed width that matches the current one to this ratio is no resize at all.
  const SAME_WIDTH = 1e-9;

  // Q.quiltEdits keeps the side range and loads after this file, so the range is read when a resize is worked out.
  function isSide(v) {
    const { min, max } = Q.quiltEdits.canvasSide;
    return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  }
  function sideRange() {
    const { min, max } = Q.quiltEdits.canvasSide;
    return min + '″ to ' + max + '″';
  }
  const refusal = (message) => ({ ok: false, message });

  // Position and size scale together; rotation, flips, fabric, shape and print placement stay as they are.
  function resizedPiece(piece, factor) {
    return {
      ...piece,
      x: Q.geo.round(piece.x * factor),
      y: Q.geo.round(piece.y * factor),
      scale: Q.geo.pieceScale(piece) * factor,
    };
  }

  const sizeText = (width, height) => Q.cutPlan.formatInches(width) + ' × ' + Q.cutPlan.formatInches(height);

  // The first definition over the side the repair on open keeps a linked block to, or undefined: the open would drop it
  // and unlink its pieces.
  function tooBigDefinition(definitions) {
    const side = Q.blocks.LIMITS.side;
    return definitions.find((definition) => definition.width > side || definition.height > side);
  }

  // A grid scaled about the quilt's top left corner: its place, a pieced grid's cell size, its sashing's width and its
  // cells' own pieces, each in its cell's frame. Its copies follow their scaled definition; its plain blocks and setting
  // triangles take the size of the cells they fill. Only the place is rounded, as a piece's is: a length rounded here
  // would cut a strip, cornerstone or plain block a hair off a piece of the same size, on a row of its own.
  function resizedGrid(grid, factor) {
    const placed = (length) => Q.geo.round(length * factor);
    const cells = grid.cells.map((cell) => (cell.pieces ? { ...cell, pieces: cell.pieces.map((piece) => resizedPiece(piece, factor)) } : cell));
    const resized = { ...grid, left: placed(grid.left), top: placed(grid.top), cells };
    if (grid.cellWidth !== undefined) Object.assign(resized, { cellWidth: grid.cellWidth * factor, cellHeight: grid.cellHeight * factor });
    if (grid.sashing) resized.sashing = { ...grid.sashing, width: grid.sashing.width * factor };
    return resized;
  }

  // The centre at the new size, its loose pieces and its grids scaled with it.
  const resizedCentre = (centre, factor, width, height) => ({
    ...centre, width, height,
    pieces: centre.pieces.map((piece) => resizedPiece(piece, factor)),
    grids: centre.grids.map((grid) => resizedGrid(grid, factor)),
  });

  // The quilt scaled so it comes out the width typed, in one pass (design §9.2): the definitions, the centre, its loose
  // pieces and its grids. Borders are still loose strips of the centre in this milestone, so the centre is the quilt. A
  // definition past the side the open keeps a linked block to is refused, and so is a resize that would put a piece out
  // of reach, in Apply's words (Q.quiltEdits.applyChange), so the dialog's line never promises either.
  function resize(state, newWidth) {
    if (!isSide(newWidth)) return refusal('New width: ' + sideRange());
    const factor = newWidth / state.quilt.width;
    if (Math.abs(factor - 1) <= SAME_WIDTH) return refusal('The quilt is already that wide');
    const height = Q.geo.round(state.quilt.height * factor);
    if (!isSide(height)) return refusal('That would make the quilt ' + sizeText(newWidth, height) + ': each side must be ' + sideRange());
    const blocks = state.blocks.length ? Q.blocks.scaledDefinitions(state.blocks, factor) : state.blocks;
    const tooBig = tooBigDefinition(blocks);
    if (tooBig) {
      return refusal('That would make a linked block ' + sizeText(tooBig.width, tooBig.height) + ': the limit is ' +
        Q.blocks.LIMITS.side + '″ each way');
    }
    const centre = resizedCentre(state.layout.centre, factor, Q.geo.round(newWidth), height);
    const tree = { blocks, layout: { ...state.layout, centre }, order: state.order };
    const outOfReach = Q.quiltEdits.pieceRefusal(Q.layout.view(tree, state.shapes).pieces);
    if (outOfReach) return refusal(outOfReach);
    return Q.quiltEdits.changeWith(state, { tree });
  }

  const isOnRuler = (x) => Q.cutPlan.isMultiple(x, Q.cutPlan.eighthInch);

  // The rows of the resized quilt, cut at the quilt's own settings: the view of its tree, as Apply would lay it.
  function resizedRows(state, change) {
    const seen = Q.layout.view(change.tree, state.shapes);
    const resized = { ...state, quilt: { ...state.quilt, ...change.quilt, width: seen.width, height: seen.height }, shapes: seen.shapes, pieces: seen.pieces };
    return Q.cutPlan.rows(resized, Q.cutPlan.settings(state.quilt)).rows;
  }

  // One cut counts once, however many fabrics it comes in.
  function distinctCuts(rows) {
    const byKey = new Map();
    for (const row of rows) if (!row.flags.template) byKey.set(row.recipe.key, row.recipe);
    return [...byKey.values()];
  }

  function preview(state, newWidth) {
    const change = resize(state, newWidth);
    if (!change.ok) return change;
    const rows = resizedRows(state, change), cuts = distinctCuts(rows);
    const { width, height } = Q.layout.quiltSize(change.tree.layout);
    return {
      ok: true,
      width,
      height,
      factor: newWidth / state.quilt.width,
      sizes: cuts.length,
      offRuler: cuts.filter((recipe) => !recipe.finished.every(isOnRuler)).length,
      templates: rows.some((row) => row.flags.template),
    };
  }

  Q.resizeDesign = { resize, preview };
})((window.Q = window.Q || {}));
