/* Cutting guide row wording, page HTML, Sew-first step copy, side-panel cut lines, and settings checks.
 * Pure functions; no DOM, no store. */
(function (Q) {
  'use strict';

  const { esc } = Q.markup;
  const {
    WIDE_BACKING_LABEL,
    FAT_QUARTER_AS_SOLD,
    nameAfterLetter,
    fabricWords,
    UNIT_WORDS,
    isPrecutSquare,
    EPS,
    F,
    leansLeft,
    templateSize,
    plural,
    andList,
    unitCount,
    sizes,
    yards,
    offRuler,
    isBindingRow,
    isSewnRow,
    outlineFinder,
    widestBand,
    stripPicture,
  } = Q.cuttingSvg;
  const isCuttingFirst = (choice) => Q.cutPlan.isCuttingFirst(choice);

  const quantity = (value, unit) => (unit === 'yd' ? yards(value) : unitCount(value, unit));
  // An amount to get, with "at least" when the amount needed is a minimum.
  const figure = (value, amount) => (amount.atLeast ? 'at least ' : '') + quantity(value, amount.unit);
  const needed = (amount) => figure(amount.value, amount);


  // ---------------------------------------------------------------- row text

  // The finished size as the guide words it: after "finish" in a row and after "finishes" in the side panel's cut line.
  // Not for a template: its row words its size by templateSize, and its cut line gives none.
  function finishedText(r) {
    if (r.kind === 'rect' || r.name === 'parallelogram') return sizes(r.finished);
    if (r.kind === 'square-cut') return F(r.finished[0]) + (r.diagonal === 'once' ? ' on the short sides' : ' on the long side');
    if (r.name === 'half diamond') return F(r.finished[0]) + ' on the short sides';
    if (r.name === 'half hexagon') return F(r.finished[0]) + ' on the short sides, ' + F(r.finished[1]) + ' on the long side';
    return F(r.finished[0]) + ' on each side';
  }

  // Between a strip's name and its finished size. A half diamond exists at 60° only, so the 60° is words; its recipe
  // angle is the ruler line it is cut along. A parallelogram's angle is in its cutting words only.
  function stripAngleText(r) {
    if (r.name === 'parallelogram') return '';
    if (r.name === 'half diamond') return ' (from a 60° diamond)';
    return ' (' + r.angle + '°)';
  }

  // A square's cut is one size; a rectangle's both.
  const rectCutText = (r) => (r.name === 'square' ? F(r.cutW) : F(r.cutW) + ' × ' + F(r.cutH));

  function cutText(row, settings, sizing) {
    const r = row.recipe;
    if (r.kind === 'rect') {
      const cut = plural(row.count, r.name) + ', cut ' + rectCutText(r);
      if (sizing?.asCut) {
        const finished = [r.cutW, r.cutH].slice(0, r.finished.length).map((v) => v - 2 * settings.seam);
        return cut + ' (finish ' + sizes(finished) + ')';
      }
      if (sizing && !r.mitredBorder && (r.cutW > r.exactW + EPS || r.cutH > r.exactH + EPS)) {
        const target = r.finished.map((v) => Q.cutPlan.formatTarget(v + 2 * settings.seam));
        return cut + ', trim to ' + target.join(' × ') + ' before sewing (finish ' +
          r.finished.map(Q.cutPlan.formatTarget).join(' × ') + ')';
      }
      return cut + ' (finish ' + finishedText(r) + ')';
    }
    if (r.kind === 'square-cut') {
      return plural(row.count, 'triangle') + ' from ' + plural(row.cuts, 'square') + ' ' + F(r.cutW) + ' (finish ' + finishedText(r) + ')';
    }
    if (r.kind === 'strip') return plural(row.count, r.name) + stripAngleText(r) + ', finish ' + finishedText(r);
    return row.count + ' ' + r.name + ' ' + (row.count === 1 ? 'piece' : 'pieces') + ' (' + templateSize(r) + '): cut with a template';
  }

  const geeseText = (n) => plural(n, 'flying goose', 'flying geese');

  // A fabric's letter in its <b class="cg-letter">, so the guide's letters stand in a column, and its name after it.
  function letteredNameHtml(f) {
    const rest = nameAfterLetter(f.letter, f.name);
    return `<b class="cg-letter">${esc(f.letter)}</b>${rest ? ' ' + esc(rest) : ''}`;
  }

  // A partner of two fabrics' second fabric in the guide's sewing words.
  const withFabricWords = (p) => fabricWords({ letter: p.withLetter, name: p.withName });

  const hourglassText = (n) => plural(n, 'hourglass square');

  // Fabrics named together: one by its letter and name, several by their letters alone (A, B and C).
  const fabricsWords = (fabrics) => (fabrics.length === 1 ? fabricWords(fabrics[0]) : andList(fabrics.map((f) => f.letter)));

  // "each with" when several bases have the same sewn on, "with" for one.
  const withOn = (bases) => (bases > 1 ? 'each with ' : 'with ');

  // The bases a row of corners is sewn on: "25 squares", "1 rectangle", "25 squares and 1 rectangle".
  const basesText = (bases) => [[bases.squares, 'square'], [bases.rectangles, 'rectangle']].filter(([n]) => n > 0)
    .map(([n, shape]) => plural(n, shape)).join(' and ');

  // The words of a part that makes sets with its partners, after its cut: how many of what it makes (madeWords), and
  // each partner's words after its count (partner).
  const makesWithPartners = (madeWords, partner) => ({
    use: (row) => ', for ' + madeWords(row.sewn.made) + partnersText(row.sewn, partner),
    finish: (r) => sizes(r.finished),
  });

  // What a sewn part's row says after its cut, by kind and part: what its squares are for (use, from the row) and its
  // finished size (finish, from the recipe). A goose's square makes the geese; a side's square makes their side triangles,
  // in the goose's fabric. A three-fabric hourglass's shared fabric is sewn with the other two; another of its fabrics with
  // the shared fabric, on two sides, and the remaining one, so a fabric shared in one and not in another never reads the
  // same. A base has its corners sewn on; a corner square is sewn on its bases and finishes as a triangle.
  const SEWN_WORDS = {
    triangleSquares: { square: makesWithPartners((n) => plural(n, 'triangle square'), (p) => 'with ' + fabricWords(p)) },
    hourglasses: { square: makesWithPartners(hourglassText, (p) => 'with ' + fabricWords(p)) },
    threeFabricHourglasses: {
      shared: makesWithPartners(hourglassText, (p) => 'with ' + fabricWords(p) + ' and ' + withFabricWords(p)),
      other: makesWithPartners(hourglassText, (p) => 'with ' + fabricWords(p) + ' on two sides and ' + withFabricWords(p)),
    },
    geese: {
      goose: makesWithPartners(geeseText, (p) => 'with side triangles of ' + fabricWords(p)),
      side: makesWithPartners((n) => 'the side triangles of ' + geeseText(n), (p) => 'in ' + fabricWords(p)),
    },
    corners: {
      base: {
        use: (row) => ', ' + withOn(row.count) + plural(row.recipe.sewn.corners.count, 'corner') + ' of ' + fabricWords(row.sewn.partners[0]) + ' sewn on',
        finish: (r) => sizes(r.finished),
      },
      corner: {
        use: (row) => ', for the corners sewn on ' + basesText(row.sewn.bases) + ' of ' + fabricsWords(row.sewn.partners),
        finish: (r) => F(r.finished[0]) + ' on the short sides',
      },
    },
  };

  // The size a sewn square or goose is trimmed to: one side for a square, both for a rectangle.
  const trimmedSize = ([w, h]) => (w === h ? F(w) : sizes([w, h]));

  // A sewn row's words where a row's cut words stand: its squares or rectangles and their cut, what they are for, and the
  // finished size, after what they are trimmed to when they are cut to trim to size, whatever the kind. A spare is said
  // here, by partner when there are several; its detail never repeats it.
  function sewnText(row) {
    const r = row.recipe, words = SEWN_WORDS[row.sewn.set][row.sewn.part];
    const trimTo = r.sewn.trimmed ? 'trim to ' + trimmedSize(r.sewn.trimTo) + ', ' : '';
    return plural(row.count, r.name) + ', cut ' + rectCutText(r) + words.use(row) + ' (' + trimTo + 'finish ' + words.finish(r) + ')';
  }

  function partnersText(s, partner) {
    if (s.partners.length === 1) return ' ' + partner(s.partners[0]) + (s.spare ? ', ' + s.spare + ' spare' : '');
    if (s.set === 'triangleSquares') {
      const pairs = s.partners.map((p) => plural(p.squares, 'square') + ' ' + partner(p) + ' for ' + p.made +
        (p.spare ? ' (' + p.spare + ' spare)' : ''));
      return '. Pair ' + andList(pairs);
    }
    return ': ' + s.partners.map((p) => p.made + ' ' + partner(p) + (p.spare ? ' (' + p.spare + ' spare)' : '')).join(', ');
  }

  function handText(row) {
    if (row.join) return ', joined';
    if (!row.reversed) return '';
    return row.recipe.kind === 'template' ? ', reversed: turn the template over' : ', reversed';
  }

  // The second ruler measure of the strips that have one: a parallelogram's slice width, a half hexagon's long side.
  const SECOND_MEASURE = { parallelogram: 'slice width', 'half hexagon': 'long side' };

  // Angled strips name the measure that is off the ruler; lead + advance is never printed.
  function oddText(r) {
    if (!r.odd) return '';
    if (r.kind === 'strip') {
      const second = SECOND_MEASURE[r.name], strip = offRuler(r.cutH, r.exactH), other = second && offRuler(r.spacing, r.exactSpacing);
      if (strip && other) return ' — odd size: the exact strip, ' + F(r.exactH) + ', and ' + second + ', ' + F(r.exactSpacing) + ', are not ruler sizes';
      if (other) return ' — odd size: the exact ' + second + ', ' + F(r.exactSpacing) + ', is not a ruler size';
      return ' — odd size: the exact strip, ' + F(r.exactH) + ', is not a ruler size';
    }
    const exact = r.name === 'square' ? F(r.exactW) : F(r.exactW) + ' × ' + F(r.exactH);
    return ' — odd size: the exact cut, ' + exact + ', is not a ruler size';
  }

  // A half diamond's strip is rounded up to the ruler: the extra lies on the long edge only, so the short sides finish exact.
  function cutLargeText(r) {
    return r.cutLarge ? ' — cut a little large: match the wide corners; the extra is on the long edge' : '';
  }

  // A triangle off the ruler has no exact cut: its square is cut a little large and trimmed after sewing.
  function trimText(r) {
    if (!r.trim) return '';
    return ' — cut large and trim after sewing: the exact square is ' + F(r.exactW);
  }

  // A single strip is as long as its cuts, read up to the ruler. A giving row has no used width: its one strip is cut
  // whole, since another row's cuts come from what is left of it (Call C-6).
  const isOneStrip = (row) => row.strips === 1 && row.usedWidth !== null;
  const oneStripText = (row) => '1 strip ' + F(row.stripHeight) + ' × ' + F(Q.cutPlan.roundUp(row.usedWidth, Q.cutPlan.eighthInch));
  const stripsText = (row, length) => plural(row.strips, 'strip') + ' ' + F(row.stripHeight) + ' × ' + length;

  // Count only the pieces still needed from new strips. In particular, a square
  // that supplies two or four triangles is still one cut at this stage.
  function perStripText(row) {
    if (!row.perStrip || row.strips < 2) return '';
    const own = Q.yardage.ownCuts(row), last = Q.yardage.cutsInLastStrip(row);
    const partial = last < row.perStrip, full = partial ? row.strips - 1 : row.strips;
    const name = row.bindingGrain === 'bias' ? 'square' : row.recipe.kind === 'template' ? 'piece' : Q.yardage.cutName(row.recipe);
    const tail = partial ? ' + last strip × ' + last : '';
    return '. ' + plural(full, 'strip') + ' × ' + row.perStrip + tail + ' = ' + plural(own, name);
  }

  // The cut is the whole precut: one to a strip, the strip as tall as the precut and the cut as wide as it. Only a
  // square or rectangle, or a square cut into triangles, can be; a template never is.
  function isWholePrecut(row, precut) {
    const r = row.recipe;
    if (r.kind !== 'rect' && r.kind !== 'square-cut') return false;
    return row.perStrip === 1 && Math.abs(row.stripHeight - precut.length) <= EPS && Math.abs(Q.yardage.alongStrip(row) - precut.width) <= EPS;
  }

  // A charm or layer cake square is used as it is when the cut is the square (a triangle's square is then cut on the
  // diagonal, which detailText adds); otherwise strips are cut from it.
  function precutSquareText(row) {
    const words = UNIT_WORDS[row.unit], precut = Q.yardage.units[row.unit];
    if (isWholePrecut(row, precut)) {
      const used = 'use ' + plural(row.strips, words.one, words.many);
      if (row.recipe.kind !== 'rect') return used;
      return used + (row.strips === 1 ? ' as it is' : ' as they are');
    }
    const source = precutSourceText(row, precut, words);
    if (isOneStrip(row)) return oneStripText(row) + source;
    return stripsText(row, F(row.width) + source) + perStripText(row);
  }

  // The squares a row's strips come from, each giving the whole strips it holds; nothing when its fabric's rows share
  // their squares, since its section then says how to cut them.
  function precutSourceText(row, precut, words) {
    if (row.sharesPrecuts) return '';
    if (isOneStrip(row)) return ' (from ' + words.withArticle + ')';
    const perSquare = Q.cutPlan.fitsAcross(precut.length, row.stripHeight);
    const full = Math.floor(row.strips / perSquare), last = row.strips % perSquare;
    if (!full) return ' (from ' + words.withArticle + ')';
    if (!last) return ' (' + plural(perSquare, 'strip') + ' from each ' + words.one + ')';
    return ' (' + plural(full, words.one, words.many) + ' × ' + perSquare + ' strips + ' + plural(last, 'strip') + ' from the last square)';
  }

  // A fat quarter's strips run along its long side.
  function fatQuarterText(row) {
    const fatQuarter = UNIT_WORDS.fatQuarter.withArticle;
    if (isOneStrip(row)) return oneStripText(row) + ' (from ' + fatQuarter + ')';
    return stripsText(row, F(row.width) + ' (the long side of ' + fatQuarter + ')') + perStripText(row);
  }

  // By the yard, and from a jelly roll, whose strips are the width of their fabric.
  function fabricWidthText(row) {
    if (isOneStrip(row)) return oneStripText(row);
    return stripsText(row, 'width of fabric') + perStripText(row);
  }

  function stripText(row) {
    if (row.unit === 'fatQuarter') return fatQuarterText(row);
    if (isPrecutSquare(row.unit)) return precutSquareText(row);
    return fabricWidthText(row);
  }

  // Pieces sewn end to end lose two seam allowances a join; pieces that join longer than the cut are trimmed. A full
  // strip is as long as the width the row is planned at: a fat quarter's or a jelly roll strip's, not the fabric width setting.
  function joinText(row, settings) {
    const j = row.join, cut = row.recipe.cutW, seams = j.pieces - 1;
    const loss = j.diagonal ? row.stripHeight : 2 * settings.seam;
    const joined = j.fullStrips * row.width + (j.pieces - j.fullStrips) * j.endPiece - seams * loss;
    const pieces = j.fullStrips
      ? 'sew ' + plural(j.fullStrips, 'full strip') + ' and 1 piece ' + F(j.endPiece) + ' end to end'
      : 'cut ' + j.pieces + ' pieces ' + F(j.endPiece) + ' and sew them end to end';
    const seamKind = j.diagonal ? 'diagonal' : 'straight';
    const sewn = seams === 1 ? ' with a ' + seamKind + ' seam' : ' with ' + seamKind + ' seams';
    const ending = joined > cut + EPS ? ', then trim to ' + F(cut) : ', ' + F(cut) + ' long when joined';
    return 'for each piece, ' + pieces + sewn + ending;
  }

  // How a strip is cut into its pieces; '' for a strip the guide has no words for.
  function angledText(row, settings) {
    const r = row.recipe;
    if (r.name === 'triangle') {
      // Blunt-tip triangle rulers are made for a ¼″ seam.
      const blunt = settings.seam === 0.25 ? ' With a blunt-tip 60° triangle ruler, cut the strip ¼″ narrower.' : '';
      return 'cut with the ' + r.angle + '° line of a straight ruler, turning the ruler after each cut.' + blunt;
    }
    if (r.name === 'half diamond') return 'cut with the ' + r.angle + '° line of a straight ruler (not the 60° line), turning the ruler after each cut';
    if (r.name === 'half hexagon') {
      return 'trim the strip end at ' + r.angle + '°; from the sharp point measure ' + F(r.spacing) + ' along that edge and cut at ' + r.angle
        + '° the other way; turn the strip around for the next one';
    }
    const slices = 'then cut slices ' + F(r.spacing) + ' wide, measured square to the angled edge';
    if (r.name === 'diamond') return 'trim the strip end at ' + r.angle + '°, ' + slices;
    if (r.name !== 'parallelogram') return '';
    const lean = leansLeft(row) ? 'leaning left ( \\ )' : 'leaning right ( / )';
    return 'open the strip flat, right side up, one layer; trim the end at ' + r.angle + '° ' + lean + ', ' + slices;
  }

  // ---------------------------------------------------------------- shared strips
  const stripRange = (first, n) => n === 1 ? 'strip ' + first : 'strips ' + first + '–' + (first + n - 1);

  // Only the receiving row tells the quilter to trim or cut a reserved end.
  // Its dimensions are the remainder at that step, after any earlier recipient.
  function takenText(row) {
    const t = row.takes, name = Q.yardage.cutName(row.recipe);
    const size = row.directional && name === 'rectangle' ? ' ' + rectCutText(row.recipe) : '';
    const count = plural(t.cuts, name) + size;
    const side = t.trimTo === null ? '' : F(t.endH) + ' side to ' + F(t.trimTo);
    let text;
    if (t.ends === 1) {
      const { first, after, endW } = t.parts[0];
      const source = t.ref + (t.strips === 1 ? '' : ' strip ' + first);
      const use = after ? 'After ' + after + ', use ' : 'Use ';
      const cut = t.trimTo === null ? 'Cut ' : 'Trim the ' + side + ', then cut ';
      text = use + 'the ' + source + ' end (' + sizes([endW, t.endH]) + '). ' + cut + count;
    } else {
      const trim = t.trimTo === null ? '' : 'Trim each ' + side + '. ';
      const parts = t.parts.map(({ first, repeat, given, endW, after }) => {
        const from = repeat > 1 ? ' from each of ' : ' from ';
        return given + from + stripRange(first, repeat) + ' (' + F(endW) + ' wide' + (after ? ', after ' + after : '') + ')';
      });
      text = 'Use the ' + t.ref + ' strip ends. ' + trim + 'Cut ' + count + ' in all, ' + andList(parts);
    }
    if (row.strips) text += '. For the other ' + Q.yardage.ownCuts(row) + ', use ' + stripText(row);
    return text;
  }

  function givingText(row) {
    const all = Q.yardage.givesOfRow(row);
    if (row.strips === 1) return 'Reserve this end for ' + andList(all.map((g) => g.ref));
    const reservations = Q.cuttingSvg.bandsOf(row).filter((band) => band.segments.length);
    if (reservations.length === 1 && reservations[0].repeat === 1 && reservations[0].first === row.strips)
      return 'Reserve the last strip end for ' + andList(all.map((g) => g.ref));
    if (all.length === 1 && all[0].fullEnds + Number(all[0].lastEnd > 0) === row.strips)
      return 'Reserve ' + (row.strips === 2 ? 'both' : 'all ' + row.strips) + ' ends for ' + all[0].ref;
    return reservations.map(({ first, repeat, segments }) =>
      'Reserve the ' + (repeat > 1 ? 'ends' : 'end') + ' of ' + stripRange(first, repeat) + ' for ' +
      andList(segments.map((s) => s.g.ref))).join('. ');
  }

  // The Sew first section's heading, which a sewn row's detail sends the quilter to, and the section's id on screen.
  const SEW_FIRST = 'Sew first', SEW_FIRST_ID = 'cg-sew-first';
  const SEE_SEW_FIRST = 'see ' + SEW_FIRST;

  // Where a sewn row's squares go: to Sew first, sewn there before or instead of being cut on the diagonal.
  const sewnDetailText = (r) => (r.sewn.cutAfter ? 'sewn first, not cut on the diagonal: ' : 'sewn first: ') + SEE_SEW_FIRST;

  // On screen Sew first in a sewn row's detail is a button that reads as a link and takes the quilter to the section. It
  // has no address to open elsewhere, and carries its row's key (data-see), so a redraw finds the same row's button
  // again. On paper the words stay plain.
  const sewFirstButtonHtml = (row, text) => esc(text).replace(SEE_SEW_FIRST,
    'see <button type="button" class="cg-see" data-see="' + esc(row.key) + '">' + SEW_FIRST + '</button>');

  // The parts in Call C-8's order: what the row takes, its own strips, its diagonal or sewn, angled, template and spare
  // words, then what it gives.
  function detailText(row, settings) {
    const r = row.recipe;
    if (row.tooBig) return 'Too big for the fabric width: work this one out by hand. The amount allows ' + F(row.lengthUsed) + ' of length.';
    const parts = [row.takes ? takenText(row) : stripText(row)];
    if (row.join) parts.push(joinText(row, settings));
    if (r.mitredBorder) parts.push('includes extra length to mitre the 45° corners');
    if (r.kind === 'square-cut') {
      parts.push('cut each square ' + r.diagonal + ' on the diagonal');
      if (r.diagonal === 'once')
        parts.push('if making a square, press and square up to ' + Q.cutPlan.formatTarget(r.finished[0] + 2 * settings.seam));
    }
    if (r.sewn) parts.push(sewnDetailText(r));
    const cutting = r.kind === 'strip' ? angledText(row, settings) : '';
    if (cutting) parts.push(cutting);
    if (r.kind === 'template') parts.push('each patch fits ' + F(r.cutW) + ' × ' + F(r.cutH) + ' including the ' + F(settings.seam) + ' seam allowance');
    if (r.kind !== 'strip' && row.spare > 0) parts.push(row.spare + ' spare');
    const directions = parts.join('; ');
    if (row.gives) return directions + '. ' + givingText(row) + '.';
    return directions;
  }

  function rowText(row, settings, sizing) {
    if (isBindingRow(row)) return bindingText(row, settings);
    const r = row.recipe;
    return { main: (r.sewn ? sewnText(row) : cutText(row, settings, sizing)) + handText(row) + (sizing && r.kind === 'rect' ? '' : oddText(r)) + cutLargeText(r) + trimText(r), detail: detailText(row, settings) };
  }

  const BINDING_GRAIN = 'cut straight across the fabric, not on the bias';
  const BIAS_BINDING_GRAIN = 'continuous 45° bias tube: bisect each square on the diagonal, offset by one strip width, sew into a tube and rotary-slice continuously';

  function biasBindingRowText(row, settings) {
    const stripW = F(row.bindingStrip || (settings && settings.bindingStrip) || 2.5);
    const sqText = plural(row.squares, 'square') + ' ' + F(row.squareSide);
    const joined = row.squares > 1 ? ', tubes joined with diagonal seams' : '';
    const source = row.unit === 'fatQuarter'
      ? (row.perStrip > 1 ? stripText(row) : plural(row.squares, 'square') + ' (1 from each ' + UNIT_WORDS.fatQuarter.one + ')')
      : stripText(row);
    return {
      main: 'Binding (45° bias): ' + sqText + ' for ' + stripW + ' continuous bias strip' + joined,
      detail: source + '; ' + BIAS_BINDING_GRAIN,
    };
  }

  // The binding's strips in the guide's own words for its unit (× width of fabric; × 20″ from a fat quarter), or
  // continuous 45° bias-tube square(s) when bias binding is chosen.
  function bindingText(row, settings) {
    if (row.bindingGrain === 'bias') return biasBindingRowText(row, settings);
    const joined = row.strips > 1 ? ', joined into one length with diagonal seams (the seams are allowed for)' : '';
    return { main: 'Binding: ' + stripText(row) + joined, detail: BINDING_GRAIN };
  }


  // ---------------------------------------------------------------- page
  const isCountedIn = (guide, unit) => guide.fabrics.some((f) => f.amount.unit === unit);
  const hasButtedJoinedRow = (guide) => guide.fabrics.some((f) => f.rows.some((row) => row.join && !(row.recipe && row.recipe.mitredBorder)));
  const hasGivingRow = (guide) => guide.fabrics.some((f) => f.rows.some((row) => row.gives));

  function triangleMethod(guide) {
    return guide.sewing.offered
      ? Q.cutPlan.sewingOptions('triangles').find((o) => o.value === guide.sewing.choice.triangles).label
      : '';
  }

  function headerHtml(guide, state, print) {
    const s = guide.settings, q = state.quilt, fq = Q.yardage.units.fatQuarter;
    const method = print && triangleMethod(guide);
    const sewn = Q.edgeFit.asCut(guide.checks);
    const dimensions = sewn ? F(sewn.width) + ' × ' + F(sewn.height) + ' from listed cuts' : F(q.width) + ' × ' + F(q.height);
    return `<header class="cg-head">
        <h1>${esc(state.name)} <small>${dimensions}${method ? ' · ' + esc(method) : ''}</small></h1>
        ${sewn ? `<p>Design size ${F(q.width)} × ${F(q.height)}. ${guide.finishing ? 'Finishing supplies allow for the sewn size.' : ''}</p>` : ''}
        <p>Cut sizes include a ${F(s.seam)} seam allowance. Amounts assume ${F(s.width)} of usable fabric width.</p>${isCountedIn(guide, 'fatQuarter') ? `
        <p>Fat quarters are counted at ${F(fq.length)} × ${F(fq.width)} usable (they are sold as ${FAT_QUARTER_AS_SOLD}): measure yours before you cut.</p>` : ''}
        ${s.copies > 1 ? `<p>Amounts are for ${s.copies} copies of this design.</p>` : ''}
        <p>These are estimates: check them before you cut.</p>
      </header>`;
  }

  // A pack fabric's count is its whole amount, so its cuts show no length.
  function cutsUseText(amount) {
    if (amount.unit === 'yd') return F(amount.usedInches);
    if (amount.unit === 'fatQuarter') return F(amount.usedInches) + ' of ' + F(Q.yardage.units.fatQuarter.width) + ' strips';
    return '—';
  }

  // When buying each fabric's packs on its own comes to more than mixing them, the line gives both figures.
  function packText(p) {
    const all = UNIT_WORDS[p.unit].packName + ': ' + unitCount(p.pieces, p.unit) + ' in all', mixed = plural(p.packs, 'pack') + ' of ' + p.perPack;
    if (p.apart > p.packs) return all + ': ' + mixed + ' if mixed, ' + p.apart + ' if each fabric comes from its own packs';
    return all + ', ' + mixed;
  }

  // One line per pack type across the table, with no HAVE or BUY box.
  const packRowsHtml = (guide) => guide.packs.map((p) => `<tr class="cg-pack"><td colspan="5">${esc(packText(p))}</td></tr>`).join('');

  // How NEEDED is worked out for each way a fabric on the page is counted; backing and binding are always by the yard.
  function legendText(guide) {
    const s = guide.settings, squaring = F(Q.yardage.squaringInches), units = Q.yardage.units;
    const sentences = [hasGivingRow(guide)
      ? 'Reserve shared strip ends for the rows named in the cutting guide.'
      : 'Each cut size has its own strips, so a few small cuts can need more fabric than they seem to.'];
    if (isCountedIn(guide, 'yd')) {
      const extra = s.waste === 0 ? squaring : s.waste + '% or ' + squaring + ', whichever is greater,';
      sentences.push('For top fabrics by the yard, NEEDED adds ' + extra + ' and rounds up in ⅛ yd steps.');
    }
    if (isCountedIn(guide, 'fatQuarter')) {
      sentences.push('Fat-quarter counts include the ' + s.waste + '% and are rounded up to whole fat quarters; no ' + squaring + ' is added.');
    }
    if (guide.packs.length) {
      sentences.push('Packs differ by maker (' + units.charm.perPack + ' squares or ' + units.jellyRoll.perPack + ' strips is common): count the pieces in yours.',
        'Precuts are counted at full size with no trimming room (measure pinked edges from the peaks), and nothing extra is added.');
    }
    // A border strip's piece names its border (origin.node 'border:N'), but the cut plan does not read where a piece came
    // from, so a non-mitred joined row stands in for a butted border; the words also hold when it is joined sashing.
    if (hasButtedJoinedRow(guide)) {
      sentences.push('If a joined strip is a border, it is counted with butted corners: each strip ends square against the next.',
        'To mitre the corners instead (a 45° seam at each corner), cut every strip as long as that border\'s outer edge, plus 3″, and buy for that extra length.');
    }
    return sentences.join(' ');
  }

  const usedAndNeededCellsHtml = (uses, need) => `<td class="num">${esc(uses)}</td>
          <td class="num">${esc(need)}</td>`;

  // Batting has no CUTS USE figure: its size takes both columns, so the two number columns share its width instead
  // of NEEDED growing alone and squeezing the first column on a phone.
  const spanningCellHtml = (figure) => `<td class="num" colspan="2">${esc(figure)}</td>`;

  // The HAVE and BUY boxes a supply line is written in by hand.
  const BOX_CELLS_HTML = `
          <td><span class="cg-box"></span></td>
          <td><span class="cg-box"></span></td>`;

  // A line counted in another keeps the table's five columns, with nothing to fill in.
  const EMPTY_CELLS_HTML = `<td class="num"></td>
          <td class="num"></td>
          <td></td>
          <td></td>`;

  // cellsHtml: the four cells after the name.
  const supplyRowHtml = (cls, name, note, cellsHtml) => `<tr class="${cls}">
          <td>${esc(name)}${note ? `<small class="cg-note">${esc(note)}</small>` : ''}</td>
          ${cellsHtml}
        </tr>`;

  // Names the extra left on the two sides, since only the quilter can say whether that is enough to baste.
  const fewerBackingText = (fewer) => (fewer
    ? '; or ' + plural(fewer.panels, 'length') + ' of ' + F(fewer.panelLength) + ' (' + yards(fewer.yards) + ') if ' + F(fewer.extraEachSide) + ' extra on two sides is enough'
    : '');

  // The packaged size is a note, not the NEEDED figure: makers' sizes differ.
  const battingNote = (batting) => (batting.size ? batting.size.name + ' size (' + sizes([batting.size.w, batting.size.h]) + ') covers it; sizes differ by maker' : '');
  const battingNeeded = (batting) => 'at least ' + F(batting.w) + ' × ' + F(batting.h);

  // The fabric whose amount holds the binding (build's bindingFabricId), or undefined when the binding has its own line.
  const bindingCountedIn = (guide) => (guide.bindingFabricId === null ? undefined : guide.fabrics.find((f) => f.fabricId === guide.bindingFabricId));

  // CUTS USE excludes the squaring allowance. Binding assigned to a fabric is
  // already included in that fabric's cuts and gets its allowance only there.
  function bindingLineHtml(guide) {
    const b = guide.finishing.binding, counted = bindingCountedIn(guide);
    const bias = b.grain === 'bias', name = bias ? 'Binding (45° bias)' : 'Binding';
    const row = counted && counted.rows.find(isBindingRow);
    const stock = row && row.bindingGrain === 'bias' ? row : b;
    const note = bias
      ? plural(stock.squares, 'square') + ' ' + F(stock.squareSide) + ' for ' + F(b.stripWidth) + ' continuous 45° bias tube'
      : BINDING_GRAIN;
    if (counted) return supplyRowHtml('', name, 'counted in ' + fabricWords(counted) + '; ' + note, EMPTY_CELLS_HTML);
    const cuts = bias ? b.lengthUsed : b.strips * b.stripWidth;
    const instructions = bias ? note : plural(b.strips, 'strip') + ' ' + F(b.stripWidth) + '; ' + note;
    const extra = '. Add ' + F(Q.yardage.squaringInches) + ' for squaring, then round up in ⅛ yd steps.';
    return supplyRowHtml('', name, instructions + extra, usedAndNeededCellsHtml(F(cuts), yards(b.yards)) + BOX_CELLS_HTML);
  }

  // finishing.backing holds one best option per fabric width, so no option prints twice; wide backing
  // is offered only when it needs fewer yards than the quilter's own width.
  function finishingRowsHtml(guide) {
    const f = guide.finishing, s = guide.settings;
    if (!f) return '';
    const std = f.backing.standard, wide = f.backing.wide;
    const backingNote = plural(std.panels, 'length') + ' of ' + F(std.panelLength) + ', ' + F(s.width) + ' wide' + fewerBackingText(f.backing.fewer) +
      (wide.yards < std.yards ? '; or ' + yards(wide.yards) + ' of ' + WIDE_BACKING_LABEL : '');
    return supplyRowHtml('cg-finishing', 'Backing (' + F(s.backingExtra) + ' extra each side)', backingNote + '. Round up in ¼ yd steps.',
      usedAndNeededCellsHtml(F(std.inches), yards(std.yards)) + BOX_CELLS_HTML) +
      bindingLineHtml(guide) +
      supplyRowHtml('', 'Batting', battingNote(f.batting), spanningCellHtml(battingNeeded(f.batting)) + BOX_CELLS_HTML);
  }

  // ---------------------------------------------------------------- HAVE and BUY
  // The id the refusal line has, which a refused HAVE box names in aria-describedby.
  const HAVE_MESSAGE_ID = 'cg-have-msg';
  const OFFCUTS_TEXT = 'HAVE counts one length of fabric at full width: smaller pieces and offcuts do not add up to yards.';

  // The amount on hand as the box shows it: by the yard as the guide writes amounts (1½), in pieces a count.
  const haveText = (f) => (f.have === null ? '' : f.amount.unit === 'yd' ? Q.cutPlan.formatEighths(f.have) : String(f.have));

  // A text box with its unit after it: yd, or the unit's word for many. refused: this box was refused last.
  function haveBoxHtml(f, refused) {
    const byYard = f.amount.unit === 'yd';
    const invalid = refused ? ` aria-invalid="true" aria-describedby="${HAVE_MESSAGE_ID}"` : '';
    return `<span class="cg-have"><input type="text" class="cg-have-box" data-have="${esc(f.fabricId)}" value="${esc(haveText(f))}" inputmode="${byYard ? 'decimal' : 'numeric'}" autocomplete="off" aria-label="${esc('On hand: ' + f.name)}"${invalid}><span class="cg-unit">${byYard ? 'yd' : UNIT_WORDS[f.amount.unit].many}</span></span>`;
  }

  // On screen a fabric's HAVE is a box and BUY what is left to buy; No fabric yet has nothing on hand to count. On paper
  // HAVE is the amount, or the boxes to fill in by hand when nothing is on hand. page: guideHtml's { print, refusal }.
  function haveAndBuyCellsHtml(f, page) {
    if (page.print) return f.have === null ? BOX_CELLS_HTML : `<td>${esc(quantity(f.have, f.amount.unit))}</td><td>${esc(f.buy.text)}</td>`;
    if (f.fabricId === null) return '<td></td><td></td>';
    const refused = page.refusal !== null && page.refusal.fabricId === f.fabricId;
    return `<td>${haveBoxHtml(f, refused)}</td><td>${esc(f.buy.text)}</td>`;
  }

  // The line that says why a HAVE box was refused; empty, and so hidden, until one is.
  const refusalLineHtml = (refusal) => `
      <p class="cg-have-msg" id="${HAVE_MESSAGE_ID}" role="status">${refusal ? esc(refusal.message) : ''}</p>`;

  function fabricRowHtml(f, page) {
    return `<tr>
          <td>${letteredNameHtml(f)}${f.warn ? ' <span class="cg-warn" title="See CHECK BEFORE YOU CUT">⚠</span>' : ''}</td>
          <td class="num">${cutsUseText(f.amount)}</td>
          <td class="num">${needed(f.amount)}</td>
          ${haveAndBuyCellsHtml(f, page)}
        </tr>`;
  }

  // No <thead> here: guideHtml keeps the only <thead> for the printed header. page: guideHtml's { print, refusal }.
  function fabricTableHtml(guide, page) {
    const rows = guide.fabrics.map((f) => fabricRowHtml(f, page)).join('');
    return `<table class="cg-table">
        <tr><th scope="col">FABRIC</th><th scope="col" class="num">CUTS USE</th><th scope="col" class="num">NEEDED</th><th scope="col">HAVE</th><th scope="col">BUY</th></tr>
        ${rows}${packRowsHtml(guide)}${finishingRowsHtml(guide)}
      </table>${page.print ? '' : refusalLineHtml(page.refusal)}
      <p class="cg-legend">${legendText(guide)}</p>${isCountedIn(guide, 'yd') ? `
      <p class="cg-legend">${OFFCUTS_TEXT}</p>` : ''}${guide.finishingNote ? `
      <p class="cg-legend">${guide.finishingNote}</p>` : ''}`;
  }

  // ---------------------------------------------------------------- to buy
  // A fabric's line, when it has something to buy, or may have: its letter, its name and BUY's figure.
  function fabricBuyLines(f) {
    const label = fabricWords(f) + ': ';
    if (f.buy.toBuy > 0) return [label + figure(f.buy.toBuy, f.amount)];
    if (f.amount.atLeast && f.have !== null) return [label + 'may be enough (the amount needed is a minimum)'];
    return [];
  }

  // Backing, the binding when it has its own line, and batting, at their needed amounts; none at Make over 1.
  function finishingBuyLines(guide) {
    const f = guide.finishing;
    if (!f) return [];
    const binding = bindingCountedIn(guide) ? [] : ['Binding: ' + yards(f.binding.yards)];
    const { standard, wide } = f.backing;
    const backing = yards(standard.yards) + ' at ' + F(guide.settings.width) + ' wide' +
      (wide.yards < standard.yards ? ' or ' + yards(wide.yards) + ' of ' + WIDE_BACKING_LABEL : '');
    return ['Backing: ' + backing, ...binding, 'Batting: ' + battingNeeded(f.batting)];
  }

  // What is left to buy, on screen and on paper.
  function toBuyHtml(guide) {
    const fabricLines = guide.fabrics.flatMap(fabricBuyLines), lines = [...fabricLines, ...finishingBuyLines(guide)];
    return `<section class="cg-buy">
        <h2>TO BUY</h2>
        <p>A fabric with nothing under HAVE is counted in full.</p>${fabricLines.length ? '' : `
        <p>You have enough of every fabric.</p>`}${lines.length ? `
        <ul>${lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
      </section>`;
  }

  function swatchHtml(fabric, state, swatchStyle) {
    const f = fabric.fabricId === null ? null : state.fabrics.find((x) => x.id === fabric.fabricId);
    return f ? `<i class="mini-swatch" style="${esc(swatchStyle(f))}"></i>` : '<i class="mini-swatch empty"></i>';
  }

  function fabricHeadingHtml(fabric, state, swatchStyle) {
    const rest = nameAfterLetter(fabric.letter, fabric.name);
    const dir = fabric.directional ? ' <span class="cg-dir">Directional</span>' : '';
    return `<h2><b class="cg-letter">${esc(fabric.letter)}</b> <span class="cg-name">${rest ? esc(rest) : ''}</span> ${swatchHtml(fabric, state, swatchStyle)}${dir}</h2>`;
  }

  // A row's tick and detail, on screen or on paper: boxHtml(row, name, detailId) writes the tick, detailId(fabricIndex,
  // rowIndex) is the id of the row's detail for the box to be described by ('' for none), and detailHtml(row, text)
  // writes the detail's text.
  // On screen a row's tick is a checkbox named by the row's text, which carries the row's key; the row itself does not.
  // A row whose count has changed is described by its detail, which says what the count was. The detail's id comes from
  // the row's place on the page, never from its key, which a quilt file writes.
  const SCREEN_ROW = {
    boxHtml: (row, name, detailId) => `<input type="checkbox" class="cg-tick" data-row="${esc(row.key)}" aria-label="${esc(name)}"${
      detailId ? ` aria-describedby="${detailId}"` : ''}${row.tick.ticked ? ' checked' : ''}>`,
    detailId: (fabricIndex, rowIndex) => 'cg-was-' + fabricIndex + '-' + rowIndex,
    detailHtml: (row, text) => (isSewnRow(row) ? sewFirstButtonHtml(row, text) : esc(text)),
  };
  // On paper a tick is a glyph, so it prints with background graphics off; there is no box to describe, and no link.
  const PAPER_ROW = {
    boxHtml: (row) => `<span class="cg-tick">${row.tick.ticked ? '✓' : ''}</span>`,
    detailId: () => '',
    detailHtml: (row, text) => esc(text),
  };
  // A tick saved at another count says what that count was.
  const changedCountText = (tick) => (tick.saved !== null && !tick.ticked ? ' (count changed: was ' + tick.saved + ')' : '');

  // The marks are actual SVG strokes and dots on both screen and paper. Keep
  // their key in the same unbreakable list item as the strip being shared.
  function stripKeyHtml(row) {
    const marker = (mark, label) => `<span><svg viewBox="0 0 16 12" aria-hidden="true" focusable="false">${mark}</svg>${label}</span>`;
    const box = '<rect x="1" y="1" width="14" height="10"/>';
    const current = marker(box, 'This row');
    const reserved = marker(box + '<circle cx="8" cy="6" r="2.1"/>', 'Reserved');
    const trim = Q.yardage.givesOfRow(row).some((g) => g.trimTo !== null)
      ? marker('<rect class="cg-trim" x="1" y="1" width="14" height="10"/>', 'Trim') : '';
    const leftover = marker(box + '<path d="M1 6L6 11 M1 1L11 11 M6 1L15 10 M11 1L15 5"/>', 'Unused');
    return `<span class="cg-strip-key">${current}${reserved}${trim}${leftover}</span>`;
  }

  function stripFigureHtml(row, widest) {
    const picture = stripPicture(row, widest);
    if (!picture) return '';
    const { svg, repeats } = picture;
    const labels = repeats.length === 1 && repeats[0] === 1 ? '' :
      `<span class="cg-repeats" aria-hidden="true">${repeats.map((n) => `<b>× ${n}</b>`).join('')}</span>`;
    const key = row.gives ? stripKeyHtml(row) : '';
    return `<span class="cg-strip-figure"><span class="cg-strip-bands">${svg}${labels}</span>${key}</span>`;
  }

  // Keep a recipient with its source on paper when space allows.
  const takesClass = (row) => (row.takes ? ' class="cg-takes"' : '');

  // medium: SCREEN_ROW or PAPER_ROW, how a row's tick and detail are drawn. The row's strip picture comes last, under its
  // text, on screen and on paper alike.
  function rowItemsHtml(fabric, guide, outlineOf, medium, state) {
    const fabricIndex = guide.fabrics.indexOf(fabric), widest = widestBand(guide);
    const showRefs = hasLayout(state) || fabric.rows.some((row) => row.gives);
    return fabric.rows.map((row, rowIndex) => {
      const t = rowText(row, guide.settings, Q.edgeFit.sizing(guide.checks)), changed = changedCountText(row.tick);
      const detailId = changed ? medium.detailId(fabricIndex, rowIndex) : '';
      const label = Q.cutAllocation.borderLabel(row, state);
      const main = label ? t.main + '. ' + label : t.main;
      const id = showRefs ? Q.cutAllocation.reference(fabric, rowIndex) : '';
      const ref = id ? `<b class="cg-ref">${esc(id)}</b>` : '';
      const name = id ? id + ' ' + fabric.name + '. ' + main : main;
      return `<li${takesClass(row)}>${medium.boxHtml(row, name, detailId)}<span class="cg-main">${ref}${outlineOf(row)}${esc(main)}</span><span class="cg-detail"${
        detailId ? ` id="${detailId}"` : ''}>${medium.detailHtml(row, t.detail + changed)}</span>${stripFigureHtml(row, widest)}</li>`;
    });
  }

  // How many rows are ticked, above the first fabric section, with Clear ticks on screen while a saved tick matches a
  // row. On paper it shows only once a row is ticked.
  function progressHtml(guide, print, canUndoClear) {
    const t = guide.ticks;
    if (print && !t.ticked) return '';
    const clear = !print && t.matched ? '<button type="button" class="link-btn" data-action="clear-ticks">Clear ticks</button>' : '';
    const undo = !print && canUndoClear ? '<button type="button" class="link-btn" data-action="undo-clear">Undo clear</button>' : '';
    return `<div class="cg-progress"><p>${t.ticked} of ${plural(t.rows, 'row')} cut</p>${clear}${undo}</div>`;
  }

  // A fabric whose rows share their squares (the sharesPrecuts flag of Q.yardage.fabricAmounts) is cut in the order
  // Q.yardage fitted its strips in.
  function cutOrderHtml(fabric) {
    if (fabric.sharesPrecuts) return `
        <p>Cut the widest strips first, and cut each strip from what is left of ${UNIT_WORDS[fabric.amount.unit].withArticle} before you start a new one.</p>`;
    const { split } = fabric.buy;
    if (!split || fabric.amount.atLeast) return '';
    const list = (key) => split.filter((s) => s[key]).map((s) => plural(s[key], 'strip') + ' at ' + F(s.height));
    const stock = list('onHand'), fresh = list('purchase');
    if (!stock.length) return '<p>Use the new fabric for all strips. The length on hand is too short for a whole strip.</p>';
    if (!fresh.length) return '<p>All strips fit on the fabric on hand. The purchase covers the extra allowance.</p>';
    return `<p>From the fabric on hand, cut ${andList(stock)}. From the new fabric, cut ${andList(fresh)}.</p>`;
  }

  const hasLayout = (state) => Boolean(state.layout && (state.layout.centre.grids.length || state.layout.borders.length));

  // On screen a fabric's rows are one list, so a screen reader announces them together.
  function sectionHtml(fabric, guide, state, swatchStyle, outlineOf) {
    return `<section class="cg-fabric">
        ${fabricHeadingHtml(fabric, state, swatchStyle)}${cutOrderHtml(fabric)}
        <ul class="cg-rows">${rowItemsHtml(fabric, guide, outlineOf, SCREEN_ROW, state).join('')}</ul>
      </section>`;
  }

  // The heading, any cutting order and the first row print as one unbreakable unit, so no heading sits alone at a page
  // foot: Firefox and Safari ignore break-after on the heading itself. Only paper splits the list: the print area
  // is display: none on screen, so no screen reader reaches it.
  function printSectionHtml(fabric, guide, state, swatchStyle, outlineOf) {
    const lines = rowItemsHtml(fabric, guide, outlineOf, PAPER_ROW, state), rest = lines.slice(1).join('');
    return `<section class="cg-fabric">
        <div class="cg-keep">${fabricHeadingHtml(fabric, state, swatchStyle)}${cutOrderHtml(fabric)}
        <ul class="cg-rows">${lines[0]}</ul></div>${rest ? `
        <ul class="cg-rows">${rest}</ul>` : ''}
      </section>`;
  }

  // ---------------------------------------------------------------- Sew first section
  // The article goes by how the words start when said: a fabric by its letter (an A Cream, a B Navy, an F Multi), a size
  // by its number (an 8½″ square, an 11″ square, a 10½″ square, a 110″ strip).
  const withArticle = (words) => (/^([AEFHILMNORSX]|8|1[18](?!\d))/.test(words) ? 'an ' : 'a ') + words;

  // How many sewings make how many, and how many of those are spare: "2 pairs make 4 triangle squares; 1 is spare."
  function madeText(g, sewing, made, madeMany = made + 's') {
    return plural(g.sewings, sewing) + (g.sewings === 1 ? ' makes ' : ' make ') + madeAndSpare(g, made, madeMany);
  }

  // What a block's sewings make, and how many of those are spare: "4 triangle squares; 1 is spare."
  function madeAndSpare(g, made, madeMany = made + 's') {
    const spare = g.spare ? '; ' + g.spare + (g.spare === 1 ? ' is' : ' are') + ' spare' : '';
    return plural(g.made, made, madeMany) + spare + '.';
  }

  // The heading, and the first step, that the kinds sewn from a pair of squares share (triangle squares, each way, and
  // hourglass squares): what is made, from which two fabrics, which way; and the pair of squares each sewing starts from.
  const pairOfSquaresHeading = (g, made, way) => plural(g.needed, made) + ' from ' + fabricWords(g.fabrics[0]) + ' and ' +
    fabricWords(g.fabrics[1]) + ', ' + way + ' (finish ' + sizes(g.finished) + ')';
  function pairOfSquaresStep(g) {
    const square = F(g.parts.square.cutW) + ' square';
    return 'Put each ' + fabricWords(g.fabrics[0]) + ' ' + square + ' on ' + withArticle(fabricWords(g.fabrics[1])) + ' ' + square + ', right sides together.';
  }

  // How the words after a count of made things name them: "it" for one, "each" for more.
  const itOrEach = (count) => (count === 1 ? 'it' : 'each');

  // Rounding a parent square up to the ruler can leave extra fabric after
  // pressing, even without the optional extra margin for trimming. Only
  // the one-at-a-time method starts with the exact unfinished square.
  function pressedOpenText(g, count, made, placing) {
    const size = trimmedSize(g.trimTo);
    if (g.trimmed) return count + ' ' + made + '. Trim ' + itOrEach(count) + ' to ' + size + ', ' + placing + '.';
    if (count === 1) return '1 ' + made + ', ' + size + ' with its seam allowance.';
    return count + ' ' + made + '. Square up each unit to ' + size + ', ' + placing + '.';
  }

  // Where the ruler goes to trim a triangle square, an hourglass square and a flying goose.
  const TRIANGLE_SQUARE_PLACING = 'with the ruler\'s 45° line on the seam';
  const hourglassPlacing = (g) => 'the seams crossing at the centre, ' + F(g.centre) + ' from each side';
  const goosePlacing = (g, seam) => 'keeping the point ' + F(seam) + ' below the top edge, at the middle (' + F(g.centre) + ' from each side)';

  // The last step of an hourglass of two fabrics or three: two triangle squares sewn across their seam and cut apart.
  const hourglassLastStep = (g, seam) => 'Draw a line from corner to corner across the seam, sew ' + F(seam) +
    ' from it on both sides, cut on the line and press open: ' + pressedOpenText(g, 2, 'hourglass squares', hourglassPlacing(g));

  // A flying geese block's heading: how many, the goose's fabric with the sides', which way.
  const geeseHeading = (g, way) => geeseText(g.needed) + ', ' + fabricWords(g.fabrics[0]) + ' with side triangles of ' + fabricWords(g.fabrics[1]) +
    ', ' + way + ' (finish ' + sizes(g.finished) + ')';

  // A part's cut as the steps name it: "3½″ square", "6½″ × 3½″ rectangle".
  const cutWords = (part) => (part.cutW === part.cutH ? F(part.cutW) + ' square' : F(part.cutW) + ' × ' + F(part.cutH) + ' rectangle');

  // The step stitch and flip repeats after each seam.
  const flipStep = (seam) => 'Trim away the corner, leaving ' + F(seam) + ' past the seam, and press the triangle open.';

  // The corners after the first, each trimmed and pressed before the next is sewn: on a square in a square the corner
  // squares overlap, and a seam run through a flap not yet pressed sews it down.
  function otherCornersSteps(corners) {
    if (corners === 1) return [];
    if (corners === 2) return ['Do the same on its other corner.'];
    return ['Do the same on its other ' + (corners - 1) + ' corners, one at a time.'];
  }

  // A base's shape, by its cut: of a corners block (build's sewing.groups) or of a corners cut (sewnCut's).
  const baseShape = (g) => (g.parts.base.cutW === g.parts.base.cutH ? 'square' : 'rectangle');

  // Each kind and way's block: its heading, its starting quantities and its numbered steps, from the group (build's
  // sewing.groups) and the seam allowance.
  const SEW_STEPS = {
    triangleSquares: {
      twoAtATime: {
        heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'two at a time'),
        steps: (g, seam) => [
          pairOfSquaresStep(g),
          'Draw a line from corner to corner on the back of the lighter square.',
          'Sew ' + F(seam) + ' from the line on both sides.',
          'Cut on the line and press open: ' + pressedOpenText(g, 2, 'triangle squares', TRIANGLE_SQUARE_PLACING),
        ],
        quantities: (g) => madeText(g, 'pair', 'triangle square'),
      },
      fourAtATime: {
        heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'four at a time'),
        steps: (g, seam) => [
          pairOfSquaresStep(g),
          'Sew ' + F(seam) + ' inside all four edges of each pair.',
          'Keep the layers together and cut from corner to corner along both diagonals. Open the four triangle squares.',
          'All outside edges are on the bias. Press gently without stretching. Check the direction of any print.',
          'Square up each unit to ' + trimmedSize(g.trimTo) + ', ' + TRIANGLE_SQUARE_PLACING + '.',
        ],
        quantities: (g) => madeText(g, 'pair', 'triangle square'),
      },
      eightAtATime: {
        heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'eight at a time'),
        steps: (g, seam) => [
          pairOfSquaresStep(g),
          'Draw both lines from corner to corner on the back of the lighter square.',
          'Sew ' + F(seam) + ' from both lines on both sides.',
          'Cut the square in half across and down, then on both lines, and press open: ' + pressedOpenText(g, 8, 'triangle squares', TRIANGLE_SQUARE_PLACING),
        ],
        quantities: (g) => madeText(g, 'pair', 'triangle square'),
      },
      // Sewn on the line, as stitch and flip is, but its own words: two squares of one size have no single corner to trim,
      // so step 3 cuts through both on one side of the seam (either works) and presses the top square open over it.
      oneAtATime: {
        heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'one at a time'),
        steps: (g, seam) => [
          pairOfSquaresStep(g),
          'Draw a line from corner to corner on the back of the lighter square, and sew on the line.',
          'Cut through both squares ' + F(seam) + ' from the seam, on either side, and throw away the two triangles you cut off. Press the top square open over the seam: ' +
            pressedOpenText(g, 1, 'triangle square', TRIANGLE_SQUARE_PLACING),
        ],
        quantities: (g) => madeText(g, 'pair', 'triangle square'),
      },
    },
    hourglasses: {
      twoAtATime: {
        heading: (g) => pairOfSquaresHeading(g, 'hourglass square', 'two at a time'),
        steps: (g, seam) => {
          const [a, b] = g.fabrics.map(fabricWords);
          return [
            pairOfSquaresStep(g),
            'Draw a line from corner to corner on the back of the lighter square, sew ' + F(seam) + ' from the line on both sides, cut on the line and press open: 2 triangle squares.',
            'Put two of them right sides together, ' + a + ' on ' + b + ', the seams nested.',
            hourglassLastStep(g, seam),
          ];
        },
        quantities: (g) => madeText(g, 'pair', 'hourglass square'),
      },
    },
    threeFabricHourglasses: {
      // The group's fabrics: the shared one (a), then the other two. Each sewing is two pairs, a with b and a with c. The
      // seams nest only when both triangle squares are pressed away from a (or both towards it), so step 2 says which.
      twoAtATime: {
        heading: (g) => hourglassText(g.needed) + ' from ' + andList(g.fabrics.map(fabricWords)) + ', two at a time (finish ' + sizes(g.finished) + ')',
        steps: (g, seam) => {
          const [a, b, c] = g.fabrics.map(fabricWords), square = F(g.parts.shared.cutW) + ' square';
          return [
            'Put ' + withArticle(a + ' ' + square) + ' on each ' + b + ' ' + square + ' and on each ' + c + ' ' + square + ', right sides together.',
            'Draw a line from corner to corner on the back of the lighter square, sew ' + F(seam) + ' from the line on both sides, cut on the line, ' +
              'open each triangle square and press its seam towards ' + b + ' or ' + c + ', never ' + a + ': 2 triangle squares from each pair.',
            'Put a triangle square of ' + a + ' and ' + c + ' on one of ' + a + ' and ' + b + ', right sides together, its ' + a + ' on the ' + b + ', the seams nested.',
            hourglassLastStep(g, seam),
          ];
        },
        quantities: (g) => {
          const [a, b, c] = g.fabrics.map(fabricWords);
          return plural(2 * g.sewings, 'pair') + ', ' + g.sewings + ' of ' + a + ' with ' + b + ' and ' + g.sewings + ' of ' + a + ' with ' + c +
            ', make ' + madeAndSpare(g, 'hourglass square');
        },
      },
    },
    geese: {
      fourAtATime: {
        heading: (g) => geeseHeading(g, 'four at a time'),
        steps: (g, seam) => {
          const [goose, side] = g.fabrics.map(fabricWords), large = F(g.parts.goose.cutW) + ' square', small = F(g.parts.side.cutW) + ' square';
          return [
            'Put two ' + side + ' ' + small + 's on ' + withArticle(goose) + ' ' + large + ', right sides together, in opposite corners; they overlap in the middle.',
            'Draw a line from corner to corner across both small squares, sew ' + F(seam) + ' from the line on both sides, and cut on the line.',
            'Press the small triangles open. Put ' + withArticle(side) + ' ' + small + ' on the corner of each large triangle, right sides together.',
            'Draw a line on it from the corner of the large triangle to the point between the two small triangles, sew ' + F(seam) +
              ' from the line on both sides, cut on the line and press open: ' + pressedOpenText(g, 4, 'flying geese', goosePlacing(g, seam)),
          ];
        },
        quantities: (g) => madeText(g, 'large square', 'flying goose', 'flying geese'),
      },
      stitchAndFlip: {
        heading: (g) => geeseHeading(g, 'stitch and flip'),
        steps: (g, seam) => {
          const [goose, side] = g.fabrics.map(fabricWords), rectangle = cutWords(g.parts.goose);
          return [
            'Draw a line from corner to corner on the back of each ' + side + ' ' + cutWords(g.parts.side) + '.',
            'Put one on the left end of ' + withArticle(goose) + ' ' + rectangle + ', right sides together, the line running from the bottom left corner up to the top edge. Sew on the line.',
            flipStep(seam),
            'Do the same with a second square on the right end, its line running from the bottom right corner up to the top edge, so the two lines cross ' +
              F(seam) + ' below the top edge, at the middle: 1 flying goose, ' + sizes([g.parts.goose.cutW, g.parts.goose.cutH]) + ' with its seam allowance.',
          ];
        },
        quantities: (g) => madeText(g, 'rectangle', 'flying goose', 'flying geese'),
      },
    },
    corners: {
      // The heading names the bases' fabrics after the group's first, its corners'; the steps name none of them.
      stitchAndFlip: {
        heading: (g) => plural(g.needed, baseShape(g)) + ' of ' + fabricsWords(g.fabrics.slice(1)) + (g.needed > 1 ? ', ' : ' ') + withOn(g.needed) +
          plural(g.parts.corner.count, 'corner') + ' of ' + fabricWords(g.fabrics[0]) + ', stitch and flip (finish ' + sizes(g.finished) + ')',
        steps: (g, seam) => [
          'Draw a line from corner to corner on the back of each ' + fabricWords(g.fabrics[0]) + ' ' + cutWords(g.parts.corner) + '.',
          'Put one on a corner of ' + withArticle(cutWords(g.parts.base)) + ', right sides together, the line across the corner, and sew on the line.',
          flipStep(seam),
          ...otherCornersSteps(g.parts.corner.count),
        ],
        quantities: (g) => plural(g.sewings, baseShape(g)) + (g.sewings === 1 ? ' takes ' : ' take ') + plural(g.sewings * g.parts.corner.count, 'corner square') + '.',
      },
    },
  };

  // Comparison only. The selected plan below is the single source of cutting rows, ticks and yardage.
  function methodComparisonHtml(guide) {
    const { choice, groups } = guide.sewing;
    if (isCuttingFirst(choice)) return '<p>Cut from squares makes loose triangles. Choose Sew first to see methods for matching patches. Choose Sew first, trim to size for extra room to square up after pressing.</p>';
    const sections = [];
    for (const g of groups) {
      const methods = Q.cutPlan.sewingAlternatives(g, guide.settings, choice);
      if (!methods.length) continue;
      const hst = g.set === 'triangleSquares';
      const heading = (hst ? plural(g.needed, 'half-square triangle unit') : geeseText(g.needed)) + ' finishing at ' + sizes(g.finished);
      const [a, b] = g.fabrics.map(fabricWords);
      const rows = methods.map(({ label, selected, parts, sewings, spare }) => {
        const cuts = (part) => plural(sewings * part.count, part.cutW === part.cutH ? 'square' : 'rectangle') + ' at ' + trimmedSize([part.cutW, part.cutH]);
        const cut = hst ? cuts(parts.square) + ' per fabric' : a + ' · ' + cuts(parts.goose) + ' / ' + b + ' · ' + cuts(parts.side);
        return `<tr${selected ? ' class="cg-selected"' : ''}><th scope="row">${esc(label)}${selected ? ' <small>Selected</small>' : ''}</th><td>${esc(cut)}</td><td>${spare}</td></tr>`;
      });
      sections.push(`<table><caption>${esc(heading + ' · ' + a + ' and ' + b)}</caption>
        <thead><tr><th scope="col">Method</th><th scope="col">Starting cuts</th><th scope="col">Spare</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table>`);
    }
    if (!sections.length) return '';
    return '<p>Compare the alternatives for each fabric pair. Only the selected method counts toward yardage. Follow the cutting rows below.</p>' +
      (groups.some((g) => g.set === 'triangleSquares') ? '<p>Choose two at a time for straight-grain edges or eight for larger batches. Four at a time leaves stretchy bias edges. Try one pair first, especially with directional prints.</p>' : '') +
      (groups.some((g) => g.set === 'geese') ? '<p>Four at a time uses squares for a batch of flying geese. Stitch and flip makes one goose at a time from a rectangle and two squares.</p>' : '') +
      sections.join('');
  }

  // The section's first line: whether sewing first changes the amounts, and which; or that nothing is sewn first.
  function sewFirstLead(sewing) {
    if (!sewing.groups.length) return 'Nothing in this quilt is sewn first.';
    if (!sewing.changed.length) return 'The fabric amounts are the same as cutting the triangles first.';
    return 'Sewing first changes these amounts: ' +
      sewing.changed.map((c) => {
        const amounts = [];
        if (c.neededSewn) amounts.push(c.neededSewn + ' (' + c.neededCutFirst + ' cutting first)');
        if (c.buySewn) amounts.push('buy ' + c.buySewn + ' (' + c.buyCutFirst + ' cutting first)');
        return fabricWords(c) + ' ' + amounts.join(', ');
      }).join(', ') + '.';
  }

  // Why a triangle is still cut from a square, in the order they are said, with the words for one and for many.
  const STILL_CUT_REASONS = [
    ['meetNone', 'has no partner to sew first with', 'have no partner to sew first with'],
    ['noFabric', 'has no fabric yet', 'have no fabric yet'],
    ['toTrim', 'is a triangle to trim', 'are triangles to trim'],
  ];

  // How many triangles are still cut from squares, and why; '' when none is. A row may hold triangles sewn first and
  // triangles still cut, so the line names no row.
  function stillCutText(stillCut) {
    const reasons = STILL_CUT_REASONS.filter(([reason]) => stillCut[reason] > 0);
    const total = reasons.reduce((n, [reason]) => n + stillCut[reason], 0);
    if (total === 0) return '';
    if (total === 1) return '1 triangle is still cut from a square: it ' + reasons[0][1] + '.';
    if (reasons.length === 1) return total + ' triangles are still cut from squares: they ' + reasons[0][2] + '.';
    return total + ' triangles are still cut from squares: ' +
      reasons.map(([reason, one, many]) => stillCut[reason] + ' ' + (stillCut[reason] === 1 ? one : many)).join(', ') + '.';
  }

  function sewGroupHtml(g, seam) {
    const words = SEW_STEPS[g.set][g.way];
    return `
        <div class="cg-sew-group">
          <h3>${esc(words.heading(g))}</h3>
          <p>${esc(words.quantities(g))}</p>
          <ol>${words.steps(g, seam).map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
        </div>`;
  }

  // How to sew first, on screen and on paper alike, after the fabric sections: drawn while sewing first, for a quilt the
  // Triangles list is offered for, so a quilt with no triangle shows none while the list stays to put the choice back.
  // On screen it has a stable id, and its heading takes the focus when a sewn row's Sew first is pressed; paper has neither.
  function sewFirstHtml(guide, print) {
    const sewing = guide.sewing;
    if (isCuttingFirst(sewing.choice) || !sewing.offered) return '';
    const still = stillCutText(sewing.stillCut);
    return `<section class="cg-sew"${print ? '' : ` id="${SEW_FIRST_ID}"`}>
        <h2${print ? '' : ' tabindex="-1"'}>${SEW_FIRST}</h2>
        <p>${esc(sewFirstLead(sewing))}</p>${still ? `
        <p>${esc(still)}</p>` : ''}${sewing.groups.map((g) => sewGroupHtml(g, guide.settings.seam)).join('')}
      </section>`;
  }

  // A missing shape cannot be selected on the canvas, so its check has no Show.
  const canShow = (check) => check.pieceIds.length > 0 && check.kind !== 'missingShape';

  function checksHtml(guide, print) {
    if (!guide.checks.length) return '';
    const lines = guide.checks.map((c, i) => `<li class="cg-check ${c.level}"><span class="cg-sign" aria-hidden="true">${c.level === 'warn' ? '⚠' : 'ⓘ'}</span><span>${esc(c.text)}</span>${
      !print && canShow(c) ? `<button class="btn sm" type="button" data-check="${i}">Show</button>` : ''}</li>`).join('');
    return `<section class="cg-checks">
        <h2>CHECK BEFORE YOU CUT</h2>
        <ul>${lines}</ul>
      </section>`;
  }

  function advisoriesHtml(guide, print) {
    const list = guide.advisories || [];
    if (!list.length) return '';
    const lines = list.map((c, i) => `<li class="cg-check ${c.level}"><span class="cg-sign" aria-hidden="true">ⓘ</span><span>${esc(c.text)}</span>${
      !print && canShow(c) ? `<button class="btn sm" type="button" data-advisory="${i}">Show</button>` : ''}</li>`).join('');
    return `<section class="cg-checks cg-advisories">
        <h2>PIECING &amp; PRESSING NOTES</h2>
        <ul>${lines}</ul>
      </section>`;
  }

  // Sum only like units, after each fabric's allowance and rounding. Binding
  // is included only if the active plan assigns its cuts to a listed fabric.
  function requirementsTotal(guide) {
    if (!guide.fabrics.every((f) => f.amount.unit === 'yd')) return '';
    const total = guide.fabrics.reduce((n, f) => n + f.amount.value, 0);
    const minimum = guide.fabrics.some((f) => f.amount.atLeast);
    const label = bindingCountedIn(guide) ? 'Quilt top and binding' : 'Quilt top';
    return `<div class="cg-subtotal"><span>${label}</span><strong>${minimum ? 'at least ' : ''}${yards(total)}</strong></div>`;
  }

  // The requirements stay available even if the picture hasn't loaded or can't be drawn.
  function pictureHtml(guide, state, swatchStyle, picture, print = false) {
    if (!guide.fabrics.length) return '';
    const key = Q.cutAllocation.requirements(state, guide).map(({ fabric: f, roles }) =>
      `<li>${swatchHtml(f, state, swatchStyle)}
        <span><span class="cg-key-name">${letteredNameHtml(f)}</span><small>${esc(roles.join(' · '))}</small></span>
        <strong>${esc(needed(f.amount))}</strong></li>`).join('');
    const method = !print && triangleMethod(guide);
    const image = picture ? `<img src="${esc(picture)}" alt="Picture of the quilt">` : '';
    const slot = print ? image : `<div class="cg-picture-slot"${picture ? '' : ' hidden'}>${image}</div>`;
    return `<figure class="cg-picture">${slot}
        <figcaption class="cg-requirements">
          <h2>Fabric requirements</h2>
          ${method ? `<span>${esc(method)}</span>` : ''}
          <ul class="cg-key">${key}</ul>
          ${requirementsTotal(guide)}
        </figcaption>
      </figure>`;
  }

  function layoutSections(state, guide, print, picture) {
    if (!guide.fabrics.length || !hasLayout(state)) return '';
    const assembly = Q.assemblyPlan.html(state, guide, picture);
    const cuts = Q.cutAllocation.html(state, guide, (row) => joinText(row, guide.settings));
    if (print) return assembly + (cuts ? '<section class="cg-allocation"><h2>CUTS BY BLOCK AND FABRIC</h2>' + cuts + '</section>' : '');
    const section = (key, title, body) => body ? `<details class="cg-layout" data-section="${key}"><summary>${title}</summary>${body}</details>` : '';
    return section('assembly', 'Assembly plan', assembly) + section('allocation', 'Cuts by block and fabric', cuts);
  }

  // A refusal names the last refused HAVE box. The printed header occupies
  // the only <thead>, which Chrome repeats on every page.
  function guideHtml(guide, state, swatchStyle, options) {
    const { print = false, picture = '', refusal = null } = options || {};
    const head = headerHtml(guide, state, print), outlineOf = outlineFinder(state), sectionOf = print ? printSectionHtml : sectionHtml;
    const pictured = pictureHtml(guide, state, swatchStyle, picture, print);
    const layout = layoutSections(state, guide, print, picture);
    const body = checksHtml(guide, print) + (guide.fabrics.length
      ? pictured + fabricTableHtml(guide, { print, refusal }) + toBuyHtml(guide) + (print ? '' : layout) + progressHtml(guide, print, options?.canUndoClear) +
        guide.fabrics.map((f) => sectionOf(f, guide, state, swatchStyle, outlineOf)).join('') + sewFirstHtml(guide, print) + advisoriesHtml(guide, print) + (print ? layout : '')
      : '<p class="cg-empty">Add pieces to the quilt to see what to cut.</p>');
    if (!print) return `<div class="cg-page">${head}${body}</div>`;
    return `<table class="cg-print"><thead><tr><td>${head}</td></tr></thead><tbody><tr><td><div class="cg-page">${body}</div></td></tr></tbody></table>`;
  }


  // ---------------------------------------------------------------- inspector
  // The cut every selected piece shares, or null when a piece has no readable shape or differs in cut or hand
  // (hand tells the two hands of a chiral cut apart). Recipes come from Q.cutPlan.recipeLookup, the lookup
  // Q.cutPlan.rows uses, so each shape and scale is worked out once.
  function selectionCut(state, pieces, seam) {
    const recipeOf = Q.cutPlan.recipeLookup(state, seam);
    let first = null;
    for (const piece of pieces) {
      const recipe = recipeOf(piece);
      if (!recipe) return null;
      const hand = Q.cutPlan.pieceHand(piece, recipe);
      if (!first) first = { recipe, hand };
      else if (recipe.key !== first.recipe.key || hand !== first.hand) return null;
    }
    return first;
  }

  // What to cut, the first sentence of the side panel's cut line.
  function cutInstruction(r) {
    if (r.mitredBorder) return 'Cut ' + F(r.cutW) + ' × ' + F(r.cutH) + ' (includes extra length for 45° mitred corners).';
    if (r.kind === 'rect') return 'Cut ' + (r.name === 'square' ? F(r.cutW) + ' square' : F(r.cutW) + ' × ' + F(r.cutH)) + '.';
    if (r.kind === 'square-cut') return 'Cut ' + F(r.cutW) + ' square, ' + r.diagonal + ' on the diagonal: ' + plural(r.piecesPerCut, 'triangle') + '.';
    return 'Cut from a ' + F(r.cutH) + ' strip: see the cutting guide.';
  }

  // What the piece finishes, the rest of the line. An odd size, a strip cut a little large and a triangle cut large to be
  // trimmed each say something else, since their cut is not the finished size plus its seams.
  function finishInstruction(r, seam) {
    const finished = finishedText(r), seams = F(seam) + ' seams';
    if (r.odd) return 'Odd size: it is drawn ' + finished + ' and finishes a little larger than drawn.';
    if (r.cutLarge) return 'Cut a little large: it finishes ' + finished + '; match the wide corners.';
    if (r.trim) return 'Cut large: each finishes ' + finished + '. After sewing, trim ' + F(seam) + ' outside the seam points.';
    if (r.kind === 'strip') return 'It finishes ' + finished + '; the strip includes the ' + seams + '.';
    if (r.mitredBorder) return 'It finishes ' + finished + ' once the ' + seams + ' and 45° corners are sewn.';
    return (r.kind === 'square-cut' ? 'Each' : 'It') + ' finishes ' + finished + ' once the ' + seams + ' are sewn.';
  }

  function cutLineText(r, seam) {
    if (r.kind === 'template') return 'Cut with a template: patch ' + F(r.cutW) + ' × ' + F(r.cutH) + ' with seam allowance';
    return cutInstruction(r) + ' ' + finishInstruction(r, seam);
  }

  // The shape dialog's line under the size boxes. It is worked out for a piece at 100%: a placed piece at another scale
  // is cut as a different strip, so the line stays empty when one is placed rather than name the wrong strip. A scale
  // within rounding of 1, such as Resize design leaves, still counts as 100%.
  function stripLine(shape, state) {
    const seam = Q.cutPlan.settings(state.quilt).seam, r = Q.cutPlan.recipeFor(shape, 1, seam);
    if (!r || r.kind !== 'strip') return '';
    const isOtherScale = (piece) => Math.abs(Q.geo.pieceScale(piece) - 1) > Q.cutPlan.tolerance;
    if (shape.id && state.pieces.some((piece) => piece.shapeId === shape.id && isOtherScale(piece))) return '';
    return 'Cut from ' + F(r.cutH) + ' strips (' + F(seam) + ' seam allowance)' + (r.odd ? ' — an odd size: it finishes a little larger than drawn' : '');
  }

  // Numbers the side panel says in words when it names what is sewn: "one of Navy", "four 3⅞″ squares".
  const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four'];
  const numberWord = (n) => NUMBER_WORDS[n] || String(n);
  // A part's cuts and their fabric: "a 4⅞″ square of Cream", "four 3⅞″ squares of Navy".
  const cutsOf = (part, name) => (part.count === 1 ? withArticle(cutWords(part)) : numberWord(part.count) + ' ' + cutWords(part) + 's') + ' of ' + name;
  // A part cut as the one named before it, by its count and fabric: "one of Navy".
  const sameCutsOf = (part, name) => numberWord(part.count) + ' of ' + name;
  // What one sewing makes, after what it starts from (count, that part's cuts): " makes 2 triangle squares".
  const makesText = (count, made, one, many) => (count === 1 ? ' makes ' : ' make ') + plural(made, one, many);
  // The corners a base has sewn on, after "sewn on": every corner of the rectangle, or how many.
  const CORNERS_OF_A_RECTANGLE = 4;
  const cornersOnText = (n) => (n === CORNERS_OF_A_RECTANGLE ? 'its corners' : numberWord(n) + (n === 1 ? ' corner' : ' corners'));

  // The kinds sewn from a pair of squares, one of each fabric: what the pair makes.
  const pairOfSquaresLine = (madeWord) => ({ parts: { square }, made }, [a, b]) => cutsOf(square, a) + ' with ' + sameCutsOf(square, b) + makesText(square.count, made, madeWord);

  // What the finish sentence says finishes, from a kind's cut: what one sewing makes. Named, never "It" or "Each" alone,
  // as the panel's header above gives the selected triangle's own size.
  const eachMade = (made) => (cut) => (cut.made === 1 ? 'The ' : 'Each ') + made;

  // Each kind's words in the side panel, from sewnCut's cut. makes(cut, names): what one sewing starts from and what it
  // makes, after "Sewn first: ", with names the set's fabrics' names by part as Q.cutPlan.sewnPieces gives their ids (a
  // pair in library order; a three-fabric hourglass's shared fabric first; a goose's, then its sides'; a base's corners',
  // then its own). finishing(cut): what finishes, the base for corners.
  const SEWN_LINES = {
    triangleSquares: { makes: pairOfSquaresLine('triangle square'), finishing: eachMade('triangle square') },
    hourglasses: { makes: pairOfSquaresLine('hourglass square'), finishing: eachMade('hourglass square') },
    threeFabricHourglasses: {
      makes: ({ parts: { shared, other }, made }, [a, b, c]) => cutsOf(shared, a) + ' with ' + sameCutsOf(other, b) + ' and ' +
        sameCutsOf(other, c) + makesText(shared.count, made, 'hourglass square'),
      finishing: eachMade('hourglass square'),
    },
    geese: {
      makes: ({ parts: { goose, side }, made }, [a, b]) => cutsOf(goose, a) + ' with ' + cutsOf(side, b) + makesText(goose.count, made, 'flying goose', 'flying geese'),
      finishing: eachMade('flying goose'),
    },
    corners: {
      makes: ({ parts: { base, corner } }, [cornerName, baseName]) => cutsOf(base, baseName) + ' with ' + cutsOf(corner, cornerName) + ' sewn on ' + cornersOnText(corner.count),
      finishing: (cut) => 'The ' + baseShape(cut),
    },
  };

  // The side panel's line for pieces sewn first alike (sewnAs, one of Q.cutPlan.sewnPieces' answers): what one sewing
  // starts from and makes, what each (or the one) is trimmed to when cut to trim to size, and what finishes at what size. Names
  // without letters, as the panel has no letters.
  function sewnCutLine(sewnAs, state, seam) {
    const names = new Map(state.fabrics.map((f) => [f.id, f.name])), cut = sewnAs.cut, words = SEWN_LINES[sewnAs.set];
    const trim = cut.trimmed ? '; trim ' + itOrEach(cut.made) + ' to ' + trimmedSize(cut.trimTo) : '';
    return 'Sewn first: ' + words.makes(cut, sewnAs.fabricIds.map((id) => names.get(id))) + trim + '. ' +
      words.finishing(cut) + ' finishes ' + sizes(sewnAs.finished) + ' once the ' + F(seam) + ' seams are sewn.';
  }

  // One line for the inspector. Sewing first, a selection whose pieces are all in sets sewn alike (one kind, way, cut and
  // fabrics) says how they are sewn, and one that mixes them with other pieces, or with sets sewn otherwise, gets none.
  // A selection with no piece sewn first, as cutting first, gets a line only when every piece is the same cut in the same hand.
  function cutLine(state, pieces) {
    if (!pieces.length) return '';
    const settings = Q.cutPlan.settings(state.quilt), sewing = Q.cutPlan.sewingOf(state.quilt);
    const sewnAs = isCuttingFirst(sewing) ? null : Q.cutPlan.sewnPieces(state, settings, sewing, pieces.map((p) => p.id));
    const answers = sewnAs ? pieces.map((p) => sewnAs.get(p.id)) : [];
    if (answers.some((answer) => answer !== undefined)) {
      return answers.every((answer) => answer === answers[0]) ? sewnCutLine(answers[0], state, settings.seam) : '';
    }
    const cut = selectionCut(state, pieces, settings.seam);
    return cut ? cutLineText(cut.recipe, settings.seam) : '';
  }


  // ---------------------------------------------------------------- settings
  // What a refused value says, worded from the range in Q.cutPlan.settingRanges.
  const orList = (items) => items.slice(0, -1).join(', ') + ' or ' + items[items.length - 1];
  const SETTING_MESSAGES = {
    seamAllowance: (r) => 'Seam allowance: ' + orList(r.choices.map(F)),
    fabricWidth: (r) => 'Fabric width: ' + F(r.min) + ' to ' + F(r.max),
    wastePercent: (r) => 'Extra for waste: ' + r.min + ' to ' + r.max + '%',
    backingOverage: (r) => 'Backing extra: ' + F(r.min) + ' to ' + F(r.max),
    bindingStripWidth: (r) => 'Binding strip: ' + orList(r.choices.map(F)),
    copies: (r) => 'Make: a whole number from ' + r.min + ' to ' + r.max,
  };

  // The <option>s of a setting chosen from a list (seam allowance, binding strip).
  function settingOptionsHtml(field) {
    return Q.cutPlan.settingRanges[field].choices.map((v) => '<option value="' + v + '">' + F(v) + '</option>').join('');
  }

  // The binding fabric list, as [{ value, label, disabled }]: Not chosen (value ''); the quilt's fabrics (those with
  // pieces) with their letters, in the guide's order; then the library's other fabrics in library order. A fabric chosen
  // only for binding keeps its library place and shows the letter the guide gives it, so choosing never moves an option:
  // arrow keys, which choose as they go, reach every fabric in turn. guide: build(state).
  function bindingOptions(state, guide) {
    const grain = Q.cutPlan.bindingGrainOf(state.quilt);
    const onPage = new Map(guide.fabrics.filter((f) => f.fabricId !== null).map((f) => [f.fabricId, f]));
    const quiltFabrics = [...onPage.values()].filter((f) => !f.rows.every(isBindingRow));
    const inQuilt = new Set(quiltFabrics.map((f) => f.fabricId));
    const lettered = (f) => (onPage.has(f.id) ? fabricWords({ letter: onPage.get(f.id).letter, name: f.name }) : f.name);
    return [{ value: '', label: 'Not chosen', disabled: false },
      ...quiltFabrics.map((f) => bindingOption(f.fabricId, fabricWords(f), f.amount.unit, grain)),
      ...state.fabrics.filter((f) => !inQuilt.has(f.id)).map((f) => bindingOption(f.id, lettered(f), Q.yardage.unitFor(f), grain))];
  }

  // A fabric whose unit cannot carry the chosen binding grain (charm/layer cake squares, or jelly roll strips under 45° bias)
  // is listed as disabled with a clear reason.
  function bindingOption(fabricId, label, unit, grain = 'straight') {
    if (Q.yardage.holdsBinding(unit, grain)) return { value: fabricId, label, disabled: false };
    const why = unit === 'jellyRoll' && grain === 'bias' ? 'too narrow for bias' : 'too short';
    return { value: fabricId, label: label + ' (' + UNIT_WORDS[unit].many + ': ' + why + ')', disabled: true };
  }

  // raw is the text as typed; "42,5" is refused, never read as 425.
  function acceptSetting(field, raw) {
    if (!Object.prototype.hasOwnProperty.call(SETTING_MESSAGES, field)) return { ok: false, message: 'Unknown setting: ' + field };
    const rule = Q.cutPlan.settingRanges[field], text = String(raw).trim(), value = Number(text);
    const valid = text !== '' && Number.isFinite(value) && (rule.choices
      ? rule.choices.includes(value)
      : value >= rule.min && value <= rule.max && (!rule.whole || Number.isInteger(value)));
    return valid ? { ok: true, value } : { ok: false, message: SETTING_MESSAGES[field](rule) };
  }


  Q.cuttingViews = {
    methodComparisonHtml,
    figure,
    needed,
    rowText,
    guideHtml,
    pictureHtml,
    cutLine,
    stripLine,
    settingOptionsHtml,
    bindingOptions,
    acceptSetting,
  };
})((globalThis.Q = globalThis.Q || {}));
