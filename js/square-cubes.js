/* Two straight-set Tumbling Cubes repeats. Shift each 6″ band by half a cube
 * so the 12″ block tiles on all four sides without rotating any repeats. */
(function (Q) {
  'use strict';

  const cream = 'fabric-cream', denim = 'fabric-denim', navy = 'fabric-navy';
  const fabrics = [
    { id: cream, name: 'Cream', kind: 'color', color: '#f3ead8' },
    { id: denim, name: 'Denim', kind: 'color', color: '#608ba6' },
    { id: navy, name: 'Navy', kind: 'color', color: '#22344f' },
  ];

  function shape(type, size) {
    const params = { size }, label = Q.geo.SHAPE_TYPES[type].label;
    return {
      id: 'shape-' + type + '-' + size, name: label + ' ' + size + '″', type, params,
      points: Q.geo.buildShape(type, params),
    };
  }

  function repeat(slug, name, size) {
    const tree = Q.layout.emptyTree(12, 12), square = shape('square', size);
    const triangle = size === 2 ? shape('hst', size) : null;
    const shapes = triangle ? [square, triangle] : [square];
    function add(x, y, patch, fabricId, rotation = 0) {
      const id = slug + '-' + (tree.order.length + 1);
      tree.order.push(id);
      tree.layout.centre.pieces.push({ id, x, y, shapeId: patch.id, fabricId, rotation, flipX: 1, flipY: 1, scale: 1, fill: {} });
    }

    const half = triangle ? 2 : 3;
    for (let y = size / 2; y < 12; y += size) {
      const tier = Math.floor(y / 6), dy = y % 6 - half;
      for (let x = size / 2; x < 12; x += size) {
        const dx = (x + tier * half) % (2 * half) - half;
        // Above a light top, the two sides belong to the previous tier.
        const side = (dx < 0) === (dy < 0) ? navy : denim;
        if (!triangle) {
          // Assign diagonal ties to the face above. Light widths are 0, 2, 4, 6, 4, 2.
          const distance = Math.abs(dx) + Math.abs(dy);
          const light = distance < half || (distance === half && dy > 0);
          add(x, y, square, light ? cream : side);
        } else if (dy > half) {
          add(x, y, square, side);
        } else {
          // The unturned right angle is at the upper left. Cream faces inwards.
          const turn = dy < 0 ? (dx < 0 ? 0 : 90) : (dx < 0 ? 270 : 180);
          add(x, y, triangle, side, turn);
          add(x, y, triangle, cream, (turn + 180) % 360);
        }
      }
    }
    const state = {
      ...tree, name, locked: false, quilt: { ...Q.recordChecks.defaultQuilt(), width: 12, height: 12 },
      shapes, fabrics, pieces: Q.layout.view(tree, shapes).pieces,
    };
    return { ...Q.blockLibrary.fromSelection(state, tree.order, name), slug };
  }

  function blocks() {
    return [
      repeat('tumbling-hst', 'Tumbling Cubes · HST', 2),
      repeat('tumbling-squares', 'Tumbling Cubes · all squares', 1),
    ];
  }

  // A downloadable quilt keeps its nine repeats in one editable grid.
  function example(entry) {
    const state = Q.blockLibrary.stateOf(entry);
    let serial = 0;
    const change = Q.blocks.changeBlocks(state, state.layout.centre.grids[0].id,
      { across: 3, down: 3 }, (prefix) => prefix + '_demo_' + (++serial));
    if (!change.ok) throw new Error(change.message);
    const { width, height, pieces, shapes } = Q.layout.view(change.tree, state.shapes);
    const quilt = { ...state.quilt, width, height };
    if (entry.slug === 'tumbling-hst') quilt.sewing = { triangles: 'sew', triangleSquares: 'twoAtATime' };
    return { ...state, ...change.tree, quilt, pieces, shapes };
  }

  Q.squareCubes = { blocks, example };
})((globalThis.Q = globalThis.Q || {}));
