/* Import a quilt pattern from an image: line a grid up with the quilt, classify every grid
 * square (plain, half-square triangle, quarter-square triangle, halves, four-patch and their
 * mixes), reduce the colours to a palette and turn the result into pieces and solid fabrics.
 *
 * Each grid square is divided into 8 "atoms" — the triangles you get by cutting a square along
 * both diagonals and both midlines, numbered clockwise from the left edge's upper half:
 *
 *        1 | 2
 *     0  \ | /  3
 *     ----\|/----
 *     7   /|\   4
 *        / | \
 *        6 | 5
 *
 * Every supported cut of a square is a set of regions made of whole atoms, which lets us score
 * all the cuts from one pass over the pixels. */

import { editor } from './editor.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
import { markup } from './markup.js';
import { patchLibrary } from './patch-library.js';
import { quiltEdits } from './quilt-edits.js';
import { sameValue } from './record-values.js';
import { store } from './store.js';
import { ui as uiApi } from './ui.js';

const $ = (sel) => document.querySelector(sel);
const { html } = markup;
const { svgElement: el } = uiApi;
const SAMPLES = 16; // samples per grid-square edge
const EDGE = 0.1; // fraction of a square ignored next to cut lines (seams, outlines)

// Cuts of a square, as lists of atom regions.
const MODELS = [
  { name: 'square', family: 'any', regions: [[0, 1, 2, 3, 4, 5, 6, 7]] },
  { name: 'half-v', family: 'split', regions: [[6, 7, 0, 1], [2, 3, 4, 5]] },
  { name: 'half-h', family: 'split', regions: [[0, 1, 2, 3], [4, 5, 6, 7]] },
  { name: 'hst-a', family: 'tri', regions: [[1, 2, 3, 4], [5, 6, 7, 0]] },
  { name: 'hst-b', family: 'tri', regions: [[7, 0, 1, 2], [3, 4, 5, 6]] },
  { name: 'four', family: 'split', regions: [[0, 1], [2, 3], [4, 5], [6, 7]] },
  { name: 'qst', family: 'tri', regions: [[1, 2], [3, 4], [5, 6], [7, 0]] },
];

// ------------------------------------------------------------------ colour helpers
function srgbToLab(r, g, b) {
  const lin = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const greys = [[0.9, 'White'], [0.75, 'Light grey'], [0.4, 'Grey'], [0.15, 'Dark grey']];
const hues = [[15, 'Red'], [40, 'Orange'], [65, 'Yellow'], [160, 'Green'], [195, 'Teal'], [255, 'Blue'], [290, 'Purple'], [340, 'Pink'], [360, 'Red']];

function hue(r, g, b, max, range) {
  const sector = max === r ? ((g - b) / range) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return (sector * 60 + 360) % 360;
}

// A friendly name like "Dark blue" for a colour.
function colourName([r, g, b]) {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  if (s < 0.12 || l > 0.95 || l < 0.08) return greys.find(([limit]) => l > limit)?.[1] ?? 'Black';

  const h = hue(r / 255, g / 255, b / 255, max, max - min);
  let name = hues.find(([lim]) => h < lim)[1];
  if (name === 'Orange' && l < 0.35) name = 'Brown';
  if (name === 'Yellow' && s < 0.5 && l > 0.7) name = 'Cream';
  if (name === 'Blue' && l < 0.3) return 'Navy';
  if (l < 0.3) return 'Dark ' + name.toLowerCase();
  if (l > 0.75) return 'Light ' + name.toLowerCase();
  return name;
}

// ------------------------------------------------------------------ grid detection
// Find the quilt inside the image (trim a plain border) and guess the number of columns/rows.
function detectGrid(data, w, h) {
  const px = (x, y) => {
    const i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  // Background = median colour around the border, if the border is mostly that colour.
  const border = [];
  for (let x = 0; x < w; x += 2) border.push(px(x, 0), px(x, 1), px(x, h - 1), px(x, h - 2));
  for (let y = 0; y < h; y += 2) border.push(px(0, y), px(1, y), px(w - 1, y), px(w - 2, y));
  const median = (arr) => arr.slice().sort((a, b) => a - b)[arr.length >> 1];
  const bg = [0, 1, 2].map((c) => median(border.map((p) => p[c])));
  const diff = (c) => Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]);
  const spread = median(border.map(diff));
  const tol = Math.max(48, spread * 3);
  let crop = { x: 0, y: 0, w, h };
  if (border.filter((c) => diff(c) < tol).length > border.length * 0.6) {
    const colHit = new Array(w).fill(0), rowHit = new Array(h).fill(0);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (diff(px(x, y)) > tol) {
          colHit[x]++;
          rowHit[y]++;
        }
      }
    }
    const first = (arr, n) => arr.findIndex((v) => v > n * 0.15);
    const last = (arr, n) => arr.length - 1 - [...arr].reverse().findIndex((v) => v > n * 0.15);
    const x0 = first(colHit, h), x1 = last(colHit, h), y0 = first(rowHit, w), y1 = last(rowHit, w);
    if (x0 >= 0 && y0 >= 0 && (x1 - x0) * (y1 - y0) > w * h * 0.15) {
      crop = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }
  }

  // Edge-strength profiles along x and y inside the crop.
  const lum = (x, y) => {
    const i = (y * w + x) * 4;
    return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  };
  const profX = new Float32Array(crop.w), profY = new Float32Array(crop.h);
  for (let y = crop.y; y < crop.y + crop.h - 1; y++) {
    for (let x = crop.x; x < crop.x + crop.w - 1; x++) {
      const l = lum(x, y);
      profX[x - crop.x] += Math.abs(lum(x + 1, y) - l);
      profY[y - crop.y] += Math.abs(lum(x, y + 1) - l);
    }
  }
  const cx = lineScores(profX), cy = lineScores(profY);
  let cols = bestCount(cx), rows = bestCount(cy);
  // Quilt grids are nearly always square: if square cells fit the edges almost as well, use them.
  const squareFit = (scores, count) => {
    const s = scores.find((e) => e[0] === count);
    const best = Math.max(...scores.map((e) => e[1]));
    return s && s[1] >= best * 0.7;
  };
  const rowsSq = Math.round(crop.h / (crop.w / cols));
  const colsSq = Math.round(crop.w / (crop.h / rows));
  if (rowsSq !== rows && squareFit(cy, rowsSq)) rows = rowsSq;
  else if (colsSq !== cols && squareFit(cx, colsSq)) cols = colsSq;
  return { crop, cols, rows };
}

