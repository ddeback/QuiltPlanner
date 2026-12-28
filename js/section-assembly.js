/* A rectangular feature divides the centre into at most five rectangles.
 * Adjacent sashing belongs to the outer sections, so every section can be
 * made with straight seams. Join the sides before adding the full-width ends. */

import { blockMath } from './block-math.js';
import { geo } from './geometry.js';
import { guideFields } from './guide-fields.js';
import { measurements } from './measurements.js';

const near = measurements.sameJoin;

// The same verified layer roles determine both local core dimensions and
// frame instructions, even when a previously saved frame was turned.
function frameOf(shapes, definition, measure, fabric, copies, placement) {
  const frame = blockMath.frameOf(definition, shapes);
  if (!frame) return null;
  // A saved frame may have several orientations in the quilt. Share
  // directions only when the physical cuts and print angles agree.
  function placements(parts) {
    const groups = new Map();
    for (const { ids, mirror, turn } of copies) {
      const cuts = parts.map(part => placement(ids[part.id]));
      const key = cuts.map(s => s.ref + ':' + s.print).join('|');
      if (!groups.has(key)) {
        const pieces = cuts.length === 1 ? { patch: cuts[0] } : { strips: cuts };
        groups.set(key, { ...pieces, poses: [] });
      }
      const { poses } = groups.get(key);
      if (!poses.some(p => p.mirror === mirror && p.turn === turn)) poses.push({ mirror, turn });
    }
    return [...groups.values()];
  }
  function pair(first, second) {
    return { names: [fabric(first.fabricId), fabric(second.fabricId)], placements: placements([first, second]) };
  }
  const layers = frame.layers.map(({ parts, inside, width, height, x, y, endsFirst, sideHeight, endWidth }) => ({
    core: measure(inside.width, inside.height),
    sides: x > 0 && { strip: measure(x, sideHeight), after: measure(width, sideHeight),
      ...pair(parts.left, parts.right) },
    ends: y > 0 && { strip: measure(endWidth, y), after: measure(endWidth, height),
      ...pair(parts.top, parts.bottom) },
    ...(endsFirst && { endsFirst }),
  }));
  const outer = layers.pop();
  if (frame.core.parts.length === 1) outer.corePlacements = placements(frame.core.parts);
  return layers.length ? { ...outer, inner: layers } : outer;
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
