/* Cutting guide: assembles the plan, amounts and checks, and presents them in a dialog, on paper and in the inspector. */
(function (Q) {
  'use strict';

  const NO_FABRIC_LETTER = '–';
  const NO_FABRIC_NAME = 'No fabric yet';
  const EPS = Q.cutPlan.tolerance;
  // Q.yardage sizes wide backing at 106″ usable; the bolt is sold as 108″.
  const WIDE_BACKING_LABEL = '108″ wide backing';

  const F = (x) => Q.cutPlan.formatInches(x);
  // F reads to the nearest eighth, so a finer margin such as 0.0625 is written as a ruler fraction: '1⁄16″'.
  const unitFraction = (x) => '1⁄' + Math.round(1 / x) + '″';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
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
  const rowPieces = (rows) => rows.reduce((n, r) => n + r.pieceIds.length, 0);
  const rowCheck = (kind, level, rows, text) => ({
    kind, level, pieceIds: rows.flatMap((r) => r.pieceIds), fabricIds: [...new Set(rows.map((r) => r.fabricId))], text,
  });

  // What the planned rows add to the quilt checks, counted in pieces.
  function rowChecks(planned) {
    const checks = [];
    const big = planned.filter((r) => r.tooBig), templates = planned.filter((r) => r.flags.template), odd = planned.filter((r) => r.flags.odd);
    if (big.length) {
      const n = rowPieces(big);
      checks.push(rowCheck('tooBig', 'warn', big, n === 1
        ? '1 piece is too big for the fabric width: work it out by hand'
        : n + ' pieces are too big for the fabric width: work those out by hand'));
    }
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

  const plannedRows = (state, settings) => Q.cutPlan.rows(state, settings).rows.map((r) => Q.yardage.planRow(r, settings));

  function build(state) {
    const settings = Q.cutPlan.settings(state.quilt);
    const planned = plannedRows(state, settings);
    const names = new Map(state.fabrics.map((f) => [f.id, f.name]));
    const pieces = new Map(state.pieces.map((p) => [p.id, p]));
    // The hand the quilter sees: a row's first piece as placed decides its outline picture and a parallelogram's lean.
    const placed = (row) => ({ ...row, firstFlipped: isFlipped(pieces.get(row.pieceIds[0])) });
    const checks = Q.quiltChecks.run(state, settings).concat(rowChecks(planned));
    const warned = new Set(checks.filter((c) => c.level === 'warn').flatMap((c) => c.fabricIds));
    let lettered = 0;
    const fabrics = Q.yardage.fabricAmounts(planned, settings).map((g) => {
      const none = g.fabricId === null;
      return {
        fabricId: g.fabricId,
        letter: none ? NO_FABRIC_LETTER : letterFor(lettered++),
        name: none ? NO_FABRIC_NAME : names.get(g.fabricId),
        rows: g.rows.map(placed),
        amount: g.amount,
        warn: warned.has(g.fabricId),
      };
    });
    const finishingNote = settings.copies > 1
      ? 'Backing, binding and batting are left out: the guide can\'t tell how the ' + settings.copies + ' copies will be set together.'
      : '';
    return { settings, fabrics, finishing: Q.yardage.finishing(state, settings), finishingNote, checks };
  }

  // ---------------------------------------------------------------- row text
  function templateSize(recipe) {
    if (!recipe.measures.length) return 'finished size ' + sizes(recipe.finished);
    return recipe.measures.map(([label, value, isInteger]) => label + ' ' + (isInteger ? value : F(value))).join(', ');
  }

  function cutText(row) {
    const r = row.recipe;
    if (r.kind === 'rect') {
      const cut = r.name === 'square' ? F(r.cutW) : F(r.cutW) + ' × ' + F(r.cutH);
      return plural(row.count, r.name) + ', cut ' + cut + ' (finish ' + sizes(r.finished) + ')';
    }
    if (r.kind === 'square-cut') {
      const sides = r.diagonal === 'once' ? 'on the short sides' : 'on the long side';
      return plural(row.count, 'triangle') + ' from ' + plural(row.cuts, 'square') + ' ' + F(r.cutW) + ' (finish ' + F(r.finished[0]) + ' ' + sides + ')';
    }
    if (r.kind === 'strip') {
      if (r.name === 'parallelogram') return plural(row.count, r.name) + ', finish ' + sizes(r.finished);
      return plural(row.count, r.name) + ' (' + r.angle + '°), finish ' + F(r.finished[0]) + ' on each side';
    }
    return row.count + ' ' + r.name + ' ' + (row.count === 1 ? 'piece' : 'pieces') + ' (' + templateSize(r) + '): cut with a template';
  }

  function handText(row) {
    if (row.join) return ', pieced';
    if (!row.reversed) return '';
    return row.recipe.kind === 'template' ? ', reversed: turn the template over' : ', reversed';
  }

  // Angled strips name the measure that is off the ruler; lead + advance is never printed.
  function oddText(r) {
    if (!r.odd) return '';
    if (r.kind === 'strip') {
      const strip = offRuler(r.cutH, r.exactH), slice = r.name === 'parallelogram' && offRuler(r.spacing, r.exactSpacing);
      if (strip && slice) return ' — odd size: the exact strip, ' + F(r.exactH) + ', and slice width, ' + F(r.exactSpacing) + ', are not ruler sizes';
      if (slice) return ' — odd size: the exact slice width, ' + F(r.exactSpacing) + ', is not a ruler size';
      return ' — odd size: the exact strip, ' + F(r.exactH) + ', is not a ruler size';
    }
    const exact = r.kind === 'square-cut' || r.name === 'square' ? F(r.exactW) : F(r.exactW) + ' × ' + F(r.exactH);
    return ' — odd size: the exact cut, ' + exact + ', is not a ruler size';
  }

  function stripText(row) {
    if (row.strips === 1 && row.usedWidth !== null) return '1 strip ' + F(row.stripHeight) + ' × ' + F(Q.cutPlan.roundUp(row.usedWidth, 0.125));
    const per = row.perStrip ? ', ' + row.perStrip + (row.recipe.kind === 'square-cut' ? ' squares' : '') + ' per strip' : '';
    return plural(row.strips, 'strip') + ' ' + F(row.stripHeight) + ' × width of fabric' + per;
  }

  // Pieces sewn end to end lose two seam allowances a join; pieces that join longer than the cut are trimmed.
  function joinText(row, settings) {
    const j = row.join, cut = row.recipe.cutW, seams = j.pieces - 1;
    const joined = j.fullStrips * settings.width + (j.pieces - j.fullStrips) * j.endPiece - seams * 2 * settings.seam;
    const pieces = j.fullStrips
      ? 'sew ' + plural(j.fullStrips, 'full strip') + ' and 1 piece ' + F(j.endPiece) + ' end to end'
      : 'cut ' + j.pieces + ' pieces ' + F(j.endPiece) + ' and sew them end to end';
    const sewn = seams === 1 ? ' with a straight seam' : ' with straight seams';
    const ending = joined > cut + EPS ? ', then trim to ' + F(cut) : ', ' + F(cut) + ' long when joined';
    return 'for each piece, ' + pieces + sewn + ending;
  }

  function angledText(row, settings) {
    const r = row.recipe;
    if (r.name === 'triangle') {
      // Blunt-tip triangle rulers are made for a ¼″ seam.
      const blunt = settings.seam === 0.25 ? ' With a blunt-tip 60° triangle ruler, cut the strip ¼″ narrower.' : '';
      return 'cut with the ' + r.angle + '° line of a straight ruler, turning the ruler after each cut.' + blunt;
    }
    const slices = 'then cut slices ' + F(r.spacing) + ' wide, measured square to the angled edge';
    if (r.name === 'diamond') return 'trim the strip end at ' + r.angle + '°, ' + slices;
    const lean = row.firstFlipped ? 'leaning left ( \\ )' : 'leaning right ( / )';
    return 'open the strip flat, right side up, one layer; trim the end at ' + r.angle + '° ' + lean + ', ' + slices;
  }

  function detailText(row, settings) {
    const r = row.recipe;
    if (row.tooBig) return 'Too big for the fabric width: work this one out by hand. The amount allows ' + F(row.lengthUsed) + ' of length.';
    const parts = [stripText(row)];
    if (row.join) parts.push(joinText(row, settings));
    if (r.kind === 'square-cut') parts.push('cut each square ' + r.diagonal + ' on the diagonal');
    if (r.kind === 'strip') parts.push(angledText(row, settings));
    if (r.kind === 'template') parts.push('each patch fits ' + F(r.cutW) + ' × ' + F(r.cutH) + ' including the ' + F(settings.seam) + ' seam allowance');
    if (r.kind !== 'strip' && row.spare > 0) parts.push(row.spare + ' spare');
    return parts.join('; ');
  }

  function rowText(row, settings) {
    return { main: cutText(row) + handText(row) + oddText(row.recipe), detail: detailText(row, settings) };
  }

  // ---------------------------------------------------------------- outline picture
  const svgNumber = (v) => String(Math.round(v * 1000) / 1000 + 0);

  // The outline as the quilter sees it; mirrored draws the other hand, with the viewBox moved onto the mirrored x range.
  function outlineSvg(points, mirrored) {
    const b = Q.geo.bounds(points), pad = Math.max(b.w, b.h) * 0.06;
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
      if (!row.flags.template) return '';
      const piece = pieces.get(row.pieceIds[0]), shape = piece && shapes.get(piece.shapeId);
      const points = shape && Q.cutPlan.cleanOutline(shape.points);
      return points ? outlineSvg(points, isFlipped(piece)) : '';
    };
  }

  // ---------------------------------------------------------------- page
  function headerHtml(guide, state) {
    const s = guide.settings, q = state.quilt;
    return `<header class="cg-head">
        <h1>${esc(state.name)} <small>${F(q.width)} × ${F(q.height)}</small></h1>
        <p>Cut sizes include a ${F(s.seam)} seam allowance. Amounts assume ${F(s.width)} of usable fabric width.</p>
        ${s.copies > 1 ? `<p>Amounts are for ${s.copies} copies of this design.</p>` : ''}
        <p>These are estimates: check them before you cut.</p>
      </header>`;
  }

  const needed = (amount) => (amount.atLeast ? 'at least ' : '') + yards(amount.value);

  const supplyRowHtml = (cls, name, note, uses, need) => `<tr class="${cls}">
          <td>${esc(name)}${note ? `<small class="cg-note">${esc(note)}</small>` : ''}</td>
          <td class="num">${esc(uses)}</td>
          <td class="num">${esc(need)}</td>
          <td><span class="cg-box"></span></td>
          <td><span class="cg-box"></span></td>
        </tr>`;

  // finishing.backing holds one best option per fabric width, so no option prints twice; wide backing
  // is offered only when it needs fewer yards than the quilter's own width.
  function finishingRowsHtml(guide) {
    const f = guide.finishing, s = guide.settings;
    if (!f) return '';
    const std = f.backing.standard, wide = f.backing.wide;
    const backingNote = plural(std.panels, 'length') + ' of ' + F(std.panelLength) + ', ' + F(s.width) + ' wide' +
      (wide.yards < std.yards ? '; or ' + yards(wide.yards) + ' of ' + WIDE_BACKING_LABEL : '');
    return supplyRowHtml('cg-finishing', 'Backing (' + F(s.backingExtra) + ' extra each side)', backingNote, F(std.inches), yards(std.yards)) +
      supplyRowHtml('', 'Binding', plural(f.binding.strips, 'strip') + ' ' + F(f.binding.stripWidth), F(f.binding.inches), yards(f.binding.yards)) +
      supplyRowHtml('', 'Batting', '', '', 'at least ' + F(f.batting.w) + ' × ' + F(f.batting.h));
  }

  // No <thead> here: the printed page (Task 11) uses the only <thead> to repeat its header.
  function fabricTableHtml(guide) {
    const rows = guide.fabrics.map((f) => `<tr>
          <td><b class="cg-letter">${esc(f.letter)}</b> ${esc(f.name)}${f.warn ? ' <span class="cg-warn" title="See CHECK BEFORE YOU CUT">⚠</span>' : ''}</td>
          <td class="num">${F(f.amount.usedInches)}</td>
          <td class="num">${needed(f.amount)}</td>
          <td><span class="cg-box"></span></td>
          <td><span class="cg-box"></span></td>
        </tr>`).join('');
    return `<table class="cg-table">
        <tr><th scope="col">FABRIC</th><th scope="col" class="num">CUTS USE</th><th scope="col" class="num">NEEDED</th><th scope="col">HAVE</th><th scope="col">BUY</th></tr>
        ${rows}${finishingRowsHtml(guide)}
      </table>
      <p class="cg-legend">Each cut size has its own strips, so a few small cuts can need more fabric than they seem to. NEEDED adds ${guide.settings.waste}% and ${F(Q.yardage.squaringInches)} to what the cuts use.</p>${guide.finishingNote ? `
      <p class="cg-legend">${guide.finishingNote}</p>` : ''}`;
  }

  function swatchHtml(fabric, state, swatchStyle) {
    const f = fabric.fabricId === null ? null : state.fabrics.find((x) => x.id === fabric.fabricId);
    return f ? `<i class="mini-swatch" style="${esc(swatchStyle(f))}"></i>` : '<i class="mini-swatch empty"></i>';
  }

  function sectionHtml(fabric, guide, state, swatchStyle, outlineOf) {
    const lines = fabric.rows.map((row) => {
      const t = rowText(row, guide.settings);
      return `<li><span class="cg-tick"></span><span class="cg-main">${outlineOf(row)}${esc(t.main)}</span><span class="cg-detail">${esc(t.detail)}</span></li>`;
    }).join('');
    return `<section class="cg-fabric">
        <h2><b class="cg-letter">${esc(fabric.letter)}</b> <span class="cg-name">${esc(fabric.name)}</span> ${swatchHtml(fabric, state, swatchStyle)}</h2>
        <ul class="cg-rows">${lines}</ul>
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

  // A small picture of the quilt beside the key that ties each letter to its swatch.
  function pictureHtml(guide, state, swatchStyle, picture) {
    if (!picture) return '';
    const key = guide.fabrics.map((f) => `<li>${swatchHtml(f, state, swatchStyle)}<b class="cg-letter">${esc(f.letter)}</b> ${esc(f.name)}</li>`).join('');
    return `<figure class="cg-picture">
        <img src="${esc(picture)}" alt="Picture of the quilt">
        <ul class="cg-key">${key}</ul>
      </figure>`;
  }

  // options: { print, picture }. The printed page puts its header in the only <thead>, which Chrome repeats on every page.
  function guideHtml(guide, state, swatchStyle, options) {
    const { print = false, picture = '' } = options || {};
    const head = headerHtml(guide, state), outlineOf = outlineFinder(state);
    const body = checksHtml(guide, print) + (guide.fabrics.length
      ? pictureHtml(guide, state, swatchStyle, picture) + fabricTableHtml(guide) + guide.fabrics.map((f) => sectionHtml(f, guide, state, swatchStyle, outlineOf)).join('')
      : '<p class="cg-empty">Add pieces to the quilt to see what to cut.</p>');
    if (!print) return `<div class="cg-page">${head}${body}</div>`;
    return `<table class="cg-print"><thead><tr><td>${head}</td></tr></thead><tbody><tr><td><div class="cg-page">${body}</div></td></tr></tbody></table>`;
  }

  // ---------------------------------------------------------------- inspector
  // The cut every selected piece shares, or null when a piece has no readable shape or differs in cut or hand
  // (hand tells the two hands of a chiral cut apart). Each shape and scale is worked out once, as in Q.cutPlan.rows.
  function selectionCut(state, pieces, seam) {
    const shapes = new Map(state.shapes.map((sh) => [sh.id, sh])), recipes = new Map();
    let first = null;
    for (const piece of pieces) {
      const shape = shapes.get(piece.shapeId), scale = Q.cutPlan.pieceScale(piece), memo = piece.shapeId + '|' + scale;
      if (shape && !recipes.has(memo)) recipes.set(memo, Q.cutPlan.recipeFor(shape, scale, seam));
      const recipe = shape ? recipes.get(memo) : null;
      if (!recipe) return null;
      const hand = Q.cutPlan.pieceHand(piece, recipe);
      if (!first) first = { recipe, hand };
      else if (recipe.key !== first.recipe.key || hand !== first.hand) return null;
    }
    return first;
  }

  function cutLineText(r) {
    if (r.kind === 'rect') return r.name === 'square' ? 'Cut ' + F(r.cutW) + ' square' : 'Cut ' + F(r.cutW) + ' × ' + F(r.cutH);
    if (r.kind === 'square-cut') return 'Cut ' + F(r.cutW) + ' square, ' + r.diagonal + ' on the diagonal: ' + plural(r.piecesPerCut, 'triangle');
    if (r.kind === 'strip') return 'Cut from a ' + F(r.cutH) + ' strip: see the cutting guide';
    return 'Cut with a template: patch ' + F(r.cutW) + ' × ' + F(r.cutH) + ' with seam allowance';
  }

  // One line for the inspector, only when every piece is the same cut in the same hand.
  function cutLine(state, pieces) {
    const cut = pieces.length ? selectionCut(state, pieces, Q.cutPlan.settings(state.quilt).seam) : null;
    return cut ? cutLineText(cut.recipe) : '';
  }

  // The amounts alone, without the checks, so the inspector stays quick on big quilts. Keyed by fabric id, '' for none.
  function buyTextByFabric(state) {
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
  // Each quilt field's name in Q.cutPlan.settings.
  const SETTING_KEYS = { seamAllowance: 'seam', fabricWidth: 'width', wastePercent: 'waste', backingOverage: 'backingExtra', bindingStripWidth: 'bindingStrip', copies: 'copies' };

  // raw is the text as typed; "42,5" is refused, never read as 425.
  function acceptSetting(field, raw) {
    if (!Object.prototype.hasOwnProperty.call(SETTING_MESSAGES, field)) return { ok: false, message: 'Unknown setting: ' + field };
    const rule = Q.cutPlan.settingRanges[field], text = String(raw).trim(), value = Number(text);
    const valid = text !== '' && Number.isFinite(value) && (rule.choices
      ? rule.choices.includes(value)
      : value >= rule.min && value <= rule.max && (!rule.whole || Number.isInteger(value)));
    return valid ? { ok: true, value } : { ok: false, message: SETTING_MESSAGES[field](rule) };
  }

  // ---------------------------------------------------------------- picture
  // Small enough that a queen-size quilt stays a light image; never under the 10 dpi renderCanvas allows.
  const pictureDpi = (w, h) => Math.max(10, Math.min(100, Math.floor(1200 / Math.max(w, h))));

  async function renderPicture(state) {
    const q = state.quilt;
    const canvas = await Q.exporter.renderCanvas({ dpi: pictureDpi(q.width, q.height), seams: q.seams });
    return canvas.toDataURL('image/png');
  }

  // The picture, or '' when it cannot be drawn; the quilter hears of a failure only while its opening is current.
  function drawPicture(state, isCurrent) {
    return renderPicture(state).catch((err) => {
      console.error(err);
      if (isCurrent()) Q.ui.toast('The quilt picture could not be drawn; the guide will print without it');
      return '';
    });
  }

  // ---------------------------------------------------------------- printing
  const PRINT_CLASS = 'cutting-guide';
  const PAGE_RULE = '@page { size: portrait; margin: 12mm; }';

  function fillPrintArea(area, styleEl, html) {
    area.innerHTML = html;
    area.classList.add(PRINT_CLASS);
    styleEl.textContent = PAGE_RULE;
  }

  function clearPrintArea(area) {
    area.innerHTML = '';
    area.classList.remove(PRINT_CLASS);
  }

  // ---------------------------------------------------------------- dialog
  let ui = null;

  // Store notices that change nothing on the page.
  const shouldRerender = (reason) => reason !== 'save-status' && reason !== 'selection';

  const reportError = (err) => {
    console.error(err);
    Q.ui.toast('The cutting guide could not be built: ' + err.message);
  };

  const printPageHtml = (picture) => {
    const state = Q.store.state;
    return guideHtml(build(state), state, ui.swatchStyle, { print: true, picture });
  };

  // A box being typed in keeps its text; the others show the setting in use.
  function showSettings(settings) {
    for (const input of ui.settingInputs) {
      if (input !== document.activeElement) input.value = String(settings[SETTING_KEYS[input.dataset.setting]]);
    }
  }

  // Returns false, after telling the quilter, when the guide could not be built.
  function render() {
    try {
      const state = Q.store.state;
      ui.guide = build(state);
      ui.page.innerHTML = guideHtml(ui.guide, state, ui.swatchStyle, { picture: ui.picture });
      showSettings(ui.guide.settings);
      return true;
    } catch (err) {
      reportError(err);
      return false;
    }
  }

  // One picture per opening: re-renders reuse it, the next opening draws a fresh one.
  function startPicture() {
    const opening = ++ui.opening;
    ui.picture = '';
    ui.printBtn.disabled = true;
    ui.picturePending = drawPicture(Q.store.state, () => opening === ui.opening)
      .then((url) => {
        if (opening !== ui.opening) return '';
        ui.picture = url;
        ui.printBtn.disabled = false;
        if (url && ui.dialog.open) render();
        return url;
      });
  }

  async function print() {
    saveFocusedSetting();
    const picture = await ui.picturePending;
    fillPrintArea(ui.printArea, ui.pageStyle, printPageHtml(picture));
    // decode() rejects (EncodingError) when the image failed to load or is corrupt; print the guide without it rather than not at all.
    await Promise.all([...ui.printArea.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
    window.print();
  }

  // Ctrl+P while the guide is open prints the guide, not the hidden picture-print area.
  function onBeforePrint() {
    if (!ui.dialog.open || ui.printArea.classList.contains(PRINT_CLASS)) return;
    try {
      saveFocusedSetting();
      fillPrintArea(ui.printArea, ui.pageStyle, printPageHtml(ui.picture));
    } catch (err) {
      reportError(err);
    }
  }

  function onAfterPrint() {
    if (ui.printArea.classList.contains(PRINT_CLASS)) clearPrintArea(ui.printArea);
  }

  // Checks one box's typed value and updates the messages: a refusal says why beside its box, and an accepted
  // value clears every message, so only current refusals show. Returns acceptSetting's result.
  function checkSettingBox(inputs, input) {
    const result = acceptSetting(input.dataset.setting, input.value);
    if (result.ok) {
      clearSettingMessages(inputs);
    } else {
      input.closest('label').querySelector('.cg-setting-msg').textContent = result.message;
      input.setAttribute('aria-invalid', 'true');
    }
    return result;
  }

  const settingInUse = (field) => String(Q.cutPlan.settings(Q.store.state.quilt)[SETTING_KEYS[field]]);

  // A refused value leaves the setting as it was.
  function saveSettingBox(input) {
    const field = input.dataset.setting;
    const result = checkSettingBox(ui.settingInputs, input);
    if (result.ok) Q.store.setCuttingSettings({ [field]: result.value });
    input.value = settingInUse(field);
  }

  function onSettingChange(e) {
    if (e.target.dataset.setting) saveSettingBox(e.target);
  }

  // Ctrl+P fires no change event, so a box still being typed in is saved here before the guide is built for printing.
  function saveFocusedSetting() {
    const input = document.activeElement;
    if (ui.settingInputs.includes(input) && input.value !== settingInUse(input.dataset.setting)) saveSettingBox(input);
  }

  function clearSettingMessages(inputs) {
    for (const input of inputs) {
      input.removeAttribute('aria-invalid');
      input.closest('label').querySelector('.cg-setting-msg').textContent = '';
    }
  }

  function onShow(e) {
    const btn = e.target.closest('[data-check]');
    if (!btn) return;
    const check = ui.guide.checks[Number(btn.dataset.check)];
    ui.dialog.close();
    ui.select(check.pieceIds);
  }

  function init({ select, swatchStyle }) {
    const $ = (id) => document.getElementById(id);
    ui = {
      select, swatchStyle,
      dialog: $('cutting-dialog'), page: $('cutting-page'), printBtn: $('cutting-print'),
      printArea: $('print-area'), pageStyle: $('print-page-style'),
      settingInputs: [...document.querySelectorAll('#cutting-settings [data-setting]')],
      guide: null, picture: '', picturePending: Promise.resolve(''), opening: 0,
    };
    $('btn-cutting').addEventListener('click', () => {
      clearSettingMessages(ui.settingInputs);
      if (!render()) return;
      ui.dialog.showModal();
      startPicture();
    });
    ui.dialog.addEventListener('close', () => {
      ui.opening++;
      ui.picture = '';
    });
    ui.printBtn.addEventListener('click', () => print().catch(reportError));
    $('cutting-settings').addEventListener('change', onSettingChange);
    ui.page.addEventListener('click', onShow);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    Q.store.subscribe((reason) => {
      if (ui.dialog.open && shouldRerender(reason)) render();
    });
  }

  Q.cuttingGuide = { build, rowText, guideHtml, outlineSvg, acceptSetting, checkSettingBox, pictureDpi, drawPicture, shouldRerender, fillPrintArea, clearPrintArea, print, cutLine, buyTextByFabric, init };
})((window.Q = window.Q || {}));
