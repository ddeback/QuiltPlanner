/* Production for one project snapshot. Allocation and assembly use the same
 * planned rows, sewn dimensions, stock and cutting choices as the shopping list. */

import { assemblyPlan } from './assembly-plan.js';
import { cutAllocation } from './cut-allocation.js';
import { cutPlan } from './cut-plan.js';
import { measurements } from './measurements.js';
import { guideFields } from './guide-fields.js';
import { guideMaterials } from './guide-materials.js';
import { productionCuts } from './production-cuts.js';
import { quiltChecks } from './quilt-checks.js';
import { templatePlan } from './template-plan.js';
import { yardage } from './yardage.js';

const ADVISORY_KINDS = new Set(['swirlPress', 'ySeam', 'seamWave']);

const {
  NO_FABRIC_LETTER,
  NO_FABRIC_NAME,
  UNIT_WORDS,
  unitFraction,
  templateSize,
  plural,
  isFlipped,
  letterFor,
  isBindingRow,
  isSewnRow,
  rowPieces,
  fabricsById,
} = guideFields;
const {
  NOT_PRINTED_REASONS,
  drawnRow,
  templateRowsByKey,
  printInfo,
} = templatePlan;
const { figure, needed, purchases } = guideMaterials;

const rowCheck = (kind, level, rows, text) => ({
  kind, level, pieceIds: rows.flatMap((r) => r.pieceIds), fabricIds: [...new Set(rows.map((r) => r.fabricId))], text,
});

// One warning per fabric with a piece too big for the unit it is bought in. The name and unit come from the fabric,
// since a fallen-back row is planned by the yard and no longer says which unit it missed.
function unitMissChecks(missed, fabrics) {
  return [...yardage.rowsByFabric(missed)].map(([fabricId, rows]) => {
    const fabric = fabrics.get(fabricId), n = rowPieces(rows), words = UNIT_WORDS[yardage.unitFor(fabric)];
    const clearance = rows.reduce((max, row) => Math.max(max, row.missedEnd || 0), 0);
    if (clearance) return rowCheck('unitMiss', 'warn', rows, 'The mitres need at least ' + cutPlan.formatTarget(clearance) +
      ' at each end to keep the joins clear. The pieces from ' + words.withArticle +
      ' cannot meet that clearance, so ' + fabric.name + ' is counted by the yard.');
    return rowCheck('unitMiss', 'warn', rows, plural(n, 'piece') + ' of ' + fabric.name + (n === 1 ? ' is' : ' are') +
      ' too big for ' + words.withArticle + ', so ' + fabric.name + ' is counted by the yard');
  });
}

// What the planned rows of pieces add to the quilt checks, counted in pieces. fabrics: the quilt's fabrics by id;
// templateRows: the template rows as the page lists them, by recipe key (templateRowsByKey); templateWhys: each
// template's why it is not printed ('' when it prints), by recipe key.
function rowChecks(planned, fabrics, { templateRows, templateWhys }) {
  const checks = [], pieceRows = planned.filter((r) => !isBindingRow(r));
  const big = pieceRows.filter((r) => r.tooBig), odd = pieceRows.filter((r) => r.flags.odd);
  if (big.length) {
    const n = rowPieces(big);
    checks.push(rowCheck('tooBig', 'warn', big, n === 1
      ? '1 piece is too big for the fabric width: work it out by hand'
      : n + ' pieces are too big for the fabric width: work those out by hand'));
  }
  checks.push(...unitMissChecks(pieceRows.filter((r) => r.unitMiss), fabrics));
  if (templateRows.size) checks.push(templateCheck(templateRows, templateWhys));
  if (odd.length) {
    const n = rowPieces(odd);
    checks.push(rowCheck('odd', 'info', odd, plural(n, 'piece') + (n === 1 ? ' has' : ' have') + ' an odd size: the cut is rounded up by more than ' + unitFraction(cutPlan.oddMargin)));
  }
  return checks;
}

