/* A draft is a square grid of finished units. Save ordinary linked patches so
 * the cutter, fabric library and .quilt reader need no draft-specific records. */
(function (Q) {
  'use strict';

  const MAX_ACROSS = 12;
  const turns = [0, 90, 180, 270];
  const types = ['square', 'hst', 'qst'];
  const { min, max } = Q.editCore.CANVAS_SIDE;

  function divisions(size) {
    if (!Number.isFinite(size) || size < min || size > max) return [];
    const counts = [];
    for (let n = 1; n <= MAX_ACROSS; n++) {
      const ticks = 8 * size / n;
      if (Math.abs(ticks - Math.round(ticks)) < 1e-9) counts.push(n);
    }
    return counts;
  }

  // A half-square triangle's right angle starts at the upper left. An
  // hourglass's first triangle has its long edge at the top. Reflect that
  // reference corner or edge, then reverse the sense of the original turn.
  function paint(cells, across, index, unit, symmetry = 'none') {
    if (!Number.isInteger(across) || across < 1 || across > MAX_ACROSS || cells.length !== across * across ||
        !Number.isInteger(index) || index < 0 || index >= cells.length) throw new Error('Choose a cell in the draft.');
    const result = cells.slice(), row = Math.floor(index / across), col = index % across;
    const otherRow = across - 1 - row, otherCol = across - 1 - col;
    const horizontal = col !== otherCol && (symmetry === 'horizontal' || symmetry === 'four');
    const vertical = row !== otherRow && (symmetry === 'vertical' || symmetry === 'four');
    const corner = unit?.type === 'hst' ? 90 : 0, rotation = unit?.rotation ?? 0;
    function place(r, c, turn) {
      result[r * across + c] = unit ? { ...unit, rotation: Q.geo.normAngle(turn) } : null;
    }
    place(row, col, rotation);
    if (horizontal) place(row, otherCol, corner - rotation);
    if (vertical) place(otherRow, col, corner + 180 - rotation);
    if (horizontal && vertical) place(otherRow, otherCol, rotation + 180);
    return result;
  }

  // Patch bounding-box centres in a 1 × 1 cell. The QST shape's size is its
  // long edge, so its centre is a quarter of the way in from that edge.
  const quarterCentres = [[0.5, 0.25], [0.75, 0.5], [0.5, 0.75], [0.25, 0.5]];
  function patches({ type, rotation, primary, secondary }) {
    if (type === 'square') return [{ type, x: 0.5, y: 0.5, rotation, fabricId: primary }];
    const offsets = type === 'hst' ? [0, 180] : turns;
    return offsets.map((offset, i) => {
      const turn = (rotation + offset) % 360;
      const [x, y] = type === 'hst' ? [0.5, 0.5] : quarterCentres[turn / 90];
      return { type, x, y, rotation: turn, fabricId: i % 2 ? secondary : primary };
    });
  }

  // A reflected triangle can occupy the same space as a rotated one. Keep
  // the original flips and print placement when reopening a grid for editing.
  function flipTurn(type, { flipX, flipY }) {
    if (type === 'square') return 0;
    if (type === 'qst') return flipY === -1 ? 180 : 0;
    if (flipX === -1) return flipY === -1 ? 180 : 90;
    return flipY === -1 ? 270 : 0;
  }

  function entry({ name, size, across, cells, fabrics }) {
    if (typeof name !== 'string' || !Q.blockMath.isBlockName(name.trim()))
      throw new Error('Give the block a name of 1 to ' + Q.blockMath.LIMITS.nameLength + ' characters.');
    if (!Number.isFinite(size) || size < min || size > max)
      throw new Error('Choose a finished size from ' + min + '″ to ' + max + '″.');
    if (!divisions(size).includes(across))
      throw new Error('Choose a grid with units that fall on ⅛″ ruler marks.');
    if (!Array.isArray(cells) || cells.length !== across * across) throw new Error('Fill the whole grid before saving.');
    const palette = new Set(Array.isArray(fabrics) ? fabrics.map((f) => f.id).filter(Q.recordChecks.isOwnId) : []);
    const tree = Q.layout.emptyTree(size, size), shapes = new Map(), side = size / across;
    for (const [index, unit] of cells.entries()) {
      if (!unit || !types.includes(unit.type)) throw new Error('Fill every cell with a square, HST or hourglass.');
      const { type, primary, secondary, rotation } = unit;
      if (!turns.includes(rotation)) throw new Error('Turn each unit in 90° steps.');
      if (!palette.has(primary)) throw new Error('Choose a fabric for every unit.');
      if (type !== 'square' && (!palette.has(secondary) || primary === secondary))
        throw new Error('Choose two different fabrics for an HST or hourglass.');
      if (!shapes.has(type)) {
        const params = { size: side }, label = Q.geo.SHAPE_TYPES[type].label;
        shapes.set(type, { id: 'draft_' + type, type, params, points: Q.geo.buildShape(type, params),
          name: label + ' ' + Q.cutPlan.formatTarget(side) });
      }
      const row = Math.floor(index / across), col = index % across;
      for (const [i, patch] of patches(unit).entries()) {
        const id = 'draft_' + (tree.order.length + 1);
        const { flipX = 1, flipY = 1, fill = {} } = unit.placements?.[i] || {};
        tree.order.push(id);
        tree.layout.centre.pieces.push({
          id, shapeId: shapes.get(type).id, x: (col + patch.x) * side, y: (row + patch.y) * side,
          rotation: Q.geo.normAngle(patch.rotation - flipTurn(type, { flipX, flipY })), flipX, flipY,
          scale: 1, fabricId: patch.fabricId, fill,
        });
      }
    }
    const library = [...shapes.values()], view = Q.layout.view(tree, library);
    const state = { ...tree, shapes: library, pieces: view.pieces, fabrics, quilt: { width: size, height: size } };
    return Q.blockLibrary.fromSelection(state, tree.order, name.trim());
  }

  // Read the visible geometry, independent of part ids, drawing order between
  // units or library shape names. A complete unit uses every expected pose
  // once. For an hourglass the two pairs must each use opposite edges.
  function readUnit(group, side) {
    const [first] = group;
    if (!first) return null;
    const { type, rotation } = first, primary = first.part.fabricId;
    const other = type === 'hst' ? 180 : 90;
    const secondary = type === 'square' ? null : group.find((p) => p.rotation === (rotation + other) % 360)?.part.fabricId;
    if (type !== 'square' && (!secondary || primary === secondary)) return null;
    const unit = { type, rotation, primary, secondary }, expected = patches(unit);
    if (group.length !== expected.length) return null;
    const placements = [];
    for (const patch of expected) {
      const found = group.find((p) => p.type === type && p.rotation === patch.rotation);
      // A quarter of an odd number of eighths lies exactly halfway between
      // the two four-place positions the linked definition can store.
      if (!found || found.part.fabricId !== patch.fabricId ||
          Math.abs(found.x - patch.x) * side > 0.000051 || Math.abs(found.y - patch.y) * side > 0.000051) return null;
      const { flipX = 1, flipY = 1, fill = {} } = found.part;
      placements.push({ flipX, flipY, fill });
    }
    if (placements.some((p) => p.flipX !== 1 || p.flipY !== 1 || Object.keys(p.fill).length))
      unit.placements = structuredClone(placements);
    return unit;
  }

  function read(definition, shapes) {
    if (!definition?.parts?.length || definition.parts.length > 4 * MAX_ACROSS ** 2 || !Array.isArray(shapes) ||
        !Number.isFinite(definition.width) || !Number.isFinite(definition.height) ||
        Math.abs(definition.width - definition.height) > 1e-9)
      return null;
    const size = Q.geo.round(definition.width), byId = new Map(shapes.map((s) => [s.id, s]));
    let across, side, groups;
    for (const part of definition.parts) {
      const shape = byId.get(part.shapeId);
      if (!shape?.params || !part.fabricId) return null;
      const rectangle = shape.type === 'rectangle' && shape.params.w === shape.params.h;
      const type = rectangle ? 'square' : shape.type;
      if (!types.includes(type)) return null;
      const length = (rectangle ? shape.params.w : shape.params.size) * Q.geo.pieceScale(part);
      if (!groups) {
        across = Math.round(size / length);
        if (!divisions(size).includes(across)) return null;
        side = size / across;
        groups = Array.from({ length: across * across }, () => []);
      }
      const rotation = Q.geo.normAngle((part.rotation ?? 0) + flipTurn(type, part));
      const x = part.x / side, y = part.y / side;
      if (!turns.includes(rotation) || !Number.isFinite(length) || Math.abs(length - side) > 1e-6 ||
          !(x >= 0 && x < across && y >= 0 && y < across)) return null;
      const col = Math.floor(x), row = Math.floor(y);
      groups[row * across + col].push({ type, rotation, x: x - col, y: y - row, part });
    }
    const cells = groups.map((group) => readUnit(group, side));
    return cells.every(Boolean) ? { size, across, cells } : null;
  }

  Q.blockDraft = { divisions, paint, patches, entry, read };
})((globalThis.Q = globalThis.Q || {}));
