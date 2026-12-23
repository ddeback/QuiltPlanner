/* Cutting guide 1:1 printable template drawings, grain-arrow solver, shelf packing, and print markup.
 * Pure functions; no DOM, no store. */
(function (Q) {
  'use strict';

  const { esc } = Q.markup;
  const {
    NO_FABRIC_LETTER,
    EPS,
    F,
    templateSize,
    andList,
    isFlipped,
    isTemplateRow,
    placedPieces,
    pieceBulgeWireInPrint,
    pieceOutlineInPrint,
  } = Q.cuttingSvg;
  // A template's why it is not printed (templateDrawing's why), as the template check words it.
  const NOT_PRINTED_REASONS = Object.freeze({
    tooBig: 'too big for one page',
    overlaps: 'its seam allowance overlaps itself',
  });

  // ---------------------------------------------------------------- templates
  // The printed page of templates, in inches; css/styles.css (/* templates */) gives the page the same sizes. A page fits
  // Letter and A4 inside the print's 12 mm margins, so nothing on it is scaled down.
  const PAGE_WIDTH = 7.25;
  const PAGE_HEIGHT = 9.75;
  const HEAD_HEIGHT = 1.25;
  // The templates' part of the page, under the head: 8.5″.
  const BODY_HEIGHT = PAGE_HEIGHT - HEAD_HEIGHT;
  // The tallest cutting line that prints: it leaves room under it for the longest caption, 5 lines.
  const TALLEST_TEMPLATE = 7.5;
  const TEMPLATE_GAP = 0.2;
  // A box is at least this wide, so its caption lines fit at 8 pt; the drawing keeps its own width.
  const NARROWEST_BOX = 3;
  const CAPTION_PADDING = 0.08;
  const TEXT_LINE = 0.16;
  // The grain arrow is at most 2″ long, else 0.6 of the shorter side of the outline's box; its heads reach 0.08″ back
  // from each tip and 0.06″ to each side.
  const LONGEST_ARROW = 2;
  const ARROW_SHARE = 0.6;
  const ARROW_HEAD_BACK = 0.08;
  const ARROW_HEAD_ASIDE = 0.06;
  // Two pieces' arrows agree within this many degrees, measured round the 90° circle.
  const SAME_GRAIN = 0.5;
  // The outline fit lays every corner within this share of the drawn outline's longer box side.
  const FIT_SHARE = 0.001;
  const QUARTER_TURNS = [0, 90, 180, 270];
  const NO_GRAIN_ARROW = {
    angles: 'No grain arrow: the pieces lie at different angles',
    room: 'No grain arrow: no room inside the sewing line',
  };

  // A template is drawn from its first row that is not reversed: the cut plan makes the first piece of a key its plain
  // hand, so every key has one.
  const drawnRow = (keyRows) => keyRows.find((row) => !row.reversed);

  // The template rows by recipe key, in the order their keys first come.
  function templateRowsByKey(rows) {
    const byKey = new Map();
    for (const row of rows.filter(isTemplateRow)) {
      if (byKey.has(row.recipe.key)) byKey.get(row.recipe.key).push(row);
      else byKey.set(row.recipe.key, [row]);
    }
    return byKey;
  }


  // The piece a template key is drawn from, with its shape: the first piece of its first row that is not reversed.
  const drawnPiece = (keyRows, placed) => placed.get(drawnRow(keyRows).pieceIds[0]);

  // Each template key's drawing, by key, from templateRows (templateRowsByKey's): { outline, cuttingLine, w, h, flats, why },
  // as templateDrawing gives it.
  function templateDrawings(templateRows, placed, seam) {
    return new Map([...templateRows].map(([key, keyRows]) => {
      const row = drawnRow(keyRows), { piece, shape, fabric } = placed.get(row.pieceIds[0]);
      return [key, templateDrawing(piece, shape, seam, Boolean(row.directional), fabric)];
    }));
  }

  // Each template key's why it is not printed ('' when it prints), by key, from the drawings templateDrawings makes.
  function whysNotPrinted(templateRows, state, seam) {
    if (!templateRows.size) return new Map();
    return new Map([...templateDrawings(templateRows, placedPieces(state), seam)].map(([key, drawing]) => [key, drawing.why]));
  }

  // A piece's template as the quilter sees it: its shape's clean outline at its scale, mirrored when it is flipped, with no
  // turn (or upright in print space for a directional fabric). outline is the sewing line and cuttingLine that moved out by
  // the seam allowance, both shifted so the cutting line's box (w × h) starts at 0, 0. Where the seam allowance overlaps
  // itself there is no cutting line: cuttingLine is null and the outline sits at its own box. why: '' when it prints, else
  // 'overlaps' or 'tooBig'.
  function scaledBulgeWire(piece, shape, across) {
    const wire = shape && Q.geo.shapeBulgeWire(shape);
    if (!wire) return null;
    const scale = Q.geo.pieceScale(piece);
    return Q.geo.transformBulgeWire(wire, Q.M.scale(scale * across, scale));
  }

  function templateDrawing(piece, shape, seam, directional = false, fabric = null) {
    const across = isFlipped(piece) ? -1 : 1;
    const outline = directional
      ? pieceOutlineInPrint(piece, shape, fabric)
      : scaledOutline(piece, shape).map(([x, y]) => [x * across, y]);
    const cutting = Q.geo.offsetOutline(outline, seam);
    const sewWire = directional ? pieceBulgeWireInPrint(piece, shape, fabric) : scaledBulgeWire(piece, shape, across);
    const cutBulge = sewWire && cutting ? Q.geo.offsetBulgeWire(sewWire, seam) : null;
    const box = cutBulge ? Q.geo.bulgeWireBounds(cutBulge.wire) : Q.geo.bounds(cutting ? cutting.points : outline);
    const fromCorner = ([x, y]) => [x - box.minX, y - box.minY];
    const shiftWire = (w) => w.map(({ p, bulge }) => ({ p: fromCorner(p), bulge }));
    return {
      outline: outline.map(fromCorner),
      cuttingLine: cutting ? cutting.points.map(fromCorner) : null,
      ...(cutBulge ? {
        sewPath: Q.geo.bulgeWireToSvgPath(shiftWire(sewWire), 4),
        cutPath: Q.geo.bulgeWireToSvgPath(shiftWire(cutBulge.wire), 4),
        notches: cutBulge.notches.map(([a, b]) => [fromCorner(a), fromCorner(b)]),
      } : {}),
      w: box.w,
      h: box.h,
      flats: cutBulge ? cutBulge.flats : (cutting ? cutting.flats : 0),
      why: whyNotPrinted(cutting, box),
    };
  }

  // The piece's shape's clean outline at the piece's scale.
  function scaledOutline(piece, shape) {
    const scale = Q.geo.pieceScale(piece);
    return Q.cutPlan.cleanOutline(shape.points).map(([x, y]) => [x * scale, y * scale]);
  }

  function whyNotPrinted(cutting, box) {
    if (!cutting) return 'overlaps';
    return box.w > PAGE_WIDTH || box.h > TALLEST_TEMPLATE ? 'tooBig' : '';
  }

  // Each template's pieces by fabric letter, in the guide's fabric order, from rows of one template key.
  function countsByLetter(keyRows, letters) {
    const counts = new Map();
    for (const row of keyRows) {
      const letter = letters.get(row.fabricId);
      counts.set(letter, (counts.get(letter) || 0) + row.count);
    }
    return [...counts].map(([letter, count]) => ({ letter, count }));
  }

  // One entry per template key among the guide's rows (guide: build(state)), in the order first met: { key, name, size,
  // outline, cuttingLine, w, h, flats, why, plain, turned, grain, captionLines }. plain and turned count the pieces cut
  // with the template face up and turned over, as [{ letter, count }]; a count includes Make copies. grain is the arrow,
  // as templateGrain gives it; captionLines counts the lines templateCaption gives.
  function templates(guide, state) {
    const templateRows = templateRowsByKey(guide.fabrics.flatMap((f) => f.rows));
    if (!templateRows.size) return [];
    const seam = guide.settings.seam;
    const letters = new Map(guide.fabrics.map((f) => [f.fabricId, f.letter]));
    const placed = placedPieces(state), turnOf = Q.blockMath.blockTurnOf(state);
    const drawings = templateDrawings(templateRows, placed, seam);
    return [...templateRows].map(([key, keyRows]) => {
      const recipe = drawnRow(keyRows).recipe, drawing = drawings.get(key);
      const entry = {
        key, name: recipe.name, size: templateSize(recipe), ...drawing,
        ...(recipe.directional ? { directional: true } : {}),
        plain: countsByLetter(keyRows.filter((row) => !row.reversed), letters),
        turned: countsByLetter(keyRows.filter((row) => row.reversed), letters),
        grain: templateGrain(keyRows, placed, drawing.outline, turnOf),
      };
      return { ...entry, captionLines: templateCaption(entry, seam).length };
    });
  }

  // ---- the grain arrow
  // The arrow of the template drawn with outline (its sewing line, in drawing coordinates) for the pieces of keyRows:
  // { angle, at, length }, the angle in degrees from the template's up–down, 0 up to 90; or { none: 'angles' } when no one
  // arrow lies on the straight grain of every piece, or { none: 'room' } when it does not fit inside the sewing line.
  // turnOf(piece) is the turn of the piece's placed block (Q.blockMath.blockTurnOf): a linked piece is read in its block's
  // own frame, since a block is sewn with its pieces' grain along its own sides, however it is set (design call D3-21).
  function templateGrain(keyRows, placed, outline, turnOf) {
    if (keyRows.some((row) => row.directional)) return grainArrow(outline, 0, true) || { none: 'room' };
    const angle = sharedGrainAngle(keyRows, placed, turnOf);
    if (angle === null) return { none: 'angles' };
    return grainArrow(outline, angle) || { none: 'room' };
  }

  // The angle every piece cut with the template shares: the drawn piece's, when each piece's lies within SAME_GRAIN of it
  // round the 90° circle; else null. Null too when a piece's shape cannot be laid on the drawn shape, and when an achiral
  // shape's pieces come in both hands but its mirror line is not at a multiple of 45° to its up–down: its other hand, cut
  // face up, is the outline turned by other than a quarter turn, so no one arrow lies on the grain of both.
  function sharedGrainAngle(keyRows, placed, turnOf) {
    const drawn = drawnPiece(keyRows, placed), chiral = drawnRow(keyRows).recipe.chiral;
    const poses = drawnShapePoses(drawn, keyRows.flatMap((row) => row.pieceIds).map((id) => placed.get(id)), turnOf);
    if (!poses) return null;
    const drawnFlipped = isFlipped(drawn.piece);
    const angleOf = (pose) => grainAngle(pose, chiral, drawnFlipped);
    const angle = angleOf(poseOf(drawn.piece, AS_DRAWN, turnOf(drawn.piece)));
    if (!poses.every((pose) => apartRoundNinety(angleOf(pose), angle) <= SAME_GRAIN)) return null;
    if (!chiral && inBothHands(poses) && !hasSquareMirrorLine(drawn.shape)) return null;
    return angle;
  }

  // Degrees brought into 0 up to 90: the straight grain runs either way, along the selvedge or across it.
  const roundNinety = (deg) => Q.geo.normAngle(deg) % 90;
  // How far apart two angles lie round the 90° circle: 89.8 and 0.1 are 0.3 apart.
  const apartRoundNinety = (a, b) => {
    const apart = roundNinety(a - b);
    return Math.min(apart, 90 - apart);
  };
  const inBothHands = (poses) => new Set(poses.map((pose) => pose.flipX * pose.flipY < 0)).size > 1;

  // The angle from the template's up–down to the quilt's for a piece of the drawn shape in pose { rotation, flipX, flipY }.
  // A chiral template takes the quilt's up–down (0, 1) into the piece's shape frame, undoing M.rotate and the flips, and
  // mirrors it only when the drawn piece is flipped: a reversed piece is cut with the template turned over, which carries
  // the arrow with it. An achiral template is never turned over, so its arrow follows the piece's turn alone.
  function grainAngle(pose, chiral, drawnFlipped) {
    if (!chiral) return roundNinety(pose.rotation);
    const turn = (pose.rotation * Math.PI) / 180;
    const across = Math.sin(turn) / pose.flipX, down = Math.cos(turn) / pose.flipY;
    return roundNinety((Math.atan2(drawnFlipped ? -across : across, down) * 180) / Math.PI);
  }

  // The fit of a piece of the drawn shape itself: no turn, no mirror.
  const AS_DRAWN = { alpha: 0, mirrored: false };

  // Each of pieces ({ piece, shape }) read as a piece of the drawn shape, by the fit of its shape's outline (outlineFit,
  // once a shape), in its placed block's frame (turnOf, as templateGrain takes it): [{ rotation, flipX, flipY }]; null
  // when a shape has no fit, a key shared by rounding alone.
  function drawnShapePoses(drawn, pieces, turnOf) {
    const drawnOutline = scaledOutline(drawn.piece, drawn.shape);
    const fits = new Map([[drawn.shape.id, AS_DRAWN]]);
    const poses = [];
    for (const { piece, shape } of pieces) {
      if (!fits.has(shape.id)) fits.set(shape.id, outlineFit(drawnOutline, scaledOutline(piece, shape)));
      const fit = fits.get(shape.id);
      if (!fit) return null;
      poses.push(poseOf(piece, fit, turnOf(piece)));
    }
    return poses;
  }

  // A piece read as a piece of the drawn shape, whose outline its own shape's is after the fit: turned flipX · flipY · α
  // more (a flip turns the other way), and turned over again across when the fit mirrors. turn, its placed block's,
  // is taken off its rotation; its flips are read as they are, since a placed block's mirror is already in them and a
  // template's other hand is counted from the piece's own (design call D3-21).
  function poseOf(piece, fit, turn = 0) {
    const flipX = Q.cutPlan.flipSign(piece.flipX), flipY = Q.cutPlan.flipSign(piece.flipY);
    return { rotation: Q.geo.normAngle((piece.rotation || 0) - turn + flipX * flipY * fit.alpha), flipX: fit.mirrored ? -flipX : flipX, flipY };
  }

  // The rigid map that lays the drawn outline on another (each clean, at its piece's scale): { alpha, mirrored }, a
  // clockwise turn alpha (the sense of a piece's rotation, 0 up to 360) after a left-to-right mirror when mirrored. Face up
  // wins over mirrored, then the smallest turn. Null when none lays every corner within FIT_SHARE of the drawn outline's
  // longer box side.
  function outlineFit(drawnOutline, otherOutline) {
    if (drawnOutline.length !== otherOutline.length) return null;
    const box = Q.geo.bounds(drawnOutline), near = FIT_SHARE * Math.max(box.w, box.h);
    for (const mirrored of [false, true]) {
      const from = mirrored ? drawnOutline.map(([x, y]) => [-x, y]) : drawnOutline;
      const turns = cornerWalks(otherOutline).map((onto) => turnOnto(from, onto, near)).filter((turn) => turn !== null);
      if (turns.length) return { alpha: Math.min(...turns), mirrored };
    }
    return null;
  }

  // The outline walked from each corner, each way round.
  function cornerWalks(points) {
    const fromCorner = (list, start) => list.slice(start).concat(list.slice(0, start));
    const reversed = points.slice().reverse();
    return points.flatMap((_, start) => [fromCorner(points, start), fromCorner(reversed, start)]);
  }

  // The turn (0 up to 360) that, with a shift, carries from's first edge onto onto's and every corner of from onto onto's
  // corner of the same place, each within near; null when a corner lands further.
  function turnOnto(from, onto, near) {
    const edgeAngle = ([a, b]) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    const turn = edgeAngle(onto) - edgeAngle(from);
    const shift = [onto[0][0] - from[0][0], onto[0][1] - from[0][1]];
    const lands = from.every((point, i) => {
      const [x, y] = Q.geo.rotateAround(point, from[0], turn);
      return Math.hypot(x + shift[0] - onto[i][0], y + shift[1] - onto[i][1]) <= near;
    });
    return lands ? Q.geo.normAngle(turn) : null;
  }

  // Whether the shape's outline mirrored left to right is the outline turned a quarter turn or none: its mirror line lies at
  // a multiple of 45° to its up–down. Read at scale 1, since the outlines are compared within 0.001″ and a large piece
  // would miss that by rounding alone.
  function hasSquareMirrorLine(shape) {
    const clean = Q.cutPlan.cleanOutline(shape.points), outline = Q.geo.normalize(clean);
    const mirrored = clean.map(([x, y]) => [-x, y]);
    return QUARTER_TURNS.some((turn) =>
      Q.geo.sameOutlineFromAnyCorner(Q.geo.normalize(mirrored.map((point) => Q.geo.rotateAround(point, [0, 0], turn))), outline));
  }

  // The arrow at angle through the outline's area centroid, else its box's centre, whichever first lies inside it; as long
  // as LONGEST_ARROW or ARROW_SHARE of the box's shorter side, halved once when a tip or a head end falls outside the
  // sewing line. { angle, at, length }, or null when no centre lies inside, or neither length fits.
  function grainArrow(outline, angle, directional = false) {
    const box = Q.geo.bounds(outline), inside = (point) => Q.geo.pointInPolygon(point, outline);
    const at = [areaCentroid(outline), [box.minX + box.w / 2, box.minY + box.h / 2]].find(inside);
    if (!at) return null;
    const longest = Math.min(LONGEST_ARROW, ARROW_SHARE * Math.min(box.w, box.h));
    const length = [longest, longest / 2].find((len) => arrowStrokes({ angle, at, length: len, directional }).flat().every(inside));
    if (length === undefined) return null;
    return directional ? { angle, at, length, directional: true } : { angle, at, length };
  }

  function areaCentroid(points) {
    const area = Q.geo.signedArea(points);
    let x = 0, y = 0;
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length], cross = p[0] * q[1] - q[0] * p[1];
      x += (p[0] + q[0]) * cross;
      y += (p[1] + q[1]) * cross;
    });
    return [x / (6 * area), y / (6 * area)];
  }

  // The arrow's strokes, each a list of points: the shaft from tip to tip, through at along (sin angle, cos angle), and at
  // each tip its head, ARROW_HEAD_BACK back from it and ARROW_HEAD_ASIDE to each side.
  function arrowStrokes({ angle, at, length, directional = false }) {
    const turn = (angle * Math.PI) / 180, along = [Math.sin(turn), Math.cos(turn)], aside = [along[1], -along[0]];
    const step = (point, ahead, side) => [point[0] + along[0] * ahead + aside[0] * side, point[1] + along[1] * ahead + aside[1] * side];
    const tips = [1, -1].map((way) => step(at, (way * length) / 2, 0));
    const heads = tips.map((tip, i) => {
      const back = (i ? 1 : -1) * ARROW_HEAD_BACK;
      return [step(tip, back, ARROW_HEAD_ASIDE), tip, step(tip, back, -ARROW_HEAD_ASIDE)];
    });
    return directional ? [tips, heads[1]] : [tips, ...heads];
  }

  // A box holds a template's drawing and its caption under it.
  const boxWidth = (entry) => Math.max(entry.w, NARROWEST_BOX);
  const boxHeight = (entry) => entry.h + CAPTION_PADDING + TEXT_LINE * entry.captionLines;

  // The pages of templates, as [[{ key, x, y }]] in inches from the top left of each page's body, for the entries (each
  // { key, w, h, captionLines }) with no why. Boxes go first fit by decreasing height, ties in the entries' order: on the
  // first shelf of any page that is at least as tall and has room across; else on a new shelf under the last shelf of
  // the first page with room down; else on a new page. A shelf is as tall as its first box.
  function templatePages(list) {
    const boxes = list.filter((entry) => !entry.why)
      .map((entry, order) => ({ key: entry.key, order, w: boxWidth(entry), h: boxHeight(entry) }))
      .sort((a, b) => b.h - a.h || a.order - b.order);
    const pages = [];
    for (const box of boxes) {
      if (!placeOnShelf(pages, box) && !placeOnNewShelf(pages, box)) pages.push(newPage(box));
    }
    return pages.map((page) => page.spots);
  }

  // A shelf is { y, h, right }, right where its last box ends; a page { shelves, spots }.
  function startShelf(page, box, y) {
    page.shelves.push({ y, h: box.h, right: box.w });
    page.spots.push({ key: box.key, x: 0, y });
  }

  function placeOnShelf(pages, box) {
    const fits = (shelf) => box.h <= shelf.h + EPS && shelf.right + TEMPLATE_GAP + box.w <= PAGE_WIDTH + EPS;
    for (const page of pages) {
      const shelf = page.shelves.find(fits);
      if (shelf) {
        page.spots.push({ key: box.key, x: shelf.right + TEMPLATE_GAP, y: shelf.y });
        shelf.right += TEMPLATE_GAP + box.w;
        return true;
      }
    }
    return false;
  }

  function placeOnNewShelf(pages, box) {
    for (const page of pages) {
      const last = page.shelves[page.shelves.length - 1], y = last.y + last.h + TEMPLATE_GAP;
      if (y + box.h <= BODY_HEIGHT + EPS) {
        startShelf(page, box, y);
        return true;
      }
    }
    return false;
  }

  function newPage(box) {
    const page = { shelves: [], spots: [] };
    startShelf(page, box, 0);
    return page;
  }

  // Inches to 4 places (0.0001″), as the template's SVG and its box's place give them; adding 0 keeps -0 from printing.
  const inches = (v) => String(Math.round(v * 1e4) / 1e4 + 0);
  const strokeData = (points) => 'M' + points.map(([x, y]) => inches(x) + ' ' + inches(y)).join(' L');
  const pathData = (points) => strokeData(points) + ' Z';

  // The fabrics a template cuts, after "Cut": "2 in A and 1 in B", "2 with no fabric yet".
  const countsText = (counts) => andList(counts.map(({ letter, count }) => count + (letter === NO_FABRIC_LETTER ? ' with no fabric yet' : ' in ' + letter)));
  const flatsText = (flats, seam) => (flats === 1 ? 'Point cut flat: the sewing lines meet ' + F(seam) + ' in from it'
    : 'Points cut flat: the sewing lines meet ' + F(seam) + ' in from each');

  // A template's caption, a line each: its name and size; what to cut face up; turned over, when some rows are reversed;
  // its points cut flat, when there are any; and why there is no grain arrow, when there is none.
  function templateCaption(entry, seam) {
    const lines = [entry.name + ' (' + entry.size + ')', 'Cut ' + countsText(entry.plain)];
    if (entry.turned.length) lines.push('Turned over: ' + countsText(entry.turned));
    if (entry.flats) lines.push(flatsText(entry.flats, seam));
    if (entry.grain.none) lines.push(NO_GRAIN_ARROW[entry.grain.none]);
    if (entry.directional) lines.push(entry.grain.none ? 'Directional print: keep upright.' : 'Directional print: arrow points up.');
    return lines;
  }

  function templateCaptionHtml(entry, seam) {
    return `<p class="tpl-caption">${templateCaption(entry, seam).map((line) => `<span>${esc(line)}</span>`).join('')}</p>`;
  }

  const grainPathHtml = (grain) => (grain.none ? '' : `<path class="tpl-grain" d="${arrowStrokes(grain).map(strokeData).join(' ')}"/>`);
  const notchPathHtml = (notches) =>
    (notches && notches.length ? `<path class="tpl-notch" d="${notches.map(strokeData).join(' ')}"/>` : '');

  function templateBoxHtml(entry, spot, seam) {
    const w = inches(entry.w), h = inches(entry.h);
    const cutD = entry.cutPath || pathData(entry.cuttingLine);
    const sewD = entry.sewPath || pathData(entry.outline);
    return `<div class="tpl" style="left:${inches(spot.x)}in;top:${inches(spot.y)}in;width:${inches(boxWidth(entry))}in">` +
      `<svg class="tpl-shape" width="${w}in" height="${h}in" viewBox="0 0 ${w} ${h}">` +
      `<path class="tpl-cut" d="${cutD}"/><path class="tpl-sew" d="${sewD}"/>${notchPathHtml(entry.notches)}${grainPathHtml(entry.grain)}</svg>` +
      templateCaptionHtml(entry, seam) + '</div>';
  }

  // On every page: the 1″ test square, and the words that say which page it is and how to print, measure and cut. Each
  // line is markup.
  function templateHeadHtml(state, seam, page, pages, hasDirectional = false) {
    const lines = [`<b>${esc(state.name)}</b>: templates, page ${page} of ${pages}`,
      'Print with Scale and Margins at Default, not Fit to printable area.',
      'Measure the square before you cut: it must be 1″ on each side.',
      'Solid line: cut. Dashed line: sew. The ' + esc(F(seam)) + ' seam allowance is included.',
      'For English paper piecing, cut the papers on the dashed line.',
      hasDirectional
        ? 'Arrow: straight grain (single-headed arrow points to the top of a directional print).'
        : 'Arrow: the straight grain, along the selvedge or straight across it.'];
    return `<header class="tpl-head">` +
      `<svg class="tpl-square" width="1in" height="1in" viewBox="0 0 1 1"><rect width="1" height="1"/><text x="0.5" y="0.5">1″</text></svg>` +
      `<p class="tpl-lines">${lines.map((line) => `<span>${line}</span>`).join('')}</p></header>`;
  }

  // The print markup of the quilt's templates, one <section class="tpl-page"> a page; '' when none prints.
  function templatesHtml(guide, state) {
    const list = templates(guide, state), pages = templatePages(list);
    const hasDirectional = list.some((entry) => !entry.why && entry.directional);
    const byKey = new Map(list.map((entry) => [entry.key, entry]));
    return pages.map((spots, i) => `<section class="tpl-page">${templateHeadHtml(state, guide.settings.seam, i + 1, pages.length, hasDirectional)}` +
      `<div class="tpl-body">${spots.map((spot) => templateBoxHtml(byKey.get(spot.key), spot, guide.settings.seam)).join('')}</div></section>`).join('');
  }


  Q.cuttingTemplates = {
    NOT_PRINTED_REASONS,
    drawnRow,
    templateRowsByKey,
    whysNotPrinted,
    templates,
    templatePages,
    templatesHtml,
  };
})((globalThis.Q = globalThis.Q || {}));
