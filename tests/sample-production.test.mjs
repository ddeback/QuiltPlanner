// Check each sample at three sizes, four seams and three cutting methods.
// Geometry, strip capacity and purchases are derived independently from the
// placed outlines. Use --focus for the sampler, Sawtooth Star and Pinwheel.
// Write a CSV only when requested with --csv <path>.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockLibrary } from '../js/block-library.js';
import { blocks as blocksPlan } from '../js/blocks.js';
import { editCore } from '../js/edit-core.js';
import { featureBlock } from '../js/feature-block.js';
import { guideFields } from '../js/guide-fields.js';
import { layout } from '../js/layout.js';
import { piecedBorders } from '../js/pieced-borders.js';
import { production } from '../js/production.js';
import { quiltChecks } from '../js/quilt-checks.js';
import { quiltEdits } from '../js/quilt-edits.js';
import { resizeDesign } from '../js/resize-design.js';
import { sampleQuiltFiles } from '../js/sample-quilt-files.js';
import { store } from '../js/store.js';
import { targetSize } from '../js/target-size.js';
import { yardage as yardagePlan } from '../js/yardage.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const args = process.argv.slice(2);
const focus = args.includes('--focus');
if (focus) args.splice(args.indexOf('--focus'), 1);
// Exercise different bolts and waste allowances without copying the
// reference calculations or changing the default sample settings.
const stockIndex = args.indexOf('--stock');
const stock = stockIndex < 0 ? null : args.splice(stockIndex, 3).slice(1).map(Number);
const [fabricWidth, wastePercent] = stock || [40, 10];
if (stock && (!focus || stock.length !== 2 || !(fabricWidth >= 20 && fabricWidth <= 120) ||
    !(wastePercent >= 0 && wastePercent <= 50)))
  throw new Error('Use --focus --stock <usable inches 20–120> <waste percent 0–50>');
if (args.length && (args.length !== 2 || args[0] !== '--csv' || args[1].startsWith('--')))
  throw new Error('Usage: node tests/sample-production.test.mjs [--focus [--stock inches percent]] [--csv path]');
const sampler = 'examples/Mixed-sampler-48.quilt';
const repeats = [
  { slug: 'sawtooth-star', linked: 'Linked Sawtooth Star', side: 3, patches: 17, check: checkReferenceStars },
  { slug: 'pinwheel', linked: 'Linked Pinwheel', side: 4, patches: 8, check: checkReferencePinwheels },
];
const looseFile = repeat => 'samples/' + repeat.slug + '.quilt';
const roundTrips = [sampler, ...repeats.flatMap(r => [looseFile(r), r.linked])];
const s = store.state;
const files = dir => fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.quilt')).sort().map(f => dir + '/' + f);
const samples = files('samples'), examples = files('examples');
assert.equal(samples.length, sampleQuiltFiles.list.length);
for (const name of ['Mixed-sampler', 'Mixed-sampler-44', 'Mixed-sampler-48', 'Tumbling-HST'])
  assert(examples.includes('examples/' + name + '.quilt'), 'Missing example ' + name);
const totals = { designs: 0, scales: 0, matchedEdges: 0, guides: 0, checkedPatches: 0, cutRows: 0, sharedRows: 0, joinedRows: 0, stripBands: 0, reusedCuts: 0,
  straight: 0, looseTriangles: 0, sewnTriangles: 0, sewnGroups: 0, angledStrips: 0, templates: 0,
  fabricPurchases: 0, linkedPlans: 0, assemblyRows: 0, sashSlots: 0, borderLayers: 0,
  finishing: 0, biasBinding: 0, roundTrips: 0 };
const modes = ['cut','sew','sewAndTrim'], seams = [0.125,0.25,0.375,0.5], scales = [1,1.25,1.5];
const perDesign = scales.length * seams.length * modes.length;
// Exercise the editor's output after a real apply → save → reopen cycle.
const variants = new Map([
  ['Sampler with longer ends', () => {
    const option = targetSize.options(s, { width: 48, height: 52 }).find(p => p.gap === 2);
    return targetSize.change(s, option, {}, store.uid);
  }],
  ['Sampler with feature block', () => featureBlock.change(s, {
    index: 0, across: 2, down: 2, entry: blockLibrary.samples(sampleQuiltFiles).find(b => b.slug === 'pinwheel'),
  }, store.uid)],
]);
for (const { linked, side } of repeats) {
  variants.set(linked, () => blocksPlan.changeBlocks(s, s.layout.centre.grids[0].id, { across: side, down: side }, store.uid));
}
const borderCounts = {sawtooth:84, geese:64, checkerboard:164, keys:84, diamond:204};
for (const style of Object.keys(borderCounts)) {
  variants.set('Sampler with ' + style + ' border', () => {
    const cloth = name => s.fabrics.find(f => f.name === name).id;
    return piecedBorders.change(s, {width:4, replace:true, style, direction:'clockwise',
      fabricId:cloth('Navy'), accentId:cloth('Cream'), cornerId:cloth('Mustard')}, store.uid);
  });
}
const designs = focus ? roundTrips : [...samples, ...examples, ...variants.keys()];
const expected = designs.length * perDesign;
const notices = {}, failures = [], output = [];
const EPS = 0.00011;
const near = (x, y, what, eps = EPS) => assert(Math.abs(x - y) <= eps, what + ' expected ' + y + ', got ' + x);
const sum = (list, fn) => list.reduce((n, x, i) => n + fn(x, i), 0);
const sorted = list => [...list].sort((a, b) => a - b);
const byId = list => new Map(list.map(v => [v.id, v]));
const fit = (length, pitch) => Math.floor((length + 1e-8) / pitch);
const up = (x, denominator=8) => Math.ceil(x * denominator - 1e-6) / denominator;
const snap = x => Math.abs(x - Math.round(8*x)/8) <= 0.005000001 ? Math.round(8*x)/8 : x;
const yardage = x => up(x / 36);
const assertSize = (r, w, h=w) => assert.deepEqual(sorted([r.cutW,r.cutH]), sorted([w,h]), 'cut sizes for ' + r.key);
const keyCounts = list => {
  const counts = new Map();
  for (const k of list) counts.set(k, (counts.get(k) || 0) + 1);
  return counts;
};