const itOrThem = (n) => (n === 1 ? 'it' : 'them');

// The stock axes apply to the paper drawing whether it was made from
// typed dimensions or traced from a list of sewing-line coordinates.
const needsDraftAlignment = ({ directional, drawing }) => directional || Boolean(drawing.grain.angle);

// How many pieces need a template, that Print templates prints them, and which templates it cannot print, why, and that
// the quilter draws those, in the order the pages list them. templateRows and templateWhys as rowChecks has them.
function templateCheck(templateRows, templateWhys) {
  const keyRows = [...templateRows.values()], rows = keyRows.flat();
  const n = rowPieces(rows), names = [...new Set(rows.map((r) => r.recipe.name))].join(', ');
  const recipes = keyRows.map((one) => drawnRow(one).recipe);
  const printed = recipes.filter((recipe) => !templateWhys.get(recipe.key)), notPrinted = recipes.filter((recipe) => templateWhys.get(recipe.key));
  const { needsPattern, manualMethod } = templatePlan;
  const groupDirections = notPrinted.every(recipe => manualMethod(recipe) === 'dimensions' && !needsDraftAlignment(recipe));
  const notPrintedText = recipe => {
    const refs = templateRows.get(recipe.key).map(row => row.draftRef).filter(Boolean);
    const label = (refs.length ? refs.join(', ') + ' · ' : '') + recipe.name + ' (' + templateSize(recipe) + '), ' + NOT_PRINTED_REASONS[templateWhys.get(recipe.key)];
    if (groupDirections) return label;
    const method = manualMethod(recipe);
    if (method === 'pattern') {
      const { flats } = recipe.drawing;
      const reason = flats ? 'The measurements do not show where to cut ' + (flats === 1 ? 'the point' : 'each point') + ' flat'
        : 'The box alone cannot show the outline';
      return label + '. ' + reason + '. Obtain a full-size pattern before cutting';
    }
    const { outline, grain } = recipe.drawing;
    const align = recipe.directional ? '. Keep the print upright'
      : grain.angle ? '. Turn the paper ' + grain.angle + '° clockwise to align with the grain' : '';
    const finish = '. Add the stated seam allowance outside each edge' + align;
    if (method === 'dimensions') return label + '. Draw it yourself at full size' + finish;
    const points = outline.map(p => '(' + p.map(cutPlan.formatTarget).join(', ') + ')').join(' → ');
    return label + '. From the top left of the paper, mark each point (right, down) at full size ' + points +
      '. Join them in order and close the sewing line' + finish;
  };
  const manual = groupDirections ? ': draw ' + itOrThem(notPrinted.length) + ' yourself at full size' : '';
  return rowCheck('template', notPrinted.some(needsPattern) ? 'warn' : 'info', rows, plural(n, 'piece') + (n === 1 ? ' needs' : ' need') + ' a template (' + names + ')' +
    (printed.length ? ': print ' + itOrThem(printed.length) + ' at full size with Print templates' : '') +
    (notPrinted.length ? '; not printed: ' + notPrinted.map(notPrintedText).join('; ') + manual : ''));
}

