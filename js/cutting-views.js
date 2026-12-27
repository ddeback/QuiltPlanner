/* Compose the screen and printed production packet from the same guide. */

import { allocationViews } from './allocation-views.js';
import { assemblyViews } from './assembly-views.js';
import { cutAllocation } from './cut-allocation.js';
import { cutInstructions } from './cut-instructions.js';
import { cutPlan } from './cut-plan.js';
import { cuttingSvg } from './cutting-svg.js';
import { guideFields } from './guide-fields.js';
import { guideMaterials } from './guide-materials.js';
import { markup } from './markup.js';
import { purchaseViews } from './purchase-views.js';
import { sewingInstructions } from './sewing-instructions.js';
import { yardage } from './yardage.js';

const { esc } = markup;
const { FAT_QUARTER_AS_SOLD, nameAfterLetter, fabricWords, UNIT_WORDS, F, plural, andList, sizes, targetSizes, isBindingRow, isSewnRow } = guideFields;
const { outlineFinder, widestBand, stripPicture } = cuttingSvg;
const { geeseText, trimmedSize } = sewingInstructions.words;
const { needed } = guideMaterials;
const { isCuttingFirst } = cutPlan;
const { rowText, joinText, SEW_FIRST, SEE_SEW_FIRST } = cutInstructions;
const { letteredNameHtml, isCountedIn, fabricTableHtml, toBuyHtml } = purchaseViews;

const SEW_FIRST_ID = 'cg-sew-first';

// On screen Sew first in a sewn row's detail is a button that reads as a link and takes the quilter to the section. It
// has no address to open elsewhere, and carries its row's key (data-see), so a redraw finds the same row's button
// again. On paper the words stay plain.
const sewFirstButtonHtml = (row, text) => esc(text).replace(SEE_SEW_FIRST,
  'see <button type="button" class="cg-see" data-see="' + esc(row.key) + '">' + SEW_FIRST + '</button>');

function triangleMethod(guide) {
  return guide.sewing.offered
    ? cutPlan.sewingOptions('triangles').find((o) => o.value === guide.sewing.choice.triangles).label
    : '';
}