// Each finished edge must be met exactly once, including T joints and a long
// border against several short patches. The outer frame closes the perimeter.
// Do this for loose designs as well as for quilts with a linked sewing order.
function checkSeams(items, width, height) {
  const tolerance = 0.0005; // scaled and stored coordinates have four decimals
  const edges = [];
  function addOutline(id, points, outside = false) {
    const winding = sum(points, ([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length];
      return x * v - y * u;
    });
    const ring = (winding < 0) !== outside ? [...points].reverse() : points;
    ring.forEach(([x, y], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      const length = Math.hypot(u - x, v - y);
      assert(length > tolerance, 'zero edge in ' + id);
      edges.push({ id, x, y, u, v, length, dx: (u - x) / length, dy: (v - y) / length,
        left: Math.min(x, u), right: Math.max(x, u), matches: [] });
    });
  }
  for (const { piece, points } of items) addOutline(piece.id, points);
  addOutline('quilt perimeter', [[0, 0], [width, 0], [width, height], [0, height]], true);
  function match(a, b) {
    const start = (b.u - a.x) * a.dx + (b.v - a.y) * a.dy;
    const end = (b.x - a.x) * a.dx + (b.y - a.y) * a.dy;
    const low = Math.max(0, start), high = Math.min(a.length, end);
    if (high - low > tolerance) a.matches.push([low, high]);
  }
  edges.sort((a, b) => a.left - b.left);
  for (const [i, a] of edges.entries()) {
    for (let j = i + 1; j < edges.length && edges[j].left <= a.right + tolerance; j++) {
      const b = edges[j];
      if (a.id === b.id || a.dx * b.dx + a.dy * b.dy >= 0) continue;
      // Project the shorter edge onto the longer. Extending a rounded
      // diamond edge to the whole quilt height would magnify its tilt.
      const [short, long] = a.length < b.length ? [a, b] : [b, a];
      const onLine = (x, y) => Math.abs((x - long.x) * long.dy - (y - long.y) * long.dx) <= tolerance;
      if (!onLine(short.x, short.y) || !onLine(short.u, short.v)) continue;
      match(a, b);
      match(b, a);
    }
    let position = 0;
    for (const [start, end] of a.matches.sort((a, b) => a[0] - b[0])) {
      near(position, start, 'gap or double seam at ' + a.id, tolerance);
      position = end;
    }
    near(position, a.length, 'unmatched edge of ' + a.id, tolerance);
  }
  totals.matchedEdges += edges.length - 4;
}

// Cross-check the layout inventory against the independently measured patch
// outlines. The saved order and the assembly order may be entirely different.
function checkSlots(pieces) {
  const remaining = new Set(pieces.keys()), physical = layout.slotsByPiece(s);
  for (const p of s.layout.centre.pieces) assert(remaining.delete(p.id), 'unknown loose piece');
  assert.equal(physical.size, remaining.size, 'one layout entry per non-loose patch');
  for (const slot of new Set(physical.values())) {
    const boxes = slot.ids.map(id => {
      assert(remaining.delete(id), 'repeated or absent slot id ' + id);
      const {piece, box} = pieces.get(id);
      assert.equal(slot.kind, piece.block ? 'block' : piece.origin.kind);
      if (piece.block) assert.equal(slot.blockId, piece.block.id);
      else assert.equal(slot.fabricId, piece.fabricId);
      return box;
    });
    const box = slot.box;
    near(Math.min(...boxes.map(b => b.minX)), box.left, 'slot left');
    near(Math.min(...boxes.map(b => b.minY)), box.top, 'slot top');
    near(Math.max(...boxes.map(b => b.maxX)), box.left + box.w, 'slot right');
    near(Math.max(...boxes.map(b => b.maxY)), box.top + box.h, 'slot bottom');
  }
  assert.equal(remaining.size, 0, 'unclaimed slot patches');
}

// Start with actual placed outlines, not cut sizes, recipe dimensions or printed labels.
function patches() {
  const items = quiltChecks.readable(s);
  const pieces = new Map(items.map(item => {
    const {points, piece} = item;
    const edges = sorted(points.map(([x,y], i) => {
      const [u,v] = points[(i+1)%points.length];
      return Math.hypot(x-u, y-v);
    }));
    const area = Math.abs(sum(points.map(([x,y],i) => {
      const [u,v] = points[(i+1)%points.length];
      return x*v-y*u;
    }), v=>v)) / 2;
    return [piece.id, {...item, edges, area}];
  }));
  assert.equal(pieces.size, s.pieces.length, 'duplicate or missing patches');
  checkSlots(pieces);
  const {width, height} = s.quilt;
  near(sum([...pieces.values()], item=>item.area), width * height, 'total area', (width+height)*EPS);
  checkSeams(items, width, height);
  const cov = quiltChecks.coverage(s,width,height);
  assert(!cov.uncertain && !cov.hasOverlap && cov.minimumGap < EPS, 'coverage '+JSON.stringify(cov));
  return pieces;
}

function triangleCut(side, quarter, seam, margin) {
  // The two outside seams and one or two diagonal seam projections per parent square.
  const raw = snap(side) + 2*seam + Math.SQRT2*seam*(quarter?2:1);
  return margin ? up(raw+margin,4) : up(raw);
}

