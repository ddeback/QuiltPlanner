/* Public guide controls and rendering. production owns the calculated packet. */

import { cutInstructions } from './cut-instructions.js';
import { cutPlan } from './cut-plan.js';
import { cuttingSvg } from './cutting-svg.js';
import { cuttingTemplates } from './cutting-templates.js';
import { cuttingViews } from './cutting-views.js';
import { guideFields } from './guide-fields.js';
import { guideMaterials } from './guide-materials.js';
import { production } from './production.js';

const { build, rowKey, neededTextByFabric } = production;
const { plural, fileUnit } = guideFields;
const { outlineSvg, stripSvg } = cuttingSvg;
const { templates, templatePages, templatesHtml } = cuttingTemplates;
const { buyText, yardsDown } = guideMaterials;
const { rowText, cutLine, stripLine } = cutInstructions;
const {
  guideHtml,
  pictureHtml,
  settingOptionsHtml,
  bindingOptions,
  acceptSetting,
} = cuttingViews;

const { maxRows: MAX_TICKS } = cutPlan.tickRules;
const TICKS_FULL = 'Ticks are kept for up to ' + MAX_TICKS.toLocaleString('en-GB') + ' rows';

// The quilt's ticks once one row is ticked at count, or unticked (count null). A key no row has now is kept, so a
// setting put back finds its ticks again; past MAX_TICKS those keys are dropped first, in saved order, and when the
// guide's own rows fill every place the tick is refused. guide: build(state). change: { key, count } or
// { clearVisible: true } to remove just the saved ticks matching this guide, including those with changed counts.
// The map is worked on as entries and made by Object.fromEntries, so no key reaches a prototype.
function cutDoneAfter(state, guide, { key, count, clearVisible }) {
  if (!clearVisible && count !== null && !cutPlan.isTick(key, count)) {
    const limit = cutPlan.tickRules.maxCount.toLocaleString('en-GB');
    const message = count > cutPlan.tickRules.maxCount
      ? 'A tick can cover up to ' + limit + ' cuts. Reduce Make to save this tick.'
      : 'This row cannot be saved as a tick.';
    return { ok: false, message };
  }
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
// The most a HAVE box takes, and the most fabrics the quilt keeps an amount for (the format's limits).
const { maxAmount: MAX_ON_HAND_AMOUNT, maxFabrics: MAX_ON_HAND } = cutPlan.onHandRules;
const ON_HAND_REFUSALS = {
  yards: 'On hand: a number such as 1½ or 0.75, up to ' + MAX_ON_HAND_AMOUNT,
  pieces: 'On hand: a whole number, up to ' + MAX_ON_HAND_AMOUNT,
  full: 'On hand: amounts are kept for up to ' + MAX_ON_HAND + ' fabrics',
};
const YARDS_WORD = /\s*(?:yards?|yds?)$/i;
const WHOLE_NUMBER = /^[0-9]+$/;

// What a HAVE box holds, text as typed, for a fabric the guide counts in unit: by the yard a number in a form the size
// boxes read, with or without yd; in pieces a whole number. amount is null for an emptied box.
function acceptOnHand(text, unit) {
  const typed = String(text).trim();
  if (typed === '') return { ok: true, amount: null };
  return unit === 'yd' ? acceptYards(typed) : acceptPieces(typed);
}

// An inch mark is not taken off, so 2″ is refused rather than read as 2 yards.
function acceptYards(typed) {
  const value = cutPlan.readNumber(typed.replace(YARDS_WORD, ''));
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

export const cuttingPage = {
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
