/* Compare adjoining straight edges at their unfinished sizes, after the cuts have
 * been rounded. The resize preview and the cutting guide use the same calculation. */
(function (Q) {
  'use strict';

  // Positions are stored to four decimal places. A scaled block and the patches
  // inside it can each have gone through that rounding independently.
  const NEAR = 0.0005;
  const near = (a, b) => Math.abs(a - b) <= NEAR;

  // A unit occupies its finished box on the drawing. Its edges for sewing come
  // from the cut or trim target, oriented as placed, regardless of strip direction.
  function unitsOf(state, settings, cut, pieces) {
    const shapes = new Map(state.shapes.map((shape) => [shape.id, shape]));
    const units = [];
    function add(ids, width, height) {
      const outlines = ids.map((id) => {
        const piece = pieces.get(id);
        return Q.geo.pieceWorldPoints(piece, shapes.get(piece.shapeId));
      });
      const box = Q.geo.bounds(outlines.flat());
      const area = outlines.reduce((sum, points) => sum + Math.abs(Q.geo.signedArea(points)), 0);
      // A rotated diamond or a partly filled box has no such straight seam.
      if (box.w <= NEAR || box.h <= NEAR || Math.abs(area - box.w * box.h) > NEAR * (box.w + box.h)) return;
      if ((box.w > box.h) !== (width > height)) [width, height] = [height, width];
      const origin = pieces.get(ids[0]).origin;
      const sash = ids.length === 1 && origin && origin.kind === 'strip';
      units.push({ box, ids, width, height, sash });
    }
    for (const { recipe, pieceIds } of cut.rows) {
      if (recipe.kind !== 'rect' || recipe.mitredBorder || recipe.sewn) continue;
      for (const id of pieceIds) add([id], recipe.cutW, recipe.cutH);
    }
    if (!cut.sewn) return units;

    // Each tally can make several separate units. Locate each through the same
    // recognition pass that produced the tally. Parent squares are never edges.
    const sets = Q.cutPlan.sewnSets(state, settings), byPiece = new Map();
    for (const group of cut.sewn.sets) for (const id of group.pieceIds) byPiece.set(id, group);
    for (const kind of new Set(cut.sewn.sets.map((group) => group.set))) {
      for (const set of sets[kind]) {
        const ids = Q.cutPlan.piecesOfSet(set), group = byPiece.get(ids[0]);
        const base = group.parts.base || group.parts.goose;
        if (group.trimTo) add(ids, ...group.trimTo);
        else if (base) add(ids, base.cutW, base.cutH);
      }
    }
    return units;
  }

  // Skip each overlapping group on this side of the seam. A long edge may
  // contain several shorter ones. Keep separate blocks on the same line.
  function unambiguousEdges(edges) {
    edges.sort((x, y) => x.start - y.start);
    const clear = [];
    for (let i = 0; i < edges.length;) {
      const first = i;
      let end = edges[i++].end;
      while (i < edges.length && edges[i].start < end - NEAR) end = Math.max(end, edges[i++].end);
      if (i === first + 1) clear.push(edges[first]);
    }
    return clear;
  }

  // Work along a single seam. Compare from one common endpoint to the next.
  // Never bridge a gap, count two overlapping edges, or compare a partial edge.
  function compareRuns(a, b, seam, consider) {
    let i = 0, j = 0;
    while (i < a.length && j < b.length) {
      if (!near(a[i].start, b[j].start)) {
        if (a[i].start < b[j].start) i++;
        else j++;
        continue;
      }
      const first = i, second = j;
      let left = a[i].length, right = b[j].length;
      while (!near(a[i].end, b[j].end)) {
        if (a[i].end < b[j].end) {
          if (!a[i + 1] || !near(a[i].end, a[i + 1].start)) break;
          left += a[++i].length - 2 * seam;
        } else {
          if (!b[j + 1] || !near(b[j].end, b[j + 1].start)) break;
          right += b[++j].length - 2 * seam;
        }
      }
      if (near(a[i].end, b[j].end) && !near(left, right)) {
        consider({ length: left, edges: a.slice(first, i + 1) }, { length: right, edges: b.slice(second, j + 1) });
      }
      i++;
      j++;
    }
  }

  // Keep one concrete example per direction, preferring the greatest difference.
  // Sorting both sets of edges bounds the work even on a large repeated grid.
  function worstFit(units, seam, across) {
    const edges = [];
    for (const unit of units) {
      const { minX, minY, maxX, maxY } = unit.box;
      const span = across ? { start: minX, end: maxX, length: unit.width } : { start: minY, end: maxY, length: unit.height };
      edges.push({ ...span, unit, at: across ? minY : minX, before: false },
        { ...span, unit, at: across ? maxY : maxX, before: true });
    }
    edges.sort((x, y) => x.at - y.at);
    let worst = null;
    for (let i = 0; i < edges.length;) {
      const at = edges[i].at, before = [], after = [];
      while (i < edges.length && near(at, edges[i].at)) {
        const edge = edges[i++];
        (edge.before ? before : after).push(edge);
      }
      if (!before.length || !after.length) continue;
      compareRuns(unambiguousEdges(before), unambiguousEdges(after), seam, (a, b) => {
        const difference = Math.abs(a.length - b.length);
        if (worst && difference <= worst.difference) return;
        const [long, short] = a.length > b.length ? [a, b] : [b, a];
        worst = { across, at, long, short, difference };
      });
    }
    return worst;
  }

  function check({ across, at, long, short, difference }, pieces) {
    const F = Q.cutPlan.formatInches;
    const name = ({ edges }) => {
      if (edges.length > 1) return edges.length + '-piece ' + (across ? 'row' : 'column');
      const { unit } = edges[0];
      if (unit.sash) return 'sashing strip';
      if (unit.ids.length > 1) return 'sewn unit';
      return unit.width === unit.height ? 'square' : 'rectangle';
    };
    const where = F(Q.cutPlan.snapEighth(at)) + ' from the ' + (across ? 'top' : 'left');
    const edges = long.edges.concat(short.edges);
    const pieceIds = edges.flatMap(({ unit }) => unit.ids);
    const fabricIds = [...new Set(pieceIds.map((id) => pieces.get(id).fabricId))];
    const advice = edges.some(({ unit }) => unit.sash)
      ? ' Measure the sewn ' + (across ? 'row' : 'column') + ' before cutting sashing to length.'
      : ' Check the sewn edges before joining them.';
    const text = 'At ' + where + ', the ' + name(long) + ' measures ' + F(long.length) + ' unfinished and the adjoining ' +
      name(short) + ' measures ' + F(short.length) + ' (' + F(difference) + ' difference).' + advice;
    return { kind: 'edgeFit', level: 'warn', text, pieceIds, fabricIds };
  }

  function checks(state, settings, cut) {
    // A recipe's exact dimensions already include snapping to a nearby ruler
    // mark. Even tiny changes can add up across a row, so compare the runs.
    const pieces = new Map(state.pieces.map((p) => [p.id, p]));
    const units = unitsOf(state, settings, cut, pieces);
    const horizontal = worstFit(units, settings.seam, true), vertical = worstFit(units, settings.seam, false);
    const repeated = horizontal && vertical && near(horizontal.long.length, vertical.long.length) && near(horizontal.short.length, vertical.short.length);
    return [horizontal, repeated ? null : vertical].filter(Boolean).map((fit) => check(fit, pieces));
  }

  Q.edgeFit = { checks };
})((globalThis.Q = globalThis.Q || {}));