function checkPatch(row, item, seam, mode) {
  const {shape, edges, area} = item, r = row.recipe;
  const first = edges[0], last = edges.at(-1);
  if (row.sewn?.set === 'corners') {
    // A diamond and four triangles are sewn from one full background
    // square and four half-width corner squares, without diagonal precuts.
    const base = row.sewn.part === 'base';
    assert.equal(shape.type, base ? 'square' : 'hst');
    const finished = base ? first * Math.SQRT2 : first;
    near(r.finished[0], finished, 'stitch-and-flip starting square');
    assertSize(r, up(snap(finished) + 2 * seam));
  } else if (['rectangle','square'].includes(shape.type)) {
    assert.equal(r.kind, 'rect');
    assert(!row.sewn);
    assertSize(r, up(snap(first)+2*seam), up(snap(last)+2*seam));
    totals.straight++;
  } else if (['hst','qst','isoTriangle'].includes(shape.type)) {
    const quarter = shape.type !== 'hst', side = quarter ? last : first;
    near(last, Math.SQRT2*first, 'isosceles right triangle');
    if (row.sewn) {
      assert.notEqual(mode, 'cut');
      const {set, part} = row.sewn, goose = set === 'geese';
      const parent = goose && part === 'side' ? side*2 : side;
      assert.equal(quarter, goose ? part === 'goose' : set !== 'triangleSquares');
      near(r.finished[0], parent, 'finished unit');
      const targets = [parent+2*seam,(goose?parent/2:parent)+2*seam];
      targets.forEach((target,i)=>near(r.sewn.trimTo[i],target,'pressed before joining'));
      if (set !== 'triangleSquares') near(r.sewn.centre, targets[0]/2, 'point at centre');
      assert.equal(r.sewn.trimmed, mode === 'sewAndTrim');
      assertSize(r, triangleCut(side,quarter,seam,mode === 'sewAndTrim' ? 1/8 : 0));
      totals.sewnTriangles++;
    } else {
      assert.equal(r.kind, 'square-cut');
      assert.equal(r.diagonal, quarter ? 'twice' : 'once');
      const trim = Math.abs(side-Math.round(8*side)/8)>0.005;
      assert.equal(r.trim, trim);
      assertSize(r, triangleCut(side,quarter,seam,trim?1/16:0));
      totals.looseTriangles++;
    }
  } else if (shape.type === 'quarterDiamond') {
    // The quarter diamond is a right triangle. Offsetting all three edges
    // grows the two short sides by the ratio of the new and old inradii.
    assert.equal(r.kind, 'template');
    near(first*first + edges[1]**2, last*last, 'quarter diamond is right-angled');
    const radius = 2*area / sum(edges,x=>x);
    const leg = x => up(snap(x*(1+seam/radius)));
    assertSize(r, leg(first), leg(edges[1]));
    totals.templates++;
  } else {
    assert.equal(r.kind, 'strip');
    assert(['angleDiamond','equilateral','halfDiamond'].includes(shape.type), shape.type);
    const diamond = shape.type === 'angleDiamond', half = shape.type === 'halfDiamond';
    const expectedHeight = diamond ? area/first+2*seam : half ?
      2*area/last + (1+2/Math.sqrt(3))*seam : 2*area/last + 3*seam;
    const height = up(expectedHeight);
    assert.equal(r.angle, diamond ? shape.params.angle : half ? 30 : 60);
    assert.equal(r.cutH, height);
    near(r.spacing, expectedHeight, 'perpendicular slice measure', 0.0003);
    near(r.trimStrip ?? r.cutH, expectedHeight, 'strip trim compared with the drawn altitude', 0.0003);
    assert((r.trimStrip ?? r.cutH) <= r.cutH, 'the strip must supply its trim target');
    totals.angledStrips++;
  }
  totals.checkedPatches++;
}
// Project the finished side and its seam extensions along the strip.
// A triangle gains one allowance at its base and one projected at its tip.
// A diamond gains an allowance at each of its parallel angled edges.
function sliceDimensions({ shape, piece }, seam) {
  const diamond = shape.type === 'angleDiamond';
  const side = (shape.params.side ?? shape.params.size) * piece.scale;
  const degrees = diamond ? shape.params.angle : shape.type === 'halfDiamond' ? 30 : 60;
  const rad = degrees * Math.PI / 180;
  const extra = diamond ? 2 * seam : seam * (1 + 1 / Math.cos(rad));
  const edge = side + extra / Math.sin(rad);
  const lead = edge * Math.cos(rad);
  return { lead, pitch: diamond ? edge : lead, height: up(edge * Math.sin(rad)) };
}

