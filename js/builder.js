/* The "New shape" dialog: build from a basic shape, or draw point to point on a grid. */

import { cutPlan } from './cut-plan.js';
import { cuttingPage } from './cutting-page.js';
import { geo } from './geometry.js';
import { quiltEdits } from './quilt-edits.js';
import { store } from './store.js';
import { ui } from './ui.js';

const { svgElement: el } = ui;
const $ = (sel, root = document) => root.querySelector(sel);

let dlg, tab = 'basic';
let editing = null; // shape being edited, or null for a new one
let nameTouched = false, readShapeName;

const basic = { type: 'square', params: {} };
const draw = { pts: [], closed: false, cursor: null, board: 12, snap: 0.25 };

const fmtIn = (v) => `${+v.toFixed(2)}″`;
const coarse = () => matchMedia('(pointer: coarse)').matches;

// Small SVG preview of a polygon, fitted into a box.
function thumb(points, size = 44, cls = 'thumb') {
  const b = geo.bounds(points);
  const pad = Math.max(b.w, b.h) * 0.08 || 1;
  const svg = el('svg', {
    class: cls,
    width: size,
    height: size,
    viewBox: `${b.minX - pad} ${b.minY - pad} ${b.w + pad * 2} ${b.h + pad * 2}`,
  });
  el('path', { d: geo.polygonPath(points), 'vector-effect': 'non-scaling-stroke' }, svg);
  return svg;
}

// A tile reads as its type's label, except the diamond set by width and height: its label stays Diamond (names and the
// pattern importer use it), and the tile says what tells it from the diamond set by side and angle.
const TILE_LABELS = { diamond: 'Diamond (W × H)' };
const tileLabel = (type) => TILE_LABELS[type] || geo.SHAPE_TYPES[type].label;
// Each space inside a bracket becomes a no-break space, so the bracket wraps as one piece.
const keepBracketsWhole = (text) => text.replace(/\([^)]*\)/g, (bracket) => bracket.replace(/ /g, '\u00a0'));

function init() {
  dlg = $('#shape-dialog');
  for (const b of dlg.querySelectorAll('[data-tab]')) b.addEventListener('click', () => setTab(b.dataset.tab));
  $('#shape-name').addEventListener('input', () => (nameTouched = true));
  $('#shape-save').addEventListener('click', save);
  $('#shape-cancel').addEventListener('click', () => dlg.close());
  $('#shape-close').addEventListener('click', () => dlg.close());

  // Basic shape types
  const grid = $('#type-grid');
  for (const key of Object.keys(geo.SHAPE_TYPES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'type-btn';
    b.dataset.type = key;
    b.title = tileLabel(key);
    b.append(thumb(geo.buildShape(key, {}), 34));
    const span = document.createElement('span');
    span.textContent = keepBracketsWhole(tileLabel(key));
    b.append(span);
    b.addEventListener('click', () => selectType(key));
    grid.append(b);
  }

  // Drawing board
  const svg = $('#draw-svg');
  svg.addEventListener('pointermove', onDrawMove);
  svg.addEventListener('pointerdown', onDrawDown);
  svg.addEventListener('pointerup', onDrawUp);
  svg.addEventListener('pointercancel', onDrawCancel);
  svg.addEventListener('lostpointercapture', onDrawCancel);
  dlg.addEventListener('close', () => { if (!dlg.open) cancelGesture(); });
  svg.addEventListener('pointerleave', (e) => {
    if (gesture && gesture.id !== e.pointerId) return;
    draw.cursor = null;
    renderDraw();
  });
  svg.addEventListener('dblclick', () => closeShape());
  svg.addEventListener('contextmenu', (e) => e.preventDefault());
  $('#draw-snap').addEventListener('change', (e) => (draw.snap = +e.target.value));
  $('#draw-board').addEventListener('change', (e) => {
    draw.board = +e.target.value;
    renderDraw();
  });
  $('#draw-undo').addEventListener('click', undoPoint);
  $('#draw-clear').addEventListener('click', () => {
    cancelGesture();
    draw.pts = [];
    draw.closed = false;
    renderDraw();
    validate();
  });
  $('#draw-close').addEventListener('click', closeShape);
  dlg.addEventListener('keydown', (e) => {
    if (tab !== 'draw' || e.target.tagName === 'INPUT') return;
    if (e.key === 'Enter') {
      if (e.target.closest('button, select')) return; // Enter on a button or a list is that control's own
      e.preventDefault();
      closeShape();
    } else if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      undoPoint();
    }
  });
}

