/* Usable stock shared by template orientation and strip allocation. */

import { measurements } from './measurements.js';

// A fat quarter is squared and without selvage. Other precuts are used whole.
// Joins and waste apply only where marked. perPack counts pieces in one pack.
const UNITS = {
  fatQuarter: { width: 20, length: 17.5, joins: true, waste: true, perPack: 0 },
  charm: { width: 5, length: 5, joins: false, waste: false, perPack: 42 },
  layerCake: { width: 10, length: 10, joins: false, waste: false, perPack: 42 },
  jellyRoll: { width: 42, length: 2.5, joins: true, waste: false, perPack: 40 },
};

const precutOf = (unit) => (Object.prototype.hasOwnProperty.call(UNITS, unit) ? UNITS[unit] : null);
const unitFor = (fabric) => (fabric && precutOf(fabric.boughtAs) ? fabric.boughtAs : 'yd');
const usableWidth = (settings, precut) => precut ? Math.min(precut.width, settings.width) : settings.width;
const fitsWidth = (x, W) => x <= W + measurements.EPS;

// A free template may put either side across the fabric. Neither side can be joined.
function fitsTemplate({ cutW, cutH }, settings, unit) {
  const precut = precutOf(unit);
  const width = usableWidth(settings, precut), length = precut?.length ?? Infinity;
  return fitsWidth(cutW, Math.max(width, length)) && fitsWidth(cutH, Math.min(width, length));
}

export const fabricStock = { UNITS, precutOf, unitFor, usableWidth, fitsWidth, fitsTemplate };