function stripPlan(row, i, fabric, settings, item) {
  const { rows, letter } = fabric;
  const r = row.recipe, w = settings.width, h = row.stripHeight;
  assert(!row.tooBig && !row.binding && row.unit === 'yd');
  const pcs = r.kind === 'square-cut' ? (r.diagonal === 'twice' ? 4 : 2) : 1;
  assert.equal(row.cuts, Math.ceil(row.count / pcs));
  if (r.kind !== 'strip') assert.equal(row.spare, row.cuts * pcs - row.count);
  if (row.join) {
    const { pieces, fullStrips, endPiece, diagonal } = row.join;
    const loss = (pieces - 1) * (diagonal ? h : 2 * settings.seam);
    const small = pieces - fullStrips;
    assert(fullStrips * w + endPiece * small - loss + EPS >= r.cutW, 'joined strips too short');
    assert.equal(row.strips, fullStrips * row.cuts + Math.ceil(small * row.cuts / fit(w, endPiece)));
    totals.joinedRows++;
  } else {
    let lead = 0, pitch = h === r.cutH ? r.cutW : r.cutH;
    if (r.kind === 'strip') {
      const slice = sliceDimensions(item, settings.seam);
      ({ lead, pitch } = slice);
      assert.equal(h, slice.height, 'rounded strip purchase');
      near(r.lead, lead, 'first angled cut', 1e-9);
      near(r.advance, pitch, 'slice pitch after trimming', 1e-9);
      near(r.cutW, lead + pitch, 'single slice width', 1e-9);
    } else assert(h === r.cutH || h === r.cutW, 'unexpected strip dimension');
    const perStrip = fit(w - lead, pitch);
    const own = row.cuts - (row.takes?.cuts || 0);
    assert.equal(row.perStrip, perStrip, 'strip capacity');
    assert.equal(row.strips, Math.ceil(own / perStrip), 'strips after reuse');
    // Each printed band represents a run of physical strips. Expand its
    // multiplier and compare with the independent capacity calculation.
    const bands = row.strips ? guideFields.bandsOf(row) : [];
    let strip = 0;
    for (const band of bands) {
      assert.equal(band.first, strip + 1, 'strip numbering');
      assert(Number.isInteger(band.repeat) && band.repeat > 0);
      for (let n = 0; n < band.repeat; n++, strip++)
        assert.equal(band.own, Math.min(perStrip, own - strip * perStrip), 'pieces in strip diagram');
    }
    assert.equal(strip, row.strips, 'strip multipliers');
    totals.stripBands += bands.length;
    const ends = Array.from({length: row.strips}, (_, j) => lead + Math.min(perStrip, own - j * perStrip) * pitch);
    for (const g of [row.gives, ...(row.moreGives || [])].filter(Boolean)) {
      const taker = rows[g.to];
      assert.equal(g.ref, letter + (g.to + 1), 'reserve for the correct recipient');
      assert.equal(taker.takes.ref, letter + (i + 1), 'cut from the correct source');
      const shown = sum(bands, band => band.repeat * sum(band.segments, seg => seg.g.to === g.to ? seg.given : 0));
      assert.equal(shown, g.cuts, 'marked strip ends');
      assert.equal(sum(taker.takes.parts, part => part.repeat * part.given), g.cuts, 'subcut instructions');
      totals.reusedCuts += shown;
      assert.deepEqual([taker.takes.from, taker.takes.cuts], [i, g.cuts]);
      assert.deepEqual(sorted([g.cutW, g.cutH]), sorted([taker.recipe.cutW, taker.recipe.cutH]));
      const perColumn = fit(h, g.cutH);
      function place(band, left, n) {
        const start = w - left;
        assert(start + EPS >= ends[band], 'overlapping cuts in shared strip');
        ends[band] = start + Math.ceil(n / perColumn) * g.cutW;
        assert(ends[band] <= w + EPS, 'strip end cannot supply promised cuts');
      }
      if (g.lastEnd) place(ends.length - 1, g.lastEndW, g.lastEnd);
      let left = g.cuts - g.lastEnd;
      for (let j = 0; j < g.fullEnds; j++) {
        const n = Math.min(left, g.perFullEnd);
        place((g.fullStart || 0) + j, g.endW, n);
        left -= n;
      }
      assert.equal(left, 0);
    }
  }
  if (row.takes) {
    assert(row.takes.from < i);
    const donor = rows[row.takes.from];
    assert([donor.gives, ...(donor.moreGives || [])].some((g) => g?.to === i && g.cuts === row.takes.cuts));
    totals.sharedRows++;
  }
  near(row.lengthUsed, row.strips * h, 'fresh strip length');
  totals.cutRows++;
}

// Reconcile how many complete units each batch makes with the number of
// actual triangles supplied by each fabric's starting squares.
const kinds = {
  triangleSquares: {batch:2, square:[1,1]},
  threeFabricHourglasses: {batch:4, shared:[2,2], other:[1,1]},
  hourglasses: {batch:2, square:[1,2]},
  geese: {batch:4, goose:[1,1], side:[4,2]},
  corners: {batch:1, base:[1,1], corner:[4,4]},
};
function checkGroups(groups, seam, mode) {
  const needed = new Map();
  for (const g of groups) {
    const rule = kinds[g.set], times = Math.ceil(g.needed/rule.batch);
    const made = times * rule.batch;
    assert.deepEqual([g.sewings,g.made,g.spare], [times,made,made-g.needed], 'sewn batch count');
    const large = g.finished[0];
    if (g.set === 'corners') {
      assert.equal(g.way,'stitchAndFlip');
      assert.deepEqual(g.cutArgs, {corners:4, leg:large/2});
      assert.equal(g.trimTo,null);
      for (const [which,p] of Object.entries(g.parts)) {
        const side = which === 'base' ? large : large / 2;
        const [starts] = rule[which];
        assert.equal(p.count,starts);
        assertSize(p, up(side+2*seam));
        needed.set([p.fabricId,g.set,which,side].join('/'), times*starts);
      }
      continue;
    }
    assert.equal(g.trimmed,mode === 'sewAndTrim');
    const small = g.set === 'geese' ? large/2 : large;
    assert.deepEqual(g.trimTo,[large+2*seam,small+2*seam]);
    for (const [which,p] of Object.entries(g.parts)) {
      const [starts] = rule[which];
      const side = which === 'side' ? small : large;
      const quarter = which !== 'side' && g.set !== 'triangleSquares';
      assert.equal(p.count, starts);
      assertSize(p,triangleCut(side,quarter,seam,g.trimmed?1/8:0));
      const fabrics = p.fabricId ? [p.fabricId] : g.fabrics.map(f=>f.fabricId).filter(id=>id!==g.parts.shared?.fabricId);
      for (const id of fabrics) {
        const k = [id,g.set,which,large].join('/');
        needed.set(k,(needed.get(k)||0)+times*starts);
      }
    }
    totals.sewnGroups++;
  }
  return needed;
}

