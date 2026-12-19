/* Sample quilts: a sample's file as a change to an empty quilt, its card facts and picture. Pure: reads Q.sampleQuiltFiles.
 * A sample file is a format 2 file whose pieces are all loose in the layout's centre (scripts/sample-quilts/quiltfile.py keeps it so). */
(function (Q) {
  'use strict';

  const EMPTY_QUILT_MESSAGE = 'A sample quilt goes on an empty quilt';
  const SOLIDS_MESSAGE = 'A sample quilt holds solid colours only';
  const UNTITLED = 'Untitled quilt';

  const loosePieces = (file) => file.layout.centre.pieces;

  // The sample quilts in list order, each with its name, its card line and its size and piece count.
  function cards(data = Q.sampleQuiltFiles) {
    return data.list.map(({ file, line }) => {
      const sample = data.files[file], { width, height } = Q.layout.quiltSize(sample.layout);
      const size = `${Q.cutPlan.formatInches(width)} × ${Q.cutPlan.formatInches(height)}`;
      return { file, name: sample.name, line, facts: `${size} · ${loosePieces(sample).length} pieces` };
    });
  }

  // Finds a colour fabric by its colour or makes it, as Q.quiltEdits.shapeMaker does shapes. fabricFor gives the first
  // colour fabric of `fabrics`, or of those it has made, of this colour (case ignored); else a new one, made once and
  // listed in `made`, named as the file names it or, when another fabric has that name, numbered: Rust 2, Rust 3.
  // `fabrics` itself is left alone.
  function fabricMaker(fabrics, uid) {
    const known = fabrics.slice();
    const made = [];
    function fabricFor({ name, color }) {
      const wanted = String(color).toLowerCase();
      const found = known.find((f) => f.kind === 'color' && String(f.color).toLowerCase() === wanted);
      if (found) return found;
      const taken = new Set(known.map((f) => f.name));
      let free = name;
      for (let i = 2; taken.has(free); i++) free = `${name} ${i}`;
      const fabric = { id: uid('fab'), name: free, kind: 'color', color: wanted };
      known.push(fabric);
      made.push(fabric);
      return fabric;
    }
    return { fabricFor, made };
  }

  // A format 2 file holds a typed shape by its type and sizes and a custom shape by its points.
  const isTyped = (s) => s.type !== 'custom';

  // The library's own shape for each file shape the pieces use, by file id; new ones are listed in `made`.
  function shapesFor(state, file, uid) {
    const used = new Set(loosePieces(file).map((p) => p.shapeId));
    const { shapeFor, outlineFor, made } = Q.quiltEdits.shapeMaker(state.shapes, uid);
    const ids = new Map(file.shapes.filter((s) => used.has(s.id)).map((s) => {
      const shape = isTyped(s) ? shapeFor(s.type, { ...s.params }, () => s.name) : outlineFor(s.points, s.name);
      return [s.id, shape.id];
    }));
    return { ids, made };
  }

  // The tree a sample lays: its pieces loose in an empty centre of the sample's size, in file order.
  function sampleTree(file, pieces) {
    const { width, height } = Q.layout.quiltSize(file.layout);
    const tree = Q.layout.emptyTree(width, height);
    return { ...tree, layout: { ...tree.layout, centre: { ...tree.layout.centre, pieces } }, order: pieces.map((p) => p.id) };
  }

  // Pure: the change that lays the sample quilt `file` (one entry of Q.sampleQuiltFiles.files) on an empty quilt, with
  // the fabrics and shapes the library lacks; it names an untitled quilt after the sample. Refused, as
  // { ok: false, message }, when the quilt has pieces or the file uses a fabric that is not a solid colour.
  // `state` and `file` are left alone, and the change holds copies of the file's objects, never the objects themselves.
  function changeFrom(state, file, uid) {
    if (state.pieces.length > 0) return { ok: false, message: EMPTY_QUILT_MESSAGE };
    const fabricsUsed = new Set(loosePieces(file).map((p) => p.fabricId));
    const fileFabrics = file.fabrics.filter((f) => fabricsUsed.has(f.id));
    if (fileFabrics.some((f) => f.kind !== 'color')) return { ok: false, message: SOLIDS_MESSAGE };
    const shapes = shapesFor(state, file, uid);
    const { fabricFor, made: fabrics } = fabricMaker(state.fabrics, uid);
    const fabricIds = new Map(fileFabrics.map((f) => [f.id, fabricFor(f).id]));
    const pieces = loosePieces(file).map((p) => ({
      ...p,
      id: uid('pc'),
      shapeId: shapes.ids.get(p.shapeId),
      fabricId: fabricIds.has(p.fabricId) ? fabricIds.get(p.fabricId) : null,
      fill: { ...p.fill },
    }));
    return Q.quiltEdits.changeWith(state, {
      fabrics,
      shapes: shapes.made,
      tree: sampleTree(file, pieces),
      added: pieces.map((p) => p.id),
      ...(state.name === UNTITLED ? { name: file.name } : {}),
    });
  }

  // The sample quilt drawn small for its card: one polygon per piece, in piece order, filled with its fabric's colour.
  function picture(file) {
    const esc = Q.markup.esc;
    const shapes = new Map(file.shapes.map((s) => [s.id, isTyped(s) ? { ...s, points: Q.geo.buildShape(s.type, s.params) } : s]));
    const colours = new Map(file.fabrics.map((f) => [f.id, f.color]));
    const polygons = loosePieces(file).map((p) => {
      const points = Q.geo.pieceWorldPoints(p, shapes.get(p.shapeId)).map(([x, y]) => `${esc(Q.geo.round(x))},${esc(Q.geo.round(y))}`);
      const fill = colours.has(p.fabricId) ? colours.get(p.fabricId) : 'none';
      return `<polygon points="${points.join(' ')}" fill="${esc(fill)}"/>`;
    });
    const { width, height } = Q.layout.quiltSize(file.layout);
    const viewBox = `0 0 ${esc(width)} ${esc(height)}`;
    return `<svg viewBox="${viewBox}" aria-hidden="true" focusable="false">${polygons.join('')}</svg>`;
  }

  Q.sampleQuilts = { cards, changeFrom, picture };
})((globalThis.Q = globalThis.Q || {}));
