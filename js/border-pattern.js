/* A pieced border has four square corner blocks. Work in a strip running
 * left to right along the top, then turn it round the other three edges.
 * Each entry is a cuttable layout shape in the border's own frame. */

import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';

// Each pattern owns its pitch, patch count and one repeat in local
// coordinates. The edge loop handles turning, placement and stable slot ids.
const styles = {
  sawtooth: {
    name: 'Sawtooth', choice: 'Sawtooth (half-square triangles)', unitName: 'half-square triangle units',
    pitch: 1, parts: 2,
    lay(patch, unit, reverse) {
      const half = unit / 2;
      patch('primary', 'hst', { size: unit }, half, half, reverse ? 90 : 0);
      patch('secondary', 'hst', { size: unit }, half, half, reverse ? 270 : 180);
    },
  },
  geese: {
    name: 'Flying geese', unitName: 'flying geese',
    pitch: 2, parts: 3,
    lay(patch, unit, reverse) {
      const half = unit / 2;
      patch('primary', 'qst', { size: 2 * unit }, unit, half, reverse ? 180 : 0);
      patch('secondary', 'hst', { size: unit }, half, half, reverse ? 0 : 270);
      patch('secondary', 'hst', { size: unit }, unit + half, half, reverse ? 90 : 180);
    },
  },
  checkerboard: {
    name: 'Checkerboard', unitName: 'pairs of squares',
    pitch: 0.5, parts: 2,
    lay(patch, unit, reverse, index) {
      const first = startsWithPrimary(index, reverse), half = unit / 2;
      patch(first ? 'primary' : 'secondary', 'square', { size: half }, half / 2, half / 2);
      patch(first ? 'secondary' : 'primary', 'square', { size: half }, half / 2, unit - half / 2);
    },
  },
  keys: {
    name: 'Piano keys', unitName: 'keys',
    pitch: 0.5, parts: 1,
    lay(patch, unit, reverse, index) {
      const role = startsWithPrimary(index, reverse) ? 'primary' : 'secondary';
      patch(role, 'rectangle', { w: unit, h: unit / 2 }, unit / 4, unit / 2, 90);
    },
  },
  diamond: {
    name: 'Square in a square', unitName: 'square-in-a-square units',
    pitch: 1, parts: 5,
    lay(patch, unit, reverse) {
      // Keep the irrational side in the pose to avoid accumulating gaps.
      const half = unit / 2, near = half / 2, far = unit - near;
      patch('primary', 'square', { size: unit }, half, half, reverse ? -45 : 45, Math.SQRT1_2);
      patch('secondary', 'hst', { size: half }, near, near, 0);
      patch('secondary', 'hst', { size: half }, far, near, 90);
      patch('secondary', 'hst', { size: half }, far, far, 180);
      patch('secondary', 'hst', { size: half }, near, far, 270);
    },
  },
};
const startsWithPrimary = (index, reverse) => (index % 2 === 0) !== reverse;
const directions = ['clockwise', 'counterclockwise'];
// The turn from a run laid with its outside edge up to its quilt position.
const edgeTurn = Object.freeze({ top: 0, right: 90, bottom: 180, left: 270 });
const limit = 5000;
const F = cutPlan.formatTarget;

// Work out counts and fit without making any shapes. An incomplete repeat
// cannot be silently stretched, clipped or rounded to a full unit.
function describe(width, height, unit, pattern) {
  if (typeof pattern?.style !== 'string' || !Object.hasOwn(styles, pattern.style) || !directions.includes(pattern.direction))
    return { ok: false, message: 'Choose a border pattern and direction.' };
  if (![width, height, unit].every((v) => Number.isFinite(v) && v > 0))
    return { ok: false, message: 'Choose positive measurements for the centre and border.' };
  const style = styles[pattern.style], pitch = style.pitch * unit;
  const notes = [];
  function fit(length, edges) {
    const n = Math.round(length / pitch);
    if (n > 0 && Math.abs(length - n * pitch) <= 1e-9) return n;
    const whole = Math.floor(length / pitch), rest = length - whole * pitch;
    notes.push(edges + ' have ' + F(rest) + ' left over. Add ' + F(pitch - rest) + ' for another full unit.');
    return whole;
  }
  const across = fit(width, 'Top and bottom'), down = fit(height, 'Left and right sides');
  const count = 4 + 2 * (across + down) * style.parts;
  const facts = { across, down, pitch, count };
  if (count > limit) return { ...facts, ok: false, message: 'Use larger units to keep the border within 5,000 patches.' };
  if (notes.length) return { ...facts, ok: false, message: notes.join(' ') };
  return { ...facts, ok: true };
}

function entries(width, height, unit, pattern) {
  const fit = describe(width, height, unit, pattern);
  if (!fit.ok) return [];
  const { across, down, pitch } = fit, reverse = pattern.direction === 'counterclockwise';
  const fullW = width + 2 * unit, fullH = height + 2 * unit, half = unit / 2;
  const patches = [], { lay } = styles[pattern.style];
  function add(key, role, type, params, x, y, rotation, scale = 1) {
    const shape = { type, params, word: 'Border' };
    const pose = { x, y, rotation: geo.normAngle(rotation), flipX: 1, flipY: 1, scale };
    patches.push([key, { shape, pose, role }]);
  }

  // Positive u runs clockwise along the edge. Positive v goes inward.
  function edge(name, length, position) {
    for (let i = 0; i < length; i++) {
      let part = 0;
      const patch = (role, type, params, u, v, angle = 0, scale = 1) => {
        const [x, y] = position(unit + i * pitch + u, v);
        add(name + ':' + i + ':' + part++, role, type, params, x, y, edgeTurn[name] + angle, scale);
      };
      lay(patch, unit, reverse, i);
    }
  }
  edge('top', across, (u, v) => [u, v]);
  edge('right', down, (u, v) => [fullW - v, u]);
  edge('bottom', across, (u, v) => [fullW - u, fullH - v]);
  edge('left', down, (u, v) => [v, fullH - u]);
  for (const [key, x, y] of [['topLeft', half, half], ['topRight', fullW - half, half],
    ['bottomRight', fullW - half, fullH - half], ['bottomLeft', half, fullH - half]]) {
    add(key, 'corner', 'square', { size: unit }, x, y, 0);
  }
  return patches;
}

// The picker and packet use the same list as the layout validator.
// Keep placement functions private to this module.
const labels = Object.freeze(Object.fromEntries(Object.entries(styles).map(
  ([key, { name, choice = name, unitName }]) => [key, Object.freeze({ name, choice, unitName })]
)));
export const borderPattern = { describe, entries, edgeTurn, labels };