function checkGuide(plan, pieces, seam, mode) {
  const missing = new Map(pieces), allocations = plan.allocations;
  assert.deepEqual(plan.settings, {seam,width:fabricWidth,waste:wastePercent,backingExtra:4,bindingStrip:2.5,copies:1},'sample settings');
  assert.equal(allocations.count,pieces.size);
  const starts = checkGroups(plan.sewing.groups,seam,mode);
  for (const c of plan.checks) {
    const label = c.kind+'/'+c.level;
    notices[label] = 1+(notices[label]||0);
    assert(c.level!=='warn'||['odd','template'].includes(c.kind),label+' '+c.text);
  }
  for (const [i,f] of plan.fabrics.entries()) {
    const assigned = allocations.fabrics[i];
    assert.equal(assigned.count,s.pieces.filter(p=>p.fabricId===f.fabricId).length);
    assert.equal(assigned.count,sum(assigned.allocations,a=>a.count));
    for (const [j,row] of f.rows.entries()) {
      const r = row.recipe;
      stripPlan(row,j,f,plan.settings,pieces.get(row.pieceIds[0]));
      assert.equal(row.width,fabricWidth);
      if (row.join) {
        assert.equal(row.join.pieces, Math.ceil((r.cutW-2*seam)/(fabricWidth-2*seam)));
        assert(!row.join.diagonal && !r.mitredBorder);
        assert(row.join.endPiece >= 1+2*seam && row.join.endPiece <= fabricWidth,'end length');
      } else if (r.kind==='strip') {
        assert.equal(row.spare,row.strips*row.perStrip-row.count);
      } else {
        const ways = [[r.cutH,r.cutW],[r.cutW,r.cutH]].map(([h,w])=>[h*Math.ceil(row.cuts / fit(fabricWidth,w)),h]);
        ways.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
        assert.equal(row.stripHeight,ways[0][1],'initial strip orientation');
      }
      if (row.sewn) {
        const {set,part,partners,made,needed,spare} = row.sewn;
        const k = [f.fabricId,set,part,r.finished[0]].join('/');
        assert.equal(starts.get(k),row.count,'starting cuts for '+k);
        starts.delete(k);
        assert.equal(sum(partners,p=>p.squares),row.count);
        assert.equal(made,needed+spare);
        assert.equal(row.pieceIds.length,needed*kinds[set][part][1],'patches per unit for '+k);
      } else assert.equal(row.pieceIds.length,row.count);
      const actualUses = new Map(assigned.rows[j].allocations.map(a=>[a.blockId||a.kind,a.count]));
      assert.deepEqual(actualUses,keyCounts(row.pieceIds.map(id => {
        const item = missing.get(id);
        assert(item && item.piece.fabricId===f.fabricId,'duplicate or misplaced patch '+id);
        checkPatch(row,item,seam,mode);
        missing.delete(id);
        return item.piece.block?.id || item.piece.origin.kind;
      })), 'allocation destinations');
    }
    const inches = sum(f.rows,r=>r.strips*r.stripHeight);
    const yards = yardage(inches+Math.max(2,wastePercent/100*inches));
    near(f.amount.usedInches,inches,'total strip use');
    assert.deepEqual([f.amount.value,f.buy.toBuy],[yards,yards],'rounded allowance for '+f.name);
    totals.fabricPurchases++;
  }
  assert.equal(starts.size,0,'unlisted sewing batches');
  assert.equal(missing.size,0,'uncut patches');
}

// Enumerate both panel orientations, allowing for the one-inch join overlap.
// Evaluate bias yield at every eighth inch in order, without a binary search.
function checkFinishing(plan,pieces,seam,file,scale) {
  const {backing,batting,box,binding}=plan.finishing;
  const points = [[0,0],[s.quilt.width,s.quilt.height],...[...pieces.values()].flatMap(p=>p.points)];
  // The extreme tips of independently rounded vertices can sit beyond
  // the pressed edge. Check these two tops from their joining pattern.
  // Irish Chain spans three 10″ diagonals. The diamond quilt spans ten
  // long diagonals and eighteen side lengths of a 2″ rhombus.
  const [w,h] = file === 'samples/irish-chain-on-point.quilt' ? Array(2).fill(30 * Math.SQRT2 * scale) :
    file === 'samples/tumbling-blocks.quilt' ? [20 * Math.sqrt(3) * scale, 36 * scale] :
    [0,1].map(i=>Math.max(...points.map(p=>p[i]))-Math.min(...points.map(p=>p[i])));
  near(box.w,w,'finished width'); near(box.h,h,'finished height');
  const W=up(w+8), H=up(h+8);
  assert.deepEqual([backing.needW,backing.needH,batting.w,batting.h],[W,H,W,H]);
  for (const [bolt,actual] of [[fabricWidth,backing.standard],[106,backing.wide]]) {
    const ways=[];
    for (const [span,panelLength] of [[W,H],[H,W]]) {
      let n=1;
      while(n*bolt-(n-1)<span) n++;
      const inches=n*panelLength;
      ways.push({panels:n,panelLength,inches,yards:up(inches/36,4)});
    }
    ways.sort((a,b)=>a.yards-b.yards||a.panels-b.panels||a.inches-b.inches);
    assert.deepEqual(actual,ways[0],'backing at '+bolt);
  }
  const need=2*(w+h)+12;
  let strips=1;
  while(strips*fabricWidth-(strips-1)*2.5<need-1e-7) strips++;
  const inches=2.5*strips+2;
  assert.deepEqual(binding,{strips,stripWidth:2.5,inches,yards:yardage(inches)},'straight binding');
  totals.finishing++;
  const bias = yardagePlan.finishing({...s,quilt:{...s.quilt,bindingGrain:'bias'}},plan.settings,plan.sewnSize.measured).binding;
  for (let n=1;n<=4;n++) {
    for (let k=1;k<=fabricWidth*8;k++) {
      const side=k/8, lanes=Math.floor((side-seam)/(2.5*Math.SQRT2));
      const made=n*((side-3*seam)*lanes*Math.SQRT2+2*seam*Math.SQRT2-2.5)-(n-1)*2.5;
      if(made<need-1e-7) continue;
      const bands=Math.ceil(n/fit(fabricWidth,side));
      assert.deepEqual([bias.squares,bias.squareSide,bias.strips,bias.yards],[n,side,bands,yardage(bands*side+2)],'continuous bias');
      near(bias.yieldInches,made,'bias yield');
      totals.biasBinding++;
      return;
    }
  }
  assert.fail('no continuous bias solution');
}

