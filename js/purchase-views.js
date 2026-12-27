/* Fabric requirements, on-hand amounts and shopping list for screen and print. */

import { cutPlan } from './cut-plan.js';
import { guideFields } from './guide-fields.js';
import { guideMaterials } from './guide-materials.js';
import { markup } from './markup.js';
import { yardage } from './yardage.js';

const { esc } = markup;
const { WIDE_BACKING_LABEL, nameAfterLetter, fabricWords, BINDING_GRAIN, UNIT_WORDS, F, plural, unitCount, sizes, yards } = guideFields;
const { quantity, figure, needed } = guideMaterials;

// A fabric's letter in its <b class="cg-letter">, so the guide's letters stand in a column, and its name after it.
function letteredNameHtml(f) {
  const rest = nameAfterLetter(f.letter, f.name);
  return `<b class="cg-letter">${esc(f.letter)}</b>${rest ? ' ' + esc(rest) : ''}`;
}

const isCountedIn = (guide, unit) => guide.fabrics.some((f) => f.amount.unit === unit);
const hasButtedJoinedRow = (guide) => guide.fabrics.some((f) => f.rows.some((row) => row.join && !(row.recipe && row.recipe.mitredBorder)));
const hasGivingRow = (guide) => guide.fabrics.some((f) => f.rows.some((row) => row.gives));

// A pack fabric's count is its whole amount, so its cuts show no length.
function cutsUseText(amount) {
  if (amount.unit === 'yd') return F(amount.usedInches);
  if (amount.unit === 'fatQuarter') return F(amount.usedInches) + ' of ' + F(yardage.units.fatQuarter.width) + ' strips';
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
  const s = guide.settings, squaring = F(yardage.squaringInches), units = yardage.units;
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

// CUTS USE excludes the squaring allowance. Binding assigned to a fabric is
// already included in that fabric's cuts and gets its allowance only there.
function bindingLineHtml({ binding: b, counted, stock, bindingInches }) {
  const bias = b.grain === 'bias', name = bias ? 'Binding (45° bias)' : 'Binding';
  const note = bias
    ? plural(stock.squares, 'square') + ' ' + F(stock.squareSide) + ' for ' + F(b.stripWidth) + ' continuous 45° bias tube'
    : BINDING_GRAIN;
  if (counted) return supplyRowHtml('', name, 'counted in ' + fabricWords(counted) + '; ' + note, EMPTY_CELLS_HTML);
  const instructions = bias ? note : plural(b.strips, 'strip') + ' ' + F(b.stripWidth) + '; ' + note;
  const extra = '. Add ' + F(yardage.squaringInches) + ' for squaring, then round up in ⅛ yd steps.';
  return supplyRowHtml('', name, instructions + extra, usedAndNeededCellsHtml(F(bindingInches), yards(b.yards)) + BOX_CELLS_HTML);
}

// finishing.backing holds one best option per fabric width, so no option prints twice; wide backing
// is offered only when it needs fewer yards than the quilter's own width.
function finishingRowsHtml(s, materials) {
  const { backing, batting, wideSaves } = materials;
  if (!backing) return '';
  const { standard: std, wide } = backing;
  const backingNote = plural(std.panels, 'length') + ' of ' + F(std.panelLength) + ', ' + cutPlan.formatTarget(s.width) + ' wide' + fewerBackingText(backing.fewer) +
    (wideSaves ? '; or ' + yards(wide.yards) + ' of ' + WIDE_BACKING_LABEL : '');
  return supplyRowHtml('cg-finishing', 'Backing (' + F(s.backingExtra) + ' extra each side)', backingNote + '. Round up in ¼ yd steps.',
    usedAndNeededCellsHtml(F(std.inches), yards(std.yards)) + BOX_CELLS_HTML) +
    bindingLineHtml(materials) +
    supplyRowHtml('', 'Batting', battingNote(batting), spanningCellHtml(battingNeeded(batting)) + BOX_CELLS_HTML);
}

// ---------------------------------------------------------------- HAVE and BUY
// The id the refusal line has, which a refused HAVE box names in aria-describedby.
const HAVE_MESSAGE_ID = 'cg-have-msg';
const OFFCUTS_TEXT = 'HAVE counts one length of fabric at full width: smaller pieces and offcuts do not add up to yards.';

// The amount on hand as the box shows it: by the yard as the guide writes amounts (1½), in pieces a count.
const haveText = (f) => (f.have === null ? '' : f.amount.unit === 'yd' ? cutPlan.formatEighths(f.have) : String(f.have));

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
function fabricTableHtml(guide, page, materials) {
  const rows = guide.fabrics.map((f) => fabricRowHtml(f, page)).join('');
  return `<table class="cg-table">
        <tr><th scope="col">FABRIC</th><th scope="col" class="num">CUTS USE</th><th scope="col" class="num">NEEDED</th><th scope="col">HAVE</th><th scope="col">BUY</th></tr>
        ${rows}${packRowsHtml(guide)}${finishingRowsHtml(guide.settings, materials)}
      </table>${page.print ? '' : refusalLineHtml(page.refusal)}
      <p class="cg-legend">${legendText(guide)}</p>${isCountedIn(guide, 'yd') ? `
      <p class="cg-legend">${OFFCUTS_TEXT}</p>` : ''}${guide.finishingNote ? `
      <p class="cg-legend">${guide.finishingNote}</p>` : ''}`;
}

// ---------------------------------------------------------------- to buy
// A fabric's line, when it has something to buy, or may have: its letter, its name and BUY's figure.
function fabricBuyLine(f) {
  const label = fabricWords(f) + ': ';
  return label + (f.buy.toBuy > 0 ? figure(f.buy.toBuy, f.amount) : 'may be enough (the amount needed is a minimum)');
}

function finishingBuyLines(settings, { backing, wideSaves, separateBinding, batting }) {
  if (!backing) return [];
  const binding = separateBinding ? ['Binding: ' + yards(separateBinding.yards)] : [];
  const standard = yards(backing.standard.yards) + ' at ' + cutPlan.formatTarget(settings.width) + ' wide' +
    (wideSaves ? ' or ' + yards(backing.wide.yards) + ' of ' + WIDE_BACKING_LABEL : '');
  return ['Backing: ' + standard, ...binding, 'Batting: ' + battingNeeded(batting)];
}

// What is left to buy, on screen and on paper.
function toBuyHtml(settings, materials) {
  const fabricLines = materials.toBuy.map(fabricBuyLine), lines = [...fabricLines, ...finishingBuyLines(settings, materials)];
  return `<section class="cg-buy">
        <h2>TO BUY</h2>
        <p>A fabric with nothing under HAVE is counted in full.</p>${fabricLines.length ? '' : `
        <p>You have enough of every fabric.</p>`}${lines.length ? `
        <ul>${lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
      </section>`;
}

export const purchaseViews = { letteredNameHtml, isCountedIn, fabricTableHtml, toBuyHtml };
