/* Cutting guide shared formatting helpers, outline SVG miniatures, and to-scale strip band SVGs.
 * Pure functions; no DOM, no store. */
(function (Q) {
  'use strict';

  const NO_FABRIC_LETTER = '–';
  const NO_FABRIC_NAME = 'No fabric yet';
  const EPS = Q.cutPlan.tolerance;
  // Q.yardage sizes wide backing at 106″ usable; the bolt is sold as 108″.
  const WIDE_BACKING_LABEL = '108″ wide backing';
  // Q.yardage plans a fat quarter at its usable size; it is sold as half a yard cut in half across the bolt.
  const FAT_QUARTER_AS_SOLD = '18″ × 21″ or 22″';
  // The words for each unit of Q.yardage.units: one and many of it, one with its article, and the name its pack line
  // starts with ('' where no packs are counted). A count never sits straight before a size: "8 10″ squares" reads as 810.
  const UNIT_WORDS = {
    fatQuarter: { one: 'fat quarter', many: 'fat quarters', withArticle: 'a fat quarter', packName: '' },
    charm: { one: 'charm square', many: 'charm squares', withArticle: 'a charm square', packName: 'Charm packs' },
    layerCake: { one: 'layer cake square', many: 'layer cake squares', withArticle: 'a layer cake square', packName: 'Layer cakes' },
    jellyRoll: { one: 'jelly roll strip', many: 'jelly roll strips', withArticle: 'a jelly roll strip', packName: 'Jelly rolls' },
  };
  // Whether a unit is charm or layer cake squares; the rule lives in Q.yardage.
  const { isPrecutSquare } = Q.yardage;
  // The guide counts a fabric by the yard in 'yd'; the quilt file names that unit 'yard', as a fabric's boughtAs does.
  const fileUnit = (unit) => (unit === 'yd' ? 'yard' : unit);

  // A fabric's name without the copy of its letter a pattern's key puts before it: B Navy, lettered B, is Navy (and a
  // name that is the letter alone is nothing). Case-sensitive, and only the fabric's own letter: b Navy, Bravo and A Navy,
  // lettered B, are left as they are, and so is a name that is no string (a quilt file's names are not repaired).
  function nameAfterLetter(letter, name) {
    if (typeof name !== 'string') return name;
    if (name === letter) return '';
    return name.startsWith(letter + ' ') ? name.slice(letter.length + 1) : name;
  }

  // A fabric in the guide's words: its letter, then its name after it.
  function fabricWords(f) {
    const rest = nameAfterLetter(f.letter, f.name);
    return rest ? f.letter + ' ' + rest : f.letter;
  }

  const F = (x) => Q.cutPlan.formatInches(x);
  // F reads to the nearest eighth, so a finer margin such as 0.0625 is written as a ruler fraction: '1⁄16″'.
  const unitFraction = (x) => '1⁄' + Math.round(1 / x) + '″';
  const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
  const andList = (items) => (items.length === 1 ? items[0] : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]);
  const unitCount = (n, unit) => plural(n, UNIT_WORDS[unit].one, UNIT_WORDS[unit].many);
  const sizes = (list) => list.map(F).join(' × ');
  const yards = (x) => Q.cutPlan.formatYards(x);
  const isFlipped = (piece) => Q.cutPlan.isFlipped(piece);
  // The plan's odd-size rule, for naming which strip measure is off the ruler.
  const offRuler = (cut, exact) => Q.cutPlan.overCut(cut, exact);

  // 0 -> A, 25 -> Z, 26 -> AA, 27 -> AB.
  function letterFor(index) {
    let s = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  }

  // ---------------------------------------------------------------- data
  // The binding, planned as a row of the fabric chosen for it (Q.yardage.bindingRow), has no recipe and no piece.
  const isBindingRow = (row) => row.binding === true;
  const isSewnRow = (row) => !isBindingRow(row) && !!row.recipe.sewn;
  const isTemplateRow = (row) => !isBindingRow(row) && row.flags.template;
  const rowPieces = (rows) => rows.reduce((n, r) => n + r.pieceIds.length, 0);
  const fabricsById = (state) => new Map(state.fabrics.map((f) => [f.id, f]));

  // Each piece of the quilt by id, with its shape and fabric: { piece, shape, fabric }.
  function placedPieces(state) {
    const shapes = new Map(state.shapes.map((sh) => [sh.id, sh]));
    const fabrics = fabricsById(state);
    return new Map(state.pieces.map((piece) => [piece.id, { piece, shape: shapes.get(piece.shapeId), fabric: fabrics.get(piece.fabricId) }]));
  }


  // ---------------------------------------------------------------- outline picture
  const svgNumber = (v) => String(Math.round(v * 1000) / 1000 + 0);
  // Room round an outline picture, as a share of its longer side.
  const OUTLINE_PADDING = 0.06;

  // The outline as the quilter sees it; mirrored draws the other hand, with the viewBox moved onto the mirrored x range.
  // Optional `wire` renders exact SVG circular arcs ('A') instead of polygonal chord segments.
  function outlineSvg(points, mirrored, wire = null) {
    const b = wire ? Q.geo.bulgeWireBounds(wire) : Q.geo.bounds(points), pad = Math.max(b.w, b.h) * OUTLINE_PADDING;
    const left = (mirrored ? -b.maxX : b.minX) - pad;
    const box = [left, b.minY - pad, b.w + 2 * pad, b.h + 2 * pad].map(svgNumber).join(' ');
    const d = wire ? Q.geo.bulgeWireToSvgPath(wire, 3) : 'M' + points.map(([x, y]) => svgNumber(x) + ' ' + svgNumber(y)).join(' L') + ' Z';
    const path = `<path d="${d}"/>`;
    return `<svg class="cg-outline" viewBox="${box}" aria-hidden="true">${mirrored ? `<g transform="scale(-1 1)">${path}</g>` : path}</svg>`;
  }

  function pieceOutlineInPrint(piece, shape, fabric) {
    const clean = shape && Q.cutPlan.cleanOutline(shape.points);
    if (!clean) return null;
    return Q.cutPlan.outlineInPrint(
      clean, Q.geo.pieceScale(piece), Q.cutPlan.flipSign(piece.flipX), Q.cutPlan.flipSign(piece.flipY),
      Q.cutPlan.fillRotationFor(piece, fabric)
    );
  }

  // Each template row's outline is drawn from its first piece's own shape; directional rows draw in upright print space.
  function outlineFinder(state) {
    const placed = placedPieces(state);
    return (row) => {
      if (!isTemplateRow(row)) return '';
      const { piece, shape, fabric } = placed.get(row.pieceIds[0]);
      const points = shape && Q.cutPlan.cleanOutline(shape.points);
      if (!points) return '';
      if (row.directional) return outlineSvg(pieceOutlineInPrint(piece, shape, fabric), false, Q.cutPlan.templateWire(piece, shape, fabric));
      return outlineSvg(points, isFlipped(piece), Q.geo.shapeBulgeWire(shape));
    };
  }

  // ---------------------------------------------------------------- strip picture
  // A row's strip drawn to scale, in inches: its own cuts, what it gives the row below, what is trimmed and what is left
  // over. The row's text carries every number, so the picture has none and a screen reader skips it. Only plain SVG
  // shapes, fills and strokes: an id-based paint would resolve to the hidden dialog's copy when the guide prints, and a
  // CSS background is dropped with background graphics off (Call C-7).

  // The room between a full strip and the last strip drawn below it.
  const BAND_GAP = 1;
  // Cap strip pictures at 400″ tall so degenerate directional strips cannot blow up the SVG viewBox.
  const MAX_STRIP_PICTURE_HEIGHT = 400;

  // A template has its outline; a joined row, a row too big and the binding have no strip of cuts to show; a row that
  // took all its cuts from the row above has no strip of its own.
  const hasStripPicture = (row) => !isBindingRow(row) && row.recipe.kind !== 'template' && !row.join && !row.tooBig && row.strips > 0 &&
    row.stripHeight <= MAX_STRIP_PICTURE_HEIGHT;

  // The widest band the guide draws: every picture is drawn at one scale, its band's width a share of this one's.
  const widestBand = (guide) => Math.max(0, ...guide.fabrics.flatMap((f) => f.rows.filter(hasStripPicture).map((row) => row.width)));

  const point = (x, y) => svgNumber(x) + ' ' + svgNumber(y);
  const rectSvg = (cls, x, y, w, h) => `<rect class="${cls}" x="${svgNumber(x)}" y="${svgNumber(y)}" width="${svgNumber(w)}" height="${svgNumber(h)}"/>`;
  const pathLine = ([x1, y1], [x2, y2]) => 'M' + point(x1, y1) + ' L' + point(x2, y2);

  // The row's own cuts, less any it took from the row above, and how many of them its last strip holds: Q.yardage's rule,
  // the one what is left of a strip is worked out by, so the picture draws the strips sharing planned.
  const { ownCuts, cutsInLastStrip } = Q.yardage;

  // The strips a band picture shows, as { own, segments } where each segment is { g, given, from }: a row with one
  // strip shows it as it is cut; a row with several shows a full strip, as its first lies, and its last strip too when
  // that one holds fewer cuts.
  function bandsOf(row) {
    const all = Q.yardage.givesOfRow(row);
    if (row.strips === 1) {
      const segments = all.filter((g) => g.cuts > 0)
        .map((g) => ({ g, given: g.cuts, from: row.width - (g.lastEnd > 0 ? g.lastEndW : g.endW) }));
      return [{ own: ownCuts(row), segments }];
    }
    const fullStarts = [...new Set([0, ...all.filter((g) => g.fullEnds > 0).map((g) => g.fullStart || 0)])].sort((a, b) => a - b);
    const bands = fullStarts.map((k) => ({
      own: row.perStrip,
      segments: all
        .filter((g) => g.fullEnds > 0 && k >= (g.fullStart || 0) && k < (g.fullStart || 0) + g.fullEnds)
        .map((g) => {
          const start = g.fullStart || 0;
          const given = k < start + g.fullEnds - 1 ? g.perFullEnd : (g.cuts - g.lastEnd) - (g.fullEnds - 1) * g.perFullEnd;
          return { g, given, from: row.width - g.endW };
        }),
    }));
    const inLast = cutsInLastStrip(row);
    if (inLast < row.perStrip) {
      const lastSegments = all.filter((g) => g.lastEnd > 0)
        .map((g) => ({ g, given: g.lastEnd, from: row.width - g.lastEndW }));
      bands.push({ own: inLast, segments: lastSegments });
    }
    return bands;
  }

  // An angled strip's n cuts are n + 1 lines, line k running from the strip's foot at k × advance to its top lead further
  // on. Where the pieces alternate, every other line runs from the top instead, so the cuts zigzag; a parallelogram whose
  // words say it leans left leans each line the other way (leansLeft). Returns the path and where the last line ends.
  function angledCutsSvg(row, n, y) {
    const r = row.recipe, foot = y + row.stripHeight, isLeaningLeft = leansLeft(row), lines = [];
    for (let k = 0; k <= n; k++) {
      const x = k * r.advance, isBackward = (r.alternates && k % 2 === 1) !== isLeaningLeft;
      lines.push(isBackward ? pathLine([x, y], [x + r.lead, foot]) : pathLine([x, foot], [x + r.lead, y]));
    }
    return { svg: `<path class="cg-cut" d="${lines.join(' ')}"/>`, end: n * r.advance + r.lead };
  }

  // A square cut into triangles shows the diagonals it is cut on.
  function diagonalsSvg(x, y, side, diagonal) {
    const lines = [pathLine([x, y + side], [x + side, y])];
    if (diagonal === 'twice') lines.push(pathLine([x, y], [x + side, y + side]));
    return `<path class="cg-diag" d="${lines.join(' ')}"/>`;
  }

  // A square or rectangle's n cuts side by side from the strip's start, each `along` wide. Returns them and where the
  // last one ends.
  function squareCutsSvg(row, n, y) {
    const r = row.recipe, along = Q.yardage.alongStrip(row), parts = [];
    for (let k = 0; k < n; k++) {
      parts.push(rectSvg('cg-cut', k * along, y, along, row.stripHeight));
      if (r.kind === 'square-cut') parts.push(diagonalsSvg(k * along, y, along, r.diagonal));
    }
    return { svg: parts.join(''), end: n * along };
  }

  const ownCutsSvg = (row, n, y) => (row.recipe.kind === 'strip' ? angledCutsSvg : squareCutsSvg)(row, n, y);

  // One give segment's cuts on a band, in columns from `from`: each column holds as many as fit across the strip from
  // top down. When another give segment follows to the right, `trimWidth` trims only this segment's columns; for the
  // last (or sole) segment on the band, `trimWidth` reaches `row.width` as single-taker strips do.
  function givenSegmentSvg(row, g, given, from, y, isLastSegment) {
    const perColumn = Q.cutPlan.fitsAcross(g.endH, g.cutH), bottom = g.trimTo === null ? row.stripHeight : g.trimTo;
    const parts = [], left = [];
    const end = from + Math.ceil(given / perColumn) * g.cutW;
    const trimEnd = isLastSegment ? row.width : end;
    for (let column = 0; column * perColumn < given; column++) {
      const x = from + column * g.cutW, inColumn = Math.min(perColumn, given - column * perColumn);
      for (let k = 0; k < inColumn; k++) parts.push(rectSvg('cg-give', x, y + k * g.cutH, g.cutW, g.cutH));
      if (bottom - inColumn * g.cutH > EPS) left.push({ x, y: y + inColumn * g.cutH, w: g.cutW, h: bottom - inColumn * g.cutH });
    }
    if (g.trimTo !== null && trimEnd - from > EPS) {
      parts.push(rectSvg('cg-trim', from, y + g.trimTo, trimEnd - from, row.stripHeight - g.trimTo));
    }
    return { svg: parts.join(''), left, end, bottom };
  }

  // One strip at y: its outline, its own cuts and each give segment left to right. left: the rectangles left over.
  function bandSvg(row, band, y) {
    const own = ownCutsSvg(row, band.own, y);
    const left = [], svgs = [];
    let end = own.end, bottom = row.stripHeight;
    (band.segments || []).forEach((seg, idx, list) => {
      const start = Math.max(end, seg.from);
      if (start - end > EPS) left.push({ x: end, y, w: start - end, h: row.stripHeight });
      const drawn = givenSegmentSvg(row, seg.g, seg.given, start, y, idx === list.length - 1);
      svgs.push(drawn.svg);
      left.push(...drawn.left);
      end = drawn.end;
      bottom = drawn.bottom;
    });
    if (row.width - end > EPS) left.push({ x: end, y, w: row.width - end, h: bottom });
    return { svg: rectSvg('cg-band', 0, y, row.width, row.stripHeight) + own.svg + svgs.join(''), left };
  }

  // One line x − y = c, at 45° running down to the right, across rectangle x, y, w, h: from where it enters to where it
  // leaves; null when it only touches a corner or misses.
  function hatchLine({ x, y, w, h }, c) {
    const from = Math.max(x, c + y), to = Math.min(x + w, c + y + h);
    return to - from > EPS ? pathLine([from, from - c], [to, to - c]) : null;
  }

  // The lines that mark one rectangle left over, one at every whole c, 1″ apart along the strip (or wider when the
  // rectangle's span exceeds MAX_HATCH_LINES, bounding loop work and SVG size); a rectangle too small to hold one gets a
  // line through its centre. They run down to the right, so they cross a half-square triangle's diagonal and a plain
  // angled strip's cuts, which run up to the right, rather than read as more of them.
  const MAX_HATCH_LINES = 500;

  function hatchLines(rect) {
    const lines = [], span = rect.w + rect.h;
    if (!Number.isFinite(span) || span <= 0) return lines;
    const step = span > MAX_HATCH_LINES ? span / MAX_HATCH_LINES : 1;
    const end = rect.x + rect.w - rect.y;
    for (let c = Math.ceil(rect.x - rect.y - rect.h); c <= end; c += step) {
      const crossing = hatchLine(rect, c);
      if (crossing) lines.push(crossing);
    }
    if (lines.length) return lines;
    const centre = hatchLine(rect, rect.x + rect.w / 2 - (rect.y + rect.h / 2));
    return centre ? [centre] : [];
  }

  // What is left over, as one path of lines at 45° every 1″. '' when nothing is left.
  function leftOverSvg(rects) {
    const lines = rects.flatMap(hatchLines);
    return lines.length ? `<path class="cg-left" d="${lines.join(' ')}"/>` : '';
  }

  // By the yard, in fat quarters and from a jelly roll: a full strip, and the last strip below it when that one differs.
  function bandsDrawing(row) {
    const bands = bandsOf(row), pitch = row.stripHeight + BAND_GAP;
    const svg = bands.map((band, i) => {
      const drawn = bandSvg(row, band, i * pitch);
      return drawn.svg + leftOverSvg(drawn.left);
    }).join('');
    return { svg, height: bands.length * pitch - BAND_GAP };
  }

  // A charm or layer cake row: one precut square holding as many of the row's strips as one square gives, stacked from
  // its top (Call C-9). What a strip's cuts leave at its end is always left over, since another row's strips come from
  // whole strips only; the rest of the square below the strips is left over too, unless the fabric's rows share their
  // squares and another row's strips come from it. A cut as big as the square fills it, so it leaves nothing.
  function precutSquareDrawing(row) {
    const side = row.width, shown = Math.min(row.strips, Q.cutPlan.fitsAcross(side, row.stripHeight));
    const stripAt = (i) => ({ own: i === row.strips - 1 ? cutsInLastStrip(row) : row.perStrip, segments: [] });
    const strips = Array.from({ length: shown }, (_, i) => bandSvg(row, stripAt(i), i * row.stripHeight));
    const below = shown * row.stripHeight, left = strips.flatMap((s) => s.left);
    if (!row.sharesPrecuts && side - below > EPS) left.push({ x: 0, y: below, w: side, h: side - below });
    return { svg: rectSvg('cg-band', 0, 0, side, side) + strips.map((s) => s.svg).join('') + leftOverSvg(left), height: side };
  }

  // The row's strip picture, '' for a row with none. widest: widestBand of the guide, so every picture shares one scale:
  // --inches sizes it at most 12 px (4 mm on paper) to the inch, --share keeps it to its band's share of the row.
  function stripSvg(row, widest) {
    if (!hasStripPicture(row)) return '';
    const drawing = isPrecutSquare(row.unit) ? precutSquareDrawing(row) : bandsDrawing(row), w = svgNumber(row.width);
    return `<svg class="cg-strip" viewBox="0 0 ${w} ${svgNumber(drawing.height)}" aria-hidden="true" focusable="false" style="--inches: ${w}; --share: ${
      svgNumber(row.width / widest)}">${drawing.svg}</svg>`;
  }



  // A parallelogram row whose first piece is flipped is cut leaning left: its words say so and its strip picture draws
  // it so. A rhombus included, though either lean cuts it.
  const leansLeft = (row) => row.recipe.name === 'parallelogram' && !!row.firstFlipped;
  // Formatted cut size for a square or rectangle (longer side first unless directional, which keeps print-space order).
  function cutSizeText(name, cutW, cutH, directional) {
    if (name === 'square') return F(cutW);
    return directional ? F(cutW) + ' × ' + F(cutH) : F(Math.max(cutW, cutH)) + ' × ' + F(Math.min(cutW, cutH));
  }
  function templateSize(recipe) {
    if (!recipe.measures.length) return 'finished size ' + sizes(recipe.finished);
    return recipe.measures.map(([label, value, isInteger, unit]) => label + ' ' + (unit === 'deg' ? value + '°' : isInteger ? value : F(value))).join(', ');
  }

  Q.cuttingSvg = {
    leansLeft,
    cutSizeText,
    templateSize,
    NO_FABRIC_LETTER,
    NO_FABRIC_NAME,
    EPS,
    WIDE_BACKING_LABEL,
    FAT_QUARTER_AS_SOLD,
    UNIT_WORDS,
    isPrecutSquare,
    fileUnit,
    F,
    unitFraction,
    plural,
    andList,
    unitCount,
    sizes,
    yards,
    isFlipped,
    offRuler,
    letterFor,
    nameAfterLetter,
    fabricWords,
    isBindingRow,
    isSewnRow,
    isTemplateRow,
    rowPieces,
    fabricsById,
    placedPieces,
    outlineSvg,
    pieceOutlineInPrint,
    outlineFinder,
    widestBand,
    stripSvg,
  };
})((globalThis.Q = globalThis.Q || {}));