function open(shape) {
  cancelGesture();
  editing = shape || null;
  nameTouched = !!shape;
  $('#shape-dialog-title').textContent = shape ? 'Edit shape' : 'New shape';
  $('#shape-save').textContent = shape ? 'Save changes' : 'Add to library';
  readShapeName = ui.editName($('#shape-name'), shape ? shape.name : '', 'Shape');
  // A typed shape's outline is always the one its sizes build (§7.2), so it opens on those sizes.
  if (shape && geo.isBuiltInType(shape.type)) {
    basic.params = geo.shapeParams(shape.type, shape.params);
    selectType(shape.type, true);
    // The board holds the shape's own outline, so Draw point to point starts from it and never from an earlier drawing.
    loadBoard(shape.points);
    setTab('basic');
  } else if (shape) {
    // Choosing Basic shape from here is the quilter's own choice to redraw the shape. A drawn shape has no type of
    // its own, so the tab is redrawn from the type last used with cleaned sizes: its boxes and strip line are this visit's.
    basic.params = geo.shapeParams(basic.type, basic.params);
    selectType(basic.type, true);
    loadBoard(shape.points);
    setTab('draw');
  } else {
    draw.pts = [];
    draw.closed = false;
    draw.board = 12;
    basic.params = {};
    selectType(basic.type);
    setTab('basic');
  }
  $('#draw-board').value = String(draw.board);
  $('#draw-snap').value = String(draw.snap);
  dlg.showModal();
  // showModal moves the focus to the dialog's first control, the Basic shape tab, where Enter would leave the drawing.
  if (tab === 'draw') $('#draw-svg').focus({ preventScroll: true });
  showActiveTile();
  renderDraw();
}

const onBoard = (coordinate) => coordinate + 1;

// The smallest board that holds the outline with a 1″ margin each side (the largest when none does), the outline on it, closed.
function loadBoard(points) {
  const b = geo.bounds(points);
  draw.board = [6, 12, 24, 48].find((s) => s >= Math.max(b.w, b.h) + 2) || 48;
  draw.pts = points.map(([x, y]) => [onBoard(x), onBoard(y)]);
  draw.closed = true;
}