// Put each strip's recipients after its source, in cutting order. Resolve every reference
// against this final order, including rows that both use a saved end and provide another.
function takersAfterGivers(rows, fabric) {
  const givesOf = yardage.givesOfRow;
  const order = [];
  const place = (i) => {
    order.push(i);
    for (const g of givesOf(rows[i])) place(g.to);
  };
  rows.forEach((row, i) => {
    if (!row.takes) place(i);
  });
  // A giver is at least as tall as its recipients. A stable sort keeps
  // equal-height dependencies intact before we assign the final cut references.
  if (rows[0]?.sharesPrecuts) order.sort((a, b) => yardage.byStripHeight(rows[a], rows[b]));
  const placeOf = new Map(order.map((was, now) => [was, now]));
  const moved = order.map((i) => ({ ...rows[i] }));
  const ref = (i) => cutAllocation.reference(fabric, i);
  const target = (g) => ({ ...g, to: placeOf.get(g.to), ref: ref(placeOf.get(g.to)) });
  moved.forEach((row, from) => {
    if (!row.gives) return;
    row.gives = row.gives.map(target);
    // Keep the trim and subcut instructions on the receiving row. Only store
    // measurements and references, never a link back to the whole source row.
    for (const g of row.gives) {
      const taker = moved[g.to];
      taker.takes = { ...taker.takes, from, ref: ref(from), strips: row.strips, trimTo: g.trimTo, endH: g.endH, parts: [] };
    }
    for (const { first, repeat, segments } of guideFields.bandsOf(row)) {
      segments.forEach(({ g, given, from: x }, i) => {
        const after = i ? segments[i - 1].g.ref : '';
        moved[g.to].takes.parts.push({ first, repeat, given, endW: row.width - x, after });
      });
    }
  });
  return moved;
}

// Sewing first can change the quilt when one of its rows cuts a triangle from a square that is not a triangle to trim
// (a triangle to trim is cut large and trimmed whichever way it is made). The rows asked are the cut-first plan.
const offersSewing = (rows) => rows.some((row) => !isBindingRow(row) && row.recipe.kind === 'square-cut' && !row.recipe.trim);

// The choice that cuts every triangle from a square, whatever the kinds' choices.
const CUT_FIRST = { triangles: cutPlan.sewingRules.triangles[0] };

// Each fabric on the page by id (null for No fabric yet), with its letter and name: letters go in the guide's order.
function fabricNames(amounts, quiltFabrics) {
  let lettered = 0;
  return new Map(amounts.map((g) => [g.fabricId, g.fabricId === null
    ? { letter: NO_FABRIC_LETTER, name: NO_FABRIC_NAME }
    : { letter: letterFor(lettered++), name: quiltFabrics.get(g.fabricId).name }]));
}

// A sewn row's partners carry their fabrics' letters and names, as the row's words name them: letter and name, and for
// a partner of two fabrics withLetter and withName too.
function withPartnerNames(row, names) {
  if (!isSewnRow(row)) return row;
  const named = (p) => {
    if (p.withFabricId === undefined) return { ...p, ...names.get(p.fabricId) };
    const other = names.get(p.withFabricId);
    return { ...p, ...names.get(p.fabricId), withLetter: other.letter, withName: other.name };
  };
  return { ...row, sewn: { ...row.sewn, partners: row.sewn.partners.map(named) } };
}

