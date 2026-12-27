/* A row consumes complete units left to right. A column can first consume
 * a stack top to bottom. The first member's part ID names each unit, so
 * neither painting order nor the order of the unit inventory is a join. */
import { geo } from './geometry.js';
import { measurements } from './measurements.js';
import { placedTriangle } from './unit-geometry.js';

const near = measurements.sameJoin;

function corner([x, y], box) {
  const side = near(x, box.minX) ? 'left' : near(x, box.maxX) ? 'right' : '';
  const end = near(y, box.minY) ? 'upper' : near(y, box.maxY) ? 'lower' : '';
  return side && end && end + ' ' + side;
}

// Resolve the sewing orientation from the actual outline, including flips.
// A quarter triangle has a long edge on the outside of its unit. A half
// triangle has its right angle at one of the unit's four corners.
function orientation(part, points, box) {
  const triangle = placedTriangle(part, null, points, null);
  const at = corner(triangle.corner, box);
  if (at) return { id: part.id, corner: at };
  const on = (axis, position) => triangle.long.every(p => near(p[axis], position));
  const edge = on(1, box.minY) ? 'top' : on(1, box.maxY) ? 'bottom' :
    on(0, box.minX) ? 'left' : on(0, box.maxX) ? 'right' : null;
  return edge && { id: part.id, edge };
}

// Unit recognition already verifies the internal diagonal seams. For a row
// the result must also fill an axis-aligned rectangle in the block's axes.
// Use the span of a single member to avoid accumulating rounded positions.
function rectangle({ type, partIds }, remaining, shapes) {
  const pieces = [];
  for (const id of partIds) {
    const part = remaining.get(id), shape = part && shapes.get(part.shapeId);
    if (!shape || geo.shapeBulgeWire(shape) || shape.points?.length !== (type === 'patch' ? 4 : 3)) return null;
    remaining.delete(id);
    pieces.push({ part, points: geo.pieceWorldPoints(part, shape) });
  }
  const box = geo.bounds(pieces.flatMap(p => p.points));
  const area = pieces.reduce((sum, p) => sum + geo.polygonArea(p.points), 0);
  if (!measurements.fillsRectangle(box, area)) return null;
  const id = partIds[0];
  if (type === 'patch') {
    if (!pieces[0].points.every(p => corner(p, box))) return null;
    return { id, type, box, width: box.w, height: box.h, members: [{ id }] };
  }
  const members = pieces.map(p => orientation(p.part, p.points, box));
  if (members.some(m => !m)) return null;
  const quarters = members.filter(m => m.edge).length;
  if (quarters !== { hst: 0, qst: 4, split: 2, geese: 1 }[type]) return null;
  const span = type === 'geese' || type === 'qst' ? 'edge' : 'corner';
  const base = pieces[members.findIndex(m => m[span])];
  const { w, h } = geo.bounds(base.points);
  const width = type === 'qst' ? Math.max(w, h) : w, height = type === 'qst' ? width : h;
  if (!near(width, box.w) || !near(height, box.h)) return null;
  return { id, type, box, width, height, members };
}

function inventory(block, shapes, units) {
  const remaining = new Map(block.parts.map(p => [p.id, p])), result = new Map();
  for (const unit of units) {
    const item = rectangle(unit, remaining, shapes);
    if (!item) return null;
    result.set(item.id, item);
  }
  return remaining.size ? null : result;
}

// Check both the drawn seam and the lengths to be joined. A closed outline
// alone could hide an interior gap or overlap. Never look up a substitute
// when the plan consumes a part more than once or omits one.
function join(items, across) {
  if (!items.length || items.some(item => !item)) return null;
  const [start, end, length, shared] = across ? ['minX', 'maxX', 'width', 'height'] : ['minY', 'maxY', 'height', 'width'];
  const [from, to] = across ? ['minY', 'maxY'] : ['minX', 'maxX'];
  const first = items[0], box = { ...first.box };
  let cursor = box[start], total = 0;
  for (const item of items) {
    if (!near(cursor, item.box[start]) || !near(box[from], item.box[from]) || !near(box[to], item.box[to]) ||
        !measurements.sameSide(item[shared], first[shared])) return null;
    cursor = item.box[end];
    total += item[length];
  }
  box[end] = cursor;
  box[across ? 'w' : 'h'] = cursor - box[start];
  return { items, box, [length]: total, [shared]: first[shared] };
}

function consume(block, units, rows) {
  if (!units || !Array.isArray(rows) || !rows.length || rows.length > units.size) return null;
  function take(id) {
    const unit = units.get(id);
    units.delete(id);
    return unit;
  }
  const result = [];
  for (const row of rows) {
    if (!Array.isArray(row) || !row.length || row.length > units.size) return null;
    const made = join(Array.from(row, ref => {
      if (!Array.isArray(ref)) return take(ref);
      return ref.length >= 2 && ref.length <= units.size && join(Array.from(ref, take), false);
    }), true);
    if (!made) return null;
    result.push(made);
  }
  const top = join(result, false);
  if (!top || units.size || !near(top.box.minX, 0) || !near(top.box.minY, 0) ||
      !near(top.box.maxX, block.width) || !near(top.box.maxY, block.height) ||
      !near(top.width, block.width) || !near(top.height, block.height)) return null;
  return top;
}

function resolve(block, shapes) {
  const { units, rows } = block.construction;
  return rows ? consume(block, inventory(block, shapes, units), rows) : null;
}

// Only grouping a new definition can propose rows. Split at full-width
// horizontal seams, then full-height vertical seams within each row.
function bands(items, start, end) {
  const result = [];
  let last = -Infinity;
  for (const item of items.sort((a, b) => a.box[start] - b.box[start])) {
    if (item.box[start] >= last - measurements.JOIN_TOLERANCE) result.push([]);
    result.at(-1).push(item);
    last = Math.max(last, item.box[end]);
  }
  return result;
}

function rows(block, shapes, units) {
  const items = inventory(block, shapes, units);
  if (!items) return;
  const proposed = bands([...items.values()], 'minY', 'maxY').map(row =>
    bands(row, 'minX', 'maxX').map(stack => stack.length === 1 ? stack[0].id :
      stack.sort((a, b) => a.box.minY - b.box.minY).map(item => item.id)));
  if (consume(block, items, proposed)) return proposed;
}

export const compoundJoins = { rows, resolve, valid: (block, shapes) => !!resolve(block, shapes) };