// The picker is one row on a phone and keeps its place between openings, so the chosen tile can lie out of sight. A
// tile in a closed dialog or a hidden pane does not scroll: this runs once the dialog is open and when the Basic tab
// shows. Tapping a tile never calls it, since a row that moves under a finger makes the next tap pick the neighbour.
function showActiveTile() {
  const tile = dlg.querySelector('.type-btn.active');
  if (tile) tile.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function setTab(t) {
  cancelGesture();
  tab = t;
  for (const b of dlg.querySelectorAll('[data-tab]')) b.classList.toggle('active', b.dataset.tab === t);
  for (const p of dlg.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== t;
  if (t === 'basic') showActiveTile();
  if (t === 'draw') {
    renderDraw();
    $('#draw-svg').focus({ preventScroll: true });
  }
  autoName();
  validate();
}

// ------------------------------------------------------------ basic shapes
function selectType(key, keepParams) {
  basic.type = key;
  const def = geo.SHAPE_TYPES[key];
  if (!keepParams) basic.params = Object.fromEntries(def.params.map((p) => [p.key, p.def]));
  for (const b of dlg.querySelectorAll('.type-btn')) b.classList.toggle('active', b.dataset.type === key);
  const form = $('#param-form');
  form.innerHTML = '';
  for (const prm of def.params) {
    const label = document.createElement('label');
    label.className = 'field';
    const span = document.createElement('span');
    span.textContent = prm.label;
    label.append(span);
    label.append(prm.choices ? choiceSelect(prm) : numberBox(prm));
    label.querySelector('input, select').setAttribute('aria-describedby', 'basic-strip');
    form.append(label);
  }
  renderBasic();
}

function numberBox(prm) {
  const wrap = document.createElement('div');
  wrap.className = 'input-unit';
  const input = document.createElement('input');
  input.type = 'number';
  input.min = prm.integer ? geo.MIN_SHAPE_COUNT : 0.125;
  if (prm.integer) input.max = geo.MAX_SHAPE_COUNT;
  input.step = prm.integer ? 1 : 0.125;
  input.value = basic.params[prm.key];
  input.addEventListener('input', () => {
    basic.params[prm.key] = input.value;
    renderBasic();
  });
  wrap.append(input);
  if (!prm.integer) {
    const u = document.createElement('em');
    u.textContent = 'in';
    wrap.append(u);
  }
  return wrap;
}

// A size with choices takes only those values: each option names one, in its unit (30°), and a pick is kept as a number.
function choiceSelect(prm) {
  const select = document.createElement('select');
  for (const choice of prm.choices) {
    const option = document.createElement('option');
    option.value = choice;
    option.textContent = prm.unit === 'deg' ? `${choice}°` : String(choice);
    select.append(option);
  }
  select.value = geo.shapeParams(basic.type, basic.params)[prm.key];
  select.addEventListener('change', () => {
    basic.params[prm.key] = +select.value;
    renderBasic();
  });
  return select;
}

function basicPoints() {
  return geo.buildShape(basic.type, basic.params);
}

// The reach limit Save already refuses at (geo.MAX_COORDINATE, 100,000″). It serves here because the browser cannot draw
// an outline far past it either.
const isDrawable = (points) => points.every(([x, y]) => geo.isCoordinate(x) && geo.isCoordinate(y));

function renderBasic() {
  const shape = geo.typedShape(basic.type, basic.params), pts = shape.points;
  const box = $('#basic-preview');
  box.innerHTML = '';
  if (!isDrawable(pts)) {
    $('#basic-dims').textContent = 'That shape is too big.';
    $('#basic-strip').textContent = '';
    autoName();
    validate();
    return;
  }
  box.append(thumb(pts, 220, 'preview'));
  const b = geo.bounds(pts);
  $('#basic-dims').textContent = `${fmtIn(b.w)} wide × ${fmtIn(b.h)} tall`;
  $('#basic-strip').textContent = cuttingPage.stripLine({ id: editing?.id, ...shape }, store.state);
  autoName();
  validate();
}

// ------------------------------------------------------------ point-to-point drawing
function boardPoint(e) {
  const svg = $('#draw-svg');
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const clamp = (v) => Math.max(0, Math.min(draw.board, v));
  let x = clamp(p.x), y = clamp(p.y);
  if (draw.snap > 0 && !e.altKey) {
    x = Math.round(x / draw.snap) * draw.snap;
    y = Math.round(y / draw.snap) * draw.snap;
  }
  return [geo.round(x), geo.round(y)];
}

const near = (a, b, tol) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
const tolerance = () => draw.board / 60;

// Touch: points are placed when the finger lifts (slide to aim first), and a long press on a
// corner removes it.
// One pointer owns a provisional corner edit (or a touch aiming a new corner).
// Discard that edit before changing the outline, so its index can never outlive the corner.
let gesture = null;

function releaseGesture() {
  const { id, timer } = gesture;
  gesture = null;
  clearTimeout(timer);
  const svg = $('#draw-svg');
  if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id);
}

function cancelGesture() {
  if (gesture) {
    const { index, made, at } = gesture;
    releaseGesture();
    if (made) draw.pts.splice(index, 1);
    else if (at) draw.pts[index] = at;
  }
  draw.cursor = null;
}

function appendCorner(p) {
  const last = draw.pts[draw.pts.length - 1];
  if (!last || !near(last, p, 1e-6)) draw.pts.push(p);
}

function onDrawUp(e) {
  if (gesture?.id !== e.pointerId) return;
  const { aiming } = gesture;
  releaseGesture();
  if (!aiming) return;
  const p = draw.cursor || boardPoint(e); // where the finger was aimed, not where it lifted
  draw.cursor = null;
  if (draw.pts.length >= 3 && near(draw.pts[0], p, tolerance() * 1.5)) return closeShape();
  appendCorner(p);
  renderDraw();
  validate();
}

function onDrawCancel(e) {
  if (gesture?.id !== e.pointerId) return;
  cancelGesture();
  renderDraw();
  validate();
}

function onDrawMove(e) {
  if (gesture && gesture.id !== e.pointerId) return;
  const p = boardPoint(e);
  if (gesture && !gesture.aiming) {
    // Compare the unsnapped finger position with the press, even when
    // each step is tiny or the finger later returns to the same corner.
    if (gesture.timer && !near([e.clientX, e.clientY], gesture.pointer, gesture.radius)) {
      clearTimeout(gesture.timer);
      gesture.timer = null;
    }
    draw.pts[gesture.index] = p;
    validate();
  }
  draw.cursor = p;
  renderDraw();
}

function pressCorner(e, i) {
  // A closed outline must keep at least three corners.
  const removable = !draw.closed || draw.pts.length > 3;
  if (e.button === 2 || e.altKey) {
    if (removable) draw.pts.splice(i, 1);
    return;
  }
  if (!draw.closed && i === 0 && draw.pts.length >= 3) {
    draw.closed = true;
    return;
  }
  gesture = { id: e.pointerId, index: i, at: draw.pts[i] };
  if (e.pointerType !== 'touch' || !removable) return;
  gesture.pointer = [e.clientX, e.clientY];
  gesture.radius = tolerance() * 0.5 * $('#draw-svg').getScreenCTM().a;
  gesture.timer = setTimeout(() => {
    releaseGesture();
    draw.pts.splice(i, 1);
    if (!draw.pts.length) draw.closed = false;
    renderDraw();
    validate();
  }, 550);
}

function onDrawDown(e) {
  // Redrawing removes the pressed handle. Keep keyboard commands on the board.
  e.preventDefault();
  if (gesture) return;
  e.currentTarget.focus({ preventScroll: true });
  const p = boardPoint(e);
  const t = e.target;
  if (t.classList.contains('vertex')) {
    pressCorner(e, +t.dataset.i);
  } else if (t.classList.contains('midpoint')) {
    const i = +t.dataset.i;
    draw.pts.splice(i + 1, 0, p);
    gesture = { id: e.pointerId, index: i + 1, made: true };
  } else if (e.pointerType === 'touch' && !draw.closed) {
    gesture = { id: e.pointerId, aiming: true };
    draw.cursor = p;
  } else if (e.button === 0 && !draw.closed) {
    appendCorner(p);
  }
  if (gesture) $('#draw-svg').setPointerCapture(e.pointerId);
  renderDraw();
  validate();
}

function undoPoint() {
  if (gesture) cancelGesture();
  else if (draw.closed) draw.closed = false;
  else draw.pts.pop();
  renderDraw();
  validate();
}

function closeShape() {
  cancelGesture();
  if (draw.pts.length >= 3) draw.closed = true;
  renderDraw();
  validate();
}

function drawOpenPath(svg, pts, cursor, fs, touch) {
  const d = 'M' + pts.map(p => p.join(' ')).join('L');
  el('path', { d, class: 'draw-line', 'vector-effect': 'non-scaling-stroke' }, svg);
  if (!cursor) return;
  const last = pts[pts.length - 1], [x, y] = cursor;
  el('line', { x1: last[0], y1: last[1], x2: x, y2: y, class: 'draw-preview', 'vector-effect': 'non-scaling-stroke' }, svg);
  const len = geo.dist(last, cursor);
  if (!len) return;
  // Keep the length clear of a finger on touch screens.
  const lift = touch ? 3.2 : 0.8;
  const label = el('text', { x: x + fs * 0.8, y: y - fs * lift, 'font-size': fs * (touch ? 1.6 : 1.1), class: 'draw-len' }, svg);
  label.textContent = fmtIn(len);
}

function drawGrid(svg, n, fs) {
  const m = n * 0.04;
  svg.setAttribute('viewBox', `${-m} ${-m} ${n + m * 2} ${n + m * 2}`);
  svg.innerHTML = '';
  el('rect', { x: 0, y: 0, width: n, height: n, class: 'board' }, svg);
  let minor = '', major = '';
  const minorStep = n <= 12 ? 0.25 : n <= 24 ? 0.5 : 1;
  const majorStep = n <= 24 ? 1 : 2;
  for (let v = minorStep; v < n - 1e-6; v += minorStep) {
    const isMajor = Math.abs(v / majorStep - Math.round(v / majorStep)) < 1e-6;
    const d = `M${v} 0V${n}M0 ${v}H${n}`;
    isMajor ? (major += d) : (minor += d);
  }
  el('path', { d: minor, class: 'board-minor', 'vector-effect': 'non-scaling-stroke' }, svg);
  el('path', { d: major, class: 'board-major', 'vector-effect': 'non-scaling-stroke' }, svg);
  for (let v = majorStep; v < n; v += majorStep * (n > 12 ? 2 : 1)) {
    const t = el('text', { x: v, y: -m * 0.3, 'font-size': fs, class: 'board-label' }, svg);
    t.textContent = v;
    const t2 = el('text', { x: -m * 0.5, y: v + fs * 0.35, 'font-size': fs, class: 'board-label' }, svg);
    t2.textContent = v;
  }
}

function drawHandles(svg, pts, touch) {
  const r = draw.board / (touch ? 55 : 110);
  if (draw.closed) {
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      el('circle', { cx: (p[0] + q[0]) / 2, cy: (p[1] + q[1]) / 2, r: r * 0.8, class: 'midpoint', 'data-i': i }, svg);
    });
  }
  pts.forEach((p, i) => {
    const first = i === 0 && !draw.closed;
    el('circle', { cx: p[0], cy: p[1], r: first ? r * 1.5 : r * 1.2, class: first ? 'vertex first' : 'vertex', 'data-i': i }, svg);
  });
}