// For each possible number of equal divisions, how strongly its dividing lines sit on edges.
function lineScores(prof) {
  const n = prof.length;
  const mean = prof.reduce((a, b) => a + b, 0) / n || 1;
  const peak = (x) => {
    const i = Math.round(x);
    let m = 0;
    for (let d = -2; d <= 2; d++) m = Math.max(m, prof[i + d] || 0);
    return m;
  };
  const scores = [];
  for (let k = 2; k <= Math.min(60, Math.floor(n / 6)); k++) {
    let s = 0;
    for (let j = 1; j < k; j++) s += peak((j * n) / k);
    scores.push([k, s / (k - 1) / mean]);
  }
  return scores;
}

// The number of divisions that best matches the edges. Among near-ties prefer more divisions
// (a 4×4 grid also lines up with an 8×8 quilt's seams).
function bestCount(scores) {
  if (!scores.length) return 4;
  const best = Math.max(...scores.map((s) => s[1]));
  if (best < 1.3) return 8; // no clear grid; a sensible starting point
  return scores.filter((s) => s[1] >= best * 0.88).pop()[0];
}

// ------------------------------------------------------------------ analysis
// Every cell uses the same interior samples. Skip seam pixels once here.
const interiorSamples = (() => {
  const out = [];
  const r2 = Math.SQRT1_2;
  for (let j = 0; j < SAMPLES; j++) {
    for (let i = 0; i < SAMPLES; i++) {
      const u = (i + 0.5) / SAMPLES, v = (j + 0.5) / SAMPLES;
      const dx = u - 0.5, dy = v - 0.5;
      const nearLine =
        u < EDGE || u > 1 - EDGE || v < EDGE || v > 1 - EDGE ||
        Math.abs(dx) < EDGE || Math.abs(dy) < EDGE ||
        Math.abs(dx - dy) * r2 < EDGE || Math.abs(dx + dy) * r2 < EDGE;
      if (nearLine) continue;
      const atom = Math.floor((Math.atan2(dy, dx) + Math.PI) / (Math.PI / 4));
      out.push({ x: i, y: j, atom });
    }
  }
  return out;
})();

// As for fabric photos, view and analyse transparent pixels over white.
const BACKING = '#fff';
function imageContext(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = BACKING;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return ctx;
}

function sampleImage(img, crop, cols, rows) {
  const c = document.createElement('canvas');
  c.width = cols * SAMPLES;
  c.height = rows * SAMPLES;
  const ctx = imageContext(c);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height).data;
}

