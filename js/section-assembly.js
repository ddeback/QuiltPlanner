/* A rectangular feature divides the centre into at most five rectangles.
 * Adjacent sashing belongs to the outer sections, so every section can be
 * made with straight seams. Join the sides before adding the full-width ends. */

import { blockMath } from './block-math.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { measurements } from './measurements.js';

const near = (a, b) => Math.abs(a - b) <= measurements.JOIN_TOLERANCE;

// Confirm both edges of a frame against the actual outlines. A part name
// alone is no guarantee that a user-edited block still has a frame.
function frameLayer(shapes, parts, bounds) {
  const boxes = {};
  for (const [side, part] of Object.entries(parts)) {
    const shape = shapes.get(part.shapeId);
    // A square strip can reuse an existing square from the shape library.
    if (!['rectangle', 'square'].includes(shape?.type) || part.rotation % 90) return null;
    boxes[side] = geo.bounds(geo.pieceWorldPoints(part, shape));
  }
  const { left, top, width, height } = bounds;
  const x = boxes.left?.w || 0, y = boxes.top?.h || 0;
  if ((!x && !y) || x * 2 >= width || y * 2 >= height) return null;
  const endsFirst = x > 0 && y > 0 && near(boxes.left.h, height);
  const strips = blockMath.frameStrips(bounds, { x, y }, endsFirst);
  if (strips.length !== Object.keys(boxes).length) return null;
  for (const strip of strips) {
    const box = boxes[strip.side];
    if (!box || !near(box.minX, left + strip.x - strip.w / 2) || !near(box.minY, top + strip.y - strip.h / 2) ||
        !near(box.w, strip.w) || !near(box.h, strip.h)) return null;
  }
  return { x, y, endsFirst, sideHeight: strips.find((s) => s.side === 'left')?.h,
    endWidth: strips.find((s) => s.side === 'top')?.w };
}

// Check from the outside inward, stopping at the first unverified layer.
// Sew in the reverse order, retaining the outer frame's original fields.
function frameOf(shapes, definition, measure, fabric) {
  const layers = [];
  let bounds = { left: 0, top: 0, width: definition.width, height: definition.height };
  for (const parts of blockMath.frameLayers(definition.parts)) {
    const layer = frameLayer(shapes, parts, bounds);
    if (!layer) break;
    const { x, y, endsFirst, sideHeight, endWidth } = layer, { left, top, width, height } = bounds;
    bounds = { left: left + x, top: top + y, width: width - 2 * x, height: height - 2 * y };
    layers.push({
      core: measure(bounds.width, bounds.height),
      sides: x > 0 && { strip: measure(x, sideHeight), after: measure(width, sideHeight),
        names: [fabric(parts.left.fabricId), fabric(parts.right.fabricId)] },
      ends: y > 0 && { strip: measure(endWidth, y), after: measure(endWidth, height),
        names: [fabric(parts.top.fabricId), fabric(parts.bottom.fabricId)] },
      ...(endsFirst && { endsFirst }),
    });
  }
  const [outer, ...inner] = layers;
  return inner.length ? { ...outer, inner: inner.reverse() } : outer || null;
}

// Grid slots stay in physical order even when filtered to one section.
// Each item must begin at its neighbour's edge and fill the row's height.
function rowsOf(part, items, measure) {
  const rows = [];
  let row, y = part.top;
  for (const item of items) {
    if (!row || !near(row.top, item.top)) {
      if (!near(item.top, y)) return null;
      y += item.h;
      row = { top: item.top, items: [], widths: [], size: measure(part.width, item.h), joined: measure(part.width, y - part.top) };
      rows.push(row);
    }
    const previous = row.items.at(-1);
    if (!near(item.left, previous ? previous.left + previous.w : part.left) ||
        (previous && !near(item.h, row.items[0].h))) return null;
    row.items.push(item);
    if (previous) row.widths.push(measure(item.left + item.w - part.left, item.h).unfinishedWidth);
  }
  if (!near(y, part.top + part.height) || !rows.length) return null;
  return rows.every((r) => {
    const last = r.items.at(-1);
    return near(last.left + last.w, part.left + part.width);
  }) ? rows : null;
}

function build(state, anchor, items, { measure, frame, block, bands }) {
  const { left, top, w, h } = anchor.box, { width, height } = state.layout.centre;
  const parts = [], joins = [];
  let joinedW = w, joinedH = h;
  function add(position, x, y, width, height) {
    if (near(width, 0) || near(height, 0)) return;
    const letter = guideFields.letterFor(parts.length);
    const drawing = { left: x, top: y, width: geo.round(width), height: geo.round(height) };
    parts.push({ position, letter, left: x, top: y, drawing, ...measure(width, height), items: [] });
    if (position === 'feature') return;
    if (position === 'left' || position === 'right') joinedW += width;
    else joinedH += height;
    joins.push({ letter, position, size: measure(joinedW, joinedH) });
  }
  add('feature', left, top, w, h);
  add('left', 0, top, left, h);
  add('right', left + w, top, width - left - w, h);
  add('top', 0, 0, width, top);
  add('bottom', 0, top + h, width, height - top - h);

  for (const item of items) {
    const { left: x, top: y, w, h } = item;
    const part = parts.find(({ drawing: p }) => x + w / 2 >= p.left && x + w / 2 < p.left + p.width &&
      y + h / 2 >= p.top && y + h / 2 < p.top + p.height);
    if (!part) return null;
    part.items.push(item);
  }
  for (const part of parts) {
    part.rows = rowsOf(part.drawing, part.items, measure);
    if (!part.rows) return null;
    delete part.items;
  }
  return { parts, joins, frame, cornerstones: bands.cornerstones, strips: bands.uprights + bands.strips, block };
}

export const sectionAssembly = { rowsOf, frameOf, build };