function drawingHint(pts, touch) {
  if (!pts.length) return touch ? 'Touch the grid, slide to aim, and lift to place the first corner.' : 'Click on the grid to place the first corner.';
  if (!draw.closed) {
    if (pts.length < 3) return `Keep ${touch ? 'tapping' : 'clicking'} to add corners.`;
    return touch ? 'Tap the first point to finish.' : 'Click the first point (or press Enter) to finish.';
  }
  const b = geo.bounds(pts);
  return `${pts.length} corners · ${fmtIn(b.w)} × ${fmtIn(b.h)} · drag points to adjust, ${touch ? 'tap' : 'click'} a midpoint to add one, ${touch ? 'long-press' : 'right-click'} a point to remove it`;
}

function renderDraw() {
  const svg = $('#draw-svg');
  if (!svg) return;
  const { board, pts, cursor, closed } = draw;
  const fs = board / 40, touch = coarse();
  drawGrid(svg, board, fs);
  if (pts.length) {
    if (closed) el('path', { d: geo.polygonPath(pts), class: 'draw-shape', 'vector-effect': 'non-scaling-stroke' }, svg);
    else drawOpenPath(svg, pts, cursor, fs, touch);
    drawHandles(svg, pts, touch);
  }
  if (cursor && !closed) el('circle', { cx: cursor[0], cy: cursor[1], r: board / 160, class: 'draw-cursor' }, svg);

  const c = cursor && !touch ? `Cursor ${fmtIn(cursor[0])}, ${fmtIn(cursor[1])}` : '';
  $('#draw-status').textContent = [drawingHint(pts, touch), c].filter(Boolean).join('   ·   ');
  $('#draw-close').disabled = closed || pts.length < 3;
  $('#draw-undo').disabled = !pts.length;
}