// Per-cell atom statistics: count, Lab sums, sum of squares and RGB sums.
function atomStats(data, cols, rows) {
  const width = cols * SAMPLES;
  const samples = interiorSamples.map(({ x, y, atom }) => ({ offset: (y * width + x) * 4, atom }));
  const cells = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const atoms = Array.from({ length: 8 }, () => ({ n: 0, lab: [0, 0, 0], sq: 0, rgb: [0, 0, 0] }));
      const base = (row * width + col) * SAMPLES * 4;
      for (const { offset, atom } of samples) {
        const p = base + offset;
        const r = data[p], g = data[p + 1], b = data[p + 2];
        const lab = srgbToLab(r, g, b);
        const t = atoms[atom];
        t.n++;
        t.lab[0] += lab[0];
        t.lab[1] += lab[1];
        t.lab[2] += lab[2];
        t.sq += lab[0] * lab[0] + lab[1] * lab[1] + lab[2] * lab[2];
        t.rgb[0] += r;
        t.rgb[1] += g;
        t.rgb[2] += b;
      }
      cells.push({ row, col, atoms });
    }
  }
  return cells;
}

function regionStats(atoms, region) {
  const s = { n: 0, lab: [0, 0, 0], sq: 0, rgb: [0, 0, 0] };
  for (const k of region) {
    const a = atoms[k];
    s.n += a.n;
    s.sq += a.sq;
    for (let c = 0; c < 3; c++) {
      s.lab[c] += a.lab[c];
      s.rgb[c] += a.rgb[c];
    }
  }
  const n = s.n || 1;
  s.sse = s.sq - (s.lab[0] ** 2 + s.lab[1] ** 2 + s.lab[2] ** 2) / n;
  s.meanLab = s.lab.map((v) => v / n);
  s.meanRgb = s.rgb.map((v) => v / n);
  return s;
}

// Choose the cut that explains the cell best. Extra pieces must earn their keep: each one has
// to remove a good share of the colour variation, so busy prints don't get chopped up.
function chooseModel(cell, models, detail) {
  const lambda = 12 * 4 ** ((50 - detail) / 25); // absolute penalty (Lab² per sample)
  const rel = 0.3 * 2 ** ((50 - detail) / 25); // relative penalty
  let best = null;
  for (const m of models) {
    const regions = m.regions.map((r) => regionStats(cell.atoms, r));
    const n = regions.reduce((a, r) => a + r.n, 0) || 1;
    const variance = regions.reduce((a, r) => a + r.sse, 0) / n;
    const extra = m.regions.length - 1;
    const score = variance * (1 + rel * extra) + lambda * extra;
    if (!best || score < best.score) best = { model: m, regions, score };
  }
  return best;
}

// Weighted k-means over region colours (Lab), seeded deterministically (k-means++ style).
function kmeans(points, k) {
  k = Math.min(k, points.length);
  const centers = [points.reduce((a, p) => (p.w > a.w ? p : a)).lab.slice()];
  while (centers.length < k) {
    let far = null, farD = -1;
    for (const p of points) {
      const d = Math.min(...centers.map((c) => dist2(c, p.lab))) * p.w;
      if (d > farD) {
        farD = d;
        far = p;
      }
    }
    if (farD <= 0) break;
    centers.push(far.lab.slice());
  }
  const assign = new Int32Array(points.length);
  for (let iter = 0; iter < 20; iter++) {
    let moved = false;
    points.forEach((p, i) => {
      let bi = 0, bd = Infinity;
      centers.forEach((c, j) => {
        const d = dist2(c, p.lab);
        if (d < bd) {
          bd = d;
          bi = j;
        }
      });
      if (assign[i] !== bi) moved = true;
      assign[i] = bi;
    });
    const sums = centers.map(() => ({ w: 0, lab: [0, 0, 0] }));
    points.forEach((p, i) => {
      const s = sums[assign[i]];
      s.w += p.w;
      for (let c = 0; c < 3; c++) s.lab[c] += p.lab[c] * p.w;
    });
    sums.forEach((s, j) => s.w && (centers[j] = s.lab.map((v) => v / s.w)));
    if (!moved && iter) break;
  }
  return { centers, assign };
}

const weight = (group) => group.members.reduce((sum, point) => sum + point.w, 0);

// Ties stay with the first pair in palette order. A pair at the threshold
// remains separate, as in the original automatic colour selection.
function closestPair(groups) {
  let best = 14 ** 2, pair = null;
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const distance = dist2(groups[i].lab, groups[j].lab);
      if (distance >= best) continue;
      best = distance;
      pair = [i, j];
    }
  }
  return pair;
}

function mergeSimilar(groups) {
  for (let pair = closestPair(groups); pair; pair = closestPair(groups)) {
    const [i, j] = pair, target = groups[i];
    target.members.push(...groups[j].members);
    const w = weight(target);
    target.lab = [0, 1, 2].map((c) => target.members.reduce((s, p) => s + p.lab[c] * p.w, 0) / w);
    groups.splice(j, 1);
  }
}

