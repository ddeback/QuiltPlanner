/* The "New shape" dialog: build from a basic shape, or draw point to point on a grid. */
(function (Q) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const $ = (sel, root = document) => root.querySelector(sel);

  let dlg, tab = 'basic';
  let editing = null; // shape being edited, or null for a new one
  let nameTouched = false;

  const basic = { type: 'square', params: {} };
  const draw = { pts: [], closed: false, cursor: null, board: 12, snap: 0.25, dragIdx: -1 };

  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  const fmtIn = (v) => `${+v.toFixed(2)}″`;
  const coarse = () => matchMedia('(pointer: coarse)').matches;

  // Small SVG preview of a polygon, fitted into a box.
  function thumb(points, size = 44, cls = 'thumb') {
    const b = Q.geo.bounds(points);
    const pad = Math.max(b.w, b.h) * 0.08 || 1;
    const svg = el('svg', {
      class: cls,
      width: size,
      height: size,
      viewBox: `${b.minX - pad} ${b.minY - pad} ${b.w + pad * 2} ${b.h + pad * 2}`,
    });
    el('path', { d: Q.geo.polygonPath(points), 'vector-effect': 'non-scaling-stroke' }, svg);
    return svg;
  }

  // A tile reads as its type's label, except the diamond set by width and height: its label stays Diamond (names and the
  // pattern importer use it), and the tile says what tells it from the diamond set by side and angle.
  const TILE_LABELS = { diamond: 'Diamond (W × H)' };
  const tileLabel = (type) => TILE_LABELS[type] || Q.geo.SHAPE_TYPES[type].label;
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
    for (const key of Object.keys(Q.geo.SHAPE_TYPES)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'type-btn';
      b.dataset.type = key;
      b.title = tileLabel(key);
      b.append(thumb(Q.geo.buildShape(key, {}), 34));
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
    svg.addEventListener('pointerleave', () => {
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
      draw.pts = [];
      draw.closed = false;
      renderDraw();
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

  const isBuiltInType = (type) => Object.prototype.hasOwnProperty.call(Q.geo.SHAPE_TYPES, type);

  function open(shape) {
    editing = shape || null;
    nameTouched = !!shape;
    $('#shape-dialog-title').textContent = shape ? 'Edit shape' : 'New shape';
    $('#shape-save').textContent = shape ? 'Save changes' : 'Add to library';
    $('#shape-name').value = shape ? shape.name : '';
    // Sizes that no longer draw the stored outline would redraw every placed piece on Save, so the shape opens as drawn.
    const builtIn = !!shape && isBuiltInType(shape.type);
    const sizes = builtIn ? Q.geo.matchingParams(shape) : null;
    $('#shape-as-drawn').hidden = !builtIn || !!sizes;
    if (sizes) {
      basic.params = sizes;
      selectType(shape.type, true);
      // The board holds the shape's own outline, so Draw point to point starts from it and never from an earlier drawing.
      loadBoard(shape.points);
      setTab('basic');
    } else if (shape) {
      // Choosing Basic shape from here is the quilter's own choice to redraw the shape. A drawn shape has no type of
      // its own, so the tab is redrawn from the type last used with cleaned sizes: its boxes and strip line are this visit's.
      const type = builtIn ? shape.type : basic.type;
      basic.params = Q.geo.shapeParams(type, builtIn ? shape.params || {} : basic.params);
      selectType(type, true);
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

  // The smallest board that holds the outline with a 1″ margin each side (the largest when none does), the outline on it, closed.
  function loadBoard(points) {
    const b = Q.geo.bounds(points);
    draw.board = [6, 12, 24, 48].find((s) => s >= Math.max(b.w, b.h) + 2) || 48;
    draw.pts = points.map(([x, y]) => [x + 1, y + 1]);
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
    const def = Q.geo.SHAPE_TYPES[key];
    if (!keepParams) basic.params = Object.fromEntries(def.params.map((p) => [p.key, p.def]));
    for (const b of dlg.querySelectorAll('.type-btn')) b.classList.toggle('active', b.dataset.type === key);
    const form = $('#param-form');
    form.innerHTML = '';
    for (const prm of def.params) {
      const label = document.createElement('label');
      label.className = 'field';
      label.innerHTML = `<span>${prm.label}</span>`;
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
    input.min = prm.integer ? Q.geo.MIN_SHAPE_COUNT : 0.125;
    if (prm.integer) input.max = Q.geo.MAX_SHAPE_COUNT;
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
    select.value = Q.geo.shapeParams(basic.type, basic.params)[prm.key];
    select.addEventListener('change', () => {
      basic.params[prm.key] = +select.value;
      renderBasic();
    });
    return select;
  }

  function basicPoints() {
    return Q.geo.buildShape(basic.type, basic.params);
  }

  // The reach limit Save already refuses at (Q.geo.MAX_COORDINATE, 100,000″). It serves here because the browser cannot draw
  // an outline far past it either.
  const isDrawable = (points) => points.every(([x, y]) => Q.geo.isCoordinate(x) && Q.geo.isCoordinate(y));

  function renderBasic() {
    const pts = basicPoints();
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
    const b = Q.geo.bounds(pts);
    $('#basic-dims').textContent = `${fmtIn(b.w)} wide × ${fmtIn(b.h)} tall`;
    const shape = { id: editing ? editing.id : undefined, type: basic.type, params: Q.geo.shapeParams(basic.type, basic.params), points: pts };
    $('#basic-strip').textContent = Q.cuttingPage.stripLine(shape, Q.store.state);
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
    return [Q.geo.round(x), Q.geo.round(y)];
  }

  const near = (a, b, tol) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
  const tolerance = () => draw.board / 60;

  // Touch: points are placed when the finger lifts (slide to aim first), and a long press on a
  // corner removes it.
  let pendingTouch = false;
  let pressTimer = null;
  let dragStart = null; // the corner being dragged: where it began, and whether this press made it
  const cancelPress = () => {
    clearTimeout(pressTimer);
    pressTimer = null;
  };

  function onDrawUp(e) {
    cancelPress();
    draw.dragIdx = -1;
    dragStart = null;
    if (pendingTouch) {
      pendingTouch = false;
      const p = draw.cursor || boardPoint(e); // where the finger was aimed, not where it lifted
      const first = draw.pts[0];
      if (draw.pts.length >= 3 && near(first, p, tolerance() * 1.5)) {
        closeShape();
      } else {
        const last = draw.pts[draw.pts.length - 1];
        if (!last || !near(last, p, 1e-6)) draw.pts.push(p);
      }
      draw.cursor = null;
      renderDraw();
      validate();
    }
  }

  // A lost touch changes nothing: it adds no corner, does not close the shape, and a corner being dragged goes back to
  // where the drag began (a corner the press made is taken away again).
  function onDrawCancel() {
    cancelPress();
    pendingTouch = false;
    if (draw.dragIdx >= 0 && dragStart) {
      if (dragStart.made) draw.pts.splice(draw.dragIdx, 1);
      else draw.pts[draw.dragIdx] = dragStart.at;
    }
    draw.dragIdx = -1;
    dragStart = null;
    draw.cursor = null;
    renderDraw();
    validate();
  }

  function onDrawMove(e) {
    const p = boardPoint(e);
    if (pressTimer && draw.dragIdx >= 0 && !near(p, draw.pts[draw.dragIdx], tolerance() * 0.5)) cancelPress();
    if (draw.dragIdx >= 0) {
      draw.pts[draw.dragIdx] = p;
      validate();
    }
    draw.cursor = p;
    renderDraw();
  }

  function onDrawDown(e) {
    const p = boardPoint(e);
    const t = e.target;
    $('#draw-svg').setPointerCapture(e.pointerId);
    if (t.classList.contains('vertex')) {
      const i = +t.dataset.i;
      if (e.button === 2 || e.altKey) {
        if (draw.pts.length > 3 || !draw.closed) draw.pts.splice(i, 1);
        if (!draw.pts.length) draw.closed = false;
      } else if (!draw.closed && i === 0 && draw.pts.length >= 3) {
        closeShape();
      } else {
        draw.dragIdx = i;
        dragStart = { at: draw.pts[i], made: false };
        if (e.pointerType === 'touch' && (draw.pts.length > 3 || !draw.closed)) {
          pressTimer = setTimeout(() => {
            pressTimer = null;
            draw.dragIdx = -1;
            dragStart = null;
            draw.pts.splice(i, 1);
            if (!draw.pts.length) draw.closed = false;
            renderDraw();
            validate();
          }, 550);
        }
      }
    } else if (t.classList.contains('midpoint')) {
      const i = +t.dataset.i;
      draw.pts.splice(i + 1, 0, p);
      draw.dragIdx = i + 1;
      dragStart = { at: p, made: true };
    } else if (e.pointerType === 'touch' && !draw.closed) {
      pendingTouch = true;
      draw.cursor = p;
    } else if (e.button === 0 && !draw.closed) {
      const last = draw.pts[draw.pts.length - 1];
      if (!last || !near(last, p, 1e-6)) draw.pts.push(p);
    }
    renderDraw();
    validate();
  }

  function undoPoint() {
    if (draw.closed) draw.closed = false;
    else draw.pts.pop();
    renderDraw();
    validate();
  }

  function closeShape() {
    if (draw.pts.length >= 3) draw.closed = true;
    renderDraw();
    validate();
  }

  function renderDraw() {
    const svg = $('#draw-svg');
    if (!svg) return;
    const n = draw.board;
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
    const fs = n / 40;
    for (let v = majorStep; v < n; v += majorStep * (n > 12 ? 2 : 1)) {
      const t = el('text', { x: v, y: -m * 0.3, 'font-size': fs, class: 'board-label' }, svg);
      t.textContent = v;
      const t2 = el('text', { x: -m * 0.5, y: v + fs * 0.35, 'font-size': fs, class: 'board-label' }, svg);
      t2.textContent = v;
    }

    const pts = draw.pts;
    if (pts.length) {
      if (draw.closed) {
        el('path', { d: Q.geo.polygonPath(pts), class: 'draw-shape', 'vector-effect': 'non-scaling-stroke' }, svg);
      } else {
        const d = 'M' + pts.map((p) => p.join(' ')).join('L');
        el('path', { d, class: 'draw-line', 'vector-effect': 'non-scaling-stroke' }, svg);
        if (draw.cursor) {
          const last = pts[pts.length - 1];
          el('line', { x1: last[0], y1: last[1], x2: draw.cursor[0], y2: draw.cursor[1], class: 'draw-preview', 'vector-effect': 'non-scaling-stroke' }, svg);
          const len = Math.hypot(draw.cursor[0] - last[0], draw.cursor[1] - last[1]);
          if (len > 0) {
            // Keep the length readout clear of a finger on touch screens.
            const lift = coarse() ? 3.2 : 0.8;
            const t = el('text', { x: draw.cursor[0] + fs * 0.8, y: draw.cursor[1] - fs * lift, 'font-size': fs * (coarse() ? 1.6 : 1.1), class: 'draw-len' }, svg);
            t.textContent = fmtIn(len);
          }
        }
      }
      const r = n / (coarse() ? 55 : 110);
      if (draw.closed) {
        pts.forEach((p, i) => {
          const q = pts[(i + 1) % pts.length];
          el('circle', { cx: (p[0] + q[0]) / 2, cy: (p[1] + q[1]) / 2, r: r * 0.8, class: 'midpoint', 'data-i': i }, svg);
        });
      }
      pts.forEach((p, i) => {
        const cls = 'vertex' + (i === 0 && !draw.closed ? ' first' : '');
        el('circle', { cx: p[0], cy: p[1], r: i === 0 && !draw.closed ? r * 1.5 : r * 1.2, class: cls, 'data-i': i }, svg);
      });
    }
    if (draw.cursor && !draw.closed) {
      el('circle', { cx: draw.cursor[0], cy: draw.cursor[1], r: n / 160, class: 'draw-cursor' }, svg);
    }

    const status = $('#draw-status');
    const c = draw.cursor && !coarse() ? `Cursor ${fmtIn(draw.cursor[0])}, ${fmtIn(draw.cursor[1])}` : '';
    let info;
    const tap = coarse() ? 'Tap' : 'Click';
    if (!pts.length) info = coarse() ? 'Touch the grid, slide to aim, and lift to place the first corner.' : 'Click on the grid to place the first corner.';
    else if (!draw.closed) info = pts.length < 3 ? `Keep ${coarse() ? 'tapping' : 'clicking'} to add corners.` : `${tap} the first point${coarse() ? '' : ' (or press Enter)'} to finish.`;
    else {
      const b = Q.geo.bounds(pts);
      info = `${pts.length} corners · ${fmtIn(b.w)} × ${fmtIn(b.h)} · drag points to adjust, ${tap.toLowerCase()} a midpoint to add one, ${coarse() ? 'long-press' : 'right-click'} a point to remove it`;
    }
    status.textContent = [info, c].filter(Boolean).join('   ·   ');
    $('#draw-close').disabled = draw.closed || pts.length < 3;
    $('#draw-undo').disabled = !pts.length;
  }

  // ------------------------------------------------------------ save
  function currentPoints() {
    if (tab === 'basic') return basicPoints();
    return draw.closed && draw.pts.length >= 3 ? Q.geo.normalize(draw.pts) : null;
  }

  function autoName() {
    if (nameTouched) return;
    let name = '';
    if (tab === 'basic') {
      name = basicName();
    } else {
      name = 'Custom shape';
    }
    $('#shape-name').value = name;
  }

  // A side on the eighth-inch ruler is written as the cutting guide writes it (2⅛″), any other as the sizes are (2.3″).
  const sideText = (side) => (Q.cutPlan.isMultiple(side, Q.cutPlan.eighthInch) ? Q.cutPlan.formatInches(side) : fmtIn(side));
  const NAMED_BY_SIDE = ['halfDiamond', 'quarterDiamond', 'halfHexagon'];

  // From the cleaned sizes, never the text as typed: a size half typed names what is drawn.
  function basicName() {
    const type = basic.type, label = Q.geo.SHAPE_TYPES[type].label;
    const pts = basicPoints();
    if (!isDrawable(pts)) return label;
    if (type === 'angleDiamond') {
      const { side, angle } = Q.geo.shapeParams(type, basic.params);
      return `${angle}° diamond, ${sideText(side)} sides`;
    }
    if (NAMED_BY_SIDE.includes(type)) return `${label} ${sideText(Q.geo.shapeParams(type, basic.params).side)}`;
    const b = Q.geo.bounds(pts);
    return `${label} ${+b.w.toFixed(2)}×${+b.h.toFixed(2)}`;
  }

  // Runs on opening the dialog and after every change to the shape, which is also what takes a refusal off the dialog.
  function validate() {
    const pts = currentPoints();
    const ok = pts && Q.geo.polygonArea(pts) > 1e-4;
    $('#shape-save').disabled = !ok;
    $('#shape-refusal').hidden = true;
    return ok;
  }

  function save() {
    if (!validate()) return;
    const points = currentPoints();
    const name = $('#shape-name').value.trim() || 'Shape';
    const data =
      tab === 'basic'
        ? { name, type: basic.type, params: Q.geo.shapeParams(basic.type, basic.params), points }
        : { name, type: 'custom', params: null, points };
    const st = Q.store.state;
    const change = editing ? Q.quiltEdits.replaceShape(st, editing.id, data) : Q.quiltEdits.addShape(st, data, Q.store.uid);
    const result = Q.quiltEdits.applyChange(change);
    // Not applied: the dialog stays open with the shape as drawn, and a toast would sit behind it, so the line says why.
    if (!result.applied) {
      const refusal = $('#shape-refusal');
      refusal.textContent = result.message || '';
      refusal.hidden = !result.message;
      return;
    }
    dlg.close();
    Q.ui.toast(editing ? 'Shape updated' : `“${name}” added to your library`);
  }

  Q.builder = { init, open, thumb };
})((window.Q = window.Q || {}));