// ------------------------------------------------------------ save
function currentPoints() {
  if (tab === 'basic') return basicPoints();
  if (!draw.closed || draw.pts.length < 3) return null;
  // Only edited drawings use board precision. Compare in board coordinates
  // so a rename or a cancelled drag preserves the source vertices exactly.
  const source = editing?.points;
  if (source?.length === draw.pts.length && source.every(([x, y], i) =>
    onBoard(x) === draw.pts[i][0] && onBoard(y) === draw.pts[i][1])) return source;
  return geo.normalize(draw.pts);
}

function autoName() {
  if (nameTouched) return;
  $('#shape-name').value = tab === 'basic' ? basicName() : 'Custom shape';
}

// A side on the eighth-inch ruler is written as the cutting guide writes it (2⅛″), any other as the sizes are (2.3″).
const sideText = (side) => (cutPlan.isMultiple(side, cutPlan.eighthInch) ? cutPlan.formatInches(side) : fmtIn(side));
const NAMED_BY_SIDE = ['halfDiamond', 'quarterDiamond', 'halfHexagon'];

// From the cleaned sizes, never the text as typed: a size half typed names what is drawn.
function basicName() {
  const type = basic.type, label = geo.SHAPE_TYPES[type].label;
  const pts = basicPoints();
  if (!isDrawable(pts)) return label;
  if (type === 'angleDiamond') {
    const { side, angle } = geo.shapeParams(type, basic.params);
    return `${angle}° diamond, ${sideText(side)} sides`;
  }
  if (NAMED_BY_SIDE.includes(type)) return `${label} ${sideText(geo.shapeParams(type, basic.params).side)}`;
  const b = geo.bounds(pts);
  return `${label} ${+b.w.toFixed(2)}×${+b.h.toFixed(2)}`;
}