function headerHtml(guide, state, print) {
  const s = guide.settings, q = state.quilt, fq = yardage.units.fatQuarter;
  const method = print && triangleMethod(guide);
  const { status, measured, note } = guide.sewnSize;
  const sewn = status === 'mismatched' && measured;
  const design = targetSizes([q.width, q.height]);
  const dimensions = sewn ? targetSizes([sewn.w, sewn.h]) + ' from listed cuts' :
    status === 'verified' ? design : 'Design size ' + design;
  return `<header class="cg-head">
        <h1>${esc(state.name)} <small>${dimensions}${method ? ' · ' + esc(method) : ''}</small></h1>
        ${note && state.layout?.centre.grids.length ? `<p>${esc(note)}</p>` : ''}
        ${sewn ? `<p>Design size ${design}. ${guide.finishing ? 'Finishing supplies allow for the sewn size.' : ''}</p>` : ''}
        <p>Cut sizes include a ${F(s.seam)} seam allowance. Amounts assume ${cutPlan.formatTarget(s.width)} of usable fabric width.</p>${isCountedIn(guide, 'fatQuarter') ? `
        <p>Fat quarters are counted at ${F(fq.length)} × ${F(fq.width)} usable (they are sold as ${FAT_QUARTER_AS_SOLD}): measure yours before you cut.</p>` : ''}
        ${s.copies > 1 ? `<p>Amounts are for ${s.copies} copies of this design.</p>` : ''}
        <p>These are estimates: check them before you cut.</p>
      </header>`;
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
  const trim = yardage.givesOfRow(row).some((g) => g.trimTo !== null)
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
    const t = rowText(row, guide.settings), changed = changedCountText(row.tick);
    const detailId = changed ? medium.detailId(fabricIndex, rowIndex) : '';
    const label = cutAllocation.borderLabel(row, state);
    const main = label ? t.main + '. ' + label : t.main;
    const id = showRefs ? cutAllocation.reference(fabric, rowIndex) : '';
    const ref = id ? `<b class="cg-ref">${esc(id)}</b>` : '';
    // A list of checkboxes read out of context still needs the fabric's letter and name.
    const name = (id ? id + ' ' + fabric.name : fabricWords(fabric)) + '. ' + main;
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

// A fabric whose rows share their squares (the sharesPrecuts flag of yardage.fabricAmounts) is cut in the order
// yardage fitted its strips in.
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
// Comparison only. The selected plan below is the single source of cutting rows, ticks and yardage.
function methodComparisonHtml(guide) {
  const { choice, groups } = guide.sewing;
  if (isCuttingFirst(choice)) return '<p>Cut from squares makes loose triangles. Choose Sew first to see methods for matching patches. Choose Sew first, trim to size for extra room to square up after pressing.</p>';
  const sections = [];
  for (const g of groups) {
    const methods = cutPlan.sewingAlternatives(g, guide.settings, choice);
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

// Only the screen version is a focus target for a cutting row's Sew first button.
function sewFirstHtml(guide, print) {
  const instructions = sewingInstructions.html(guide);
  if (!instructions) return '';
  return `<section class="cg-sew"${print ? '' : ` id="${SEW_FIRST_ID}"`}>
        <h2${print ? '' : ' tabindex="-1"'}>${SEW_FIRST}</h2>
        ${instructions}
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

function requirementsTotal({ total, counted }) {
  if (!total) return '';
  const label = counted ? 'Quilt top and binding' : 'Quilt top';
  return `<div class="cg-subtotal"><span>${label}</span><strong>${needed(total)}</strong></div>`;
}

// The requirements stay available even if the picture hasn't loaded or can't be drawn.
function pictureHtml(guide, state, swatchStyle, picture, print = false, materials = guideMaterials.summary(guide)) {
  if (!guide.fabrics.length) return '';
  const key = cutAllocation.requirements(state, guide).map(({ fabric: f, roles }) =>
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
          ${requirementsTotal(materials)}
        </figcaption>
      </figure>`;
}

function layoutSections(state, guide, print, picture) {
  if (!guide.fabrics.length || !hasLayout(state)) return '';
  const assembly = assemblyViews.html(state, guide, picture);
  const cuts = allocationViews.html(state, guide, joinText);
  if (print) return assembly + (cuts ? '<section class="cg-allocation"><h2>CUTS BY BLOCK AND FABRIC</h2>' + cuts + '</section>' : '');
  const section = (key, title, body) => body ? `<details class="cg-layout" data-section="${key}"><summary>${title}</summary>${body}</details>` : '';
  return section('assembly', 'Assembly plan', assembly) + section('allocation', 'Cuts by block and fabric', cuts);
}

// A refusal names the last refused HAVE box. The printed header occupies
// the only <thead>, which Chrome repeats on every page.
function guideHtml(guide, state, swatchStyle, options) {
  const { print = false, picture = '', refusal = null } = options || {};
  const head = headerHtml(guide, state, print), outlineOf = outlineFinder(state), sectionOf = print ? printSectionHtml : sectionHtml;
  const materials = guideMaterials.summary(guide);
  const pictured = pictureHtml(guide, state, swatchStyle, picture, print, materials);
  const layout = layoutSections(state, guide, print, picture);
  const body = checksHtml(guide, print) + (guide.fabrics.length
    ? pictured + fabricTableHtml(guide, { print, refusal }, materials) + toBuyHtml(guide.settings, materials) + (print ? '' : layout) + progressHtml(guide, print, options?.canUndoClear) +
      guide.fabrics.map((f) => sectionOf(f, guide, state, swatchStyle, outlineOf)).join('') + sewFirstHtml(guide, print) + advisoriesHtml(guide, print) + (print ? layout : '')
    : '<p class="cg-empty">Add pieces to the quilt to see what to cut.</p>');
  if (!print) return `<div class="cg-page">${head}${body}</div>`;
  return `<table class="cg-print"><thead><tr><td>${head}</td></tr></thead><tbody><tr><td><div class="cg-page">${body}</div></td></tr></tbody></table>`;
}


// ---------------------------------------------------------------- settings
// What a refused value says, worded from the range in cutPlan.settingRanges.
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
  return cutPlan.settingRanges[field].choices.map((v) => '<option value="' + v + '">' + F(v) + '</option>').join('');
}

// The binding fabric list, as [{ value, label, disabled }]: Not chosen (value ''); the quilt's fabrics (those with
// pieces) with their letters, in the guide's order; then the library's other fabrics in library order. A fabric chosen
// only for binding keeps its library place and shows the letter the guide gives it, so choosing never moves an option:
// arrow keys, which choose as they go, reach every fabric in turn. guide: build(state).
function bindingOptions(state, guide) {
  const grain = cutPlan.bindingGrainOf(state.quilt);
  const onPage = new Map(guide.fabrics.filter((f) => f.fabricId !== null).map((f) => [f.fabricId, f]));
  const quiltFabrics = [...onPage.values()].filter((f) => !f.rows.every(isBindingRow));
  const inQuilt = new Set(quiltFabrics.map((f) => f.fabricId));
  const lettered = (f) => (onPage.has(f.id) ? fabricWords({ letter: onPage.get(f.id).letter, name: f.name }) : f.name);
  return [{ value: '', label: 'Not chosen', disabled: false },
    ...quiltFabrics.map((f) => bindingOption(f.fabricId, fabricWords(f), f.amount.unit, grain)),
    ...state.fabrics.filter((f) => !inQuilt.has(f.id)).map((f) => bindingOption(f.id, lettered(f), yardage.unitFor(f), grain))];
}

// A fabric whose unit cannot carry the chosen binding grain (charm/layer cake squares, or jelly roll strips under 45° bias)
// is listed as disabled with a clear reason.
function bindingOption(fabricId, label, unit, grain = 'straight') {
  if (yardage.holdsBinding(unit, grain)) return { value: fabricId, label, disabled: false };
  const why = unit === 'jellyRoll' && grain === 'bias' ? 'too narrow for bias' : 'too short';
  return { value: fabricId, label: label + ' (' + UNIT_WORDS[unit].many + ': ' + why + ')', disabled: true };
}

// raw is the text as typed; "42,5" is refused, never read as 425.
function acceptSetting(field, raw) {
  if (!Object.prototype.hasOwnProperty.call(SETTING_MESSAGES, field)) return { ok: false, message: 'Unknown setting: ' + field };
  const rule = cutPlan.settingRanges[field], text = String(raw).trim(), value = Number(text);
  const valid = text !== '' && Number.isFinite(value) && (rule.choices
    ? rule.choices.includes(value)
    : value >= rule.min && value <= rule.max && (!rule.whole || Number.isInteger(value)));
  return valid ? { ok: true, value } : { ok: false, message: SETTING_MESSAGES[field](rule) };
}


export const cuttingViews = {
  methodComparisonHtml, guideHtml, pictureHtml, settingOptionsHtml, bindingOptions, acceptSetting,
};
