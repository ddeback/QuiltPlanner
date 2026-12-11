/* Borders and sashing: works out the change that adds a border round the quilt or sashing between its blocks.
 * Pure functions of the quilt state; no DOM, no store. All lengths are in inches. */
(function (Q) {
  'use strict';

  const MIN_WIDTH = 0.5, MAX_WIDTH = 24;
  const SNAP_STEPS = [1, 0.5, 0.25, 0.125];   // the "Snap every" choices a width can drop the step to, largest first
  const MAX_BLOCKS = 100;    // blocks across or down
  const MAX_NEW_PIECES = 5000;
  const EDGE_SLACK = 0.01;   // a box may pass a block edge by this much and still sit inside the block

  const plural = (n, one, many) => (n === 1 ? one : many.replace('N', n));

  const isWidth = (width) => typeof width === 'number' && Number.isFinite(width) && width >= MIN_WIDTH && width <= MAX_WIDTH;
  const isBlockCount = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_BLOCKS;

  // The step "Snap every" must drop to so pieces a width apart stay on the grid; null when it can stay.
  function loweredSnapStep(step, width) {
    const isMultiple = Q.cutPlan.isMultiple;
    if (!(typeof step === 'number' && step > 0) || isMultiple(width, step)) return null;
    return SNAP_STEPS.find((s) => s <= step && isMultiple(width, s)) ?? null;
  }

  // Q.quiltEdits keeps the quilt's size limit and loads after this file, so the limit is read when a change is worked out.
  function tooBig(width, height) {
    const { max } = Q.quiltEdits.canvasSide;
    if (width <= max && height <= max) return null;
    const f = Q.cutPlan.formatInches;
    return { ok: false, message: `That would make the quilt ${f(width)} × ${f(height)}: the limit is ${max}″ each way` };
  }

  // items: Q.quiltChecks.readable's, so this refusal and the quilt check agree on which pieces are outside.
  function outsideRefusal(items, quilt) {
    const out = items.filter((it) => Q.quiltChecks.reachesOutside(it.box, quilt.width, quilt.height));
    if (!out.length) return null;
    return {
      ok: false,
      message: plural(out.length, "1 piece reaches outside the quilt: move it in or change the quilt's size first",
        "N pieces reach outside the quilt: move them in or change the quilt's size first"),
      pieceIds: out.map((it) => it.piece.id),
    };
  }

  function piecesBox(state) {
    const items = Q.quiltChecks.readable(state);
    if (!items.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { box: b } of items) {
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  // Makes the rectangle and square pieces one change adds. Each outline is the library's shape when it has one,
  // else a new shape made once, on first use; `made` lists those new shapes. Only library shapes with a clean outline
  // are reused. Q.quiltEdits loads after this file, so its shape rule is read when a change is worked out.
  function rectangleMaker(state, uid) {
    const known = state.shapes.filter((s) => Q.cutPlan.cleanOutline(s.points) !== null);
    const { shapeFor, made } = Q.quiltEdits.shapeMaker(known, uid);
    const named = (word, long, short) => () => `${word} ${+long.toFixed(3)}×${+short.toFixed(3)}`;

    const placed = (shape, { left, top, w, h }, rotation, fabricId) => ({
      id: uid('pc'), shapeId: shape.id, x: Q.geo.round(left + w / 2), y: Q.geo.round(top + h / 2),
      rotation, flipX: 1, flipY: 1, scale: 1, fabricId, fill: {},
    });

    // A piece whose box is w × h with its top left corner at (left, top); one taller than wide is turned.
    function rectanglePiece(word, b, fabricId) {
      const isUpright = b.h > b.w;
      const long = isUpright ? b.h : b.w, short = isUpright ? b.w : b.h;
      return placed(shapeFor('rectangle', { w: long, h: short }, named(word, long, short)), b, isUpright ? 90 : 0, fabricId);
    }

    // A square piece whose box is w × w with its top left corner at (left, top).
    const squarePiece = (word, b, fabricId) => placed(shapeFor('square', { size: b.w }, named(word, b.w, b.w)), b, 0, fabricId);

    return { rectanglePiece, squarePiece, made };
  }

  // The fabric id when the quilt holds that fabric, else null (Choose later).
  const knownFabric = (state, fabricId) => (state.fabrics.some((f) => f.id === fabricId) ? fabricId : null);

  // Side strips the quilt's height go on first, then top and bottom strips the full new width.
  function addBorder(state, { width, fabricId }, uid) {
    if (!isWidth(width)) return { ok: false, message: 'Border width: ½″ to 24″' };
    const old = state.quilt;
    const newW = Q.geo.round(old.width + 2 * width), newH = Q.geo.round(old.height + 2 * width);
    const refusal = tooBig(newW, newH) || outsideRefusal(Q.quiltChecks.readable(state), old);
    if (refusal) return refusal;

    const fabric = knownFabric(state, fabricId);
    const { rectanglePiece, made } = rectangleMaker(state, uid);
    const strips = [
      { left: 0, top: width, w: width, h: old.height },
      { left: width + old.width, top: width, w: width, h: old.height },
      { left: 0, top: 0, w: newW, h: width },
      { left: 0, top: width + old.height, w: newW, h: width },
    ].map((b) => rectanglePiece('Border', b, fabric));
    const moved = state.pieces.map((p) => ({ ...p, x: Q.geo.round(p.x + width), y: Q.geo.round(p.y + width) }));

    const snapStep = loweredSnapStep(old.snapStep, width);
    return {
      ok: true,
      quilt: snapStep === null ? { width: newW, height: newH } : { width: newW, height: newH, snapStep },
      shapes: made,
      pieces: [...moved, ...strips],
      added: strips.map((p) => p.id),
    };
  }

  const newSashingCount = (cols, rows, cornerstones) =>
    rows * (cols - 1) + (cornerstones ? (rows - 1) * cols + (rows - 1) * (cols - 1) : rows - 1);

  // Refusals that need only the dialog's answers, in the order the quilter is told them.
  function sashingAnswersRefusal({ cols, rows, width, cornerstones }) {
    if (!isWidth(width)) return { ok: false, message: 'Sashing width: ½″ to 24″' };
    if (!isBlockCount(cols) || !isBlockCount(rows)) return { ok: false, message: 'Blocks across and down: whole numbers from 1 to 100' };
    if (cols === 1 && rows === 1)
      return { ok: false, message: 'One block across and one down is the whole quilt: there is nothing to put sashing between' };
    const count = newSashingCount(cols, rows, cornerstones);
    if (count > MAX_NEW_PIECES) return { ok: false, message: `That would add ${count} pieces: use fewer blocks` };
    return null;
  }

  // Each piece's block, in piece order, and the ids of readable pieces that pass their block's far edge.
  // A readable piece's block holds its box's top left corner, nudged in so float noise on an edge does not
  // drop it into the block before; a piece with no readable shape goes with the block holding its centre.
  function sortIntoBlocks(state, items, cols, rows) {
    const bw = state.quilt.width / cols, bh = state.quilt.height / rows;
    const nudgeX = Math.min(EDGE_SLACK, bw / 2), nudgeY = Math.min(EDGE_SLACK, bh / 2);
    const index = (v, size, count) => Math.min(count - 1, Math.max(0, Math.floor(v / size)));
    const boxOf = new Map(items.map((it) => [it.piece, it.box]));
    const crossing = [];
    const blocks = state.pieces.map((p) => {
      const b = boxOf.get(p);
      if (!b) return { col: index(p.x, bw, cols), row: index(p.y, bh, rows) };
      const col = index(b.minX + nudgeX, bw, cols), row = index(b.minY + nudgeY, bh, rows);
      if (b.maxX > (col + 1) * bw + EDGE_SLACK || b.maxY > (row + 1) * bh + EDGE_SLACK) crossing.push(p.id);
      return { col, row };
    });
    return { blocks, crossing };
  }

  // The boxes of the new pieces on the grown quilt, in the order they are added: upright strips row by row, then
  // strips across (one the full width per gap, or one under each block with cornerstones), then the cornerstones.
  function sashingLayout(quilt, newWidth, { cols, rows, width, cornerstones }) {
    const bw = quilt.width / cols, bh = quilt.height / rows;
    const gapLeft = (c) => c * (bw + width) - width, gapTop = (r) => r * (bh + width) - width;
    const upright = [], across = [], corners = [];
    for (let r = 0; r < rows; r++)
      for (let c = 1; c < cols; c++) upright.push({ left: gapLeft(c), top: r * (bh + width), w: width, h: bh });
    for (let r = 1; r < rows; r++) {
      if (!cornerstones) across.push({ left: 0, top: gapTop(r), w: newWidth, h: width });
      else for (let c = 0; c < cols; c++) across.push({ left: c * (bw + width), top: gapTop(r), w: bw, h: width });
    }
    if (cornerstones)
      for (let r = 1; r < rows; r++)
        for (let c = 1; c < cols; c++) corners.push({ left: gapLeft(c), top: gapTop(r), w: width, h: width });
    return { strips: [...upright, ...across], corners };
  }

  // Spreads the blocks apart by the sashing width and fills the gaps between them; nothing goes round the outside.
  function addSashing(state, answers, uid) {
    const answersRefusal = sashingAnswersRefusal(answers);
    if (answersRefusal) return answersRefusal;
    const { cols, rows, width, fabricId, cornerFabricId } = answers;
    const old = state.quilt;
    const newW = Q.geo.round(old.width + (cols - 1) * width), newH = Q.geo.round(old.height + (rows - 1) * width);
    const sizeRefusal = tooBig(newW, newH);
    if (sizeRefusal) return sizeRefusal;
    const items = Q.quiltChecks.readable(state);
    const outside = outsideRefusal(items, old);
    if (outside) return outside;
    const { blocks, crossing } = sortIntoBlocks(state, items, cols, rows);
    if (crossing.length)
      return { ok: false, message: plural(crossing.length, '1 piece crosses a block edge', 'N pieces cross a block edge'), pieceIds: crossing };

    const moved = state.pieces.map((p, i) =>
      ({ ...p, x: Q.geo.round(p.x + blocks[i].col * width), y: Q.geo.round(p.y + blocks[i].row * width) }));
    const { rectanglePiece, squarePiece, made } = rectangleMaker(state, uid);
    const { strips, corners } = sashingLayout(old, newW, answers);
    const fabric = knownFabric(state, fabricId), cornerFabric = knownFabric(state, cornerFabricId);
    const added = [
      ...strips.map((b) => rectanglePiece('Sashing', b, fabric)),
      ...corners.map((b) => squarePiece('Cornerstone', b, cornerFabric)),
    ];

    const snapStep = loweredSnapStep(old.snapStep, width);
    return {
      ok: true,
      quilt: snapStep === null ? { width: newW, height: newH } : { width: newW, height: newH, snapStep },
      shapes: made,
      pieces: [...moved, ...added],
      added: added.map((p) => p.id),
    };
  }

  Q.borders = {
    addBorder,
    addSashing,
    piecesBox,
    // The limits Repeat (Q.blocks) shares with Sashing, so the two tools refuse alike.
    tooBig,
    MAX_BLOCKS,
    MAX_NEW_PIECES,
    // Repeat's plain blocks are made and named as a border's strips are, and take their fabric as the strips do.
    rectangleMaker,
    knownFabric,
  };
})((window.Q = window.Q || {}));
