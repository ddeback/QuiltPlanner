/* Translate assigned cuts and sewing batches into the quilter's allocation table. */

import { cutAllocation } from './cut-allocation.js';
import { guideFields } from './guide-fields.js';
import { markup as markupApi } from './markup.js';
import { yardage } from './yardage.js';

const { html: markup } = markupApi;
const { F, plural, sizes, yards, unitCount, cutSizeText, isBindingRow } = guideFields;
const quantity = (n, unit) => unit === 'yd' ? yards(n) : unitCount(n, unit);
const { patches, join } = guideFields;

function supply({ amount, have, buy, sharesPrecuts }) {
  const need = (amount.atLeast ? 'at least ' : '') + quantity(amount.value, amount.unit);
  return join([
    amount.unit === 'yd' && F(amount.usedInches) + ' in strips',
    'Need ' + need, sharesPrecuts && 'Shared precuts',
    have !== null && quantity(have, amount.unit) + ' on hand',
    have !== null && (buy.toBuy > 0 ? 'Buy ' : '') + buy.text,
  ]);
}

function cut(row) {
  if (isBindingRow(row)) return plural(row.cuts, row.bindingGrain === 'bias' ? 'square' : 'strip') + ' at ' + F(row.stripHeight);
  const r = row.recipe;
  if (r.kind === 'template') return patches(row.cuts) + ' by template (' + r.name + ')';
  if (r.kind === 'strip') return plural(row.cuts, r.name) + ' from ' + F(row.stripHeight) + ' strips';
  const name = yardage.cutName(r);
  return plural(row.cuts, name) + ' at ' + cutSizeText(name, r.cutW, r.cutH, row.directional);
}

const units = {
  triangleSquares: ['triangle square'], hourglasses: ['hourglass', 'hourglasses'],
  threeFabricHourglasses: ['hourglass', 'hourglasses'], geese: ['flying goose', 'flying geese'], corners: ['corner unit'],
};

function partners(sewn) {
  return sewn.partners.map((p) => {
    const count = sewn.partners.length > 1 ? p.squares + ' ' : '';
    return count + 'with ' + [p.letter, p.withLetter].filter(Boolean).join(' + ');
  }).join(', ');
}

function notes({ source: row, takes }, joinText) {
  return join([
    row.tooBig && 'Too wide. Check before cutting.',
    row.join && (joinText ? joinText(row) : 'Joined'), row.reversed && 'Reversed',
    takes && takes.cuts + ' from ' + takes.from + ' strip ends',
    row.recipe?.kind === 'square-cut' && plural(row.count, 'triangle') + (row.spare ? ' + ' + row.spare + ' spare' : ''),
    row.sewn && 'Sew first ' + partners(row.sewn),
  ]);
}

function rowHtml(line, joinText) {
  const row = line.source;
  const destination = isBindingRow(row) ? (row.bindingGrain === 'bias' ? 'Bias binding' : 'Binding')
    : join(line.allocations.map((a) => join([a.count + ' for ' + a.name, a.position])));
  const detail = notes(line, joinText);
  return markup`<tr><th scope="row">${line.ref} · ${cut(row)}</th>
      <td>${destination}${detail && markup` <small>${detail}</small>`}</td></tr>`;
}

function fabricHtml(f, joinText) {
  const label = guideFields.fabricWords(f);
  return markup`<section class="ca-fabric"><h3>${label} · ${patches(f.count)}</h3>
      <p class="ca-total">${supply(f)}</p>
      <table class="ca-table" aria-label="${label}"><tbody>
        <tr><th scope="col">Cut</th><th scope="col">Where it goes</th></tr>
        ${f.rows.map((line) => rowHtml(line, joinText))}</tbody></table></section>`;
}

function html(state, guide, joinText) {
  if (!guide.fabrics.length) return '';
  const { count, copies, fabrics, groups } = guide.allocations || cutAllocation.build(state, guide);
  const spares = groups.filter((g) => g.spare).map((g) =>
    plural(g.spare, ...units[g.set]) + ' finishing at ' + sizes(g.finished) + ' (' + g.fabrics.map((f) => f.letter).join(' + ') + ')');
  return String(markup`<div class="ca-section">
      <p class="ca-intro">${patches(count)}${copies > 1 && ' for ' + copies + ' copies'} in cutting guide order.
        The right column counts patches in the quilt. Shared cuts are included once.</p>
      ${fabrics.map((f) => fabricHtml(f, joinText))}
      ${spares.length > 0 && markup`<p class="ca-total">Spare units from sewing first · ${join(spares)}</p>`}
    </div>`);
}

export const allocationViews = { html };