// Fold specks under 0.5% of the quilt into their nearest colours. The
// receiving group may become large enough to keep before its own turn.
function foldSpecks(groups) {
  const total = groups.reduce((s, g) => s + weight(g), 0);
  for (const g of groups.slice().sort((a, b) => weight(a) - weight(b))) {
    if (groups.length < 3) break;
    if (weight(g) >= total * 0.005) continue;
    groups.splice(groups.indexOf(g), 1);
    for (const p of g.members) {
      const near = groups.reduce((a, o) => (dist2(o.lab, p.lab) < dist2(a.lab, p.lab) ? o : a));
      near.members.push(p);
    }
  }
}

function buildPalette(points, colourCount) {
  const { centers, assign } = kmeans(points, colourCount || 24);
  const clusters = centers.map((lab) => ({ lab, members: [] }));
  points.forEach((p, i) => clusters[assign[i]].members.push(p));
  const groups = clusters.filter((g) => g.members.length);
  if (!colourCount) {
    mergeSimilar(groups);
    foldSpecks(groups);
  }
  return groups
    .map((g) => {
      const w = weight(g);
      const rgb = [0, 1, 2].map((c) => g.members.reduce((s, p) => s + p.rgb[c] * p.w, 0) / w);
      for (const p of g.members) p.group = g;
      g.rgb = rgb;
      g.hex = toHex(rgb);
      g.area = w;
      return g;
    })
    .sort((a, b) => b.area - a.area);
}

// Turn per-atom colours into pieces. Neighbouring atoms of one colour merge into arcs; each
// arc becomes a whole square, a half-square triangle, a half rectangle, a quarter square or a
// quarter-square triangle. Positions are in grid units (the cell's top-left is col,row).
function cellPieces(col, row, atomColours) {
  if (atomColours.every((c) => c === atomColours[0])) {
    return [{ kind: 'square', cx: col + 0.5, cy: row + 0.5, rotation: 0, colour: atomColours[0] }];
  }
  let start = 0;
  while (atomColours[start] === atomColours[(start + 7) % 8]) start++;
  const pieces = [];
  let i = 0;
  while (i < 8) {
    const s = (start + i) % 8;
    let len = 1;
    while (i + len < 8 && atomColours[(s + len) % 8] === atomColours[s]) len++;
    // Split the arc into pieces of 4 and 2 atoms.
    let off = 0;
    while (off < len) {
      const take = len - off >= 4 ? 4 : 2;
      pieces.push(arcPiece(col, row, (s + off) % 8, take, atomColours[s]));
      off += take;
    }
    i += len;
  }
  return pieces;
}

// Pairs of atoms follow the top, right, bottom and left sides clockwise.
const quadrantCentres = [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]];
const sideCentres = [[0.5, 0.25], [0.75, 0.5], [0.5, 0.75], [0.25, 0.5]];
function arcPiece(col, row, start, len, colour) {
  const c = (dx, dy, kind, rotation) => ({ kind, cx: col + dx, cy: row + dy, rotation, colour });
  const side = Math.floor(start / 2), rotation = side * 90;
  if (len === 4 && start % 2) return c(0.5, 0.5, 'hst', (rotation + 90) % 360);
  if (len === 2 && start % 2 === 0) {
    const [x, y] = quadrantCentres[side];
    return c(x, y, 'quad', 0);
  }
  const [x, y] = sideCentres[side];
  return len === 4 ? c(x, y, 'rect', rotation % 180) : c(x, y, 'qst', rotation);
}

function analyse(img, opts) {
  const { crop, cols, rows, colours, detail, triangles, splits } = opts;
  const models = MODELS.filter((m) => m.family === 'any' || (m.family === 'tri' && triangles) || (m.family === 'split' && splits));
  const data = sampleImage(img, crop, cols, rows);
  const cells = atomStats(data, cols, rows);
  const points = [];
  for (const cell of cells) {
    cell.choice = chooseModel(cell, models, detail);
    cell.choice.points = cell.choice.regions.map((r) => {
      const p = { lab: r.meanLab, rgb: r.meanRgb, w: r.n || 1 };
      points.push(p);
      return p;
    });
  }
  const palette = buildPalette(points, colours);
  palette.forEach((g, i) => (g.index = i));
  const pieces = [];
  for (const cell of cells) {
    const atomColours = new Array(8);
    cell.choice.model.regions.forEach((region, ri) => {
      for (const a of region) atomColours[a] = cell.choice.points[ri].group.index;
    });
    pieces.push(...cellPieces(cell.col, cell.row, atomColours));
  }
  const used = new Set(pieces.map((p) => p.colour));
  return { cols, rows, palette: palette.filter((g) => used.has(g.index)), allPalette: palette, pieces };
}

