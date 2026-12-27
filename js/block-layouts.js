/* Library placement and the nine-block sampler. Build the example with the same
 * linker a quilter uses for one block. No example project lives in the store. */

import { borders as bordersApi } from './borders.js';
import { editCore } from './edit-core.js';
import { layout } from './layout.js';
import { measurements } from './measurements.js';
import { mixedGrids } from './mixed-grids.js';
import { patchLibrary } from './patch-library.js';
import { quiltChecks } from './quilt-checks.js';
import { quiltEdits } from './quilt-edits.js';
import { recordChecks } from './record-checks.js';

function sampler(entries, data) {
  const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));
  const { rows: samplerRows } = data.sampler;
  const size = 12, side = samplerRows.length * size;
  let serial = 0;
  const uid = (prefix) => prefix + '_sampler_' + (++serial);
  const name = 'Mixed block sampler';
  let state = {
    ...layout.emptyTree(side, side), name, locked: false,
    quilt: { ...recordChecks.defaultQuilt(), width: side, height: side },
    shapes: [], fabrics: [], pieces: [],
  };
  const rows = samplerRows.map((row, y) => row.map((slug, x) => {
    const entry = bySlug.get(slug);
    if (!entry || entry.width !== size || entry.height !== size)
      throw new Error('The sampler needs a 12″ block from ' + slug + '.');
    const change = quiltEdits.paste(state, entry.clipboard, { corner: [x * size, y * size] }, uid);
    state = editCore.preview(state, change);
    return entry.name;
  }));
  const clipboard = quiltEdits.clipboardOf(state, state.order);
  return { name, width: side, height: side, state, clipboard, rows, slug: 'mixed-sampler' };
}

// The picker advertises the finished side. Sample generation checks that
// the normal layout operations below actually produce that measurement.
const samplerFrames = [
  { side: 44, border: 4, sashing: 0 },
  { side: 48, border: 4, sashing: 2 },
];

function framedSampler(base, { border, sashing }, data) {
  let serial = 0, state = base;
  const uid = (prefix) => prefix + '_frame_' + (++serial);
  // Paste remaps local ids. Match the source record using the same rule
  // so a renamed fabric still has its assigned role in the sampler.
  const roles = data.sampler.fabrics;
  function fabric(role) {
    const source = data.files[roles.source]?.fabrics.find(f => f.id === roles[role]);
    const match = source && base.fabrics.find(f => patchLibrary.sameRecord(f, source));
    if (!match) throw new Error('Missing sampler ' + role + ' fabric from ' + roles.source + '.');
    return match.id;
  }
  function apply(change) {
    state = editCore.preview(state, change);
  }
  if (sashing) {
    apply(bordersApi.addSashing(state, { width: sashing, cornerstones: true, fabricId: fabric('sashing'), cornerFabricId: fabric('cornerstones') }, uid));
  } else state = mixedGrids.combine(state);
  apply(bordersApi.addBorder(state, { width: border, fabricId: fabric('border') }, uid));
  return { ...state, name: base.name + ' ' + state.quilt.width + 'in' };
}

// Look for an empty rectangle, from left to right in each row. Skip occupied
// spans up to the next bottom edge. The preview still checks the actual
// polygons, and its controls let the quilter override this suggestion.
function nextSpace(state, width, height) {
  const { centre } = state.layout;
  const pieces = layout.piecesInCentre(state, state.pieces.filter(p => p.origin.kind !== 'border'));
  const boxes = quiltChecks.readable({ ...state, pieces: pieces.filter(p => !p.block) }).map((item) => item.box);
  // Even the empty edges of a linked design belong to its cell.
  for (const { box } of quiltEdits.blockFrames(state, pieces)) boxes.push(box);
  boxes.sort((a, b) => a.minX - b.minX);
  if (!boxes.length) return [0, 0];
  const eps = 0.0001, right = centre.width, bottom = centre.height;
  for (let top = 0; top + height <= bottom + eps;) {
    let left = 0, next = Infinity;
    for (const box of boxes) {
      if (box.minX >= left + width - eps) break;
      if (box.maxX <= left + eps || box.maxY <= top + eps || box.minY >= top + height - eps) continue;
      left = box.maxX;
      next = Math.min(next, box.maxY);
      if (left + width > right + eps) break;
    }
    if (left + width <= right + eps) return [measurements.calculated(left), measurements.calculated(top)];
    top = next;
  }
  return [centre.width, 0];
}

export const blockLayouts = { sampler, samplerFrames, framedSampler, nextSpace };