// Runs on opening the dialog and after every change to the shape, which is also what takes a refusal off the dialog.
function validate() {
  const pts = currentPoints();
  const ok = pts && geo.polygonArea(pts) > 1e-4;
  $('#shape-save').disabled = !ok;
  $('#shape-refusal').hidden = true;
  return ok;
}

function save() {
  if (gesture) {
    cancelGesture();
    renderDraw();
  }
  if (!validate()) return;
  const name = readShapeName();
  // Preserve omitted params on an existing drawing. Inserting null alone
  // would otherwise turn an untouched Save into an undo step.
  const drawn = editing?.type === 'custom' ? editing : { type: 'custom', params: null };
  const data = tab === 'basic'
    ? { name, ...geo.typedShape(basic.type, basic.params) }
    : { ...drawn, name, points: currentPoints() };
  const st = store.state;
  const change = editing ? quiltEdits.replaceShape(st, editing.id, data) : quiltEdits.addShape(st, data, store.uid);
  const result = quiltEdits.applyChange(change);
  // Not applied: the dialog stays open with the shape as drawn, and a toast would sit behind it, so the line says why.
  if (!result.applied) {
    const refusal = $('#shape-refusal');
    refusal.textContent = result.message || '';
    refusal.hidden = !result.message;
    return;
  }
  dlg.close();
  ui.toast(editing ? 'Shape updated' : `“${name}” added to your library`);
}

export const builder = { init, open, thumb };
