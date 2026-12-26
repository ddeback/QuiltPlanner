/* A library block is one complete placement and its own shapes and fabrics.
 * The editor's paste handles matching those records to the destination. These
 * readers never open a project in the editor or write to the current quilt. */
(function (Q) {
  'use strict';

  const { LIMITS, ON_POINT, CELL_KIND, isLoose } = Q.blockMath;
  const invalidSelection = 'Select one whole linked block or the loose pieces of one block.';

  function blockName(value) {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!Q.blockMath.isBlockName(name)) throw new Error('Use a block name of 1 to ' + LIMITS.nameLength + ' characters.');
    return name;
  }

  // A standalone one-cell project also serves as the view for a thumbnail
  // and cutting plan. Keep the cell's pose, the part ids and the drawing order.
  function stateOf(entry) {
    const { width, height, clipboard, copy } = entry;
    const name = blockName(entry.name), block = { ...clipboard.blocks[0], name };
    const tree = Q.layout.emptyTree(width, height);
    // A definition without any linked copies starts with the parts themselves.
    const ids = Object.fromEntries(clipboard.pieces.map((p) => [p.block?.part ?? p.id, p.id]));
    tree.blocks = [block];
    tree.order = clipboard.pieces.map((p) => p.id);
    tree.layout.centre.grids = [{
      id: 'grd_library', block: block.id, left: 0, top: 0, across: 1, down: 1,
      arrangement: Q.blockMath.coveringGrid(block, copy.rotation).arrangement,
      cells: [{ copy, ids }], plainFabric: null, triangles: null, sashing: null,
    }];
    const view = Q.layout.view(tree, clipboard.shapes);
    return {
      name, locked: false, quilt: { ...Q.recordChecks.defaultQuilt(), width, height },
      ...tree, pieces: view.pieces, shapes: view.shapes, fabrics: clipboard.fabrics,
    };
  }

  function entryOf(state, definition, pieces, pose, value) {
    const name = blockName(value), copy = { ...pose };
    const clipboard = Q.patchLibrary.capture(state, pieces, [{ definition, pieces }]);
    const missing = Q.patchLibrary.missing(clipboard);
    if (missing) throw new Error('Cannot use ' + name + '. The block is missing a ' + missing + '.');
    clipboard.blocks[0].name = name;
    const { arrangement } = Q.blockMath.coveringGrid(definition, copy.rotation);
    const side = arrangement === ON_POINT ? Q.geo.round(definition.width * Math.SQRT2) : null;
    const entry = { name, width: side ?? definition.width, height: side ?? definition.height, clipboard, copy };
    // The source block can be anywhere in a bordered or sashed quilt.
    clipboard.pieces = stateOf(entry).pieces;
    return entry;
  }

  function linked(state, pieces, name) {
    const first = pieces[0], link = first.block;
    const definition = state.blocks.find((block) => block.id === link.id);
    if (!definition || !pieces.every((p) => p.block?.placed === link.placed) || !Q.blockMath.isIntact(definition, pieces))
      throw new Error(invalidSelection);
    const grid = state.layout.centre.grids.find((g) => g.id === first.origin.node);
    return entryOf(state, definition, pieces, grid.cells[first.origin.cell].copy, name ?? definition.name);
  }

  // Repeat only the selected patches on a blank canvas. Use their displayed
  // positions so a patch freed into a cell by Unlink can travel with its
  // neighbours, without changing that grid or carrying its borders or sashing.
  function loose(state, pieces, name, key = 'library') {
    if (!pieces.length || !pieces.every((p) => isLoose(p) || p.origin.kind === CELL_KIND)) throw new Error(invalidSelection);
    const ids = pieces.map((p) => p.id);
    const tree = Q.layout.emptyTree(state.quilt.width, state.quilt.height);
    tree.layout.centre.pieces = pieces.map(Q.recordChecks.pieceAsStored);
    tree.order = ids;
    const scratch = { ...state, ...tree, pieces: Q.layout.view(tree, state.shapes).pieces };
    const change = Q.blocks.repeat(scratch, ids, { name, across: 1, down: 1 }, (prefix) => prefix + '_' + key);
    if (!change.ok) throw new Error(change.message);
    const [definition] = change.tree.blocks;
    if (definition.parts.length !== pieces.length) throw new Error('Every selected piece needs a readable shape.');
    const view = Q.layout.view(change.tree, state.shapes);
    return entryOf({ ...state, ...change.tree }, definition, view.pieces, change.tree.layout.centre.grids[0].cells[0].copy, definition.name);
  }

  function fromSelection(state, ids, name) {
    const wanted = new Set(ids);
    const selected = state.pieces.filter((p) => wanted.has(p.id));
    if (selected.length !== wanted.size || !selected.length) throw new Error(invalidSelection);
    return selected[0].block ? linked(state, selected, name) : loose(state, selected, name);
  }

  function read(data) {
    const { opened, repairs } = Q.store.readProjectFile(data);
    // Normal Open may repair a quilt. A library import must not silently drop
    // a definition, a patch or an image and offer the result as a whole block.
    if (Q.recordChecks.wasRepaired(repairs) || (data.blocks?.length ?? 0) !== opened.tree.blocks.length)
      throw new Error('This quilt needs repairs. Open it separately and check its blocks before importing.');
    const { pieces, shapes, width, height } = Q.layout.view(opened.tree, opened.shapes);
    return { ...opened.tree, name: opened.name, quilt: { ...opened.quilt, width, height }, pieces, shapes, fabrics: opened.fabrics };
  }

  function fromFile(text) {
    const state = read(JSON.parse(text));
    if (!state.blocks.length) {
      if (!state.pieces.length) throw new Error('This quilt has no pieces.');
      return [{ ...loose(state, state.pieces, state.name), fromLoose: true }];
    }
    // One entry per definition, preserving the first placement of each in
    // drawing order, including the orientation of a saved one-block file.
    const first = new Map();
    for (const piece of state.pieces) {
      if (!piece.block) continue;
      const { id, placed } = piece.block;
      if (!first.has(id)) first.set(id, []);
      const group = first.get(id);
      if (!group.length || group[0].block.placed === placed) group.push(piece);
    }
    return state.blocks.map((definition) => {
      const pieces = first.get(definition.id);
      if (pieces) return linked(state, pieces);
      // Unlink can free every cell while the grid still names its original
      // definition. Use that definition, not the independently edited cells.
      return entryOf(state, definition, definition.parts, { rotation: 0, flipX: 1, flipY: 1 }, definition.name);
    });
  }

  // Finished repeat widths of the built-in samples. Tumbling Blocks is a
  // continuous field of interlocking diamonds without a rectangular cell.
  const sides = {
    'patchwork-squares': 9, 'nine-patch': 12, 'rail-fence': 6, 'log-cabin': 12, 'half-log-cabin': 10,
    pinwheel: 10, 'churn-dash': 12, 'sawtooth-star': 12, 'hunters-star': 12, 'ohio-star': 12,
    'card-trick': 12, 'irish-chain-on-point': 10,
  };

  // Turn the first Irish Chain diamond upright before selecting the block.
  // Undo the sample's four-decimal rounding on its 2-inch patch grid.
  function upright(piece, side) {
    const half = side / Math.SQRT2;
    const [x, y] = Q.geo.rotateAround([piece.x, piece.y], [half, half], -45);
    const position = (n) => Math.round((n - half + side / 2) * 1000) / 1000;
    return { ...piece, x: position(x), y: position(y), rotation: Q.geo.normAngle(piece.rotation - 45) };
  }

  function samples() {
    return Object.entries(sides).map(([slug, side]) => {
      const state = read(Q.sampleQuiltFiles.files[slug]);
      const diamond = slug === 'irish-chain-on-point';
      if (diamond) state.pieces = state.pieces.map((p) => upright(p, side));
      const inside = Q.quiltChecks.readable(state).filter(({ box }) =>
        box.minX >= -0.001 && box.minY >= -0.001 && box.maxX <= side + 0.001 && box.maxY <= side + 0.001);
      const entry = loose(state, inside.map(({ piece }) => piece), diamond ? 'Irish Chain' : state.name, slug);
      return { ...entry, slug };
    });
  }

  const toFile = (entry) => Q.store.exportProjectFile(stateOf(entry));
  Q.blockLibrary = { samples, fromFile, fromSelection, stateOf, toFile };
})((globalThis.Q = globalThis.Q || {}));