function build(state) {
  const { settings, choice, cut, physical, checks: fits, sewnSize, planned } = productionCuts.stock(state);
  const { asCut, measured } = sewnSize;
  // Sewing first, the cut-first plan is built beside it, with its binding and shared strips, for the Triangles list
  // and the amounts sentence; cutting first, the plan is the cut-first plan.
  const cutFirst = cut.sewn ? productionCuts.stock(state, settings, CUT_FIRST).planned : planned;
  const quiltFabrics = fabricsById(state);
  const pieces = new Map(state.pieces.map((p) => [p.id, p]));
  // The hand the quilter sees: a row's first piece as placed decides its outline picture and a parallelogram's lean.
  // The binding row has no piece.
  const placed = (row) => (isBindingRow(row) ? row : { ...row, firstFlipped: isFlipped(pieces.get(row.pieceIds[0])) });
  // Each row's key, given in the planned order before takersAfterGivers moves any row, and its tick: sharing never
  // moves a tick (Call C-4).
  const keyFor = rowKeyGiver(settings);
  const withTick = (row) => {
    // The guide, the block preview and saved progress must all agree on
    // whether a rounded rectangle is used whole or trimmed to the design.
    if (asCut && row.recipe?.kind === 'rect') row.asCut = true;
    const key = keyFor(row);
    return { ...row, key, tick: tickOf(state.quilt, key, tickCount(row)) };
  };
  const amounts = purchases(planned, settings, state.quilt), names = fabricNames(amounts, quiltFabrics);
  const rowsOf = amounts.map((g) => takersAfterGivers(g.rows.map((row) => withTick({ ...placed(withPartnerNames(row, names)), sharesPrecuts: g.sharesPrecuts })), names.get(g.fabricId)));
  // Page limits apply to the planned drawing. Assembly uses the direction
  // cue only when that template can actually be printed.
  const templateRows = templateRowsByKey(rowsOf.flat());
  const { templateWhys, printGrains } = printInfo(templateRows);
  // Resolve manual directions after cutting order has assigned the row numbers.
  for (const rows of rowsOf) rows.forEach((row, i) => {
    if (templateWhys.get(row.recipe?.key) && needsDraftAlignment(row.recipe)) {
      row.draftRef = cutAllocation.reference(names.get(row.fabricId), i);
    }
  });
  const allChecks = quiltChecks.run(physical.view(), settings, { advisories: true });
  const baseChecks = allChecks.filter((c) => !ADVISORY_KINDS.has(c.kind));
  const advisories = allChecks.filter((c) => ADVISORY_KINDS.has(c.kind));
  const checks = baseChecks.concat(rowChecks(planned, quiltFabrics, { templateRows, templateWhys }), fits);
  const fabrics = amounts.map((g, i) => {
    const fab = g.fabricId !== null ? quiltFabrics.get(g.fabricId) : null;
    return {
      fabricId: g.fabricId,
      ...names.get(g.fabricId),
      directional: Boolean(fab && fab.directional),
      rows: rowsOf[i],
      amount: g.amount,
      have: g.have,
      buy: g.buy,
      sharesPrecuts: g.sharesPrecuts,
    };
  });
  const guide = {
    settings, sewnSize, asCut, fabrics, ...guideMaterials.finishing(state, settings, fabrics, measured),
    checks, advisories, ticks: tickTotals(fabrics, state.quilt.cutDone),
    sewing: sewingSummary(choice, cut.sewn, { fabrics, names, cutFirst, settings, quilt: state.quilt }), templateWhys,
    ...(printGrains.size && { printGrains }),
  };
  // The final outside edges still matter after Unlink removes the last row chart.
  const grain = cutAllocation.perimeterGrain(state, fabrics, sewnSize.angled, physical);
  checks.push(...grain.grainChecks);
  const assembly = assemblyPlan.build(state, guide, grain);
  const warned = new Set(checks.filter(c => c.level === 'warn').flatMap(c => c.fabricIds));
  for (const fabric of fabrics) fabric.warn = warned.has(fabric.fabricId);
  return { ...guide, allocations: cutAllocation.build(state, guide), assembly };
}

// ---------------------------------------------------------------- sewn first
// What the guide says of sewing first: the choice; whether the Triangles list is offered, read from the cut-first plan
// so it stays offered once every triangle is sewn first; the Sew first blocks (groups); the triangles still cut from
// squares, times Make; and the fabrics whose NEEDED sewing first changes. Cutting first there are no blocks, nothing
// still cut and nothing changed. sewn: cutPlan.rows' sewn, absent cutting first. page: build's fabrics, their names,
// the cut-first plan and the settings.
function sewingSummary(choice, sewn, { fabrics, names, cutFirst, settings, quilt }) {
  const offered = offersSewing(cutFirst);
  if (!sewn) return { choice, offered, groups: [], stillCut: { meetNone: 0, noFabric: 0, toTrim: 0 }, changed: [] };
  const stillCut = Object.fromEntries(Object.entries(sewn.stillCut).map(([reason, ids]) => [reason, ids.length * settings.copies]));
  return { choice, offered, groups: sewGroups(sewn.sets, fabrics, names), stillCut, changed: changedAmounts(fabrics, purchases(cutFirst, settings, quilt)) };
}

