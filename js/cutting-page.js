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
      checks.push(rowCheck('odd', 'info', odd, plural(n, 'piece') + (n === 1 ? ' has' : ' have') + ' an odd size: the cut is rounded up by more than ' + unitFraction(Q.cutPlan.oddMargin)));
    }
    return checks;
  }

  // A template's why it is not printed (templateDrawing's why), as the template check words it.
  const NOT_PRINTED_REASONS = { tooBig: 'too big for one page', overlaps: 'its seam allowance overlaps itself' };
  const itOrThem = (n) => (n === 1 ? 'it' : 'them');

  // How many pieces need a template, that Print templates prints them, and which templates it cannot print, why, and that
  // the quilter draws those, in the order the pages list them. templateRows and templateWhys as rowChecks has them.
  function templateCheck(templateRows, templateWhys) {
    const keyRows = [...templateRows.values()], rows = keyRows.flat();
    const n = rowPieces(rows), names = [...new Set(rows.map((r) => r.recipe.name))].join(', ');
    const recipes = keyRows.map((one) => drawnRow(one).recipe);
    const printed = recipes.filter((recipe) => !templateWhys.get(recipe.key)), notPrinted = recipes.filter((recipe) => templateWhys.get(recipe.key));
    const notPrintedText = (recipe) => recipe.name + ' (' + templateSize(recipe) + '), ' + NOT_PRINTED_REASONS[templateWhys.get(recipe.key)];
    return rowCheck('template', 'info', rows, plural(n, 'piece') + (n === 1 ? ' needs' : ' need') + ' a template (' + names + ')' +
      (printed.length ? ': print ' + itOrThem(printed.length) + ' at full size with Print templates' : '') +
      (notPrinted.length ? '; not printed: ' + notPrinted.map(notPrintedText).join('; ') + ': draw ' + itOrThem(notPrinted.length) + ' yourself at full size' : ''));
  }

  // The rows the guide plans, with the triangles made as sewing says: the quilt's own choice unless given one.
  function plannedRows(state, settings, sewing = Q.cutPlan.sewingOf(state.quilt)) {
    return planFabrics(state, settings, Q.cutPlan.rows(state, settings, sewing).rows);
  }

  // Each fabric's rows are planned together in the unit it is bought in (no fabric: by the yard). Q.cutPlan.rows keeps
  // a fabric's rows together, so its order stands. The binding then joins the fabric chosen for it (withBinding).
  function planFabrics(state, settings, rows) {
    const fabrics = fabricsById(state);
    const groups = [...rowsByFabric(rows)].map(([fabricId, fabricRows]) => {
      const fabric = fabrics.get(fabricId);
      return Q.yardage.planFabric(fabricRows, settings, Q.yardage.unitFor(fabric), { directional: Boolean(fabric && fabric.directional) });
    });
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

  // Formatted cut size for a square or rectangle (longer side first unless directional, which keeps print-space order).
  function cutSizeText(name, cutW, cutH, directional) {
    if (name === 'square') return F(cutW);
    return directional ? F(cutW) + ' × ' + F(cutH) : F(Math.max(cutW, cutH)) + ' × ' + F(Math.min(cutW, cutH));
  }

  // Short cut label for naming a non-adjacent giving row when one strip feeds several rows below.
  function giverRowLabel(row) {
    const r = row.recipe, name = Q.yardage.cutName(r);
    return cutSizeText(name, r.cutW, r.cutH, row.directional) + ' ' + name;
  }

  // One fabric's rows with each row that takes placed straight after the row it takes from, in the order the giver cuts
  // them, so a single taker sits immediately below its giver ("the row above" / "the row below", Call C-4) and any
  // second or third taker follows right after it; every other row keeps its place.
  function takersAfterGivers(rows) {
    const givesOf = Q.yardage.givesOfRow;
    const takers = new Set(rows.flatMap((r) => givesOf(r).map((g) => g.to)));
    const order = [];
    const place = (i) => {
      order.push(i);
      for (const g of givesOf(rows[i])) place(g.to);
    };
    rows.forEach((row, i) => {
      if (!takers.has(i)) place(i);
    });
    const placeOf = new Map(order.map((was, now) => [was, now]));
    return order.map((i, now) => withSharingPlaces(rows[i], rows, placeOf, now));
  }

  function withSharingPlaces(row, rows, placeOf, now) {
    const moved = { ...row };
    if (row.gives) moved.gives = { ...row.gives, to: placeOf.get(row.gives.to) };
    if (row.moreGives) moved.moreGives = row.moreGives.map((g) => ({ ...g, to: placeOf.get(g.to) }));
    if (row.takes) {
      const fromNow = placeOf.get(row.takes.from);
      const aboveName = now - fromNow > 1 ? giverRowLabel(rows[row.takes.from]) : undefined;
      moved.takes = { ...row.takes, from: fromNow, ...(aboveName ? { aboveName } : {}) };
    }
    return moved;
  }

  // Sewing first can change the quilt when one of its rows cuts a triangle from a square that is not a triangle to trim
  // (a triangle to trim is cut large and trimmed whichever way it is made). The rows asked are the cut-first plan.
  const offersSewing = (rows) => rows.some((row) => !isBindingRow(row) && row.recipe.kind === 'square-cut' && !row.recipe.trim);

  // The choice that cuts every triangle from a square, whatever the kinds' choices.
  const CUT_FIRST = { triangles: Q.cutPlan.sewingRules.triangles[0] };
  const isCuttingFirst = (choice) => Q.cutPlan.isCuttingFirst(choice);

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
    const settings = Q.cutPlan.settings(state.quilt);
    const choice = Q.cutPlan.sewingOf(state.quilt);
    const cut = Q.cutPlan.rows(state, settings, choice);
    const planned = planFabrics(state, settings, cut.rows);
    // Sewing first, the cut-first plan is built beside it, with its binding and shared strips, for the Triangles list
    // and the amounts sentence; cutting first, the plan is the cut-first plan.
    const cutFirst = cut.sewn ? plannedRows(state, settings, CUT_FIRST) : planned;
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
    const amounts = Q.yardage.fabricAmounts(planned, settings), names = fabricNames(amounts, quiltFabrics);
    const rowsOf = amounts.map((g) => takersAfterGivers(g.rows.map((row) => withTick({ ...placed(withPartnerNames(row, names)), sharesPrecuts: g.sharesPrecuts }))));
    // The template rows as the page lists them, the rows templates() reads, so the template check, Print templates and
    // the printed pages agree on which piece draws a template, whether it prints, and in what order. templateWhys is
    // what a redraw reads to show Print templates: templates() works out every drawing and grain arrow, which only the
    // printed pages need.
    const templateRows = templateRowsByKey(rowsOf.flat());
    const templateWhys = whysNotPrinted(templateRows, state, settings.seam);
    const checks = Q.quiltChecks.run(state, settings).concat(rowChecks(planned, quiltFabrics, { templateRows, templateWhys }));
    const warned = new Set(checks.filter((c) => c.level === 'warn').flatMap((c) => c.fabricIds));
    const fabrics = amounts.map((g, i) => {
      const have = onHandOf(state.quilt, g.fabricId, g.amount.unit);
      const fab = g.fabricId !== null ? quiltFabrics.get(g.fabricId) : null;
      return {
        fabricId: g.fabricId,
        ...names.get(g.fabricId),
        directional: Boolean(fab && fab.directional),
        rows: rowsOf[i],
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
      sewing: sewingSummary(choice, cut.sewn, { fabrics, names, cutFirst, settings }), templateWhys,
    };
  }

  // ---------------------------------------------------------------- sewn first
  // What the guide says of sewing first: the choice; whether the Triangles list is offered, read from the cut-first plan
  // so it stays offered once every triangle is sewn first; the Sew first blocks (groups); the triangles still cut from
  // squares, times Make; and the fabrics whose NEEDED sewing first changes. Cutting first there are no blocks, nothing
  // still cut and nothing changed. sewn: Q.cutPlan.rows' sewn, absent cutting first. page: build's fabrics, their names,
  // the cut-first plan and the settings.
  function sewingSummary(choice, sewn, { fabrics, names, cutFirst, settings }) {
    const offered = offersSewing(cutFirst);
    if (!sewn) return { choice, offered, groups: [], stillCut: { meetNone: 0, noFabric: 0, toTrim: 0 }, changed: [] };
    const stillCut = Object.fromEntries(Object.entries(sewn.stillCut).map(([reason, ids]) => [reason, ids.length * settings.copies]));
    return { choice, offered, groups: sewGroups(sewn.sets, fabrics, names), stillCut, changed: changedAmounts(fabrics, cutFirst, settings) };
  }

  // One Sew first block per set of sets Q.cutPlan.rows tallied, its fabrics named as the guide names them, in the order of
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

  // The fabrics whose NEEDED differs between the guide's plan and the cut-first plan, in the guide's order, in NEEDED's words.
  function changedAmounts(fabrics, cutFirst, settings) {
    const cutFirstNeeded = new Map(Q.yardage.fabricAmounts(cutFirst, settings).map((g) => [g.fabricId, needed(g.amount)]));
    return fabrics.filter((f) => needed(f.amount) !== cutFirstNeeded.get(f.fabricId))
      .map((f) => ({ letter: f.letter, name: f.name, neededSewn: needed(f.amount), neededCutFirst: cutFirstNeeded.get(f.fabricId) }));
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
  // A part sewn first is known by its kind, way and part as well as its cut, so it never shares the key of a plain square;
  // a base also by the corners sewn on it, their fabric's id hashed as a template's outline is, so the key stays short.
  function recipeKeyParts(r) {
    if (r.kind === 'template') return ['tpl', fnv1a(r.key)];
    if (r.sewn) {
      const corners = r.sewn.corners ? [String(r.sewn.corners.count), keySize(r.sewn.corners.leg), fnv1a(r.sewn.corners.fabricId)] : [];
      return ['sewn', r.sewn.set, r.sewn.way, r.sewn.part, keySize(r.cutW) + 'x' + keySize(r.cutH), r.finished.map(keySize).join('x'), ...corners];
    }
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
    return recipe.measures.map(([label, value, isInteger, unit]) => label + ' ' + (unit === 'deg' ? value + '°' : isInteger ? value : F(value))).join(', ');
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

  // A square's cut is one size; a rectangle's both.
  const rectCutText = (r) => (r.name === 'square' ? F(r.cutW) : F(r.cutW) + ' × ' + F(r.cutH));

  function cutText(row) {
    const r = row.recipe;
    if (r.kind === 'rect') return plural(row.count, r.name) + ', cut ' + rectCutText(r) + ' (finish ' + finishedText(r) + ')';
    if (r.kind === 'square-cut') {
      return plural(row.count, 'triangle') + ' from ' + plural(row.cuts, 'square') + ' ' + F(r.cutW) + ' (finish ' + finishedText(r) + ')';
    }
    if (r.kind === 'strip') return plural(row.count, r.name) + stripAngleText(r) + ', finish ' + finishedText(r);
    return row.count + ' ' + r.name + ' ' + (row.count === 1 ? 'piece' : 'pieces') + ' (' + templateSize(r) + '): cut with a template';
  }

  const geeseText = (n) => plural(n, 'flying goose', 'flying geese');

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

  // What a taking row cuts from what is left of its giving row's strips, then its own strips for the cuts it still needs.
  function takenText(row) {
    const t = row.takes, name = Q.yardage.cutName(row.recipe);
    const where = t.aboveName ? ' in the ' + t.aboveName + ' row above' : ' in the row above';
    const from = ' from what is left of ' + plural(t.ends, 'strip') + where;
    if (row.strips === 0) return 'cut ' + everyCutText(t.cuts, name) + from;
    return 'cut ' + plural(t.cuts, name) + from + '; for the other ' + (row.cuts - t.cuts) + ': ' + stripText(row);
  }

  // A square names its cut size once; a rectangle its cut as cutText does, the longer side first (unless directional,
  // which keeps cutW × cutH in print-space order).
  const givenCutText = (g) => cutSizeText(g.name, g.cutW, g.cutH, g.directional);

  // The cuts given from what is left of `strips` strips, trimmed first to the cuts' height when one row of them fits across.
  function givenCutsText(g, n, strips) {
    const cut = 'cut ' + plural(n, g.name) + ' ' + givenCutText(g);
    if (g.trimTo === null) return cut;
    return 'trim ' + (strips > 1 ? 'each ' : 'its ') + F(g.endH) + ' side to ' + F(g.trimTo) + ', then ' + cut;
  }

  function oneGiveText(g, isOnlyStrip, targetText, onOtherFull) {
    const parts = [];
    const leftOf = (strips, size) => 'what is left of ' + (isOnlyStrip ? 'the strip' : strips) + ' (' + size + '): ';
    if (g.lastEnd) parts.push(leftOf('the last strip', sizes([g.lastEndW, g.endH])) + givenCutsText(g, g.lastEnd, 1));
    if (g.fullEnds) {
      const each = g.fullEnds > 1 ? ' each' : '';
      const stripsLabel = onOtherFull ? (g.fullEnds === 1 ? 'another strip' : g.fullEnds + ' other strips') : plural(g.fullEnds, 'strip');
      parts.push(leftOf(stripsLabel, sizes([g.endW, g.endH]) + each) + givenCutsText(g, g.cuts - g.lastEnd, g.fullEnds));
    }
    return parts.join('; and ') + targetText;
  }

  // What is left of a giving row's strips and the cuts it gives the row (or rows) below: from the last strip first,
  // then from full strips. A row with one strip calls it "the strip", full or not.
  function givingText(row) {
    const isOnlyStrip = row.strips === 1;
    if (!row.moreGives || !row.moreGives.length) return oneGiveText(row.gives, isOnlyStrip, ' for the row below', false);
    const all = Q.yardage.givesOfRow(row);
    return all.map((g, i) => {
      const onOtherFull = i > 0 && g.fullEnds > 0 && (g.fullStart || 0) > 0;
      const prefix = i > 0 && !(onOtherFull && g.lastEnd === 0) ? 'then ' : '';
      const target = i === 0 ? ' for the row below' : ' for the ' + givenCutText(g) + ' ' + g.name + ' row below';
      return prefix + oneGiveText(g, isOnlyStrip, target, onOtherFull);
    }).join('; ');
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
    if (r.kind === 'square-cut') parts.push('cut each square ' + r.diagonal + ' on the diagonal');
    if (r.sewn) parts.push(sewnDetailText(r));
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
    return { main: (r.sewn ? sewnText(row) : cutText(row)) + handText(row) + oddText(r) + cutLargeText(r) + trimText(r), detail: detailText(row, settings) };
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
      if (row.directional) return outlineSvg(pieceOutlineInPrint(piece, shape, fabric), false);
      return outlineSvg(points, isFlipped(piece));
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
    // A border strip's piece names its border (origin.node 'border:N'), but the cut plan does not read where a piece came
    // from, so a joined row stands in for a border; the words also hold when it is joined sashing.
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
    if (counted) return supplyRowHtml('', 'Binding', 'counted in ' + fabricWords(counted) + '; ' + BINDING_GRAIN, EMPTY_CELLS_HTML);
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

  // A row that takes names the row above in its words, so on paper its li carries the class that keeps it on that row's page.
  const takesClass = (row) => (row.takes ? ' class="cg-takes"' : '');

  // medium: SCREEN_ROW or PAPER_ROW, how a row's tick and detail are drawn. The row's strip picture comes last, under its
  // text, on screen and on paper alike.
  function rowItemsHtml(fabric, guide, outlineOf, medium) {
    const fabricIndex = guide.fabrics.indexOf(fabric), widest = widestBand(guide);
    return fabric.rows.map((row, rowIndex) => {
      const t = rowText(row, guide.settings), changed = changedCountText(row.tick);
      const detailId = changed ? medium.detailId(fabricIndex, rowIndex) : '';
      return `<li${takesClass(row)}>${medium.boxHtml(row, t.main, detailId)}<span class="cg-main">${outlineOf(row)}${esc(t.main)}</span><span class="cg-detail"${
        detailId ? ` id="${detailId}"` : ''}>${medium.detailHtml(row, t.detail + changed)}</span>${stripSvg(row, widest)}</li>`;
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
        <ul class="cg-rows">${rowItemsHtml(fabric, guide, outlineOf, SCREEN_ROW).join('')}</ul>
      </section>`;
  }

  // The heading, any cutting order and the first row print as one unbreakable unit, so no heading sits alone at a page
  // foot: Firefox and Safari ignore break-after on the heading itself. Only paper splits the list: the print area
  // is display: none on screen, so no screen reader reaches it.
  function printSectionHtml(fabric, guide, state, swatchStyle, outlineOf) {
    const lines = rowItemsHtml(fabric, guide, outlineOf, PAPER_ROW), rest = lines.slice(1).join('');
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

  // What the last step of a way gives, pressed open (count, and made as count says it: "2 triangle squares", "1 triangle
  // square"): each, or the one, at its size with its seam allowance; or, cut to trim to size, trimmed to that size with
  // the ruler placed as placing says.
  function pressedOpenText(g, count, made, placing) {
    const size = trimmedSize(g.trimTo);
    if (g.trimmed) return count + ' ' + made + '. Trim ' + itOrEach(count) + ' to ' + size + ', ' + placing + '.';
    return count + ' ' + made + ', ' + (count === 1 ? '' : 'each ') + size + ' with its seam allowance.';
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

  // Each kind and way's block: its heading, its numbered steps and its closing line, from the group (build's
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
        closing: (g) => madeText(g, 'pair', 'triangle square'),
      },
      eightAtATime: {
        heading: (g) => pairOfSquaresHeading(g, 'triangle square', 'eight at a time'),
        steps: (g, seam) => [
          pairOfSquaresStep(g),
          'Draw both lines from corner to corner on the back of the lighter square.',
          'Sew ' + F(seam) + ' from both lines on both sides.',
          'Cut the square in half across and down, then on both lines, and press open: ' + pressedOpenText(g, 8, 'triangle squares', TRIANGLE_SQUARE_PLACING),
        ],
        closing: (g) => madeText(g, 'pair', 'triangle square'),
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
        closing: (g) => madeText(g, 'pair', 'triangle square'),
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
        closing: (g) => madeText(g, 'pair', 'hourglass square'),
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
        closing: (g) => {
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
        closing: (g) => madeText(g, 'large square', 'flying goose', 'flying geese'),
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
        closing: (g) => madeText(g, 'rectangle', 'flying goose', 'flying geese'),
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
        closing: (g) => plural(g.sewings, baseShape(g)) + (g.sewings === 1 ? ' takes ' : ' take ') + plural(g.sewings * g.parts.corner.count, 'corner square') + '.',
      },
    },
  };

  // The section's first line: whether sewing first changes the amounts, and which; or that nothing is sewn first.
  function sewFirstLead(sewing) {
    if (!sewing.groups.length) return 'Nothing in this quilt is sewn first.';
    if (!sewing.changed.length) return 'The fabric amounts are the same as cutting the triangles first.';
    return 'Sewing first changes these amounts: ' +
      sewing.changed.map((c) => fabricWords(c) + ' ' + c.neededSewn + ' (' + c.neededCutFirst + ' cutting first)').join(', ') + '.';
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
          <ol>${words.steps(g, seam).map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
          <p>${esc(words.closing(g))}</p>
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

  // A small picture of the quilt beside the key that ties each letter to its swatch; '' while there is no picture.
  function pictureHtml(guide, state, swatchStyle, picture) {
    if (!picture) return '';
    const key = guide.fabrics.map((f) => `<li>${swatchHtml(f, state, swatchStyle)}${letteredNameHtml(f)}</li>`).join('');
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
        guide.fabrics.map((f) => sectionOf(f, guide, state, swatchStyle, outlineOf)).join('') + sewFirstHtml(guide, print)
      : '<p class="cg-empty">Add pieces to the quilt to see what to cut.</p>');
    if (!print) return `<div class="cg-page">${head}${body}</div>`;
    return `<table class="cg-print"><thead><tr><td>${head}</td></tr></thead><tbody><tr><td><div class="cg-page">${body}</div></td></tr></tbody></table>`;
  }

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

  // Each piece of the quilt by id, with its shape and fabric: { piece, shape, fabric }.
  function placedPieces(state) {
    const shapes = new Map(state.shapes.map((sh) => [sh.id, sh]));
    const fabrics = fabricsById(state);
    return new Map(state.pieces.map((piece) => [piece.id, { piece, shape: shapes.get(piece.shapeId), fabric: fabrics.get(piece.fabricId) }]));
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
    return new Map([...templateDrawings(templateRows, placedPieces(state), seam)].map(([key, drawing]) => [key, drawing.why]));
  }

  // A piece's template as the quilter sees it: its shape's clean outline at its scale, mirrored when it is flipped, with no
  // turn (or upright in print space for a directional fabric). outline is the sewing line and cuttingLine that moved out by
  // the seam allowance, both shifted so the cutting line's box (w × h) starts at 0, 0. Where the seam allowance overlaps
  // itself there is no cutting line: cuttingLine is null and the outline sits at its own box. why: '' when it prints, else
  // 'overlaps' or 'tooBig'.
  function templateDrawing(piece, shape, seam, directional = false, fabric = null) {
    const across = isFlipped(piece) ? -1 : 1;
    const outline = directional
      ? pieceOutlineInPrint(piece, shape, fabric)
      : scaledOutline(piece, shape).map(([x, y]) => [x * across, y]);
    const cutting = Q.geo.offsetOutline(outline, seam);
    const box = Q.geo.bounds(cutting ? cutting.points : outline);
    const fromCorner = ([x, y]) => [x - box.minX, y - box.minY];
    return {
      outline: outline.map(fromCorner), cuttingLine: cutting ? cutting.points.map(fromCorner) : null, w: box.w, h: box.h,
      flats: cutting ? cutting.flats : 0, why: whyNotPrinted(cutting, box),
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
    const templateRows = templateRowsByKey(guide.fabrics.flatMap((f) => f.rows)), seam = guide.settings.seam;
    const letters = new Map(guide.fabrics.map((f) => [f.fabricId, f.letter]));
    const placed = placedPieces(state), turnOf = Q.blocks.blockTurnOf(state);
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
  // turnOf(piece) is the turn of the piece's placed block (Q.blocks.blockTurnOf): a linked piece is read in its block's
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

  function templateBoxHtml(entry, spot, seam) {
    const w = inches(entry.w), h = inches(entry.h);
    return `<div class="tpl" style="left:${inches(spot.x)}in;top:${inches(spot.y)}in;width:${inches(boxWidth(entry))}in">` +
      `<svg class="tpl-shape" width="${w}in" height="${h}in" viewBox="0 0 ${w} ${h}">` +
      `<path class="tpl-cut" d="${pathData(entry.cuttingLine)}"/><path class="tpl-sew" d="${pathData(entry.outline)}"/>${grainPathHtml(entry.grain)}</svg>` +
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
    const lettered = (f) => (onPage.has(f.id) ? fabricWords({ letter: onPage.get(f.id).letter, name: f.name }) : f.name);
    return [{ value: '', label: 'Not chosen', disabled: false },
      ...quiltFabrics.map((f) => bindingOption(f.fabricId, fabricWords(f), f.amount.unit)),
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
    acceptOnHand, onHandAfter, buyText, rowKey, cutDoneAfter, clearTicksQuestion, stripSvg, templates, templatePages, templatesHtml,
  };
})((globalThis.Q = globalThis.Q || {}));