// Rank physically placed blocks and strips by their top and left edges, including
// a sampler stored as nine separate grids. Compare runs against assembly rows.
function checkAssembly(pieces,seam,guide) {
  const a = guide.assembly;
  const loose = !s.blocks.length && !s.layout.borders.length;
  if(loose && !guide.sewnSize.angled) return assert.equal(a,null);
  if(!loose) assert(a?.grid || a?.sections,a?.note||'missing linked rows or sections');
  assert.equal(a.seam,seam);
  const measure = (dim,w,h) => {
    near(dim.width,w,'finished width');
    near(dim.height,h,'finished height');
    near(dim.unfinishedWidth,w+2*seam,'unfinished width');
    near(dim.unfinishedHeight,h+2*seam,'unfinished height');
  };
  const {centre,borders,grid}=a, {width,height}=s.layout.centre;
  const offset=sum(s.layout.borders,b=>b.width), top=sum(s.layout.borders,b=>b.endWidth ?? b.width);
  const fabric=byId(s.fabrics), defs=byId(s.blocks);
  const refs=new Map();
  for (const f of guide.fabrics) for (const [index,row] of f.rows.entries()) {
    for (const id of row.pieceIds) refs.set(id,f.letter+(index+1));
  }
  measure(centre,width,height);
  if (loose) {
    assert.equal(grid, null, 'a dimension check must not invent linked rows');
    return;
  }
  const blocks=new Map(), items=[];
  const names=[];
  let sash=0, stone=0, upright=0;
  for (const item of pieces.values()) {
    const {piece:p,box}=item;
    if (p.block) {
      const id=p.block.placed;
      if(!blocks.has(id)) blocks.set(id,[]);
      blocks.get(id).push(item);
    } else if (p.origin.kind!=='border') {
      const kind=p.origin.kind;
      const ref=refs.get(p.id);
      assert(ref,'missing cut reference for '+p.id);
      items.push({...box, info:{kind,fabricId:p.fabricId,name:fabric.get(p.fabricId).name,id:p.id,ref,print:null}});
      if(kind==='cornerstone')stone++;
      else if(box.h>box.w) upright++;
      else sash++;
      totals.sashSlots++;
    }
  }
  for (const copy of blocks.values()) {
    const def=defs.get(copy[0].piece.block.id);
    assert.equal(copy.length,def.parts.length);
    const minX=Math.min(...copy.map(x=>x.box.minX)), minY=Math.min(...copy.map(x=>x.box.minY));
    const w=Math.max(...copy.map(x=>x.box.maxX))-minX,h=Math.max(...copy.map(x=>x.box.maxY))-minY;
    near(w,def.width,'placed block width'); near(h,def.height,'placed block height');
    if (grid) measure(grid.block,w,h);
    items.push({minX,minY,w,h,info:{kind:'block',name:def.name,mirror:'',turn:0}});
    names.push(def.name);
  }
  if (a.sections) {
    assert.equal(blocks.size,6);
    assert.deepEqual([upright+sash,stone],[8,3]);
    const unit = width / 40, {parts, joins} = a.sections;
    assert.deepEqual(parts.map(p=>p.letter),['A','B','C']);
    assert.equal(joins.length,2);
    measure(parts[0],26*unit,26*unit);
    measure(parts[1],14*unit,26*unit);
    measure(parts[2],40*unit,14*unit);
    measure(joins[0].size,40*unit,26*unit);
    measure(joins[1].size,40*unit,40*unit);
    const sizes = [...blocks.values()].map(copy=>defs.get(copy[0].piece.block.id).width);
    assert.deepEqual(sorted(sizes),[12,12,12,12,12,26].map(n=>n*width/40));
  } else {
    assert.deepEqual(new Map(grid.counts.map(c=>[c.name,c.count])),keyCounts(names));
    assert.equal(blocks.size,grid.across*grid.down);
    const lines = new Map();
    for (const item of items) {
      const y=Math.round(item.minY*1000);
      if(!lines.has(y)) lines.set(y,[]);
      lines.get(y).push(item);
    }
    const rows=sorted(lines.keys()).map(key=>lines.get(key).sort((a,b)=>a.minX-b.minX));
    assert.equal(grid.rows.length,rows.length);
    let y=top, blockRow=0, band=0;
    for (const [i,line] of rows.entries()) {
      let x=offset;
      const hasBlocks=line.some(t=>t.info.kind==='block');
      const label=hasBlocks?'Row '+(++blockRow):'Sashing '+(++band);
      assert.deepEqual(grid.rows[i],{label,items:line.map(t=>t.info)},'order of '+label);
      const height=line[0].h;
      for(const t of line) {
        near(t.minX,x,'left edge in '+label);
        near(t.minY,y,'top edge in '+label);
        near(t.h,height,'common height in '+label);
        if(t.info.kind!=='block')near(Math.min(t.w,t.h),grid.sashing.width,'sashing width');
        x+=t.w;
      }
      near(x-offset,width,'row width');
      if(hasBlocks) assert.equal(line.filter(t=>t.info.kind==='block').length,grid.across);
      measure(hasBlocks?grid.row:grid.sashing.band,width,height);
      y+=height;
      totals.assemblyRows++;
    }
    near(y-top,height,'height of sewn rows');
    assert.equal(blockRow,grid.down);
    if(sash+upright+stone) {
      const b=grid.sashing;
      assert.deepEqual([b.uprights,b.strips,b.cornerstones],[upright,sash,stone]);
    } else assert(!grid.sashing);
  }
  assert.equal(borders.length,s.layout.borders.length);
  let iw=width, ih=height;
  for(const [i,b] of borders.entries()) {
    const source=s.layout.borders[i];
    assert.equal(b.width,source.width);
    if (source.pattern) {
      assert.deepEqual(b.pattern,source.pattern);
      assert(!b.mitred && !b.diagonalJoin, 'pieced border cannot use plain strip joins');
    } else assert.deepEqual([b.mitred,b.diagonalJoin],[!!source.mitred,!!source.diagonalJoin]);
    measure(b.inner,iw,ih);
    const strips=[...pieces.values()].filter(t=>t.piece.origin.node==='border:'+i);
    if (source.pattern) {
      const count = borderCounts[source.pattern.style];
      assert.equal(strips.length,count);
      const pitch = {sawtooth:4, geese:8, checkerboard:2, keys:2, diamond:4}[source.pattern.style];
      assert.deepEqual([b.across,b.down,b.units],[40/pitch,40/pitch,160/pitch]);
      assert.equal(sum(b.groups,g=>g.count),count);
      measure(b.unit,pitch*iw/40,source.width);
      measure(b.side,source.width,ih);
      measure(b.afterSides,iw+2*source.width,ih);
      measure(b.end,iw,source.width);
      measure(b.fullEnd,iw+2*source.width,source.width);
      assert.equal(strips.filter(t=>t.piece.fabricId===s.fabrics.find(f=>f.name==='Mustard').id).length,4);
      for (const edge of ['left','right','top','bottom'])
        assert.equal(strips.filter(t=>t.piece.origin.slot.startsWith(edge+':')).length,(count-4)/4);
      iw+=2*source.width; ih+=2*source.width;
      measure(b.outer,iw,ih);
      totals.borderLayers++;
      continue;
    }
    assert.equal(strips.length,4);
    for(const [j,slot] of ['left','right','top','bottom'].entries()) {
      const {box,piece}=strips.find(t=>t.piece.origin.slot===slot);
      assert.equal(b.fabricIds[j],piece.fabricId);
      assert.equal(b.sides[j],fabric.get(piece.fabricId).name);
      near(box.w,j<2?source.width:iw+2*source.width,'border width '+slot);
      near(box.h,j<2?ih:(source.endWidth ?? source.width),'border height '+slot);
    }
    iw+=2*source.width; ih+=2*(source.endWidth ?? source.width);
    measure(b.outer,iw,ih);
    totals.borderLayers++;
  }
  near(iw,s.quilt.width,'quilt width after borders'); near(ih,s.quilt.height,'quilt height after borders');
  totals.linkedPlans++;
}

