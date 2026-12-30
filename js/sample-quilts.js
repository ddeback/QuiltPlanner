/* Sample quilts: a sample's file as a change to an empty quilt, its card facts and picture. Pure: reads sampleQuiltFiles.
 * A sample file is a Format 3 file whose pieces are all loose in the layout's centre (checked by scripts/sync-samples.mjs). */

import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { markup } from './markup.js';
import { patchLibrary } from './patch-library.js';
import { quiltEdits } from './quilt-edits.js';
import { sampleQuiltFiles } from './sample-quilt-files.js';

const EMPTY_QUILT_MESSAGE = 'A sample quilt goes on an empty quilt';
const SOLIDS_MESSAGE = 'A sample quilt holds solid colours only';
const UNTITLED = 'Untitled quilt';

const loosePieces = (file) => file.layout.centre.pieces;

// The sample quilts in list order, each with its name, its card line and its size and piece count.
function cards(data = sampleQuiltFiles) {
  return data.list.map(({ file, line }) => {
    const sample = data.files[file], { width, height } = layout.quiltSize(sample.layout);
    const size = `${cutPlan.formatInches(width)} × ${cutPlan.formatInches(height)}`;
    return { file, name: sample.name, line, facts: `${size} · ${loosePieces(sample).length} pieces` };
  });
}

// A Format 3 file holds a typed shape by its type and sizes and a custom shape by its points.
const isTyped = (s) => s.type !== 'custom';

// The library's own shape for each file shape the pieces use, by file id; new ones are listed in `made`.
function shapesFor(state, file, uid) {
  const used = new Set(loosePieces(file).map((p) => p.shapeId));
  const { shapeFor, outlineFor, made } = quiltEdits.shapeMaker(state.shapes, uid);
  const ids = new Map(file.shapes.filter((s) => used.has(s.id)).map((s) => {
    const shape = isTyped(s) ? shapeFor(s.type, { ...s.params }, () => s.name) : outlineFor(s.points, s.name);
    return [s.id, shape.id];
  }));
  return { ids, made };
}

// The tree a sample lays: its pieces loose in an empty centre of the sample's size, in file order.
function sampleTree(file, pieces) {
  // Sample files contain a loose centre. Its dimensions retain more
  // precision than the size displayed on the card.
  const { width, height } = file.layout.centre;
  const tree = layout.emptyTree(width, height);
  return { ...tree, layout: { ...tree.layout, centre: { ...tree.layout.centre, pieces } }, order: pieces.map((p) => p.id) };
}

// Pure: the change that lays the sample quilt `file` (one entry of sampleQuiltFiles.files) on an empty quilt, with
// the fabrics and shapes the library lacks; it names an untitled quilt after the sample. Refused, as
// { ok: false, message }, when the quilt has pieces or the file uses a fabric that is not a solid colour.
// `state` and `file` are left alone, and the change holds copies of the file's objects, never the objects themselves.
function changeFrom(state, file, uid) {
  if (state.pieces.length > 0) return { ok: false, message: EMPTY_QUILT_MESSAGE };
  const fabricsUsed = new Set(loosePieces(file).map((p) => p.fabricId));
  const fileFabrics = file.fabrics.filter((f) => fabricsUsed.has(f.id));
  if (fileFabrics.some((f) => f.kind !== 'color')) return { ok: false, message: SOLIDS_MESSAGE };
  const shapes = shapesFor(state, file, uid);
  const { findOrMake, made: fabrics } = patchLibrary.solids(state.fabrics, uid);
  const fabricIds = new Map(fileFabrics.map((f) => {
    const color = f.color.toLowerCase();
    const fabric = findOrMake((value) => value.toLowerCase() === color, () => f.name, color);
    return [f.id, fabric.id];
  }));
  const pieces = loosePieces(file).map((p) => ({
    ...p,
    id: uid('pc'),
    shapeId: shapes.ids.get(p.shapeId),
    fabricId: fabricIds.has(p.fabricId) ? fabricIds.get(p.fabricId) : null,
    fill: { ...p.fill },
  }));
  return quiltEdits.changeWith(state, {
    fabrics,
    shapes: shapes.made,
    replacesDesign: true,
    tree: sampleTree(file, pieces),
    added: pieces.map((p) => p.id),
    ...(state.name === UNTITLED ? { name: file.name } : {}),
  });
}

// The sample quilt drawn small for its card: one polygon per piece, in piece order, filled with its fabric's colour.
function picture(file) {
  const esc = markup.esc;
  const shapes = new Map(file.shapes.map((s) => [s.id, isTyped(s) ? { ...s, points: geo.buildShape(s.type, s.params) } : s]));
  const colours = new Map(file.fabrics.map((f) => [f.id, f.color]));
  const polygons = loosePieces(file).map((p) => {
    const points = geo.pieceWorldPoints(p, shapes.get(p.shapeId)).map(([x, y]) => `${esc(geo.round(x))},${esc(geo.round(y))}`);
    const fill = colours.has(p.fabricId) ? colours.get(p.fabricId) : 'none';
    return `<polygon points="${points.join(' ')}" fill="${esc(fill)}"/>`;
  });
  const { width, height } = layout.quiltSize(file.layout);
  const viewBox = `0 0 ${esc(width)} ${esc(height)}`;
  return `<svg viewBox="${viewBox}" aria-hidden="true" focusable="false">${polygons.join('')}</svg>`;
}

export const sampleQuilts = { cards, changeFrom, picture };