// ------------------------------------------------------------------ pieces → project
const UNIT_SHAPES = {
  square: (c) => ['square', { size: c }],
  quad: (c) => ['square', { size: c / 2 }],
  rect: (c) => ['rectangle', { w: c, h: c / 2 }],
  hst: (c) => ['hst', { size: c }],
  qst: (c) => ['qst', { size: c }],
};

const unitShapeCache = new Map();
function unitShape(kind) {
  if (!unitShapeCache.has(kind)) {
    const [type, params] = UNIT_SHAPES[kind](1);
    unitShapeCache.set(kind, { points: geo.buildShape(type, params) });
  }
  return unitShapeCache.get(kind);
}

// Each kind of unit keeps its cutting method and exact cell dimensions.
function unitShapesAt(cellSize, shapes, uid) {
  const { shapeFor, made } = quiltEdits.shapeMaker(shapes, uid);
  const ids = new Map();
  function idOf(kind) {
    if (!ids.has(kind)) {
      const [type, params] = UNIT_SHAPES[kind](cellSize);
      ids.set(kind, shapeFor(type, params, (points) => sizedName(type, points)).id);
    }
    return ids.get(kind);
  }
  return { idOf, made };
}

function sizedName(type, points) {
  const b = geo.bounds(points);
  return `${geo.SHAPE_TYPES[type].label} ${+b.w.toFixed(2)}×${+b.h.toFixed(2)}`;
}

// Finds a fabric by its colour or makes it, as quiltEdits.shapeMaker does shapes. fabricFor gives the first colour
// fabric of the library, or of the fabrics it has made, within 3 Lab units of the palette colour; else a new one,
// made once and listed in `made`, under a name no other fabric has. The library itself is left alone.
function fabricMaker(state, uid) {
  const { findOrMake, made } = patchLibrary.solids(state.fabrics, uid);
  const fabricFor = (group) => findOrMake(
    (color) => dist2(srgbToLab(...hexToRgb(color)), group.lab) < 3 ** 2,
    () => colourName(group.rgb), group.hex);
  return { fabricFor, made };
}

function gridRefusal(cols, rows, cellSize) {
  if (![cols, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 120)) {
    return 'Enter whole numbers from 1 to 120 for columns and rows.';
  }
  if (!Number.isFinite(cellSize) || cellSize < 0.25) return 'Enter a finished square size of at least ¼″.';
  return null;
}

// A replace import sets the quilt to the grid's size, which must fit the canvas: why it cannot, or null.
function sizeRefusal(cols, rows, cellSize) {
  const { min, max } = quiltEdits.canvasSide;
  for (const [count, over, under] of [[cols, 'wider', 'narrower'], [rows, 'taller', 'shorter']]) {
    const side = geo.round(count * cellSize);
    if (side > max) return `This picture would make a quilt ${over} than ${max}″. Use a smaller cell size.`;
    if (side < min) return `This picture would make a quilt ${under} than ${min}″. Use a larger cell size.`;
  }
  return null;
}

// A replace import's quilt field: a grid size that does not divide the cell becomes the cell.
const gridSizeFor = (quilt, cellSize) => (quilt.gridSize > cellSize || (cellSize / quilt.gridSize) % 1 ? { gridSize: cellSize } : {});

// The tree a replace import leaves: the picture's pieces loose in an empty centre the grid's size. The quilt's blocks,
// grids and borders go with its pieces.
function replacedTree(result, cellSize, pieces) {
  const tree = layout.emptyTree(geo.round(result.cols * cellSize), geo.round(result.rows * cellSize));
  return { ...tree, layout: { ...tree.layout, centre: { ...tree.layout.centre, pieces } }, order: pieces.map((p) => p.id) };
}

// The tree an add import leaves: the picture's pieces loose in the centre, on top of the quilt's own.
function addedTree(state, pieces) {
  const { centre } = state.layout;
  return {
    blocks: state.blocks,
    layout: { ...state.layout, centre: { ...centre, pieces: centre.pieces.concat(pieces) } },
    order: state.order.concat(pieces.map((p) => p.id)),
  };
}