function apply(change) {
  const result = quiltEdits.applyChange(change);
  assert(result.applied, result.message);
}

function reopen(snapshot) {
  store.importProjectFile(snapshot);
  assert(!Object.values(store.lastRepairs()).some(Boolean), 'file needs repairs');
  assert.deepEqual(JSON.parse(store.exportProjectFile()), JSON.parse(snapshot), 'round trip');
}

function load(file,scale) {
  const variant = variants.get(file);
  const repeat = repeats.find(r => r.linked === file);
  if (repeat) {
    const entry = blockLibrary.samples(sampleQuiltFiles).find(b => b.slug === repeat.slug);
    store.importProjectFile(blockLibrary.toFile(entry));
  } else store.importProjectFile(read(variant ? sampler : file));
  assert(!Object.values(store.lastRepairs()).some(Boolean),'file needs repairs');
  if (variant) {
    apply(variant());
    reopen(store.exportProjectFile());
  }
  const {width,height}=s.quilt;
  const ids=s.pieces.map(p=>[p.id,p.fabricId,p.block?.id]);
  // Keep the unedited placement as the independent reference at 100%.
  // Resize from double size so the workflow still applies a real edit.
  let before;
  if (roundTrips.includes(file)) {
    const source = scale === 1 ? editCore.preview(s, resizeDesign.resize(s, width * 2)) : s;
    before = store.exportProjectFile(source);
  }
  if(scale!==1) {
    apply(resizeDesign.resize(s,width*scale));
    assert.deepEqual(s.pieces.map(p=>[p.id,p.fabricId,p.block?.id]),ids,'resize changed patch identities');
  }
  near(s.quilt.width,width*scale,'scaled width'); near(s.quilt.height,height*scale,'scaled height');
  const items=patches();
  totals.scales++;
  return { items, before, width: width * scale, pieces: s.pieces };
}

// Build each guide at the time the user sees it. Comparing the entire guide
// includes every fabric's rows, strip sharing, amounts and purchase rounding.
function guideFor({ before, width, pieces }, seam, mode) {
  if (!before) {
    s.quilt.seamAllowance = seam;
    s.quilt.sewing = { triangles: mode };
    return production.build(s);
  }

  store.importProjectFile(before);
  store.setCuttingSettings(stock ? { seamAllowance: seam, fabricWidth, wastePercent } : { seamAllowance: seam });
  store.setGuideState({ sewing: { triangles: mode } });
  const change = resizeDesign.resize(s, width);
  assert(change.ok, change.message);
  const preview = editCore.preview(s, change);
  assert.deepEqual(preview.pieces, pieces, 'preview placements');
  const previewFile = JSON.parse(store.exportProjectFile(preview));
  const expected = production.build(preview);
  apply(change);
  assert.deepEqual(s.pieces, pieces, 'committed placements');
  assert.deepEqual(production.build(s), expected, 'committed cutting, purchases and assembly');
  const saved = store.exportProjectFile();
  assert.deepEqual(JSON.parse(saved), previewFile, 'saved preview');
  reopen(saved);
  assert.deepEqual(s.pieces, pieces, 'reopened placements');
  const reopened = production.build(s);
  assert.deepEqual(reopened, expected, 'reopened cutting, purchases and assembly');
  totals.roundTrips++;
  return reopened;
}

// The sampler contains one Sawtooth Star. Both Star layouts contain nine.
// Checking just the groups we receive would miss a fallback to loose triangles.
function checkGeese(stars, scale, seam, mode, guide) {
  const batches = guide.sewing.groups.filter((g) => g.set === 'geese');
  assert.equal(batches.length, mode === 'cut' ? 0 : 1, 'flying geese group');
  if (mode !== 'cut') {
    const [geese] = batches;
    assert.deepEqual([geese.sewings, geese.needed, geese.made], [stars, 4 * stars, 4 * stars], 'four geese per Star');
    assert.deepEqual(geese.trimTo, [6 * scale + 2 * seam, 3 * scale + 2 * seam], 'unfinished goose');
  }
}

function checkReferenceStars(scale, seam, mode, guide) {
  checkGeese(9, scale, seam, mode, guide);
  // A Star spans two corner squares and the centre width, with two seams.
  // Joining three Stars consumes two more seams along the top.
  const squares = guide.fabrics.flatMap((f) => f.rows).filter((r) => r.recipe.kind === 'rect' && !r.recipe.sewn);
  const raw = (count) => {
    const row = squares.find((r) => r.count === count);
    assert(row, 'missing Star squares × ' + count);
    return row.asCut ? row.recipe.cutW : row.recipe.trimTo?.[0] ?? row.recipe.cutW;
  };
  const unfinished = 2 * raw(36) + raw(9) - 4 * seam;
  near(unfinished, 12 * scale + 2 * seam, 'sewn Star from raw squares');
  near(3 * unfinished - 4 * seam, s.quilt.width + 2 * seam, 'sewn Star row from raw squares');
}

