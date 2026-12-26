/* Buying amounts shared by the guide, its shopping list and layout previews.
 * The same planned rows supply NEEDED and BUY, even when the unit changes. */
(function (Q) {
  'use strict';

  const { EPS, fileUnit, isBindingRow, unitCount, yards } = Q.guideFields;
  const EIGHTH_YARD = 1 / 8;
  const quantity = (value, unit) => (unit === 'yd' ? yards(value) : unitCount(value, unit));
  // An amount to get, with "at least" when the amount needed is a minimum.
  const figure = (value, amount) => (amount.atLeast ? 'at least ' : '') + quantity(value, amount.unit);
  const needed = (amount) => figure(amount.value, amount);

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

  // Both ways of making the quilt must account for stock using their own strips and buying unit.
  function purchases(planned, settings, quilt) {
    return Q.yardage.fabricAmounts(planned, settings).map((g) => {
      const have = onHandOf(quilt, g.fabricId, g.amount.unit);
      return { ...g, have, buy: buyText(g.amount, have, g.rows, settings) };
    });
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

  function finishing(state, settings, fabrics, measured) {
    const finishingNote = settings.copies > 1
      ? 'Backing, binding and batting are left out: the guide can\'t tell how the ' + settings.copies + ' copies will be set together.'
      : '';
    // The fabric whose section holds the binding row: the supplies table's Binding line reads this, never the saved choice.
    const bound = fabrics.find((f) => f.rows.some(isBindingRow));
    return {
      bindingFabricId: bound ? bound.fabricId : null, packs: packTotals(fabrics),
      finishing: Q.yardage.finishing(state, settings, measured), finishingNote
    };
  }

  // A pack and a length of yardage cannot be added. Binding already assigned
  // to a fabric counts in its amount once, even for continuous bias binding.
  function summary(guide) {
    const { fabrics, finishing, bindingFabricId } = guide;
    const counted = bindingFabricId === null ? undefined : fabrics.find((f) => f.fabricId === bindingFabricId);
    const row = counted?.rows.find(isBindingRow);
    const binding = finishing?.binding;
    const backing = finishing?.backing;
    const total = fabrics.every((f) => f.amount.unit === 'yd') ? {
      unit: 'yd',
      value: fabrics.reduce((sum, f) => sum + f.amount.value, 0),
      atLeast: fabrics.some((f) => f.amount.atLeast),
    } : null;
    return {
      total, counted, binding,
      stock: row?.bindingGrain === 'bias' ? row : binding,
      bindingInches: binding && (binding.grain === 'bias' ? binding.lengthUsed : binding.strips * binding.stripWidth),
      separateBinding: counted ? undefined : binding,
      backing,
      wideSaves: backing && backing.wide.yards < backing.standard.yards,
      batting: finishing?.batting,
      toBuy: fabrics.filter((f) => f.buy.toBuy > 0 || (f.amount.atLeast && f.have !== null)),
    };
  }

  // Compare full requirements, before subtracting stock. Show both backing
  // widths separately so a change to either option is visible in the preview.
  function requirements(guide) {
    const { separateBinding, backing } = summary(guide);
    const rows = new Map(guide.fabrics.map((f) => [f.fabricId === null ? null : 'fabric:' + f.fabricId, [f.name, needed(f.amount)]]));
    const extra = (name, value) => {
      if (Number.isFinite(value)) rows.set(name, [name, needed({ unit: 'yd', value })]);
    };
    extra('Binding', separateBinding?.yards);
    extra('Standard backing', backing?.standard.yards);
    extra('Wide backing', backing?.wide.yards);
    return rows;
  }

  Q.guideMaterials = { purchases, buyText, yardsDown, finishing, summary, requirements, quantity, figure, needed };
})((globalThis.Q = globalThis.Q || {}));