// Pure: the change that imports analyse's result at cellSize inches a grid square. 'replace' swaps the quilt's
// pieces, blocks, grids, borders and size for the grid's, refused when that size does not fit the canvas; 'add' puts
// the pieces after the quilt's own. New fabrics and shapes travel in the change, so nothing reaches the library unless
// it is applied.
function importChange(state, result, cellSize, mode, uid) {
  const isReplace = mode === 'replace';
  const refusal = gridRefusal(result.cols, result.rows, cellSize) ||
    (isReplace && sizeRefusal(result.cols, result.rows, cellSize));
  if (refusal) return { ok: false, message: refusal };
  const { fabricFor, made: newFabrics } = fabricMaker(state, uid);
  const fabricIdOf = new Map(result.palette.map((g) => [g.index, fabricFor(g).id]));
  const unitShapes = unitShapesAt(cellSize, state.shapes, uid);
  const pieces = result.pieces.map((p) => ({
    id: layout.freshId(state, uid),
    shapeId: unitShapes.idOf(p.kind),
    x: geo.round(p.cx * cellSize),
    y: geo.round(p.cy * cellSize),
    rotation: p.rotation,
    flipX: 1,
    flipY: 1,
    scale: 1,
    fabricId: fabricIdOf.get(p.colour),
    fill: {},
  }));
  return quiltEdits.changeWith(state, {
    replacesDesign: isReplace,
    quilt: isReplace ? gridSizeFor(state.quilt, cellSize) : {},
    shapes: unitShapes.made,
    fabrics: newFabrics,
    tree: isReplace ? replacedTree(result, cellSize, pieces) : addedTree(state, pieces),
    added: pieces.map((p) => p.id),
  });
}

// ------------------------------------------------------------------ dialog
const emptyPattern = () => ({
  img: null, // full-resolution image
  url: null,
  pending: null,
  crop: null, // in image px
  result: null,
  drag: null,
});
let ui = emptyPattern();
let timer = null;
const pictures = uiApi.latestRequest(), pickers = uiApi.latestRequest();

function stopAnalysis() {
  clearTimeout(timer);
  timer = null;
}

function cancelPicture() {
  stopAnalysis();
  if (ui.drag) endDrag();
  pickers.cancel();
  pictures.cancel();
  if (ui.pending) URL.revokeObjectURL(ui.pending);
  ui.pending = null;
}

// Closing pauses this project's work. Only a committed project replacement
// discards the installed image, its controls and the existing analysis.
function discardPattern() {
  cancelPicture();
  if (ui.url) URL.revokeObjectURL(ui.url);
  ui = emptyPattern();
  for (const id of ['import-svg', 'import-preview', 'import-palette', 'import-summary']) {
    $('#' + id).replaceChildren();
  }
  for (const field of document.querySelectorAll('#import-dialog .import-controls input')) {
    if (field.type === 'radio' || field.type === 'checkbox') field.checked = field.defaultChecked;
    else field.value = field.defaultValue;
  }
  $('#import-colours').selectedIndex = 0;
  $('#import-drop').classList.remove('drop-target');
  $('#import-go').textContent = 'Import';
  setHasImage(false);
}

function init() {
  const d = $('#import-dialog');
  d.addEventListener('close', () => {
    if (!d.open) cancelPicture();
  });
  $('#btn-import').addEventListener('click', open);
  store.subscribe((reason) => {
    if (reason === 'load') discardPattern();
  });
  uiApi.bindFilePicker([$('#import-choose'), $('#import-change')], $('#import-input'),
    pickers.start, ([file], current) => {
      if (file && current() && d.open) loadFile(file);
    });
  const drop = $('#import-drop');
  drop.addEventListener('dragover', (e) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      drop.classList.add('drop-target');
    }
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('drop-target'));
  drop.addEventListener('drop', (e) => {
    drop.classList.remove('drop-target');
    const f = e.dataTransfer.files[0];
    if (f) {
      e.preventDefault();
      loadFile(f);
    }
  });
  document.addEventListener('paste', (e) => {
    if (!d.open) return;
    const item = [...(e.clipboardData || {}).items || []].find((i) => i.type.startsWith('image/'));
    if (item) loadFile(item.getAsFile());
  });

  for (const id of ['import-cols', 'import-rows', 'import-cell', 'import-colours', 'import-detail', 'import-tri', 'import-split']) {
    $('#' + id).addEventListener('input', schedule);
    $('#' + id).addEventListener('change', schedule);
  }
  for (const radio of document.querySelectorAll('input[name=import-mode]')) {
    radio.addEventListener('change', run);
  }
  $('#import-auto').addEventListener('click', autoDetect);
  $('#import-go').addEventListener('click', () => {
    // Read even the last keystroke before committing the preview.
    if (!run()) return;
    const mode = importMode();
    const change = importChange(store.state, ui.result, ui.result.inputs.cellSize, mode, store.uid);
    const outcome = quiltEdits.applyChange(change);
    if (outcome.applied) {
      editor.setSelection(mode === 'replace' ? [] : change.added);
      editor.fit();
      d.close();
      uiApi.toast(`Imported ${change.added.length} pieces in ${ui.result.palette.length} colours — swap in your fabrics any time`);
    } else if (outcome.reason === 'locked') {
      editor.layoutLocked();
    } else {
      // A toast would sit behind the open dialog, so the summary line says why.
      showRefusal(outcome.message);
    }
  });

  const svg = $('#import-svg');
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerup', (e) => {
    if (ui.drag?.id !== e.pointerId) return;
    ui.crop = ui.drag.preview;
    endDrag();
    run();
  });
  svg.addEventListener('pointercancel', cancelDrag);
  // Follows every pointerup, which has already ended its drag: only a pointer taken away mid-drag finds one still set.
  svg.addEventListener('lostpointercapture', cancelDrag);
}

