/* Cutting guide page: the guide's rows, wording and HTML and the inspector's cut and amount lines, worked out from the
 * quilt state; the setting boxes' list options and refusal messages, worded from the rules in Q.cutPlan.settingFields;
 * the binding fabric list's options; what the HAVE boxes accept, what is left to buy, and the amounts on hand to save;
 * the keys ticks are saved under, and the ticks to save.
 * Pure functions; no DOM, no store. The dialog, printing and picture stay in js/cutting-guide.js. */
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

  const { esc } = Q.markup;
  const F = (x) => Q.cutPlan.formatInches(x);
  // F reads to the nearest eighth, so a finer margin such as 0.0625 is written as a ruler fraction: '1⁄16″'.
  const unitFraction = (x) => '1⁄' + Math.round(1 / x) + '″';
  const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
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
  const rowPieces = (rows) => rows.reduce((n, r) => n + r.pieceIds.length, 0);
  const rowCheck = (kind, level, rows, text) => ({
    kind, level, pieceIds: rows.flatMap((r) => r.pieceIds), fabricIds: [...new Set(rows.map((r) => r.fabricId))], text,
  });

  // Rows by fabric id, in the order their fabrics first come.
  function rowsByFabric(rows) {
    const groups = new Map();
    for (const row of rows) {
      if (groups.has(row.fabricId)) groups.get(row.fabricId).push(row);
      else groups.set(row.fabricId, [row]);
    }
    return groups;
  }

  const fabricsById = (state) => new Map(state.fabrics.map((f) => [f.id, f]));

  // One warning per fabric with a piece too big for the unit it is bought in. The name and unit come from the fabric,
  // since a fallen-back row is planned by the yard and no longer says which unit it missed.
  function unitMissChecks(missed, fabrics) {
    return [...rowsByFabric(missed)].map(([fabricId, rows]) => {
      const fabric = fabrics.get(fabricId), n = rowPieces(rows), words = UNIT_WORDS[Q.yardage.unitFor(fabric)];
      return rowCheck('unitMiss', 'warn', rows, plural(n, 'piece') + ' of ' + fabric.name + (n === 1 ? ' is' : ' are') +
        ' too big for ' + words.withArticle + ', so ' + fabric.name + ' is counted by the yard');
    });
  }

  // What the planned rows of pieces add to the quilt checks, counted in pieces. fabrics: the quilt's fabrics by id.
  function rowChecks(planned, fabrics) {
    const checks = [], pieceRows = planned.filter((r) => !isBindingRow(r));
    const big = pieceRows.filter((r) => r.tooBig), templates = pieceRows.filter((r) => r.flags.template), odd = pieceRows.filter((r) => r.flags.odd);
    if (big.length) {
      const n = rowPieces(big);
      checks.push(rowCheck('tooBig', 'warn', big, n === 1
        ? '1 piece is too big for the fabric width: work it out by hand'
        : n + ' pieces are too big for the fabric width: work those out by hand'));
    }
    checks.push(...unitMissChecks(pieceRows.filter((r) => r.unitMiss), fabrics));
    if (templates.length) {
      const n = rowPieces(templates), names = [...new Set(templates.map((r) => r.recipe.name))].join(', ');
      checks.push(rowCheck('template', 'info', templates,
        plural(n, 'piece') + (n === 1 ? ' needs' : ' need') + ' a template (' + names + '); the guide does not print templates'));
    }
    if (odd.length) {
      const n = rowPieces(odd);
      checks.push(rowCheck('odd', 'info', odd, plural(n, 'piece') + (n === 1 ? ' has' : ' have') + ' an odd size: the cut is rounded up by more than ' + unitFraction(Q.cutPlan.oddMargin)));
    }
    return checks;
  }

  // Each fabric's rows are planned together in the unit it is bought in (no fabric: by the yard). Q.cutPlan.rows keeps
  // a fabric's rows together, so its order stands. The binding then joins the fabric chosen for it (withBinding).
  function plannedRows(state, settings) {
    const fabrics = fabricsById(state);
    const groups = [...rowsByFabric(Q.cutPlan.rows(state, settings).rows)]
      .map(([fabricId, rows]) => Q.yardage.planFabric(rows, settings, Q.yardage.unitFor(fabrics.get(fabricId))));
    return withBinding(groups, state, settings, fabrics).flat();
  }

  // The planned rows, one group per fabric, with the binding as the last row of the fabric chosen for it, planned in the
  // unit that fabric is counted in now: its rows' unit when it has pieces (a precut fabric fallen back to the yard takes a
  // yard row), else the unit it is bought in. A fabric used for nothing else comes after the quilt's own fabrics and
  // before "No fabric yet", so no other fabric's letter moves. No binding row when the fabric is gone, when Make is over
  // 1 (finishing is left out), when no other row was planned, or in squares too short for a binding strip.
  function withBinding(groups, state, settings, fabrics) {
    const fabricId = state.quilt.bindingFabricId;
    if (!fabrics.has(fabricId) || settings.copies > 1 || !groups.length) return groups;
    const own = groups.findIndex((rows) => rows[0].fabricId === fabricId);
    const unit = own >= 0 ? groups[own][0].unit : Q.yardage.unitFor(fabrics.get(fabricId));
    const row = Q.yardage.bindingRow(Q.yardage.quiltBox(state), settings, fabricId, unit);
    if (!row) return groups;
    if (own >= 0) return groups.map((rows, i) => (i === own ? [...rows, row] : rows));
    const noFabric = groups.findIndex((rows) => rows[0].fabricId === null);
    const at = noFabric >= 0 ? noFabric : groups.length;
    return [...groups.slice(0, at), [row], ...groups.slice(at)];
  }

  // For each pack unit a fabric on the page is counted in, in Q.yardage.units' order: the pieces of all those fabrics,
  // the packs they fill mixed, and the packs when each fabric comes from its own. A fabric that fell back to the yard is in none.
  function packTotals(fabrics) {
    return Object.entries(Q.yardage.units).filter(([, precut]) => precut.perPack > 0).flatMap(([unit, precut]) => {
      const counts = fabrics.filter((f) => f.amount.unit === unit).map((f) => f.amount.value);
      if (!counts.length) return [];
      const packsFor = (pieces) => Q.cutPlan.roundUp(pieces / precut.perPack, 1);
      const pieces = counts.reduce((sum, n) => sum + n, 0);
      return [{ unit, pieces, perPack: precut.perPack, packs: packsFor(pieces), apart: counts.reduce((sum, n) => sum + packsFor(n), 0) }];
    });
  }

  // One fabric's rows with each row that takes straight after the row it takes from, so the guide can say "the row
  // above" and "the row below" (Call C-4); every other row keeps its place. gives.to and takes.from then name places in
  // this list.
  function takersAfterGivers(rows) {
    const takers = new Set(rows.filter((r) => r.gives).map((r) => r.gives.to));
    const order = [];
    const place = (i) => {
      order.push(i);
      if (rows[i].gives) place(rows[i].gives.to);
    };
    rows.forEach((row, i) => {
      if (!takers.has(i)) place(i);
    });
    const placeOf = new Map(order.map((was, now) => [was, now]));
    return order.map((i) => withSharingPlaces(rows[i], placeOf));
  }

  function withSharingPlaces(row, placeOf) {
    const moved = { ...row };
    if (row.gives) moved.gives = { ...row.gives, to: placeOf.get(row.gives.to) };
    if (row.takes) moved.takes = { ...row.takes, from: placeOf.get(row.takes.from) };
    return moved;
  }

  function build(state) {
    const settings = Q.cutPlan.settings(state.quilt);
    const planned = plannedRows(state, settings);
    const quiltFabrics = fabricsById(state);
    const pieces = new Map(state.pieces.map((p) => [p.id, p]));
    // The hand the quilter sees: a row's first piece as placed decides its outline picture and a parallelogram's lean.
    // The binding row has no piece.
    const placed = (row) => (isBindingRow(row) ? row : { ...row, firstFlipped: isFlipped(pieces.get(row.pieceIds[0])) });
    // Each row's key, given in the planned order before takersAfterGivers moves any row, and its tick: sharing never
    // moves a tick (Call C-4).
    const keyFor = rowKeyGiver(settings);
    const withTick = (row) => {
      const key = keyFor(row);
      return { ...row, key, tick: tickOf(state.quilt, key, tickCount(row)) };
    };
    const checks = Q.quiltChecks.run(state, settings).concat(rowChecks(planned, quiltFabrics));
    const warned = new Set(checks.filter((c) => c.level === 'warn').flatMap((c) => c.fabricIds));
    let lettered = 0;
    const fabrics = Q.yardage.fabricAmounts(planned, settings).map((g) => {
      const none = g.fabricId === null, have = onHandOf(state.quilt, g.fabricId, g.amount.unit);
      return {
        fabricId: g.fabricId,
        letter: none ? NO_FABRIC_LETTER : letterFor(lettered++),
        name: none ? NO_FABRIC_NAME : quiltFabrics.get(g.fabricId).name,
        rows: takersAfterGivers(g.rows.map((row) => withTick({ ...placed(row), sharesPrecuts: g.sharesPrecuts }))),
        amount: g.amount,
        have,
        buy: buyText(g.amount, have),
        sharesPrecuts: g.sharesPrecuts,
        warn: warned.has(g.fabricId),
      };
    });
    const finishingNote = settings.copies > 1
      ? 'Backing, binding and batting are left out: the guide can\'t tell how the ' + settings.copies + ' copies will be set together.'
      : '';
    // The fabric whose section holds the binding row: the supplies table's Binding line reads this, never the saved choice.
    const bound = fabrics.find((f) => f.rows.some(isBindingRow));
    return {
      settings, fabrics, bindingFabricId: bound ? bound.fabricId : null, packs: packTotals(fabrics),
      finishing: Q.yardage.finishing(state, settings), finishingNote, checks, ticks: tickTotals(fabrics),
    };
  }

  // ---------------------------------------------------------------- ticks
  const { maxRows: MAX_TICKS, keySeparator: KEY_SEPARATOR } = Q.cutPlan.tickRules;
  const TICKS_FULL = 'Ticks are kept for up to ' + MAX_TICKS.toLocaleString('en-GB') + ' rows';
  // Sizes are read to 0.001″, so a ruler cut worked out with sines keys alike in every browser (2.6600000000000006 is 2.66).
  const keySize = (x) => String(Math.round(x * 1000) / 1000 + 0);

  // FNV-1a, 32 bits, as 8 hex digits: a template's outline, however long, takes 8 characters of its row's key.
  function fnv1a(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  // A template is known by its outline (its recipe key, already rounded and the same through turns and mirrors), never
  // by its shape's name, so renaming a shape keeps its tick. A ruler cut is known by what the guide says of it, never by
  // its recipe key, whose numbers differ between browsers.
  function recipeKeyParts(r) {
    if (r.kind === 'template') return ['tpl', fnv1a(r.key)];
    return [r.kind, r.name, r.angle === undefined ? '' : keySize(r.angle), r.diagonal || '', keySize(r.cutW) + 'x' + keySize(r.cutH), r.finished.map(keySize).join('x')];
  }

  // The key a row's tick is saved under, before build tells apart rows that share one: opaque text under 200 characters
  // naming the fabric, the cut, the hand its pieces are cut in and the seam allowance; for the binding row its fabric,
  // its strip width and the seam allowance. A row keeps its key through every change that leaves its cut alone.
  function rowKey(row, settings) {
    const fabric = row.fabricId === null ? '' : row.fabricId;
    const cut = isBindingRow(row) ? ['binding', keySize(row.stripHeight)] : [...recipeKeyParts(row.recipe), row.hand ? 'mirrored' : 'plain'];
    return [fabric, ...cut, keySize(settings.seam)].join(KEY_SEPARATOR);
  }

  // Gives each row, in turn, its key: a key an earlier row already has gets #2, #3 and on.
  function rowKeyGiver(settings) {
    const given = new Map();
    return (row) => {
      const key = rowKey(row, settings), n = (given.get(key) || 0) + 1;
      given.set(key, n);
      return n === 1 ? key : key + '#' + n;
    };
  }

  // What a row's tick counts: its pieces, or the binding's strips.
  const tickCount = (row) => (isBindingRow(row) ? row.strips : row.count);

  // A row's tick: the count it needs now, the count saved under its key (null when none), and whether that is the count
  // now. A tick saved at another count leaves the row unticked, and the guide says what it was.
  function tickOf(quilt, key, count) {
    const cutDone = quilt.cutDone, saved = cutDone && Object.prototype.hasOwnProperty.call(cutDone, key) ? cutDone[key] : null;
    return { count, saved, ticked: saved === count };
  }

  // The rows on the page, those ticked, and those a saved tick matches, ticked or with their count changed.
  function tickTotals(fabrics) {
    const rows = fabrics.flatMap((f) => f.rows);
    return { rows: rows.length, ticked: rows.filter((r) => r.tick.ticked).length, matched: rows.filter((r) => r.tick.saved !== null).length };
  }

  // The quilt's ticks once one row is ticked at count, or unticked (count null). A key no row has now is kept, so a
  // setting put back finds its ticks again; past MAX_TICKS those keys are dropped first, in saved order, and when the
  // guide's own rows fill every place the tick is refused. guide: build(state). change: { key, count }.
  // The map is worked on as entries and made by Object.fromEntries, so no key reaches a prototype.
  function cutDoneAfter(state, guide, { key, count }) {
    const written = withEntry(Object.entries(state.quilt.cutDone || {}), key, count);
    const onPage = new Set(guide.fabrics.flatMap((f) => f.rows.map((r) => r.key)));
    const gone = written.map(([k]) => k).filter((k) => k !== key && !onPage.has(k));
    const over = written.length - MAX_TICKS;
    if (over > gone.length) return { ok: false, message: TICKS_FULL };
    const dropped = new Set(gone.slice(0, Math.max(0, over)));
    return { ok: true, cutDone: Object.fromEntries(written.filter(([k]) => !dropped.has(k))) };
  }

  // What Clear ticks asks, counting the rows a saved tick matches.
  const clearTicksQuestion = (guide) => 'Clear the ' + (guide.ticks.matched === 1 ? 'tick on 1 row' : 'ticks on ' + guide.ticks.matched + ' rows') + '? This cannot be undone.';

  // ---------------------------------------------------------------- on hand and to buy
  const EIGHTH_YARD = 1 / 8;
  // The most a HAVE box takes, and the most fabrics the quilt keeps an amount for (the format's limits).
  const { maxAmount: MAX_ON_HAND_AMOUNT, maxFabrics: MAX_ON_HAND } = Q.cutPlan.onHandRules;
  const ON_HAND_REFUSALS = {
    yards: 'On hand: a number such as 1½ or 0.75, up to ' + MAX_ON_HAND_AMOUNT,
    pieces: 'On hand: a whole number, up to ' + MAX_ON_HAND_AMOUNT,
    full: 'On hand: amounts are kept for up to ' + MAX_ON_HAND + ' fabrics',
  };
  const YARDS_WORD = /\s*(?:yards?|yds?)$/i;
  const WHOLE_NUMBER = /^[0-9]+$/;

  // An amount by the yard counts to the ⅛ yd below it, so the HAVE box shows what BUY counts (⅓ yd is ¼ yd).
  const yardsDown = (x) => Math.floor(x / EIGHTH_YARD + EPS) * EIGHTH_YARD;

  // What the quilt holds on hand of a fabric, in the unit the guide counts it in now, or null: an amount in another unit
  // does not count. quilt.onHand is as Q.store's repair leaves it, or missing.
  function onHandOf(quilt, fabricId, unit) {
    const onHand = quilt.onHand;
    if (fabricId === null || !onHand || !Object.prototype.hasOwnProperty.call(onHand, fabricId)) return null;
    const entry = onHand[fabricId];
    if (entry.unit !== fileUnit(unit)) return null;
    return unit === 'yd' ? yardsDown(entry.amount) : entry.amount;
  }

  // What a HAVE box holds, text as typed, for a fabric the guide counts in unit: by the yard a number in a form the size
  // boxes read, with or without yd; in pieces a whole number. amount is null for an emptied box.
  function acceptOnHand(text, unit) {
    const typed = String(text).trim();
    if (typed === '') return { ok: true, amount: null };
    return unit === 'yd' ? acceptYards(typed) : acceptPieces(typed);
  }

  // An inch mark is not taken off, so 2″ is refused rather than read as 2 yards.
  function acceptYards(typed) {
    const value = Q.cutPlan.readNumber(typed.replace(YARDS_WORD, ''));
    if (value === null || value > MAX_ON_HAND_AMOUNT) return { ok: false, message: ON_HAND_REFUSALS.yards };
    return { ok: true, amount: yardsDown(value) };
  }

  function acceptPieces(typed) {
    const value = WHOLE_NUMBER.test(typed) ? Number(typed) : null;
    if (value === null || value > MAX_ON_HAND_AMOUNT) return { ok: false, message: ON_HAND_REFUSALS.pieces };
    return { ok: true, amount: value };
  }

  // The quilt's amounts on hand once one fabric's amount, as acceptOnHand gave it in the guide's unit, is written (null
  // removes it). Past MAX_ON_HAND fabrics, those no longer in the library are dropped first, in saved order; when the
  // library's own fabrics fill every place, the amount is refused. change: { fabricId, unit, amount }.
  // The map is worked on as entries and made by Object.fromEntries, so no key, "__proto__" included, reaches a prototype.
  function onHandAfter(state, { fabricId, unit, amount }) {
    const written = withEntry(Object.entries(state.quilt.onHand || {}), fabricId, amount === null ? null : { amount, unit: fileUnit(unit) });
    const library = new Set(state.fabrics.map((f) => f.id));
    const gone = written.map(([id]) => id).filter((id) => id !== fabricId && !library.has(id));
    const over = written.length - MAX_ON_HAND;
    if (over > gone.length) return { ok: false, message: ON_HAND_REFUSALS.full };
    const dropped = new Set(gone.slice(0, Math.max(0, over)));
    return { ok: true, onHand: Object.fromEntries(written.filter(([id]) => !dropped.has(id))) };
  }

  // The entries with key's value replaced in its place, added at the end, or removed when value is null.
  function withEntry(entries, key, value) {
    if (value === null) return entries.filter(([id]) => id !== key);
    if (!entries.some(([id]) => id === key)) return [...entries, [key, value]];
    return entries.map((entry) => (entry[0] === key ? [key, value] : entry));
  }

  const quantity = (value, unit) => (unit === 'yd' ? yards(value) : unitCount(value, unit));
  // An amount to get, with "at least" when the amount needed is a minimum.
  const figure = (value, amount) => (amount.atLeast ? 'at least ' : '') + quantity(value, amount.unit);
  const needed = (amount) => figure(amount.value, amount);

  // What is left to buy of a fabric whose amount needed is amount, with onHand of it (null: nothing typed), in amount's
  // unit. text is what BUY shows: '' while nothing is on hand; the shortfall, by the yard rounded up to the ⅛ yd from the
  // amount on hand rounded down to it; or that there is enough. toBuy is the figure to buy: 0 when there is enough, the
  // whole amount needed when nothing is on hand.
  function buyText(amount, onHand) {
    if (onHand === null) return { text: '', toBuy: amount.value };
    const byYard = amount.unit === 'yd', have = byYard ? yardsDown(onHand) : onHand;
    const short = byYard ? Q.cutPlan.roundUp(amount.value - have, EIGHTH_YARD) : amount.value - have;
    if (short > 0) return { text: figure(short, amount), toBuy: short };
    return { text: enoughText(amount, have - amount.value), toBuy: 0 };
  }

  // What is left over is named once it is ⅛ yd or one piece; "spare" stays the triangles' word.
  function enoughText(amount, left) {
    if (amount.atLeast) return 'may be enough: the amount needed is a minimum';
    const leftOver = amount.unit === 'yd' ? yardsDown(left) : left;
    if (leftOver <= 0) return 'enough';
    return 'enough, ' + (amount.unit === 'yd' ? yards(leftOver) : leftOver) + ' left over';
  }

  // ---------------------------------------------------------------- row text
  function templateSize(recipe) {
    if (!recipe.measures.length) return 'finished size ' + sizes(recipe.finished);
    return recipe.measures.map(([label, value, isInteger]) => label + ' ' + (isInteger ? value : F(value))).join(', ');
  }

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

  function cutText(row) {
    const r = row.recipe;
    if (r.kind === 'rect') {
      const cut = r.name === 'square' ? F(r.cutW) : F(r.cutW) + ' × ' + F(r.cutH);
      return plural(row.count, r.name) + ', cut ' + cut + ' (finish ' + finishedText(r) + ')';
    }
    if (r.kind === 'square-cut') {
      return plural(row.count, 'triangle') + ' from ' + plural(row.cuts, 'square') + ' ' + F(r.cutW) + ' (finish ' + finishedText(r) + ')';
    }
    if (r.kind === 'strip') return plural(row.count, r.name) + stripAngleText(r) + ', finish ' + finishedText(r);
    return row.count + ' ' + r.name + ' ' + (row.count === 1 ? 'piece' : 'pieces') + ' (' + templateSize(r) + '): cut with a template';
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

  // A giving row's one strip holds its own cuts and another row's, so it gives no count per strip.
  function perStripText(row) {
    if (!row.perStrip || (row.gives && row.strips === 1)) return '';
    return ', ' + (row.recipe.kind === 'square-cut' ? plural(row.perStrip, 'square') : row.perStrip) + ' per strip';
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
    return ' (' + plural(Q.cutPlan.fitsAcross(precut.length, row.stripHeight), 'strip') + ' from each ' + words.one + ')';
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
    const joined = j.fullStrips * row.width + (j.pieces - j.fullStrips) * j.endPiece - seams * 2 * settings.seam;
    const pieces = j.fullStrips
      ? 'sew ' + plural(j.fullStrips, 'full strip') + ' and 1 piece ' + F(j.endPiece) + ' end to end'
      : 'cut ' + j.pieces + ' pieces ' + F(j.endPiece) + ' and sew them end to end';
    const sewn = seams === 1 ? ' with a straight seam' : ' with straight seams';
    const ending = joined > cut + EPS ? ', then trim to ' + F(cut) : ', ' + F(cut) + ' long when joined';
    return 'for each piece, ' + pieces + sewn + ending;
  }

  // A parallelogram row whose first piece is flipped is cut leaning left: its words say so and its strip picture draws
  // it so. A rhombus included, though either lean cuts it.
  const leansLeft = (row) => row.recipe.name === 'parallelogram' && !!row.firstFlipped;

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
  // Shared cuts are counted in squares or rectangles, never triangles (Q.yardage.cutName): a giving row by gives.name, a
  // taking row by its own recipe.

  // Every cut of a taking row that has no strip of its own: 1 square, both squares, all 10 squares.
  function everyCutText(n, name) {
    if (n === 1) return plural(n, name);
    return (n === 2 ? 'both ' : 'all ' + n + ' ') + name + 's';
  }

  // What a taking row cuts from what is left of the row above's strips, then its own strips for the cuts it still needs.
  function takenText(row) {
    const t = row.takes, name = Q.yardage.cutName(row.recipe);
    const from = ' from what is left of ' + plural(t.ends, 'strip') + ' in the row above';
    if (row.strips === 0) return 'cut ' + everyCutText(t.cuts, name) + from;
    return 'cut ' + plural(t.cuts, name) + from + '; for the other ' + (row.cuts - t.cuts) + ': ' + stripText(row);
  }

  // A square names its cut size once; a rectangle its cut as cutText does, the longer side first, however it lies.
  const givenCutText = (g) => (g.name === 'square' ? F(g.cutW) : F(Math.max(g.cutW, g.cutH)) + ' × ' + F(Math.min(g.cutW, g.cutH)));

  // The cuts given from what is left of `strips` strips, trimmed first to the cuts' height when one row of them fits across.
  function givenCutsText(g, n, strips) {
    const cut = 'cut ' + plural(n, g.name) + ' ' + givenCutText(g);
    if (g.trimTo === null) return cut;
    return 'trim ' + (strips > 1 ? 'each ' : 'its ') + F(g.endH) + ' side to ' + F(g.trimTo) + ', then ' + cut;
  }

  // What is left of a giving row's strips and the cuts it gives the row below: from the last strip first, then from full
  // strips. A row with one strip calls it "the strip", full or not.
  function givingText(row) {
    const g = row.gives, isOnlyStrip = row.strips === 1, parts = [];
    const leftOf = (strips, size) => 'what is left of ' + (isOnlyStrip ? 'the strip' : strips) + ' (' + size + '): ';
    if (g.lastEnd) parts.push(leftOf('the last strip', sizes([g.lastEndW, g.endH])) + givenCutsText(g, g.lastEnd, 1));
    if (g.fullEnds) {
      const each = g.fullEnds > 1 ? ' each' : '';
      parts.push(leftOf(plural(g.fullEnds, 'strip'), sizes([g.endW, g.endH]) + each) + givenCutsText(g, g.cuts - g.lastEnd, g.fullEnds));
    }
    return parts.join('; and ') + ' for the row below';
  }

  // The parts in Call C-8's order: what the row takes, its own strips, its diagonal, angled, template and spare words,
  // then what it gives.
  function detailText(row, settings) {
    const r = row.recipe;
    if (row.tooBig) return 'Too big for the fabric width: work this one out by hand. The amount allows ' + F(row.lengthUsed) + ' of length.';
    const parts = [row.takes ? takenText(row) : stripText(row)];
    if (row.join) parts.push(joinText(row, settings));
    if (r.kind === 'square-cut') parts.push('cut each square ' + r.diagonal + ' on the diagonal');
    const cutting = r.kind === 'strip' ? angledText(row, settings) : '';
    if (cutting) parts.push(cutting);
    if (r.kind === 'template') parts.push('each patch fits ' + F(r.cutW) + ' × ' + F(r.cutH) + ' including the ' + F(settings.seam) + ' seam allowance');
    if (r.kind !== 'strip' && row.spare > 0) parts.push(row.spare + ' spare');
    if (row.gives) parts.push(givingText(row));
    return parts.join('; ');
  }

  function rowText(row, settings) {
    if (isBindingRow(row)) return bindingText(row);
    const r = row.recipe;
    return { main: cutText(row) + handText(row) + oddText(r) + cutLargeText(r) + trimText(r), detail: detailText(row, settings) };
  }

  // A binding strip is cut on the straight grain; the guide does not plan a bias binding.
  const BINDING_GRAIN = 'cut straight across the fabric, not on the bias';

  // The binding's strips in the guide's own words for its unit (× width of fabric; × 20″ from a fat quarter). Their
  // count already allows for the diagonal seams that join them (Q.yardage.binding).
  function bindingText(row) {
    const joined = row.strips > 1 ? ', joined into one length with diagonal seams (the seams are allowed for)' : '';
    return { main: 'Binding: ' + stripText(row) + joined, detail: BINDING_GRAIN };
  }

  // ---------------------------------------------------------------- outline picture
  const svgNumber = (v) => String(Math.round(v * 1000) / 1000 + 0);
  // Room round an outline picture, as a share of its longer side.
  const OUTLINE_PADDING = 0.06;

  // The outline as the quilter sees it; mirrored draws the other hand, with the viewBox moved onto the mirrored x range.
  function outlineSvg(points, mirrored) {
    const b = Q.geo.bounds(points), pad = Math.max(b.w, b.h) * OUTLINE_PADDING;
    const left = (mirrored ? -b.maxX : b.minX) - pad;
    const box = [left, b.minY - pad, b.w + 2 * pad, b.h + 2 * pad].map(svgNumber).join(' ');
    const path = '<path d="M' + points.map(([x, y]) => svgNumber(x) + ' ' + svgNumber(y)).join(' L') + ' Z"/>';
    return `<svg class="cg-outline" viewBox="${box}" aria-hidden="true">${mirrored ? `<g transform="scale(-1 1)">${path}</g>` : path}</svg>`;
  }

  // Each template row's outline is drawn from its first piece's own shape; rotation is ignored.
  function outlineFinder(state) {
    const pieces = new Map(state.pieces.map((p) => [p.id, p]));
    const shapes = new Map(state.shapes.map((sh) => [sh.id, sh]));
    return (row) => {
      if (isBindingRow(row) || !row.flags.template) return '';
      const piece = pieces.get(row.pieceIds[0]), shape = piece && shapes.get(piece.shapeId);
      const points = shape && Q.cutPlan.cleanOutline(shape.points);
      return points ? outlineSvg(points, isFlipped(piece)) : '';
    };
  }

  // ---------------------------------------------------------------- strip picture
  // A row's strip drawn to scale, in inches: its own cuts, what it gives the row below, what is trimmed and what is left
  // over. The row's text carries every number, so the picture has none and a screen reader skips it. Only plain SVG
  // shapes, fills and strokes: an id-based paint would resolve to the hidden dialog's copy when the guide prints, and a
  // CSS background is dropped with background graphics off (Call C-7).

  // The room between a full strip and the last strip drawn below it.
  const BAND_GAP = 1;

  // A template has its outline; a joined row, a row too big and the binding have no strip of cuts to show; a row that
  // took all its cuts from the row above has no strip of its own.
  const hasStripPicture = (row) => !isBindingRow(row) && row.recipe.kind !== 'template' && !row.join && !row.tooBig && row.strips > 0;

  // The widest band the guide draws: every picture is drawn at one scale, its band's width a share of this one's.
  const widestBand = (guide) => Math.max(0, ...guide.fabrics.flatMap((f) => f.rows.filter(hasStripPicture).map((row) => row.width)));

  const point = (x, y) => svgNumber(x) + ' ' + svgNumber(y);
  const rectSvg = (cls, x, y, w, h) => `<rect class="${cls}" x="${svgNumber(x)}" y="${svgNumber(y)}" width="${svgNumber(w)}" height="${svgNumber(h)}"/>`;
  const pathLine = ([x1, y1], [x2, y2]) => 'M' + point(x1, y1) + ' L' + point(x2, y2);

  // The row's own cuts, less any it took from the row above, and how many of them its last strip holds: Q.yardage's rule,
  // the one what is left of a strip is worked out by, so the picture draws the strips sharing planned.
  const { ownCuts, cutsInLastStrip } = Q.yardage;

  // The strips a band picture shows, as { own, given } cuts: a row with one strip shows it as it is cut; a row with
  // several shows a full strip, as its first lies, and its last strip too when that one holds fewer cuts. A full strip
  // gives when any full strip does; full strips that differ among themselves are drawn as the first, since the row's
  // text carries the counts.
  function bandsOf(row) {
    const g = row.gives;
    if (row.strips === 1) return [{ own: ownCuts(row), given: g ? g.cuts : 0 }];
    const bands = [{ own: row.perStrip, given: g && g.fullEnds > 0 ? Math.min(g.perFullEnd, g.cuts - g.lastEnd) : 0 }];
    const inLast = cutsInLastStrip(row);
    if (inLast < row.perStrip) bands.push({ own: inLast, given: g ? g.lastEnd : 0 });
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

  // The cuts a band gives the row below, in columns from the end of its own cuts: each column holds as many as fit across
  // the strip from its top down and is filled before the next starts. With trimTo, the band below the cuts is trimmed
  // off past its own cuts. Returns them, the rectangles left over, and where the last column ends.
  function givenCutsSvg(row, given, from, y) {
    const g = row.gives, perColumn = Q.cutPlan.fitsAcross(g.endH, g.cutH), bottom = g.trimTo === null ? row.stripHeight : g.trimTo;
    const parts = [], left = [];
    for (let column = 0; column * perColumn < given; column++) {
      const x = from + column * g.cutW, inColumn = Math.min(perColumn, given - column * perColumn);
      for (let k = 0; k < inColumn; k++) parts.push(rectSvg('cg-give', x, y + k * g.cutH, g.cutW, g.cutH));
      if (bottom - inColumn * g.cutH > EPS) left.push({ x, y: y + inColumn * g.cutH, w: g.cutW, h: bottom - inColumn * g.cutH });
    }
    if (g.trimTo !== null) parts.push(rectSvg('cg-trim', from, y + g.trimTo, row.width - from, row.stripHeight - g.trimTo));
    return { svg: parts.join(''), left, end: from + Math.ceil(given / perColumn) * g.cutW, bottom };
  }

  // One strip at y: its outline, its own cuts and what it gives. left: the rectangles left over, from the end of its last
  // cut to the strip's end (down to trimTo when it is trimmed), and under a column of given cuts that does not reach it.
  function bandSvg(row, band, y) {
    const own = ownCutsSvg(row, band.own, y);
    const given = band.given > 0 ? givenCutsSvg(row, band.given, own.end, y) : { svg: '', left: [], end: own.end, bottom: row.stripHeight };
    const left = [...given.left];
    if (row.width - given.end > EPS) left.push({ x: given.end, y, w: row.width - given.end, h: given.bottom });
    return { svg: rectSvg('cg-band', 0, y, row.width, row.stripHeight) + own.svg + given.svg, left };
  }

  // One line x − y = c, at 45° running down to the right, across rectangle x, y, w, h: from where it enters to where it
  // leaves; null when it only touches a corner or misses.
  function hatchLine({ x, y, w, h }, c) {
    const from = Math.max(x, c + y), to = Math.min(x + w, c + y + h);
    return to - from > EPS ? pathLine([from, from - c], [to, to - c]) : null;
  }

  // The lines that mark one rectangle left over, one at every whole c, 1″ apart along the strip; a rectangle too small to
  // hold one gets a line through its centre. They run down to the right, so they cross a half-square triangle's diagonal
  // and a plain angled strip's cuts, which run up to the right, rather than read as more of them.
  function hatchLines(rect) {
    const lines = [];
    for (let c = Math.ceil(rect.x - rect.y - rect.h); c <= rect.x + rect.w - rect.y; c++) {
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
    const stripAt = (i) => ({ own: i === row.strips - 1 ? cutsInLastStrip(row) : row.perStrip, given: 0 });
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

  // ---------------------------------------------------------------- page
  const isCountedIn = (guide, unit) => guide.fabrics.some((f) => f.amount.unit === unit);
  const hasJoinedRow = (guide) => guide.fabrics.some((f) => f.rows.some((row) => row.join));
  const hasGivingRow = (guide) => guide.fabrics.some((f) => f.rows.some((row) => row.gives));

  function headerHtml(guide, state) {
    const s = guide.settings, q = state.quilt, fq = Q.yardage.units.fatQuarter;
    return `<header class="cg-head">
        <h1>${esc(state.name)} <small>${F(q.width)} × ${F(q.height)}</small></h1>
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
    // At 0% the percentage never beats the squaring allowance, so only the allowance is named.
    const byTheYard = s.waste === 0
      ? 'NEEDED adds ' + squaring + ' to what the cuts use.'
      : 'NEEDED adds ' + s.waste + '% to what the cuts use, or ' + squaring + ' when that is more.';
    // A quilt that shares no strip keeps the sentence it always had (Call C-5).
    const ownStrips = hasGivingRow(guide)
      ? 'Each cut size has its own strips, except where a row says to cut from what is left of the strips in the row above.'
      : 'Each cut size has its own strips, so a few small cuts can need more fabric than they seem to.';
    const sentences = [ownStrips,
      guide.fabrics.every((f) => f.amount.unit === 'yd') ? byTheYard : 'For fabric by the yard, ' + byTheYard];
    if (isCountedIn(guide, 'fatQuarter')) {
      sentences.push('Fat-quarter counts include the ' + s.waste + '% and are rounded up to whole fat quarters; no ' + squaring + ' is added.');
    }
    if (guide.packs.length) {
      sentences.push('Packs differ by maker (' + units.charm.perPack + ' squares or ' + units.jellyRoll.perPack + ' strips is common): count the pieces in yours.',
        'Precuts are counted at full size with no trimming room (measure pinked edges from the peaks), and nothing extra is added.');
    }
    // Pieces carry no border mark, so a joined row stands in for a border; the words also hold when it is joined sashing.
    if (hasJoinedRow(guide)) {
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

  // The binding counted in a fabric is in that fabric's amount, so its own line says where and has no figure or box.
  // Otherwise the line has its strips and its amount, as today.
  function bindingLineHtml(guide) {
    const b = guide.finishing.binding;
    const counted = bindingCountedIn(guide);
    if (counted) return supplyRowHtml('', 'Binding', 'counted in ' + counted.letter + ' ' + counted.name + '; ' + BINDING_GRAIN, EMPTY_CELLS_HTML);
    return supplyRowHtml('', 'Binding', plural(b.strips, 'strip') + ' ' + F(b.stripWidth) + '; ' + BINDING_GRAIN,
      usedAndNeededCellsHtml(F(b.inches), yards(b.yards)) + BOX_CELLS_HTML);
  }

  // finishing.backing holds one best option per fabric width, so no option prints twice; wide backing
  // is offered only when it needs fewer yards than the quilter's own width.
  function finishingRowsHtml(guide) {
    const f = guide.finishing, s = guide.settings;
    if (!f) return '';
    const std = f.backing.standard, wide = f.backing.wide;
    const backingNote = plural(std.panels, 'length') + ' of ' + F(std.panelLength) + ', ' + F(s.width) + ' wide' + fewerBackingText(f.backing.fewer) +
      (wide.yards < std.yards ? '; or ' + yards(wide.yards) + ' of ' + WIDE_BACKING_LABEL : '');
    return supplyRowHtml('cg-finishing', 'Backing (' + F(s.backingExtra) + ' extra each side)', backingNote,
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
          <td><b class="cg-letter">${esc(f.letter)}</b> ${esc(f.name)}${f.warn ? ' <span class="cg-warn" title="See CHECK BEFORE YOU CUT">⚠</span>' : ''}</td>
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
    const label = f.letter + ' ' + f.name + ': ';
    if (f.buy.toBuy > 0) return [label + figure(f.buy.toBuy, f.amount)];
    if (f.amount.atLeast && f.have !== null) return [label + 'may be enough (the amount needed is a minimum)'];
    return [];
  }

  // Backing, the binding when it has its own line, and batting, at their needed amounts; none at Make over 1.
  function finishingBuyLines(guide) {
    const f = guide.finishing;
    if (!f) return [];
    const binding = bindingCountedIn(guide) ? [] : ['Binding: ' + yards(f.binding.yards)];
    return ['Backing: ' + yards(f.backing.standard.yards), ...binding, 'Batting: ' + battingNeeded(f.batting)];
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
    return `<h2><b class="cg-letter">${esc(fabric.letter)}</b> <span class="cg-name">${esc(fabric.name)}</span> ${swatchHtml(fabric, state, swatchStyle)}</h2>`;
  }

  // A row's tick, on screen or on paper: boxHtml(row, name, detailId) writes it, and detailId(fabricIndex, rowIndex) is
  // the id of the row's detail for the box to be described by ('' for none).
  // On screen a row's tick is a checkbox named by the row's text, which carries the row's key; the row itself does not.
  // A row whose count has changed is described by its detail, which says what the count was. The detail's id comes from
  // the row's place on the page, never from its key, which a quilt file writes.
  const SCREEN_TICK = {
    boxHtml: (row, name, detailId) => `<input type="checkbox" class="cg-tick" data-row="${esc(row.key)}" aria-label="${esc(name)}"${
      detailId ? ` aria-describedby="${detailId}"` : ''}${row.tick.ticked ? ' checked' : ''}>`,
    detailId: (fabricIndex, rowIndex) => 'cg-was-' + fabricIndex + '-' + rowIndex,
  };
  // On paper a tick is a glyph, so it prints with background graphics off; there is no box to describe.
  const PAPER_TICK = {
    boxHtml: (row) => `<span class="cg-tick">${row.tick.ticked ? '✓' : ''}</span>`,
    detailId: () => '',
  };
  // A tick saved at another count says what that count was.
  const changedCountText = (tick) => (tick.saved !== null && !tick.ticked ? ' (count changed: was ' + tick.saved + ')' : '');

  // A row that takes names the row above in its words, so on paper its li carries the class that keeps it on that row's page.
  const takesClass = (row) => (row.takes ? ' class="cg-takes"' : '');

  // tick: SCREEN_TICK or PAPER_TICK. The row's strip picture comes last, under its text, on screen and on paper alike.
  function rowItemsHtml(fabric, guide, outlineOf, tick) {
    const fabricIndex = guide.fabrics.indexOf(fabric), widest = widestBand(guide);
    return fabric.rows.map((row, rowIndex) => {
      const t = rowText(row, guide.settings), changed = changedCountText(row.tick);
      const detailId = changed ? tick.detailId(fabricIndex, rowIndex) : '';
      return `<li${takesClass(row)}>${tick.boxHtml(row, t.main, detailId)}<span class="cg-main">${outlineOf(row)}${esc(t.main)}</span><span class="cg-detail"${
        detailId ? ` id="${detailId}"` : ''}>${esc(t.detail + changed)}</span>${stripSvg(row, widest)}</li>`;
    });
  }

  // How many rows are ticked, above the first fabric section, with Clear ticks on screen while a saved tick matches a
  // row. On paper it shows only once a row is ticked.
  function progressHtml(guide, print) {
    const t = guide.ticks;
    if (print && !t.ticked) return '';
    const clear = !print && t.matched ? '<button type="button" class="link-btn" data-action="clear-ticks">Clear ticks</button>' : '';
    return `<div class="cg-progress"><p>${t.ticked} of ${plural(t.rows, 'row')} cut</p>${clear}</div>`;
  }

  // A fabric whose rows share their squares (the sharesPrecuts flag of Q.yardage.fabricAmounts) is cut in the order
  // Q.yardage fitted its strips in.
  const cutOrderHtml = (fabric) => (fabric.sharesPrecuts ? `
        <p>Cut the widest strips first, and cut each strip from what is left of ${UNIT_WORDS[fabric.amount.unit].withArticle} before you start a new one.</p>` : '');

  // On screen a fabric's rows are one list, so a screen reader announces them together.
  function sectionHtml(fabric, guide, state, swatchStyle, outlineOf) {
    return `<section class="cg-fabric">
        ${fabricHeadingHtml(fabric, state, swatchStyle)}${cutOrderHtml(fabric)}
        <ul class="cg-rows">${rowItemsHtml(fabric, guide, outlineOf, SCREEN_TICK).join('')}</ul>
      </section>`;
  }

  // The heading, any cutting order and the first row print as one unbreakable unit, so no heading sits alone at a page
  // foot: Firefox and Safari ignore break-after on the heading itself. Only paper splits the list: the print area
  // is display: none on screen, so no screen reader reaches it.
  function printSectionHtml(fabric, guide, state, swatchStyle, outlineOf) {
    const lines = rowItemsHtml(fabric, guide, outlineOf, PAPER_TICK), rest = lines.slice(1).join('');
    return `<section class="cg-fabric">
        <div class="cg-keep">${fabricHeadingHtml(fabric, state, swatchStyle)}${cutOrderHtml(fabric)}
        <ul class="cg-rows">${lines[0]}</ul></div>${rest ? `
        <ul class="cg-rows">${rest}</ul>` : ''}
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

  // A small picture of the quilt beside the key that ties each letter to its swatch; '' while there is no picture.
  function pictureHtml(guide, state, swatchStyle, picture) {
    if (!picture) return '';
    const key = guide.fabrics.map((f) => `<li>${swatchHtml(f, state, swatchStyle)}<b class="cg-letter">${esc(f.letter)}</b> ${esc(f.name)}</li>`).join('');
    return `<figure class="cg-picture">
        <img src="${esc(picture)}" alt="Picture of the quilt">
        <ul class="cg-key">${key}</ul>
      </figure>`;
  }

  // On screen the picture has a place of its own, which the dialog fills when the picture arrives without drawing the
  // page again; hidden while empty, so it takes no gap. Paper has no empty place.
  const picturePlaceHtml = (guide, state, swatchStyle, picture) =>
    `<div class="cg-picture-slot"${picture ? '' : ' hidden'}>${pictureHtml(guide, state, swatchStyle, picture)}</div>`;

  // options: { print, picture, refusal }; refusal, { fabricId, message } or null, is the HAVE box refused last, which says
  // so, and the message its line shows. The printed page puts its header in the only <thead>, which Chrome repeats on
  // every page.
  function guideHtml(guide, state, swatchStyle, options) {
    const { print = false, picture = '', refusal = null } = options || {};
    const head = headerHtml(guide, state), outlineOf = outlineFinder(state), sectionOf = print ? printSectionHtml : sectionHtml;
    const pictured = (print ? pictureHtml : picturePlaceHtml)(guide, state, swatchStyle, picture);
    const body = checksHtml(guide, print) + (guide.fabrics.length
      ? pictured + fabricTableHtml(guide, { print, refusal }) + toBuyHtml(guide) + progressHtml(guide, print) +
        guide.fabrics.map((f) => sectionOf(f, guide, state, swatchStyle, outlineOf)).join('')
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

  // One line for the inspector, only when every piece is the same cut in the same hand.
  function cutLine(state, pieces) {
    const seam = Q.cutPlan.settings(state.quilt).seam, cut = pieces.length ? selectionCut(state, pieces, seam) : null;
    return cut ? cutLineText(cut.recipe, seam) : '';
  }

  // The amounts alone, without the checks, so the inspector stays quick on big quilts. Keyed by fabric id, '' for none.
  function neededTextByFabric(state) {
    const settings = Q.cutPlan.settings(state.quilt);
    return new Map(Q.yardage.fabricAmounts(plannedRows(state, settings), settings).map((g) => [g.fabricId === null ? '' : g.fabricId, needed(g.amount)]));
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
    const onPage = new Map(guide.fabrics.filter((f) => f.fabricId !== null).map((f) => [f.fabricId, f]));
    const quiltFabrics = [...onPage.values()].filter((f) => !f.rows.every(isBindingRow));
    const inQuilt = new Set(quiltFabrics.map((f) => f.fabricId));
    const lettered = (f) => (onPage.has(f.id) ? onPage.get(f.id).letter + ' ' + f.name : f.name);
    return [{ value: '', label: 'Not chosen', disabled: false },
      ...quiltFabrics.map((f) => bindingOption(f.fabricId, f.letter + ' ' + f.name, f.amount.unit)),
      ...state.fabrics.filter((f) => !inQuilt.has(f.id)).map((f) => bindingOption(f.id, lettered(f), Q.yardage.unitFor(f)))];
  }

  // A fabric whose unit cannot carry a binding (Q.yardage.holdsBinding: charm or layer cake squares) is listed but cannot
  // be chosen, and says why. The unit is the guide's for a fabric with pieces, so a precut fabric fallen back to the yard
  // can be chosen.
  function bindingOption(fabricId, label, unit) {
    if (Q.yardage.holdsBinding(unit)) return { value: fabricId, label, disabled: false };
    return { value: fabricId, label: label + ' (' + UNIT_WORDS[unit].many + ': too short)', disabled: true };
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

  Q.cuttingPage = {
    build, rowText, guideHtml, pictureHtml, outlineSvg, acceptSetting, settingOptionsHtml, bindingOptions, stripLine, cutLine, neededTextByFabric,
    acceptOnHand, onHandAfter, buyText, rowKey, cutDoneAfter, clearTicksQuestion, stripSvg,
  };
})((window.Q = window.Q || {}));
