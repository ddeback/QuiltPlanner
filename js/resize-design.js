/* Resize design: works out the change that scales the whole quilt to a new width, and the preview of the sizes it makes.
 * Pure functions of the quilt state; no DOM, no store. All lengths are in inches. */
(function (Q) {
  'use strict';

  // A typed width that matches the current one to this ratio is no resize at all.
  const SAME_WIDTH = 1e-9;

  // Q.quiltEdits keeps the side range and loads after this file, so the range is read when a resize is worked out.
  function isSide(v) {
    const { min, max } = Q.editCore.CANVAS_SIDE;
    return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
  }
  function sideRange() {
    const { min, max } = Q.editCore.CANVAS_SIDE;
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
    const side = Q.blockMath.LIMITS.side;
    return definitions.find((definition) => definition.width > side || definition.height > side);
  }

  // The tolerance for a square is in inches. Enlarging a nearly square block can make the reader
  // straighten an on-point grid or discard quarter turns, including turns made by hand in a straight grid.
  function invalidTurns(blocks, grids) {
    const byId = new Map(blocks.map((block) => [block.id, block]));
    return grids.some((grid) => {
      const block = byId.get(grid.block);
      if (!block || Q.blockMath.isSquareBlock(block)) return false;
      if (grid.arrangement === Q.blockMath.ON_POINT || grid.arrangement === 'turned') return true;
      return grid.cells.some(({ copy }) => copy && Q.blockMath.coveringTurn(grid.arrangement, block, copy.rotation) === null);
    });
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

  // The narrowest width a border keeps: Q.geo.round's step. A file may hold one this narrow, which the open keeps, and
  // scaled down it would round to no width, which the next open would drop.
  const NARROWEST_BORDER = 0.0001;

  // The borders scaled, each width rounded, and the centre the size those leave of the quilt's (design §9.2): scaling
  // each border and the centre on its own would round the whole a hair off the size typed (v0.7.1 made 399.9997″ of 400″).
  function resizedLayout({ centre, borders }, factor, width, height) {
    const scaled = (value) => Math.max(NARROWEST_BORDER, Q.geo.round(value * factor));
    const resizedBorders = borders.map(({ width: side, endWidth: end = side, ...other }) => {
      const width = scaled(side), endWidth = scaled(end);
      return { width, ...(endWidth !== width ? { endWidth } : {}), ...other };
    });
    const inside = (side, axis) => Q.geo.round(side - 2 * Q.layout.bordersWidth(resizedBorders, axis));
    return { centre: resizedCentre(centre, factor, inside(width, 'x'), inside(height, 'y')), borders: resizedBorders };
  }

  // The refusal of a resize that leaves the centre a side under Q.editCore.MIN_CENTRE_SIDE inside the borders, as a
  // typed size is refused (§9.2), or null. The borders scale with the centre, so it names what they would take and the
  // width, rounded up to the ⅛″, at which the centre's shorter side scales to the minimum.
  function centreRefusal(state, layout) {
    const min = Q.editCore.MIN_CENTRE_SIDE, { centre } = layout;
    if (Math.min(centre.width, centre.height) >= min) return null;
    const was = state.layout.centre, side = state.quilt.width * min / Math.min(was.width, was.height);
    const f = Q.cutPlan.formatInches, eighths = Math.ceil(Q.geo.round(side * 8));
    const axis = centre.height < centre.width ? 'y' : 'x';
    return refusal(Q.editCore.bordersTakeText(f(2 * Q.layout.bordersWidth(layout.borders, axis)), f(eighths / 8), 'wide', 'would take'));
  }

  // The quilt scaled so it comes out the width typed, in one pass (design §9.2): the definitions, the borders, the
  // centre, its loose pieces and its grids, these from the centre's corner. A centre scaled under its minimum side is
  // refused, and so are a definition past the side the open keeps a linked block to and a resize that would put a piece
  // out of reach, in Apply's words (Q.editCore.applyChange), so the dialog's line never promises any of them.
  function resize(state, newWidth) {
    if (!isSide(newWidth)) return refusal('New width: ' + sideRange());
    const factor = newWidth / state.quilt.width;
    if (Math.abs(factor - 1) <= SAME_WIDTH) return refusal('The quilt is already that wide');
    const height = Q.geo.round(state.quilt.height * factor);
    if (!isSide(height)) return refusal('That would make the quilt ' + sizeText(newWidth, height) + ': each side must be ' + sideRange());
    const layout = { ...state.layout, ...resizedLayout(state.layout, factor, Q.geo.round(newWidth), height) };
    const tooSmall = centreRefusal(state, layout);
    if (tooSmall) return tooSmall;
    const blocks = state.blocks.length ? Q.blockMath.scaledDefinitions(state.blocks, factor) : state.blocks;
    const tooBig = tooBigDefinition(blocks);
    if (tooBig) {
      return refusal('That would make a linked block ' + sizeText(tooBig.width, tooBig.height) + ': the limit is ' +
        Q.blockMath.LIMITS.side + '″ each way');
    }
    if (invalidTurns(blocks, layout.centre.grids)) {
      return refusal('Turned and on-point blocks must stay square. Choose a smaller width or unlink the grid first.');
    }
    if (layout.borders.some((b) => b.pattern) && !Q.piecedBorders.valid(layout))
      return refusal('The pieced border no longer fits at this size. Choose another size or remove the border first.');
    const tree = { blocks, layout, order: state.order };
    const outOfReach = Q.editCore.pieceRefusal(Q.layout.view(tree, state.shapes).pieces);
    if (outOfReach) return refusal(outOfReach);
    return Q.editCore.changeWith(state, { tree });
  }

  const isOnRuler = (x) => Q.cutPlan.isMultiple(x, Q.cutPlan.eighthInch);

  // The resized quilt as Apply would lay it, including its current sewing choices.
  function resizedView(state, change) {
    const seen = Q.layout.view(change.tree, state.shapes);
    return { ...state, ...change.tree, quilt: { ...state.quilt, ...change.quilt, width: seen.width, height: seen.height }, shapes: seen.shapes, pieces: seen.pieces };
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
    const resized = resizedView(state, change), settings = Q.cutPlan.settings(resized.quilt);
    const plan = Q.cutPlan.rows(resized, settings, Q.cutPlan.sewingOf(resized.quilt));
    const rows = plan.rows, cuts = distinctCuts(rows);
    const edgeFit = Q.edgeFit.checks(resized, settings, plan).map((check) => check.text).join(' ');
    const { width, height } = Q.layout.quiltSize(change.tree.layout);
    return {
      ok: true,
      width,
      height,
      factor: newWidth / state.quilt.width,
      sizes: cuts.length,
      offRuler: cuts.filter((recipe) => !recipe.finished.every(isOnRuler)).length,
      templates: rows.some((row) => row.flags.template),
      ...(edgeFit ? { edgeFit } : {}),
    };
  }

  Q.resizeDesign = { resize, preview };
})((globalThis.Q = globalThis.Q || {}));