// One Sew first block per set of sets cutPlan.rows tallied, its fabrics named as the guide names them, in the order of
// the first row in the guide that holds one of its pieces. A row holds its pieces partner by partner, so blocks whose
// first row is one row come in its partners' order.
function sewGroups(sets, fabrics, names) {
  const setOf = new Map(sets.flatMap((tally, i) => tally.pieceIds.map((id) => [id, i])));
  const order = new Set();
  for (const row of fabrics.flatMap((f) => f.rows)) {
    if (!isSewnRow(row)) continue;
    for (const id of row.pieceIds) order.add(setOf.get(id));
  }
  return [...order].map((i) => {
    const { pieceIds, fabricIds, ...group } = sets[i];
    return { ...group, fabrics: fabricIds.map((fabricId) => ({ fabricId, ...names.get(fabricId) })) };
  });
}

// Equal NEEDED can still leave different amounts to BUY when whole strips must fit on two lengths.
function changedAmounts(fabrics, cutFirst) {
  const previous = new Map(cutFirst.map((f) => [f.fabricId, f]));
  return fabrics.flatMap((f) => {
    const before = previous.get(f.fabricId);
    const sameUnit = before.amount.unit === f.amount.unit;
    const needChanged = !sameUnit || before.amount.value !== f.amount.value || before.amount.atLeast !== f.amount.atLeast;
    const buyChanged = (f.have !== null || before.have !== null) && (!sameUnit || before.buy.toBuy !== f.buy.toBuy);
    if (!needChanged && !buyChanged) return [];
    const change = { letter: f.letter, name: f.name };
    if (needChanged) Object.assign(change, { neededSewn: needed(f.amount), neededCutFirst: needed(before.amount) });
    if (buyChanged) Object.assign(change, {
      buySewn: figure(f.buy.toBuy, f.amount), buyCutFirst: figure(before.buy.toBuy, before.amount),
    });
    return [change];
  });
}

// ---------------------------------------------------------------- ticks
const { keySeparator: KEY_SEPARATOR, maxKeyLength: MAX_KEY_LENGTH } = cutPlan.tickRules;
const { keySide, dimensionKey } = measurements;
// FNV-1a, 32 bits, as 8 hex digits: a template's outline, however long, takes 8 characters of its row's key.
function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// A template needs its outline, stock and resolved grain. A directional
// template already fixes the axes in its outline key. Renaming keeps the tick.
// A ruler cut is known by what the guide says of it, never by
// its recipe key, whose numbers differ between browsers.
// A part sewn first is known by its kind, way and part as well as its cut, so it never shares the key of a plain square;
// a base also by the corners sewn on it, their fabric's id hashed as a template's outline is, so the key stays short.
function recipeKeyParts(r) {
  if (r.kind === 'template') {
    // Older marks could mean either a curved template or its straight chords.
    const drawing = r.directional ? r.key : r.key + '|grain|' + r.grainKey;
    return ['tpl', fnv1a('boundary2|' + drawing)];
  }
  if (r.sewn) {
    const corners = r.sewn.corners ? [String(r.sewn.corners.count), keySide(r.sewn.corners.leg), fnv1a(r.sewn.corners.fabricId)] : [];
    return ['sewn', r.sewn.set, r.sewn.way, r.sewn.part, dimensionKey([r.cutW, r.cutH]), dimensionKey(r.finished), ...corners];
  }
  const parts = [r.kind, r.name, r.angle === undefined ? '' : keySide(r.angle), r.diagonal || '', dimensionKey([r.cutW, r.cutH]), dimensionKey(r.finished)];
  return r.diagonalJoin ? [...parts, 'diag'] : parts;
}

// Earlier marks on long rectangles did not say whether the pieces were
// joined. Tag whole cuts too. Only full strips depend on the usable width.
// These lengths are stock readings (or the exact entered width), not computed angles.
function segmentKeyParts({ join, width, tooBig }) {
  if (!join) return ['segments2', tooBig ? 'manual' : 'whole'];
  const parts = ['segments2', join.diagonal ? 'diagonal' : 'straight', join.pieces, join.endPiece, join.fullStrips];
  if (join.fullStrips) parts.push(width);
  for (const { count, length } of join.middle || []) parts.push(count + 'x' + length);
  if (join.trim) parts.push(join.trim);
  return parts;
}

