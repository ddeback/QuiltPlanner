/* Cutting guide model builder, row checks, sewn-first summary, ticks, on-hand amounts, and Q.cuttingPage facade.
 * Pure functions; no DOM, no store. Rendering lives in cutting-svg.js, cutting-templates.js, and cutting-views.js. */
(function (Q) {
  'use strict';

  const ADVISORY_KINDS = new Set(['swirlPress', 'ySeam', 'seamWave']);

  const {
    NO_FABRIC_LETTER,
    NO_FABRIC_NAME,
    EPS,
    UNIT_WORDS,
    fileUnit,
    unitFraction,
    templateSize,
    plural,
    yards,
    isFlipped,
    letterFor,
    isBindingRow,
    isSewnRow,
    rowPieces,
    fabricsById,
    outlineSvg,
    stripSvg,
  } = Q.cuttingSvg;
  const {
    NOT_PRINTED_REASONS,
    drawnRow,
    templateRowsByKey,
    whysNotPrinted,
    templates,
    templatePages,
    templatesHtml,
  } = Q.cuttingTemplates;
  const {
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
  } = Q.cuttingViews;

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
    const cut = Q.cutPlan.rows(state, settings, sewing);
    const measured = state.quilt.bindingFabricId ? measuredBox(Q.edgeFit.checks(state, settings, cut)) : undefined;
    return planFabrics(state, settings, cut.rows, measured);
  }

  // The binding row, backing and batting must use the same sewn dimensions
  // as the assembly guide when rounded cuts change a complete top.
  function measuredBox(checks) {
    const sewn = Q.edgeFit.asCut(checks);
    return sewn ? { w: sewn.width, h: sewn.height } : undefined;
  }

  // Each fabric's rows are planned together in the unit it is bought in (no fabric: by the yard). Q.cutPlan.rows keeps
  // a fabric's rows together, so its order stands. The binding then joins the fabric chosen for it (withBinding).
  function planFabrics(state, settings, rows, measured) {
    const fabrics = fabricsById(state);
    const groups = [...rowsByFabric(rows)].map(([fabricId, fabricRows]) => {
      const fabric = fabrics.get(fabricId);
      return Q.yardage.planFabric(fabricRows, settings, Q.yardage.unitFor(fabric), { directional: Boolean(fabric && fabric.directional) });
    });
    return withBinding(groups, state, settings, fabrics, measured).flat();
  }

  // The planned rows, one group per fabric, with the binding as the last row of the fabric chosen for it, planned in the
  // unit that fabric is counted in now: its rows' unit when it has pieces (a precut fabric fallen back to the yard takes a
  // yard row), else the unit it is bought in. A fabric used for nothing else comes after the quilt's own fabrics and
  // before "No fabric yet", so no other fabric's letter moves. No binding row when the fabric is gone, when Make is over
  // 1 (finishing is left out), when no other row was planned, or in squares too short for a binding strip.
  function withBinding(groups, state, settings, fabrics, measured) {
    const fabricId = state.quilt.bindingFabricId;
    if (!fabrics.has(fabricId) || settings.copies > 1 || !groups.length) return groups;
    const own = groups.findIndex((rows) => rows[0].fabricId === fabricId);
    const unit = own >= 0 ? groups[own][0].unit : Q.yardage.unitFor(fabrics.get(fabricId));
    const grain = Q.cutPlan.bindingGrainOf(state.quilt);
    const row = Q.yardage.bindingRow(measured || Q.yardage.quiltBox(state), settings, fabricId, unit, grain);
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

  // Put each strip's recipients after its source, in cutting order. Resolve every reference
  // against this final order, including rows that both use a saved end and provide another.
  function takersAfterGivers(rows, fabric) {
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
    const moved = order.map((i) => ({ ...rows[i] }));
    const ref = (i) => Q.cutAllocation.reference(fabric, i);
    const target = (g) => ({ ...g, to: placeOf.get(g.to), ref: ref(placeOf.get(g.to)) });
    moved.forEach((row, from) => {
      if (!row.gives) return;
      row.gives = target(row.gives);
      if (row.moreGives) row.moreGives = row.moreGives.map(target);
      // Keep the trim and subcut instructions on the receiving row. Only store
      // measurements and references, never a link back to the whole source row.
      for (const g of givesOf(row)) {
        const taker = moved[g.to];
        taker.takes = { ...taker.takes, from, ref: ref(from), strips: row.strips, trimTo: g.trimTo, endH: g.endH, parts: [] };
      }
      for (const { first, repeat, segments } of Q.cuttingSvg.bandsOf(row)) {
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
  const CUT_FIRST = { triangles: Q.cutPlan.sewingRules.triangles[0] };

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

  // Both ways of making the quilt must account for stock using their own strips and buying unit.
  function purchases(planned, settings, quilt) {
    return Q.yardage.fabricAmounts(planned, settings).map((g) => {
      const have = onHandOf(quilt, g.fabricId, g.amount.unit);
      return { ...g, have, buy: buyText(g.amount, have, g.rows, settings) };
    });
  }

  function build(state) {
    const settings = Q.cutPlan.settings(state.quilt);
    const choice = Q.cutPlan.sewingOf(state.quilt);
    const cut = Q.cutPlan.rows(state, settings, choice);
    const fits = Q.edgeFit.checks(state, settings, cut), measured = measuredBox(fits);
    const planned = planFabrics(state, settings, cut.rows, measured);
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
    const amounts = purchases(planned, settings, state.quilt), names = fabricNames(amounts, quiltFabrics);
    const rowsOf = amounts.map((g) => takersAfterGivers(g.rows.map((row) => withTick({ ...placed(withPartnerNames(row, names)), sharesPrecuts: g.sharesPrecuts })), names.get(g.fabricId)));
    // The template rows as the page lists them, the rows templates() reads, so the template check, Print templates and
    // the printed pages agree on which piece draws a template, whether it prints, and in what order. templateWhys is
    // what a redraw reads to show Print templates: templates() works out every drawing and grain arrow, which only the
    // printed pages need.
    const templateRows = templateRowsByKey(rowsOf.flat());
    const templateWhys = whysNotPrinted(templateRows, state, settings.seam);
    const allChecks = Q.quiltChecks.run(state, settings, { advisories: true });
    const baseChecks = allChecks.filter((c) => !ADVISORY_KINDS.has(c.kind));
    const advisories = allChecks.filter((c) => ADVISORY_KINDS.has(c.kind));
    const checks = baseChecks.concat(rowChecks(planned, quiltFabrics, { templateRows, templateWhys }), fits);
    const warned = new Set(checks.filter((c) => c.level === 'warn').flatMap((c) => c.fabricIds));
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
      finishing: Q.yardage.finishing(state, settings, measured), finishingNote, checks, advisories, ticks: tickTotals(fabrics, state.quilt.cutDone),
      sewing: sewingSummary(choice, cut.sewn, { fabrics, names, cutFirst, settings, quilt: state.quilt }), templateWhys,
    };
  }

  // ---------------------------------------------------------------- sewn first
  // What the guide says of sewing first: the choice; whether the Triangles list is offered, read from the cut-first plan
  // so it stays offered once every triangle is sewn first; the Sew first blocks (groups); the triangles still cut from
  // squares, times Make; and the fabrics whose NEEDED sewing first changes. Cutting first there are no blocks, nothing
  // still cut and nothing changed. sewn: Q.cutPlan.rows' sewn, absent cutting first. page: build's fabrics, their names,
  // the cut-first plan and the settings.
  function sewingSummary(choice, sewn, { fabrics, names, cutFirst, settings, quilt }) {
    const offered = offersSewing(cutFirst);
    if (!sewn) return { choice, offered, groups: [], stillCut: { meetNone: 0, noFabric: 0, toTrim: 0 }, changed: [] };
    const stillCut = Object.fromEntries(Object.entries(sewn.stillCut).map(([reason, ids]) => [reason, ids.length * settings.copies]));
    return { choice, offered, groups: sewGroups(sewn.sets, fabrics, names), stillCut, changed: changedAmounts(fabrics, purchases(cutFirst, settings, quilt)) };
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
    const parts = [r.kind, r.name, r.angle === undefined ? '' : keySize(r.angle), r.diagonal || '', keySize(r.cutW) + 'x' + keySize(r.cutH), r.finished.map(keySize).join('x')];
    return r.diagonalJoin ? [...parts, 'diag'] : parts;
  }

  // The key a row's tick is saved under, before build tells apart rows that share one: opaque text under 200 characters
  // naming the fabric, the cut, the hand its pieces are cut in and the seam allowance; for the binding row its fabric,
  // its strip width (or bias square size + strip width) and the seam allowance.
  function rowKey(row, settings) {
    const fabric = row.fabricId === null ? '' : row.fabricId;
    const bindingParts = row.bindingGrain === 'bias'
      ? ['binding', 'bias', keySize(row.squareSide || row.stripHeight), keySize(row.bindingStrip || settings.bindingStrip)]
      : ['binding', keySize(row.stripHeight)];
    const cut = isBindingRow(row) ? bindingParts : [...recipeKeyParts(row.recipe), row.hand ? 'mirrored' : 'plain'];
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

  // The quilt's ticks once one row is ticked at count, or unticked (count null). A key no row has now is kept, so a
  // setting put back finds its ticks again; past MAX_TICKS those keys are dropped first, in saved order, and when the
  // guide's own rows fill every place the tick is refused. guide: build(state). change: { key, count } or
  // { clearVisible: true } to remove just the saved ticks matching this guide, including those with changed counts.
  // The map is worked on as entries and made by Object.fromEntries, so no key reaches a prototype.
  function cutDoneAfter(state, guide, { key, count, clearVisible }) {
    const entries = Object.entries(state.quilt.cutDone || {});
    const onPage = new Set(guide.fabrics.flatMap((f) => f.rows.map((r) => r.key)));
    if (clearVisible) return { ok: true, cutDone: Object.fromEntries(entries.filter(([k]) => !onPage.has(k))) };
    const written = withEntry(entries, key, count);
    const gone = written.map(([k]) => k).filter((k) => k !== key && !onPage.has(k));
    const over = written.length - MAX_TICKS;
    if (over > gone.length) return { ok: false, message: TICKS_FULL };
    const dropped = new Set(gone.slice(0, Math.max(0, over)));
    return { ok: true, cutDone: Object.fromEntries(written.filter(([k]) => !dropped.has(k))) };
  }

  function clearTicksQuestion(guide) {
    const { matched, ticked, total } = guide.ticks;
    const count = matched === total ? plural(matched, 'saved tick') : matched + ' of ' + total + ' saved ticks';
    const changed = matched > ticked ? ' This includes ' + plural(matched - ticked, 'row') + ' with a changed count.' : '';
    const kept = matched < total ? ' Rows outside this guide keep their ticks.' : '';
    return 'Clear ' + count + ' in this guide?' + changed + kept;
  }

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


  // What is left to buy of a fabric whose amount needed is amount, with onHand of it (null: nothing typed), in amount's
  // unit. For yardage each strip has to fit either the cloth on hand or the new cut. Use the same
  // purchase for BUY and the shopping list, on screen and on paper. A blank HAVE counts the full amount.
  function buyText(amount, onHand, rows, settings) {
    if (onHand === null) return { text: '', toBuy: amount.value };
    const byYard = amount.unit === 'yd', have = byYard ? yardsDown(onHand) : onHand;
    const short = byYard ? Q.cutPlan.roundUp(amount.value - have, EIGHTH_YARD) : amount.value - have;
    if (byYard && have > 0 && short > 0 && rows) {
      const purchase = Q.yardage.yardPurchase(rows, settings, have, short);
      return { ...purchase, text: figure(purchase.toBuy, amount) };
    }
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


  // The amounts alone, without the checks, so the inspector stays quick on big quilts. Keyed by fabric id, '' for none.
  function neededTextByFabric(state) {
    const settings = Q.cutPlan.settings(state.quilt);
    return new Map(Q.yardage.fabricAmounts(plannedRows(state, settings), settings).map((g) => [g.fabricId === null ? '' : g.fabricId, needed(g.amount)]));
  }


  Q.cuttingPage = {
    build,
    rowText,
    guideHtml,
    pictureHtml,
    outlineSvg,
    acceptSetting,
    settingOptionsHtml,
    bindingOptions,
    stripLine,
    cutLine,
    neededTextByFabric,
    acceptOnHand,
    onHandAfter,
    buyText,
    rowKey,
    cutDoneAfter,
    clearTicksQuestion,
    stripSvg,
    templates,
    templatePages,
    templatesHtml,
  };
})((globalThis.Q = globalThis.Q || {}));
