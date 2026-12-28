/* Fabric labels, ruler text, placed outlines and allocations shared by
 * production and the on-screen and printed packet. No rendering. */

import { cutPlan } from './cut-plan.js';
import { geo } from './geometry.js';
import { yardage } from './yardage.js';

const BINDING_GRAIN = 'cut straight across the fabric, not on the bias';
const NO_FABRIC_LETTER = '–';
const NO_FABRIC_NAME = 'No fabric yet';
const EPS = cutPlan.tolerance;
// yardage sizes wide backing at 106″ usable; the bolt is sold as 108″.
const WIDE_BACKING_LABEL = '108″ wide backing';
// yardage plans a fat quarter at its usable size; it is sold as half a yard cut in half across the bolt.
const FAT_QUARTER_AS_SOLD = '18″ × 21″ or 22″';
// The words for each unit of yardage.units: one and many of it, one with its article, and the name its pack line
// starts with ('' where no packs are counted). A count never sits straight before a size: "8 10″ squares" reads as 810.
const UNIT_WORDS = {
  fatQuarter: { one: 'fat quarter', many: 'fat quarters', withArticle: 'a fat quarter', packName: '' },
  charm: { one: 'charm square', many: 'charm squares', withArticle: 'a charm square', packName: 'Charm packs' },
  layerCake: { one: 'layer cake square', many: 'layer cake squares', withArticle: 'a layer cake square', packName: 'Layer cakes' },
  jellyRoll: { one: 'jelly roll strip', many: 'jelly roll strips', withArticle: 'a jelly roll strip', packName: 'Jelly rolls' },
};
// Whether a unit is charm or layer cake squares; the rule lives in yardage.
const { isPrecutSquare } = yardage;
// The guide counts a fabric by the yard in 'yd'; the quilt file names that unit 'yard', as a fabric's boughtAs does.
const fileUnit = (unit) => (unit === 'yd' ? 'yard' : unit);

// A fabric's name without the copy of its letter a pattern's key puts before it: B Navy, lettered B, is Navy (and a
// name that is the letter alone is nothing). Case-sensitive, and only the fabric's own letter: b Navy, Bravo and A Navy,
// lettered B, are left as they are, and so is a name that is no string (a quilt file's names are not repaired).
function nameAfterLetter(letter, name) {
  if (typeof name !== 'string') return name;
  if (name === letter) return '';
  return name.startsWith(letter + ' ') ? name.slice(letter.length + 1) : name;
}

// A fabric in the guide's words: its letter, then its name after it.
function fabricWords(f) {
  const rest = nameAfterLetter(f.letter, f.name);
  return rest ? f.letter + ' ' + rest : f.letter;
}

const F = (x) => cutPlan.formatInches(x);
// F reads to the nearest eighth, so a finer margin such as 0.0625 is written as a ruler fraction: '1⁄16″'.
const unitFraction = (x) => '1⁄' + Math.round(1 / x) + '″';
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const andList = (items) => (items.length === 1 ? items[0] : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]);
const unitCount = (n, unit) => plural(n, UNIT_WORDS[unit].one, UNIT_WORDS[unit].many);
const sizes = (list) => list.map(F).join(' × ');
// Trim targets and sewn checkpoints can fall between eighth-inch ruler marks.
const targetSizes = (list) => list.map(cutPlan.formatTarget).join(' × ');
const yards = (x) => cutPlan.formatYards(x);
const isFlipped = (piece) => cutPlan.isFlipped(piece);
// The plan's odd-size rule, for naming which strip measure is off the ruler.
const offRuler = (cut, exact) => cutPlan.overCut(cut, exact);