// A tick names the fabric, the cut, its hand and the seam allowance.
// The usable strip length can come from a precut instead of the quilt's width setting.
function cutIdentity(row, settings) {
  const fabric = row.fabricId === null ? '' : row.fabricId;
  const cut = !isBindingRow(row) ? [...recipeKeyParts(row.recipe), row.hand ? 'mirrored' : 'plain']
    : row.bindingGrain === 'bias' ? ['binding', 'bias', keySide(row.squareSide), keySide(row.bindingStrip)]
    : ['binding', keySide(row.stripHeight), keySide(row.width)];
  const recipe = row.recipe, trim = !row.asCut && recipe?.trimTo;
  // Old marks rounded trim targets to thousandths. A changed target can
  // equal that rounded value exactly, so it needs a distinct key space.
  if (trim) cut.push('trim2', dimensionKey(trim));
  if (recipe?.trimStrip) cut.push('strip-trim2', keySide(recipe.trimStrip));
  // Even a square blank may be trimmed to a rectangle with a fixed print axis.
  if (recipe?.kind === 'rect' && row.directional &&
      (recipe.cutW !== recipe.cutH || (trim?.length === 2 && keySide(trim[0]) !== keySide(trim[1])))) cut.push('directional');
  if (row.recipe && yardage.mayNeedJoin(row.recipe)) cut.push(...segmentKeyParts(row));
  return [fabric, ...cut, keySide(settings.seam)].join(KEY_SEPARATOR);
}

// A long fabric id, trim targets and a join can fill the saved key.
// Reserve space for the duplicate number before shortening the identity.
function tickKey(identity, number = 1) {
  const suffix = number === 1 ? '' : '#' + number;
  if (identity.length + suffix.length <= MAX_KEY_LENGTH) return identity + suffix;
  const tail = '~' + fnv1a(identity) + suffix;
  return identity.slice(0, MAX_KEY_LENGTH - tail.length) + tail;
}

const rowKey = (row, settings) => tickKey(cutIdentity(row, settings));

// Gives each row, in turn, its key: a key an earlier row already has gets #2, #3 and on.
function rowKeyGiver(settings) {
  const given = new Map();
  return (row) => {
    const key = cutIdentity(row, settings), n = (given.get(key) || 0) + 1;
    given.set(key, n);
    return tickKey(key, n);
  };
}

// What a row's tick counts: its pieces, or the binding's strips (squares for continuous bias tubes).
const tickCount = (row) => (isBindingRow(row) ? (row.bindingGrain === 'bias' ? row.squares : row.strips) : row.count);

// A row's tick: the count it needs now, the count saved under its key (null when none), and whether that is the count
// now. A tick saved at another count leaves the row unticked, and the guide says what it was.
function tickOf(quilt, key, count) {
  const cutDone = quilt.cutDone, saved = cutDone && Object.prototype.hasOwnProperty.call(cutDone, key) ? cutDone[key] : null;
  return { count, saved, ticked: saved === count };
}

// A saved tick matches a row even if its count has changed. The total also includes rows outside this guide.
function tickTotals(fabrics, cutDone) {
  const rows = fabrics.flatMap((f) => f.rows);
  return {
    rows: rows.length, ticked: rows.filter((r) => r.tick.ticked).length,
    matched: rows.filter((r) => r.tick.saved !== null).length, total: Object.keys(cutDone || {}).length,
  };
}

// Inspector quantities share the physical stock plan with the packet.
function neededTextByFabric(state) {
  const { settings, planned } = productionCuts.stock(state);
  return new Map(yardage.fabricAmounts(planned, settings).map((g) => [g.fabricId === null ? '' : g.fabricId, needed(g.amount)]));
}

export const production = { build, rowKey, neededTextByFabric };
