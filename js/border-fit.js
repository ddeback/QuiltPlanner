/* The seam lines of each finished layer are the starting dimensions for
 * the next. Use pressed pieces here, including the ends of plain borders. */
import { cutPlan } from './cut-plan.js';
import { laying } from './laying.js';
import { layout } from './layout.js';
import { measurements } from './measurements.js';

const near = measurements.sameJoin;
const { finished, calculated } = measurements;
const format = cutPlan.formatTarget;

// Each pieced run fits between two independent corner squares. Locate
// its expected sewing lines from the inner layer, before rounding the view.
function runFrames({ centre, borders }) {
  const sizes = laying.borderSizes({ centre, borders });
  let left = 0, top = 0;
  const frames = [];
  for (let i = borders.length - 1; i >= 0; i--) {
    const border = borders[i], depth = border.width;
    left += depth;
    top += laying.borderWidth(border, 'y');
    if (!border.pattern) continue;
    const { width, height } = sizes[i];
    frames[i] = {
      top: { left, top: top - depth, width, height: depth },
      bottom: { left, top: top + height, width, height: depth },
      left: { left: left - depth, top, width: depth, height },
      right: { left: left + width, top, width: depth, height },
    };
  }
  return frames;
}

function warning(text, ids, pieces) {
  return { kind: 'sizeDrift', level: 'warn', text, pieceIds: ids,
    fabricIds: [...new Set(ids.map(id => pieces.get(id).fabricId))] };
}

// A mitre has tails, so only its pressed width determines the extension.
// The template, when used, follows the original sewing line.
function mitres(state, rows, seam, pieces) {
  const widths = new Map(), fixed = new Map(), slots = layout.slotsByPiece(state);
  for (const { recipe, pieceIds } of rows) {
    if (!recipe.mitredBorder && recipe.kind !== 'template') continue;
    for (const id of pieceIds) {
      const slot = slots.get(id);
      if (slot?.kind !== 'border') continue;
      const border = state.layout.borders[slot.border];
      if (!border.mitred) continue;
      const actual = recipe.kind === 'template' ? border.width :
        finished(Math.min(...(recipe.trimTo || [recipe.cutW, recipe.cutH])), seam);
      if (!near(actual, border.width)) return { mismatch: warning('The mitred border would finish ' +
        format(actual) + ' wide. The target is ' + format(border.width) +
        '. Check the strip width before sewing.', [id], pieces) };
      widths.set(id, actual);
      if (recipe.kind === 'template') fixed.set(id, slot.side);
    }
  }
  return { widths, fixed };
}

function plainLayer(items, inner, seam) {
  const sides = new Map(items.map(unit => [unit.slot.side, unit]));
  const left = sides.get('left'), right = sides.get('right'), top = sides.get('top'), bottom = sides.get('bottom');
  if (!left || !right || !top || !bottom || items.length !== 4) return;
  const width = finished(left.width, seam), endWidth = finished(top.height, seam);
  const across = calculated(inner.width + 2 * width);
  if (!near(width, finished(right.width, seam)) || !near(endWidth, finished(bottom.height, seam)) ||
      ![left, right].every(u => near(finished(u.height, seam), inner.height)) ||
      ![top, bottom].every(u => near(finished(u.width, seam), across))) return;
  return { width, endWidth };
}

// A fixed template has marked corners. A pieced run has a fixed number
// of repeats. Neither can be shortened using the tails of a plain mitre.
function fixedMismatch(border, ids, fixed, target, inner) {
  const tooWide = !near(inner.width, target.width), tooTall = !near(inner.height, target.height);
  if (!tooWide && !tooTall) return false;
  if (border.pattern) return true;
  return border.mitred && ids.some(id => {
    const side = fixed.get(id);
    return side && (side === 'top' || side === 'bottom' ? tooWide : tooTall);
  });
}

// Return measured extensions, an explanation of a conflict, or incomplete
// evidence. Never borrow a missing dimension from the outside drawing.
function extensions(border, items, ids, inner, target, context) {
  const { widths, fixed, seam, pieces, number } = context;
  const problem = text => ({ mismatch: warning(text, ids, pieces) });
  if (fixedMismatch(border, ids, fixed, target, inner))
    return problem('The fixed sewing lines of border ' + number +
      ' do not fit the pressed inner layer. Check the inner border widths before cutting.');
  if (border.mitred) {
    if (ids.length !== 4 || !ids.every(id => widths.has(id))) return { incomplete: true };
    const width = widths.get(ids[0]);
    return { width, endWidth: width };
  }
  if (!border.pattern) {
    if (items.length !== 4) return { incomplete: true };
    return plainLayer(items, inner, seam) || problem('The strips for border ' + number +
      ' do not fit the pressed inner layer. Check their lengths before sewing.');
  }
  // Edge fit already checks the runs between corners. Also check each
  // pressed repeat’s depth and the corner squares against the band.
  if (items.reduce((n, u) => n + u.ids.length, 0) !== ids.length) return { incomplete: true };
  // A cut and a misplaced or undersized corner can agree with each
  // other while leaving a gap between the adjoining runs.
  for (const { slot, box } of items) if (slot.role === 'corner') {
    const { left, top } = slot.box;
    if (!near(box.minX, left) || !near(box.minY, top) ||
        !near(box.maxX, left + border.width) || !near(box.maxY, top + border.width)) return { incomplete: true };
  }
  if (items.some(u => !near(finished(u.width, seam), u.box.w) || !near(finished(u.height, seam), u.box.h)))
    return problem('Check the pressed pieces and corners of border ' + number + '. They do not match the drawn band.');
  return { width: border.width, endWidth: border.width };
}

function measure(state, rows, seam, units, pieces) {
  if (!state.layout?.borders?.length) return {};
  const { borders, centre } = state.layout;
  const { widths, fixed, mismatch } = mitres(state, rows, seam, pieces);
  if (mismatch) return { mismatch };
  const targets = laying.borderSizes(state.layout);
  const groups = borders.map(() => []);
  for (const unit of units) if (unit.slot?.kind === 'border') groups[unit.slot.border].push(unit);
  const layers = [];
  let inner = centre, drift;
  for (const [index, border] of borders.entries()) {
    const items = groups[index], ids = Object.values(border.own).map(s => s.id);
    const result = extensions(border, items, ids, inner, targets[index], { widths, fixed, seam, pieces, number: index + 1 });
    if (result.incomplete || result.mismatch) return result;
    const { width, endWidth } = result;
    inner = { width: calculated(inner.width + 2 * width), height: calculated(inner.height + 2 * endWidth) };
    layers.push({ width, endWidth, outer: inner });
    // Small errors accumulate even when each strip alone is within tolerance.
    const target = targets[index + 1];
    if (!near(inner.width, target.width) || !near(inner.height, target.height) ||
        !near(width, border.width) || !near(endWidth, border.endWidth ?? border.width)) {
      drift ??= warning('Border ' + (index + 1) + ' finishes with ' + format(width) + ' sides and ' +
        format(endWidth) + ' ends. Check the finished size before cutting.', ids, pieces);
    }
  }
  return { layers, mismatch: drift };
}

export const borderFit = { measure, runFrames };