function open() {
  if (editor.layoutLocked()) return;
  cancelPicture();
  $('#import-dialog').showModal();
  setHasImage(!!ui.img);
  if (ui.img) schedule();
}

function setHasImage(has) {
  $('#import-drop').hidden = has;
  $('#import-work').hidden = !has;
  $('#import-change').hidden = !has;
  $('#import-go').disabled = !has;
  for (const n of document.querySelectorAll('#import-dialog .import-controls input, #import-dialog .import-controls select, #import-dialog .import-controls button')) n.disabled = !has;
}

function loadFile(file) {
  if (!file?.type.startsWith('image/')) return uiApi.toast('That file is not an image');
  cancelPicture();
  const current = pictures.current(), url = URL.createObjectURL(file);
  ui.pending = url;
  ui.result = null;
  showRefusal('Loading picture…');
  const img = new Image();
  img.onload = () => {
    if (!current()) return;
    ui.pending = null;
    if (ui.url) URL.revokeObjectURL(ui.url);
    ui.img = img;
    ui.url = url;
    setHasImage(true);
    autoDetect();
  };
  img.onerror = () => {
    if (!current()) return;
    cancelPicture();
    if (ui.img) run();
    else showRefusal('');
    uiApi.toast("Couldn't read that image");
  };
  img.src = url;
}

function autoDetect() {
  if (ui.pending || !ui.img) return;
  if (ui.drag) endDrag();
  const img = ui.img;
  const max = 700;
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s));
  c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const ctx = imageContext(c);
  ctx.filter = 'blur(1px)'; // calm photo noise and fabric texture
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const g = detectGrid(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  ui.crop = { x: g.crop.x / s, y: g.crop.y / s, w: g.crop.w / s, h: g.crop.h / s };
  $('#import-cols').value = g.cols;
  $('#import-rows').value = g.rows;
  schedule();
}

const importMode = () => $('input[name=import-mode]:checked').value;

// Invalid fields invalidate the whole preview. Never fall back to the last
// accepted row count, a rounded count or a default square size.
function readInputs() {
  stopAnalysis();
  if (ui.pending || ui.drag || !ui.img || !ui.crop) return;
  const cols = $('#import-cols').valueAsNumber, rows = $('#import-rows').valueAsNumber;
  const cellSize = $('#import-cell').valueAsNumber;
  const refusal = gridRefusal(cols, rows, cellSize);
  if (refusal) {
    ui.result = null;
    $('#import-preview').replaceChildren();
    $('#import-palette').replaceChildren();
    $('#import-go').textContent = 'Import';
    showRefusal(refusal);
    return;
  }
  return {
    crop: ui.crop, cols, rows, cellSize,
    colours: +$('#import-colours').value,
    detail: +$('#import-detail').value,
    triangles: $('#import-tri').checked,
    splits: $('#import-split').checked,
  };
}

function schedule() {
  const inputs = readInputs();
  if (ui.pending || ui.drag) return;
  renderOverlay(inputs);
  if (inputs) timer = setTimeout(run, 60);
}

// The result carries the exact grid, scale, crop and settings that produced
// it. Reuse it only if the visible inputs still agree at submission.
function run() {
  const inputs = readInputs();
  if (!inputs) return false;
  if (!sameValue(inputs, ui.result?.inputs)) {
    ui.result = { inputs, ...analyse(ui.img, inputs) };
    renderOverlay(inputs);
    renderPreview();
    $('#import-go').textContent = `Import ${ui.result.pieces.length} pieces`;
  }
  renderSummary();
  return !$('#import-go').disabled;
}

// What the import will make; in replace mode, a quilt size the canvas cannot take is said instead and Import waits.
function renderSummary() {
  const r = ui.result, c = r.inputs.cellSize;
  const refusal = importMode() === 'replace' ? sizeRefusal(r.cols, r.rows, c) : null;
  if (refusal) return showRefusal(refusal);
  $('#import-summary').textContent = `${r.pieces.length} pieces · ${r.palette.length} colours · quilt ${+(r.cols * c).toFixed(2)}″ × ${+(r.rows * c).toFixed(2)}″`;
  $('#import-go').disabled = false;
}

function showRefusal(message) {
  $('#import-summary').textContent = message;
  $('#import-go').disabled = true;
}