// Four half-square triangle units per Pinwheel. Two at a time uses one
// starting square of each fabric per pair, just as cutting diagonally does.
function checkReferencePinwheels(scale, seam, mode, guide) {
  const { groups } = guide.sewing;
  assert.equal(groups.length, mode === 'cut' ? 0 : 1, 'Pinwheel sewing groups');
  if (mode !== 'cut') {
    const [g] = groups;
    assert.deepEqual([g.set, g.way, g.sewings, g.needed, g.made], ['triangleSquares', 'twoAtATime', 32, 64, 64]);
  }
  assert.equal(guide.fabrics.length, 2);
  for (const { rows } of guide.fabrics) {
    assert.equal(rows.length, 1);
    const [{ recipe, cuts, pieceIds }] = rows;
    assert.deepEqual([cuts, pieceIds.length], [32, 64], 'Pinwheel squares and triangles per fabric');
    // The rounded starting square includes extra fabric for the diagonal.
    // Use its exact size before rounding, or the pressed unit's trim target.
    const unit = mode === 'cut' ? recipe.exactW - Math.SQRT2 * seam : recipe.sewn.trimTo[0];
    const block = 2 * unit - 2 * seam;
    near(block, 10 * scale + 2 * seam, 'unfinished Pinwheel');
    near(4 * block - 6 * seam, s.quilt.width + 2 * seam, 'sewn Pinwheel row');
  }
}

// Linking the sample blocks adds assembly rows without changing any
// fabric's cuts or purchases. Both runs visit the loose sample first.
const looseCases = new Map();
function checkReference(file, scale, seam, mode, guide) {
  if (file === sampler) return checkGeese(1, scale, seam, mode, guide);
  const repeat = repeats.find(r => file === looseFile(r) || file === r.linked);
  const { slug, side, patches } = repeat;
  repeat.check(scale, seam, mode, guide);
  const key = [slug, scale, seam, mode].join('/');
  const usage = guide.fabrics.map(f => ({
    fabric: f.fabricId, inches: f.amount.usedInches, purchase: f.buy.toBuy,
    rows: f.rows.map(r => [r.recipe.key, r.pieceIds.length, r.cuts, r.strips]),
  }));
  assert.equal(s.pieces.length, side * side * patches, slug + ' patch count');
  if (file === repeat.linked) {
    assert.deepEqual(usage, looseCases.get(key), 'linked and loose ' + slug);
    assert(s.pieces.every(p => p.block), 'linked ' + slug);
    assert.deepEqual(s.layout.centre.grids.map(g => [g.across, g.down]), [[side, side]], slug + ' grid');
  } else {
    assert.equal(s.layout.centre.pieces.length, s.pieces.length, 'loose ' + slug);
    looseCases.set(key, usage);
  }
}

function fail(context,error) {
  const message=String(error.message).replace(/\s+/g,' ').slice(0,250);
  const detail=context+' — '+message+' '+(error.stack?.split('\n')[1] || '').trim();
  failures.push(detail);
}
const scope = focus ? '48″ sampler, loose and linked Sawtooth Star and Pinwheel' :
  samples.length + ' samples and ' + examples.length + ' examples, plus ' + variants.size + ' edited layouts';
console.log(scope + '. ' + perDesign + ' combinations each, at ' + fabricWidth + '″ usable width with ' + wastePercent + '% waste.');
output.push('design,scale,seam_inches,triangle_mode,width,height,patches,cut_rows,top_yd,binding_yd,backing_' + fabricWidth + '_yd,backing_106_yd,notices');
for (const file of designs) {
  const yards=[];
  for (const scale of scales) {
    let design;
    try { design=load(file,scale); }
    catch(error) { fail(file+' x'+scale,error); continue; }
    for(const seam of seams) for(const mode of modes) {
      try {
        const {items} = design;
        const guide=guideFor(design,seam,mode);
        if (samples.includes(file) || examples.includes(file)) {
          assert.equal(guide.sewnSize.status, 'verified', 'sewn top at the requested size');
          near(guide.sewnSize.measured.w, s.quilt.width, 'pressed top width');
          near(guide.sewnSize.measured.h, s.quilt.height, 'pressed top height');
        }
        checkGuide(guide,items,seam,mode);
        checkAssembly(items,seam,guide);
        if (roundTrips.includes(file)) checkReference(file, scale, seam, mode, guide);
        checkFinishing(guide,items,seam,file,scale);
        const {backing,binding}=guide.finishing;
        const top=sum(guide.fabrics,f=>f.amount.value);
        output.push([file,scale,seam,mode,s.quilt.width,s.quilt.height,s.pieces.length,sum(guide.fabrics,f=>f.rows.length),
          top,binding.yards,backing.standard.yards,backing.wide.yards,guide.checks.map(c=>c.kind).join('+')].join(','));
        yards.push(top);
        totals.guides++;
      } catch(error) {fail([file,scale,seam,mode].join(' '),error);}
    }
  }
  totals.designs++;
  const summary=[yards.length===perDesign?'PASS':'FAIL', file, yards.length+'/'+perDesign,yards.length ? Math.min(...yards)+'–'+Math.max(...yards)+' yd' : ''].join(' ');
  console.log(summary);
}
console.log('Guide notices', notices);
console.log('Totals', totals);
if (args.length) fs.writeFileSync(args[1], output.join('\n') + '\n');
if (failures.length) throw new Error(failures.join('\n'));
assert.equal(totals.guides, expected);
assert.equal(totals.roundTrips, roundTrips.length * perDesign);
console.log('PASS ' + totals.guides + '/' + expected);