// 0 -> A, 25 -> Z, 26 -> AA, 27 -> AB.
function letterFor(index) {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// ---------------------------------------------------------------- data
// The binding, planned as a row of the fabric chosen for it (yardage.bindingRow), has no recipe and no piece.
const isBindingRow = (row) => row.binding === true;
const isSewnRow = (row) => !isBindingRow(row) && !!row.recipe.sewn;
const isTemplateRow = (row) => !isBindingRow(row) && row.flags.template;
const rowPieces = (rows) => rows.reduce((n, r) => n + r.pieceIds.length, 0);
const fabricsById = (state) => new Map(state.fabrics.map((f) => [f.id, f]));

// Each piece of the quilt by id, with its shape and fabric: { piece, shape, fabric }.
function placedPieces(state, fabrics = fabricsById(state)) {
  const shapes = new Map(state.shapes.map((sh) => [sh.id, sh]));
  return new Map(state.pieces.map((piece) => [piece.id, { piece, shape: shapes.get(piece.shapeId), fabric: fabrics.get(piece.fabricId) }]));
}

function pieceOutlineInPrint(piece, shape, fabric) {
  const clean = shape && cutPlan.cleanOutline(shape.points, geo.pieceScale(piece));
  if (!clean) return null;
  return cutPlan.outlineInPrint(
    clean, geo.pieceScale(piece), cutPlan.flipSign(piece.flipX), cutPlan.flipSign(piece.flipY),
    cutPlan.fillRotationFor(piece, fabric)
  );
}

// The last strip holds only the remaining cuts after accounting for saved ends.
const { cutsInLastStrip } = yardage;

// One band for each run of identical strips, including a partially used end
// within a run of full strips. Split at changes in use, never once per copy.
// The receiving row reads these same segments for its subcut instructions.
function bandsOf(row) {
  const all = yardage.givesOfRow(row), last = cutsInLastStrip(row);
  const full = last < row.perStrip ? row.strips - 1 : row.strips;
  const edges = new Set([0, full]);
  for (const g of all) {
    if (!g.fullEnds) continue;
    const first = g.fullStart || 0, end = first + g.fullEnds;
    edges.add(first);
    edges.add(end);
    if (g.cuts - g.lastEnd < g.fullEnds * g.perFullEnd) edges.add(end - 1);
  }
  const stops = [...edges].sort((a, b) => a - b);
  const bands = stops.slice(0, -1).map((k, i) => {
    const segments = [];
    for (const g of all) {
      const offset = k - (g.fullStart || 0);
      if (offset < 0 || offset >= g.fullEnds) continue;
      const given = Math.min(g.perFullEnd, g.cuts - g.lastEnd - offset * g.perFullEnd);
      segments.push({ g, given, from: row.width - g.endW });
    }
    return { first: k + 1, repeat: stops[i + 1] - k, own: row.perStrip, segments };
  });
  if (full < row.strips) {
    const segments = all.filter((g) => g.lastEnd > 0)
      .map((g) => ({ g, given: g.lastEnd, from: row.width - g.lastEndW }));
    bands.push({ first: row.strips, repeat: 1, own: last, segments });
  }
  return bands;
}

// The slanted drawing supplies the lean in both the strip instructions
// and the picture. On directional fabric this also distinguishes the cuts.
function stripLean(row) {
  if (row.recipe.shapeType !== 'parallelogram') return null;
  return row.firstFlipped ? 'left' : 'right';
}

// Formatted cut size for a square or rectangle (longer side first unless directional, which keeps print-space order).
function cutSizeText(name, cutW, cutH, directional) {
  if (name === 'square') return F(cutW);
  return directional ? F(cutW) + ' × ' + F(cutH) : F(Math.max(cutW, cutH)) + ' × ' + F(Math.min(cutW, cutH));
}
function templateSize(recipe) {
  if (!recipe.measures.length) return 'finished size ' + targetSizes(recipe.finished);
  return recipe.measures.map(([label, value, isInteger, unit]) =>
    label + ' ' + (unit === 'deg' ? value + '°' : isInteger ? value : cutPlan.formatTarget(value))).join(', ');
}

const patches = (n) => plural(n, 'patch', 'patches');
const join = (parts) => parts.filter(Boolean).join(' · ');

export const guideFields = {
  patches, join,
  BINDING_GRAIN,
  stripLean,
  cutSizeText,
  templateSize,
  NO_FABRIC_LETTER,
  NO_FABRIC_NAME,
  EPS,
  WIDE_BACKING_LABEL,
  FAT_QUARTER_AS_SOLD,
  UNIT_WORDS,
  isPrecutSquare,
  fileUnit,
  F,
  unitFraction,
  plural,
  andList,
  unitCount,
  sizes,
  targetSizes,
  yards,
  isFlipped,
  offRuler,
  letterFor,
  nameAfterLetter,
  fabricWords,
  isBindingRow,
  isSewnRow,
  isTemplateRow,
  rowPieces,
  fabricsById,
  placedPieces,
  pieceOutlineInPrint,
  bandsOf,
};