// ---- image + grid overlay
function renderOverlay({ cols, rows } = {}) {
  const svg = $('#import-svg');
  const img = ui.img;
  if (!img) return;
  const W = img.naturalWidth, H = img.naturalHeight;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = '';
  el('rect', { width: W, height: H, fill: BACKING }, svg);
  el('image', { href: ui.url, width: W, height: H }, svg);
  const box = svg.getBoundingClientRect();
  const k = Math.max(W / (box.width || 400), H / (box.height || 400)); // image px per screen px
  const { x, y, w, h } = ui.drag?.preview ?? ui.crop;
  // Dim outside the frame
  el('path', { d: `M0 0H${W}V${H}H0Z M${x} ${y}V${y + h}H${x + w}V${y}Z`, class: 'import-dim', 'fill-rule': 'evenodd' }, svg);
  let d = '';
  for (let i = 1; i < cols; i++) d += `M${x + (w * i) / cols} ${y}V${y + h}`;
  for (let j = 1; j < rows; j++) d += `M${x} ${y + (h * j) / rows}H${x + w}`;
  el('path', { d, class: 'import-grid', 'vector-effect': 'non-scaling-stroke' }, svg);
  el('rect', { x, y, width: w, height: h, class: 'import-frame', 'data-h': 'move', 'vector-effect': 'non-scaling-stroke' }, svg);
  for (const [hx, hy, name] of [[x, y, 'tl'], [x + w, y, 'tr'], [x, y + h, 'bl'], [x + w, y + h, 'br']]) {
    el('circle', { cx: hx, cy: hy, r: 7 * k, class: 'import-handle', 'data-h': name, 'stroke-width': 2 * k }, svg);
  }
}

function svgPoint(e) {
  const svg = $('#import-svg');
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return [p.x, p.y];
}

// No analysis runs on a provisional crop. On release or cancellation,
// recheck the final frame and any inputs that changed during the drag.
function endDrag() {
  const { id } = ui.drag;
  ui.drag = null;
  const svg = $('#import-svg');
  if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
}

function cancelDrag(e) {
  if (!ui.drag || (e && ui.drag.id !== e.pointerId)) return;
  endDrag();
  renderOverlay(ui.result?.inputs);
  run();
}

function onDown(e) {
  const h = e.target.dataset.h;
  cancelDrag(); // a drag an earlier pointer left has no end coming
  if (!h || ui.pending) return;
  stopAnalysis();
  $('#import-svg').setPointerCapture(e.pointerId);
  ui.drag = { id: e.pointerId, h, start: svgPoint(e), preview: ui.crop };
  showRefusal('Release the frame to update the preview.');
}

function onMove(e) {
  if (ui.drag?.id !== e.pointerId) return;
  // A button let go where no pointerup came (outside the window, say) leaves the drag set, so it ends at the next move.
  if (e.buttons === 0) {
    cancelDrag();
    return;
  }
  const [px, py] = svgPoint(e);
  const { h, start } = ui.drag;
  const W = ui.img.naturalWidth, H = ui.img.naturalHeight;
  const dx = px - start[0], dy = py - start[1];
  let { x, y, w, h: hh } = ui.crop;
  const min = 8;
  if (h === 'move') {
    x = Math.max(0, Math.min(W - w, x + dx));
    y = Math.max(0, Math.min(H - hh, y + dy));
  } else {
    let x0 = x, y0 = y, x1 = x + w, y1 = y + hh;
    if (h.includes('l')) x0 = Math.min(x1 - min, Math.max(0, x0 + dx));
    if (h.includes('r')) x1 = Math.max(x0 + min, Math.min(W, x1 + dx));
    if (h.includes('t')) y0 = Math.min(y1 - min, Math.max(0, y0 + dy));
    if (h.includes('b')) y1 = Math.max(y0 + min, Math.min(H, y1 + dy));
    x = x0;
    y = y0;
    w = x1 - x0;
    hh = y1 - y0;
  }
  ui.drag.preview = { x, y, w, h: hh };
  renderOverlay(ui.result?.inputs);
}

// ---- result preview
function renderPreview() {
  const svg = $('#import-preview');
  const r = ui.result;
  svg.setAttribute('viewBox', `${-0.05} ${-0.05} ${r.cols + 0.1} ${r.rows + 0.1}`);
  svg.innerHTML = html`${r.pieces.map((p) => {
    const pts = geo.pieceWorldPoints({ x: p.cx, y: p.cy, rotation: p.rotation }, unitShape(p.kind));
    return html`<path d="${geo.polygonPath(pts)}" fill="${r.allPalette[p.colour].hex}"/>`;
  })}`;
  const pal = $('#import-palette');
  pal.innerHTML = html`${r.palette.map((g) => html`<i style="background:${g.hex}" title="${colourName(g.rgb)} ${g.hex}"></i>`)}`;
}

export const patternImport = { init, analyse, detectGrid, colourName, importChange };
