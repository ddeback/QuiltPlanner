/* The quilt canvas: rendering, selection, dragging, snapping, rotation, zoom and pan. */
(function (Q) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const EMPTY_FILL = '#e4ded3';
  const ROTATE_HANDLE_PX = 28;
  const SEL_BOX_PAD_PX = 4;
  const FRAME_MARGIN_PX = 32; // room left around a framed selection
  const MIN_ZOOM = 1; // screen pixels per inch
  const MAX_ZOOM = 400;

  const editor = {
    selection: new Set(),
    multiSelect: false, // touch: taps add to / remove from the selection
    view: { x: 0, y: 0, scale: 12 }, // scale = screen pixels per inch
  };

  let stage, svg, defs, gridG, quiltRect, quiltLabel, piecesG, overlayG;
  const pieceRecords = new Map();
  const patternRecords = new Map();
  // What the pieces layer shows: the piece list and look drawPieces last drew, and the ids of pieces a drag has since
  // drawn elsewhere, whose transforms the next redraw puts back. Null until the first draw.
  let drawn = null;
  let redraws = 0; // render() calls, so a release can tell whether its change's notice redrew the quilt
  let overlayScale = null; // the zoom renderOverlay last drew at: a pan leaves the outline as it is, a zoom redraws it
  let drag = null;
  // The black-and-white view: the canvas draws each fabric as its grey, so only how light or dark it is shows. Not saved.
  let valueView = false;
  let spaceDown = false;
  const touches = new Map(); // active touch pointers: id -> [clientX, clientY]
  let clipboard = null;
  // Cached stage bounding client rect, invalidated on resize/scroll and refreshed on press so drags/pinches avoid reflows.
  let stageRect = null;
  // Leading-edge + rAF trailing pointermove coalescer: first move in a frame runs immediately; bursts coalesce to frame end.
  let moveRaf = 0;
  let queuedMove = null;
  // The quilt's placed blocks by linked piece id, and the piece list and definitions they were worked out from: a press,
  // every move of a box drag and every overlay drawing read them, and Q.blocks.placedBlocks reads every piece.
  let linked = null;

  function invalidateStageRect() {
    stageRect = null;
  }

  function getStageRect() {
    return stageRect || (stageRect = stage.getBoundingClientRect());
  }

  function clearMoveQueue() {
    if (moveRaf) {
      cancelAnimationFrame(moveRaf);
      moveRaf = 0;
    }
    queuedMove = null;
  }

  function drainQueuedMove() {
    if (!queuedMove) return;
    const pending = queuedMove;
    queuedMove = null;
    applyPointerMove(pending);
  }

  function flushQueuedMove() {
    if (moveRaf) {
      cancelAnimationFrame(moveRaf);
      moveRaf = 0;
    }
    drainQueuedMove();
  }

  const S = () => Q.store.state;
  const fmt = (v) => +v.toFixed(2);

  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  // ---------------------------------------------------------------- setup
  function init(stageEl) {
    stage = stageEl;
    svg = el('svg', { class: 'quilt-canvas', tabindex: '0' }, stage);
    defs = el('defs', {}, svg);
    addValueFilter(el('defs', {}, svg));
    const world = el('g', {}, svg);
    quiltRect = el('rect', { class: 'quilt-bg', x: 0, y: 0 }, world);
    gridG = el('g', { class: 'grid' }, world);
    piecesG = el('g', { class: 'pieces' }, world);
    el('rect', { class: 'quilt-edge', x: 0, y: 0, fill: 'none' }, world);
    quiltLabel = el('text', { class: 'quilt-label' }, world);
    overlayG = el('g', { class: 'overlay' }, world);

    // The first sight of the stage's size fits the quilt to it, unless a fit has already run: a saved quilt can load,
    // and a notice fit the quilt below it, before the first layout.
    new ResizeObserver(() => {
      invalidateStageRect();
      if (!editor._fitted) fit(); // fit() waits for a stage with a size
      updateViewBox();
    }).observe(stage);
    window.addEventListener('resize', invalidateStageRect, { passive: true });
    window.addEventListener('scroll', invalidateStageRect, { capture: true, passive: true });

    svg.addEventListener('pointerdown', onPointerDown);
    svg.addEventListener('pointermove', onPointerMove);
    svg.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('pointercancel', onPointerCancel);
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('contextmenu', (e) => e.preventDefault());

    noteFocusKind();
    // An open modal dialog keeps Space, as it keeps the app's shortcuts: a tall dialog may scroll on it. So does a
    // control Space presses, once the keyboard reached it, and a control that has already taken the key (a shape in
    // the library adds itself).
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.defaultPrevented || isTyping(e) || spacePresses(e.target)) return;
      if (document.querySelector('dialog[open]')) return;
      if (!spaceDown) stage.classList.add('can-pan');
      spaceDown = true;
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        spaceDown = false;
        stage.classList.remove('can-pan');
      }
    });
    // Once the window has lost focus the Space keyup and a finger's lift may never arrive. A mouse drag carries on:
    // a lone Alt can blur the window on Windows, and onPointerMove ends a drag whose button was let go elsewhere.
    window.addEventListener('blur', () => {
      spaceDown = false;
      stage.classList.remove('can-pan');
      if (touches.size > 0) cancelDrag();
      touches.clear();
    });

    // Drag & drop from the shape and fabric libraries.
    stage.addEventListener('dragover', (e) => {
      const t = e.dataTransfer.types;
      if (t.includes('application/x-quilt-shape') || t.includes('application/x-quilt-fabric')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    });
    stage.addEventListener('drop', (e) => {
      const shapeId = e.dataTransfer.getData('application/x-quilt-shape');
      const fabricId = e.dataTransfer.getData('application/x-quilt-fabric');
      if (shapeId) {
        e.preventDefault();
        invalidateStageRect();
        addPiece(shapeId, clientToWorld(e));
      } else if (fabricId) {
        e.preventDefault();
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const g = hit && hit.closest('.piece');
        if (!g) return Q.ui && Q.ui.toast('Drop the fabric onto a piece');
        const id = g.dataset.id;
        applyFabric(fabricId, editor.selection.has(id) ? [...editor.selection] : [id]);
      }
    });

    Q.store.subscribe((reason) => {
      if (reason === 'selection' || reason === 'cutting' || reason === 'save-status') return;
      const held = new Map(S().pieces.map((p) => [p.id, p]));
      // Dropped before anything is drawn (fit() may draw the overlay, and render() below always does), and not drawn
      // back: render() draws the quilt as it now is. A drag the notice left alone keeps showing its preview.
      if (isDragOutdated(held)) {
        clearMoveQueue();
        drag = null;
      }
      if (reason === 'load') {
        editor.selection.clear();
        fit();
      }
      for (const id of [...editor.selection]) if (!held.has(id)) editor.selection.delete(id);
      renderKeepingDrag();
    });
  }

  // Lives in a <defs> of its own, which drawPieces never empties: a print's tile names it while the view is on.
  function addValueFilter(viewDefs) {
    const filter = el('filter', { id: 'value-grey', 'color-interpolation-filters': 'sRGB' }, viewDefs);
    el('feColorMatrix', { type: 'saturate', values: '0' }, filter);
  }

  // A focused slider keeps only the keys that move it, so every shortcut and Space-to-pan still work after one.
  const SLIDER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
  const isTyping = (e) => {
    const t = e.target;
    if (t && t.tagName === 'INPUT' && t.type === 'range') return SLIDER_KEYS.has(e.key);
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  };

  // Space presses the control the keyboard reached, as Enter does, and otherwise pans the canvas, as it always has. The
  // focus takes the kind of the input used last when it arrives: a dialog closed with the mouse hands the focus back to
  // its opener with no key pressed, and a window back at the front refocuses the button a click left focused. Only a key
  // that moves the focus is keyboard use. Escape, Enter, Space and the shortcuts leave the kind as it was, so the focus a
  // dialog opened with the mouse and closed with Escape gives back stays the mouse's, and so does the focus after
  // Alt+Tab away and back. A click on the control that has the focus makes it the mouse's, though no focus moves.
  const SPACE_PRESSES = 'button, a[href], summary, [role=button], [role=link], [role=menuitem], [role=tab], [role=switch], [role=checkbox]';
  const FOCUS_MOVING_KEYS = new Set(['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);
  let pointerUsedLast = false;
  let focusFromPointer = false;

  function noteFocusKind() {
    window.addEventListener('pointerdown', (e) => {
      pointerUsedLast = true;
      const focused = document.activeElement;
      if (focused && focused.contains(e.target)) focusFromPointer = true;
    }, true);
    window.addEventListener('keydown', (e) => {
      if (FOCUS_MOVING_KEYS.has(e.key)) pointerUsedLast = false;
    }, true);
    window.addEventListener('focusin', () => (focusFromPointer = pointerUsedLast), true);
  }

  const spacePresses = (target) => !focusFromPointer && target instanceof Element && target.matches(SPACE_PRESSES);

  // ---------------------------------------------------------------- view
  function updateViewBox() {
    const { x, y, scale } = editor.view;
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    svg.setAttribute('viewBox', `${x} ${y} ${w / scale} ${h / scale}`);
    renderGrid();
    // The outline holds quilt inches and screen-sized parts (the box's padding, the handle), so only a new zoom changes it.
    if (scale !== overlayScale) renderOverlay();
    if (editor.onViewChange) editor.onViewChange(editor.view);
  }

  // The screen pixels fit() keeps clear at the stage's top, besides its padding: the `top` asked for. Anything else (a
  // click on a fit button passes its event) or a `top` that leaves no room under it asks for none.
  function topKeptClear(top, stageHeight, pad) {
    if (typeof top !== 'number' || top <= 0) return 0;
    return stageHeight - top - pad * 2 > 0 ? top : 0;
  }

  // Shows the whole quilt, centred. { top } keeps that many screen pixels at the stage's top clear of it, for what covers
  // the canvas there (a notice).
  function fit(options = {}) {
    const q = S().quilt;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    editor._fitted = true;
    const pad = Math.min(64, Math.min(w, h) * 0.06);
    const top = topKeptClear(options.top, h, pad);
    const scale = Math.max(MIN_ZOOM, Math.min((w - pad * 2) / q.width, (h - top - pad * 2) / q.height));
    editor.view = { scale, x: q.width / 2 - w / 2 / scale, y: q.height / 2 - (top + h) / 2 / scale };
    updateViewBox();
  }

  function zoomAt(factor, clientX, clientY) {
    const r = getStageRect();
    const cx = clientX == null ? r.width / 2 : clientX - r.left;
    const cy = clientY == null ? r.height / 2 : clientY - r.top;
    const v = editor.view;
    const wx = v.x + cx / v.scale, wy = v.y + cy / v.scale;
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.scale * factor));
    editor.view = { scale, x: wx - cx / scale, y: wy - cy / scale };
    updateViewBox();
  }

  // Brings the selection into view without zooming in, so a tiny piece never fills the screen:
  // pans when it fits at the current zoom, zooms out just enough when it does not.
  function frameSelection() {
    const b = selectionBounds();
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!b || !w || !h) return;
    const v = editor.view;
    const m = FRAME_MARGIN_PX / v.scale;
    if (b.minX - m >= v.x && b.minY - m >= v.y && b.maxX + m <= v.x + w / v.scale && b.maxY + m <= v.y + h / v.scale) return;
    const fits = b.w * v.scale + 2 * FRAME_MARGIN_PX <= w && b.h * v.scale + 2 * FRAME_MARGIN_PX <= h;
    const room = Math.min((w - 2 * FRAME_MARGIN_PX) / b.w, (h - 2 * FRAME_MARGIN_PX) / b.h);
    const scale = fits ? v.scale : Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, room));
    editor.view = { scale, x: b.minX + b.w / 2 - w / 2 / scale, y: b.minY + b.h / 2 - h / 2 / scale };
    updateViewBox();
  }

  function clientToWorld(e) {
    const r = getStageRect();
    const v = editor.view;
    return [v.x + (e.clientX - r.left) / v.scale, v.y + (e.clientY - r.top) / v.scale];
  }

  // The middle of the visible canvas, in quilt inches.
  function viewCentre() {
    const v = editor.view;
    return [v.x + stage.clientWidth / 2 / v.scale, v.y + stage.clientHeight / 2 / v.scale];
  }

  function onWheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 40 || e.deltaMode !== 0) {
      // Mouse wheel or pinch: zoom around the cursor.
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015) * (e.deltaMode === 1 ? 30 : 1));
      zoomAt(factor, e.clientX, e.clientY);
    } else {
      // Trackpad two-finger scroll: pan.
      editor.view.x += e.deltaX / editor.view.scale;
      editor.view.y += e.deltaY / editor.view.scale;
      updateViewBox();
    }
  }

  // ---------------------------------------------------------------- the black-and-white view
  function setValueView(on) {
    if (!!on === valueView) return;
    valueView = !!on;
    renderKeepingDrag(); // the view is part of lookNow, so this is one full redraw
    if (editor.onValueViewChange) editor.onValueViewChange(valueView);
  }

  // A colour as the black-and-white view draws it: its grey, by the colour's own values (Rec. 709 luma, as CSS
  // grayscale() weighs them, so a library swatch matches its pieces). A colour that is not a hex colour stays as it is.
  const HEX_COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
  function greyOf(colour) {
    const m = HEX_COLOUR.exec(colour);
    if (!m) return colour;
    const hex = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const grey = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b).toString(16).padStart(2, '0');
    return '#' + grey.repeat(3);
  }

  // A plain colour the canvas paints: the quilt's background, a solid fabric, the no-fabric fill.
  const shownColour = (colour) => (valueView ? greyOf(colour) : colour);

  // ---------------------------------------------------------------- rendering
  const fmt4 = (v) => +v.toFixed(4);

  function fillSpecFor(piece, shape, fabricsById) {
    const fabric = piece.fabricId && fabricsById.get(piece.fabricId);
    if (!fabric) return { fill: shownColour(EMPTY_FILL), pattern: null };
    if (fabric.kind === 'color') return { fill: shownColour(fabric.color), pattern: null };
    const asset = Q.store.fabricAsset(fabric);
    const zoom = (piece.fill && piece.fill.zoom) || 1;
    const tw = fmt4((fabric.widthIn || 6) * zoom);
    const th = fmt4(((fabric.widthIn || 6) * zoom) * (fabric.imgH / fabric.imgW));
    const pid = 'pf-' + piece.id;
    return {
      fill: `url(#${pid})`,
      pattern: {
        pid,
        w: String(tw),
        h: String(th),
        transform: Q.M.toSvg(Q.geo.fabricMatrix(piece, shape)),
        href: fabric.dataUrl && asset ? asset.url : '',
        grey: valueView,
      },
    };
  }

  function syncPattern(pieceId, spec) {
    let rec = patternRecords.get(pieceId);
    if (!rec) {
      const pattern = el('pattern', {
        id: spec.pid,
        patternUnits: 'userSpaceOnUse',
        width: spec.w,
        height: spec.h,
        patternTransform: spec.transform,
      }, defs);
      const imageAttrs = { href: spec.href, width: spec.w, height: spec.h, preserveAspectRatio: 'none' };
      if (spec.grey) imageAttrs.filter = 'url(#value-grey)';
      const image = el('image', imageAttrs, pattern);
      patternRecords.set(pieceId, {
        pattern, image, w: spec.w, h: spec.h, transform: spec.transform, href: spec.href, grey: spec.grey,
      });
      return;
    }
    if (rec.w !== spec.w) {
      rec.pattern.setAttribute('width', spec.w);
      rec.image.setAttribute('width', spec.w);
      rec.w = spec.w;
    }
    if (rec.h !== spec.h) {
      rec.pattern.setAttribute('height', spec.h);
      rec.image.setAttribute('height', spec.h);
      rec.h = spec.h;
    }
    if (rec.transform !== spec.transform) {
      rec.pattern.setAttribute('patternTransform', spec.transform);
      rec.transform = spec.transform;
    }
    if (rec.href !== spec.href) {
      rec.image.setAttribute('href', spec.href);
      rec.href = spec.href;
    }
    if (rec.grey !== spec.grey) {
      if (spec.grey) rec.image.setAttribute('filter', 'url(#value-grey)');
      else rec.image.removeAttribute('filter');
      rec.grey = spec.grey;
    }
  }

  // How each piece's edge is drawn. In colour: the quilt's seam lines, or none. In the black-and-white view a 1 px line
  // in the piece's own fill, which closes the light hairline two touching pieces would show; seam lines would read as
  // a dark value, so they are left out.
  function edgeStrokeColor(q, fill) {
    if (valueView) return fill;
    return q.seams ? q.seamColor : 'none';
  }

  function syncPiece(p, shape, q, fillAttr) {
    const transform = Q.M.toSvg(Q.geo.pieceMatrix(p, shape));
    const d = shapePath(shape);
    const stroke = edgeStrokeColor(q, fillAttr);
    const stroked = stroke !== 'none';

    let rec = pieceRecords.get(p.id);
    if (!rec) {
      const g = el('g', { class: 'piece', 'data-id': p.id, transform });
      const pathAttrs = { d, fill: fillAttr, stroke, 'stroke-linejoin': 'round' };
      if (stroked) {
        pathAttrs['stroke-width'] = '1';
        pathAttrs['vector-effect'] = 'non-scaling-stroke';
      }
      const path = el('path', pathAttrs, g);
      rec = { g, path, transform, d, fillAttr, stroke, stroked };
      pieceRecords.set(p.id, rec);
      return rec;
    }
    if (rec.transform !== transform) {
      rec.g.setAttribute('transform', transform);
      rec.transform = transform;
    }
    if (rec.d !== d) {
      rec.path.setAttribute('d', d);
      rec.d = d;
    }
    if (rec.fillAttr !== fillAttr) {
      rec.path.setAttribute('fill', fillAttr);
      rec.fillAttr = fillAttr;
    }
    if (rec.stroke !== stroke) {
      rec.path.setAttribute('stroke', stroke);
      rec.stroke = stroke;
    }
    if (rec.stroked !== stroked) {
      if (stroked) {
        rec.path.setAttribute('stroke-width', '1');
        rec.path.setAttribute('vector-effect', 'non-scaling-stroke');
      } else {
        rec.path.removeAttribute('stroke-width');
        rec.path.removeAttribute('vector-effect');
      }
      rec.stroked = stroked;
    }
    return rec;
  }

  // A change that only moved pieces (a move drag's release, a nudge) redraws their transforms: fill patterns are in
  // piece space, so nothing else drawPieces draws can differ. Rebuilding every piece element would cost far more.
  function render() {
    redraws++;
    const pieces = S().pieces;
    const moved = movedOnly(pieces);
    if (!moved) return drawPieces(pieces);
    updatePieceTransforms(moved);
    rememberDrawn(pieces, drawn.look);
    renderOverlay();
  }

  // Redraws the quilt, then puts a drag under way back where it shows its pieces: render() draws the quilt's own.
  function renderKeepingDrag() {
    render();
    if (drag && (drag.offset || drag.preview)) noteDrawnAway(drag);
    if (drag && drag.offset) updatePieceTransforms(drag.pieces, drag.offset);
    else if (drag && drag.preview) updatePieceTransforms(drag.preview);
  }

  function rememberDrawn(pieces, look) {
    drawn = { pieces, look, away: new Set(), awayOf: null };
  }

  // The pieces to redraw when `pieces` differ from the drawn list only in where pieces sit and the look is as drawn:
  // the moved ones and the ones a drag drew elsewhere. Null when anything else differs, so a full redraw is due. An
  // unchanged piece object counts as drawn: a piece changed in place would keep its old picture, so every change makes
  // a new piece object; the lint rule quilt-writes-through-edits cannot catch x, y or Object.assign.
  function movedOnly(pieces) {
    if (!drawn || drawn.pieces.length !== pieces.length || !sameLook(drawn.look, lookNow())) return null;
    const moved = [];
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i], q = drawn.pieces[i];
      if (p !== q && !sameButPlace(p, q)) return null;
      if (p !== q || drawn.away.has(p.id)) moved.push(p);
    }
    return moved;
  }

  // Every piece field drawPieces reads (fillSpecFor, Q.geo.pieceMatrix, Q.geo.fabricMatrix) except x and y.
  const sameButPlace = (p, q) =>
    p.id === q.id && p.shapeId === q.shapeId && p.fabricId === q.fabricId && p.fill === q.fill &&
    p.rotation === q.rotation && p.flipX === q.flipX && p.flipY === q.flipY && p.scale === q.scale;

  // Everything else drawPieces, renderGrid and fillSpecFor draw from. The quilt's fields and the fabrics are changed in
  // place (the quilt panel, Q.store.updateFabric), so their values are kept; the shape library is replaced on change.
  function lookNow() {
    const q = S().quilt;
    return [
      valueView, S().shapes, q.width, q.height, q.background, q.seams, q.seamColor, q.showGrid, q.gridSize,
      ...S().fabrics.flatMap((f) => [f.id, f.kind, f.color, f.widthIn, f.imgW, f.imgH, f.dataUrl]),
    ];
  }

  const sameLook = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  // Draws the quilt with `pieces` in place of its own, to show a change not yet applied (a print slider being dragged).
  // Patches existing <g class="piece"> and <pattern id="pf-..."> nodes in place by piece id instead of rebuilding innerHTML.
  function drawPieces(pieces) {
    const q = S().quilt;
    quiltRect.setAttribute('width', q.width);
    quiltRect.setAttribute('height', q.height);
    quiltRect.setAttribute('fill', shownColour(q.background));
    const edge = quiltRect.parentNode.querySelector('.quilt-edge');
    edge.setAttribute('width', q.width);
    edge.setAttribute('height', q.height);

    const shapesById = new Map(S().shapes.map((s) => [s.id, s]));
    const fabricsById = new Map(S().fabrics.map((f) => [f.id, f]));
    const visible = [];
    const visibleIds = new Set();
    const patternIds = new Set();

    for (const p of pieces) {
      const shape = shapesById.get(p.shapeId);
      if (!shape) continue;
      visible.push([p, shape]);
      visibleIds.add(p.id);
    }

    // Remove departed pieces before walking the order cursor so surviving pieces in order need zero DOM moves.
    for (const [id, rec] of pieceRecords) {
      if (!visibleIds.has(id)) {
        rec.g.remove();
        pieceRecords.delete(id);
      }
    }

    let cursor = piecesG.firstChild;
    for (const [p, shape] of visible) {
      const f = fillSpecFor(p, shape, fabricsById);
      if (f.pattern) {
        patternIds.add(p.id);
        syncPattern(p.id, f.pattern);
      }
      const rec = syncPiece(p, shape, q, f.fill);
      if (rec.g !== cursor) {
        piecesG.insertBefore(rec.g, cursor);
      } else {
        cursor = cursor.nextSibling;
      }
    }

    for (const [id, rec] of patternRecords) {
      if (!patternIds.has(id)) {
        rec.pattern.remove();
        patternRecords.delete(id);
      }
    }

    rememberDrawn(pieces, lookNow());
    renderGrid();
    renderOverlay();
  }

  const pathCache = new WeakMap();
  function shapePath(shape) {
    let d = pathCache.get(shape.points);
    if (!d) {
      d = Q.geo.polygonPath(shape.points);
      pathCache.set(shape.points, d);
    }
    return d;
  }

  function renderGrid() {
    if (!gridG) return;
    const q = S().quilt;
    gridG.innerHTML = '';
    const scale = editor.view.scale;
    quiltLabel.setAttribute('x', 0);
    quiltLabel.setAttribute('y', -8 / scale);
    quiltLabel.setAttribute('font-size', 12 / scale);
    quiltLabel.textContent = `${fmt(q.width)}″ × ${fmt(q.height)}″`;
    if (!q.showGrid) return;
    let step = q.gridSize;
    if (!(step > 0)) return;
    while (step * scale < 6) step *= 2; // keep lines at least 6px apart
    const major = step * 4;
    let minor = '', majorD = '';
    for (let x = step, i = 1; x < q.width - 1e-6; x += step, i++) {
      (i % 4 === 0 ? (s) => (majorD += s) : (s) => (minor += s))(`M${fmt4(x)} 0V${q.height}`);
    }
    for (let y = step, i = 1; y < q.height - 1e-6; y += step, i++) {
      (i % 4 === 0 ? (s) => (majorD += s) : (s) => (minor += s))(`M0 ${fmt4(y)}H${q.width}`);
    }
    void major;
    el('path', { d: minor, class: 'grid-minor', 'vector-effect': 'non-scaling-stroke' }, gridG);
    el('path', { d: majorD, class: 'grid-major', 'vector-effect': 'non-scaling-stroke' }, gridG);
  }

  function selectedPieces() {
    return S().pieces.filter((p) => editor.selection.has(p.id));
  }

  function worldPoints(p) {
    const shape = Q.store.shapeById(p.shapeId);
    return shape ? Q.geo.pieceWorldPoints(p, shape) : [];
  }

  const hasOutline = (p) => worldPoints(p).length > 0;

  function selectionBounds(pieces = selectedPieces()) {
    const pts = [];
    for (const p of pieces) pts.push(...worldPoints(p));
    return pts.length ? Q.geo.bounds(pts) : null;
  }

  // Outlines each piece that has an outline (a piece whose shape is missing has none) and returns the bounds of all it
  // drew, or null when it drew none. The bounds are merged piece by piece so no list of every point is kept.
  function drawOutlines(pieces) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pieces) {
      const pts = worldPoints(p);
      if (!pts.length) continue;
      const d = Q.geo.polygonPath(pts);
      el('path', { d, class: 'sel-halo', 'vector-effect': 'non-scaling-stroke' }, overlayG);
      el('path', { d, class: 'sel-outline', 'vector-effect': 'non-scaling-stroke' }, overlayG);
      const b = Q.geo.bounds(pts);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    return minX <= maxX ? { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY } : null;
  }

  // The pieces' outlines and their placed blocks' outlines, as drawOutlines returns.
  function drawShownOutlines(shown) {
    const b = drawOutlines(shown);
    drawBlockOutlines(shown, overlayG);
    return b;
  }

  // A move drag's outlines, built once at the drag threshold, in one group the drag shifts by its offset, with the
  // outline of each placed block the drag carries whole. Returns the box around the pieces, shifted likewise, or null
  // when none could be drawn.
  function drawMoveOutlines(d) {
    const g = el('g', { class: 'sel-move', transform: moveTransform(d.offset) }, overlayG);
    for (const path of d.paths) {
      el('path', { d: path, class: 'sel-halo', 'vector-effect': 'non-scaling-stroke' }, g);
      el('path', { d: path, class: 'sel-outline', 'vector-effect': 'non-scaling-stroke' }, g);
    }
    drawBlockOutlines(d.pieces, g);
    return movedBounds(d);
  }

  // The dashed outline of each placed block a shown piece belongs to. A block shown whole is drawn into `wholeParent`
  // where its shown pieces put it, so a move drag's group carries it and a rotate drag's preview turns it. A block only
  // partly shown is drawn where the quilt has it: one piece dragged out of it leaves its rectangle in place. Never given
  // the class sel-box, which shiftMoveOverlay finds by class.
  function drawBlockOutlines(shown, wholeParent) {
    for (const { definition, piece, isWhole } of blocksShown(shown)) {
      const corners = blockCorners(definition, piece);
      if (!corners) continue;
      el('path', { d: Q.geo.polygonPath(corners), class: 'block-outline', 'vector-effect': 'non-scaling-stroke' }, isWhole ? wholeParent : overlayG);
    }
  }

  // Each placed block a shown piece belongs to: its definition, whether every piece of it is shown, and the piece to
  // read its place from: its first piece, as shown when the block is shown whole, else as the quilt has it. Plain
  // pieces alone cost one pass over them.
  function blocksShown(shown) {
    if (!shown.some((p) => p.block)) return [];
    const placedOf = placedBlockById();
    const counts = new Map(), firsts = new Map();
    for (const p of shown) {
      const placed = placedOf.get(p.id);
      if (!placed) continue;
      counts.set(placed, (counts.get(placed) || 0) + 1);
      if (p.id === placed.pieces[0].id) firsts.set(placed, p);
    }
    return [...counts].map(([placed, count]) => {
      const isWhole = count === placed.pieces.length;
      return { definition: placed.definition, piece: isWhole ? firsts.get(placed) : placed.pieces[0], isWhole };
    });
  }

  // The four corners of the definition's rectangle where the placed block that `piece` is part of lies. Mirroring a
  // rectangle about its middle gives the same rectangle, so only the placement's middle and angle count. Null when the
  // piece is linked as a part the definition lacks, which leaves no place to read: the open and the edits never leave
  // such a link, but a placed block keeps the piece for isIntact to refuse.
  function blockCorners(definition, piece) {
    const part = definition.parts.find((p) => p.id === piece.block.part);
    if (!part) return null;
    const { x, y, rotation } = Q.blocks.placementOf(definition, part, piece);
    const w = definition.width / 2, h = definition.height / 2;
    return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([dx, dy]) => Q.geo.rotateAround([x + dx, y + dy], [x, y], rotation));
  }

  const moveTransform = ([dx, dy]) => `translate(${dx} ${dy})`;

  function movedBounds(d) {
    if (!d.paths.length) return null;
    const b = d.bounds;
    const [dx, dy] = d.offset;
    return { minX: b.minX + dx, minY: b.minY + dy, maxX: b.maxX + dx, maxY: b.maxY + dy, w: b.w, h: b.h };
  }

  // Outlines the selection and its placed blocks, or during a move or rotate drag the pieces as the drag shows them.
  function renderOverlay(extra) {
    if (!overlayG) return;
    overlayG.innerHTML = '';
    const scale = editor.view.scale;
    const b = drag && drag.offset
      ? drawMoveOutlines(drag)
      : drawShownOutlines(drag && drag.preview ? drag.preview : selectedPieces());
    if (b) {
      const pad = SEL_BOX_PAD_PX / scale;
      el(
        'rect',
        {
          x: b.minX - pad,
          y: b.minY - pad,
          width: b.w + pad * 2,
          height: b.h + pad * 2,
          class: 'sel-box',
          'vector-effect': 'non-scaling-stroke',
        },
        overlayG
      );
      if (!S().locked && (!drag || drag.mode !== 'move')) {
        const cx = b.minX + b.w / 2;
        const top = b.minY - pad;
        const hy = top - ROTATE_HANDLE_PX / scale;
        el('line', { x1: cx, y1: top, x2: cx, y2: hy, class: 'rot-stem', 'vector-effect': 'non-scaling-stroke' }, overlayG);
        const h = el('g', { class: 'rot-handle', transform: `translate(${cx} ${hy}) scale(${1 / scale})` }, overlayG);
        el('circle', { r: 22, class: 'rot-hit' }, h); // generous target for fingers
        el('circle', { r: 9 }, h);
        el('path', { d: 'M-3.5 -1.5a4 4 0 1 0 4 -2.2M0.5 -6.2l0 2.6l-2.6 0', class: 'rot-icon' }, h);
      }
    }
    if (extra && extra.snapPoint) drawSnapDot(extra.snapPoint);
    if (extra && extra.marquee) {
      const m = extra.marquee;
      el('rect', { ...m, class: 'marquee', 'vector-effect': 'non-scaling-stroke' }, overlayG);
    }
    if (b && extra && extra.angle != null) {
      const t = el('text', { x: b.minX + b.w / 2, y: b.maxY + 24 / scale, 'font-size': 12 / scale, 'stroke-width': 3 / scale, class: 'angle-label' }, overlayG);
      t.textContent = `${Math.round(extra.angle)}°`;
    } else if (drag && drag.mode === 'rotate') {
      drag.drawnDeg = undefined;
    }
    overlayScale = scale;
  }

  function drawSnapDot([x, y]) {
    el('circle', { cx: x, cy: y, r: 5 / editor.view.scale, class: 'snap-dot' }, overlayG);
  }

  function overlayChild(cls) {
    for (let i = 0; i < overlayG.children.length; i++) {
      const node = overlayG.children[i];
      if (node.classList.contains(cls)) return node;
    }
    return null;
  }

  // After a move drag's first move only what moves is redrawn: the outline group's shift, the box and the snap dot.
  // Found among the overlay's few children: the outline group holds two paths per moved piece, so no search enters it.
  function shiftMoveOverlay(d, snapPoint) {
    overlayChild('sel-move').setAttribute('transform', moveTransform(d.offset));
    const b = movedBounds(d);
    const box = overlayChild('sel-box');
    if (b && box) {
      const pad = SEL_BOX_PAD_PX / editor.view.scale;
      box.setAttribute('x', b.minX - pad);
      box.setAttribute('y', b.minY - pad);
    }
    const dot = overlayChild('snap-dot');
    if (snapPoint) {
      if (dot) {
        dot.setAttribute('cx', snapPoint[0]);
        dot.setAttribute('cy', snapPoint[1]);
        dot.setAttribute('r', 5 / editor.view.scale);
      } else {
        drawSnapDot(snapPoint);
      }
    } else if (dot) {
      dot.remove();
    }
  }

  function shiftMarqueeOverlay(r) {
    const rect = overlayChild('marquee');
    if (!rect) return false;
    rect.setAttribute('x', r.x);
    rect.setAttribute('y', r.y);
    rect.setAttribute('width', r.width);
    rect.setAttribute('height', r.height);
    return true;
  }

  function sameSet(a, b) {
    if (a.size !== b.size) return false;
    for (const id of a) if (!b.has(id)) return false;
    return true;
  }

  // Draws each piece where the quilt has it, or moved from there by `offset` [dx, dy]: a move drag makes no new pieces.
  function updatePieceTransforms(pieces, offset) {
    const shift = offset && Q.M.translate(offset[0], offset[1]);
    const shapesById = new Map(S().shapes.map((s) => [s.id, s]));
    for (const p of pieces) {
      const rec = pieceRecords.get(p.id);
      const shape = shapesById.get(p.shapeId);
      if (!rec || !shape) continue;
      const m = Q.geo.pieceMatrix(p, shape);
      const transform = Q.M.toSvg(shift ? Q.M.multiply(shift, m) : m);
      if (rec.transform !== transform) {
        rec.g.setAttribute('transform', transform);
        rec.transform = transform;
      }
    }
  }

  // Noted once per drag, so its moves pay nothing for this: a rotate drag's previews hold the ids of its pieces.
  function noteDrawnAway(d) {
    if (!drawn || drawn.awayOf === d) return;
    for (const p of d.pieces) drawn.away.add(p.id);
    drawn.awayOf = d;
  }

  // ---------------------------------------------------------------- selection
  function setSelection(ids) {
    editor.selection = new Set(ids);
    renderOverlay();
    Q.store.emit('selection');
  }

  function selectAll() {
    setSelection(S().pieces.map((p) => p.id));
  }

  function clearSelection() {
    if (editor.selection.size) setSelection([]);
  }

  // ---------------------------------------------------------------- linked blocks
  // Each linked piece's placed block ({ definition, placedId, pieces }), by piece id. Worked out again only when the
  // quilt holds another piece list or other definitions: every edit replaces the list.
  function placedBlockById() {
    const s = S();
    if (!linked || linked.pieces !== s.pieces || linked.definitions !== s.blocks) {
      const byId = new Map();
      if (s.blocks.length) {
        for (const placed of Q.blocks.placedBlocks(s).values()) for (const p of placed.pieces) byId.set(p.id, placed);
      }
      linked = { pieces: s.pieces, definitions: s.blocks, byId };
    }
    return linked.byId;
  }

  // The placed block the piece is part of, or null for a plain piece; a plain piece leaves the placed blocks unread.
  function placedBlockOf(id) {
    const piece = S().pieces.find((p) => p.id === id);
    return (piece && piece.block && placedBlockById().get(id)) || null;
  }

  const isSelectionExactly = (pieces) => editor.selection.size === pieces.length && pieces.every((p) => editor.selection.has(p.id));

  // The ids a press on the piece stands for: a piece of a placed block stands for its whole block.
  const idsPressed = (id, block) => (block ? block.pieces.map((p) => p.id) : [id]);

  // Selects as a plain press on a piece does: a press on a selected piece keeps the selection, ready to drag; any other
  // selects the piece, or its whole placed block. Returns the pressed piece's id when the selection is exactly its
  // placed block, so that the press, if it ends as a click, selects that one piece; else null.
  function selectOnPress(id) {
    const block = placedBlockOf(id);
    if (block && isSelectionExactly(block.pieces)) return id;
    if (!editor.selection.has(id)) setSelection(idsPressed(id, block));
    return null;
  }

  // An adding press (Shift, Ctrl, a tap in multi-select) takes the piece, or its whole placed block, away from the
  // selection when the piece is selected, else adds it.
  function toggleOnPress(id) {
    const next = new Set(editor.selection);
    const isTakenAway = next.has(id);
    for (const i of idsPressed(id, placedBlockOf(id))) isTakenAway ? next.delete(i) : next.add(i);
    setSelection(next);
  }

  // The box drag's selection: what it started from, every piece whose outline the box touches, and every piece of a
  // placed block one of those belongs to.
  function boxedSelection(base, box, outlines) {
    const ids = new Set(base);
    const placedOf = placedBlockById(), taken = new Set();
    for (const outline of outlines) {
      if (!Q.geo.boxHits(box, outline)) continue;
      const placed = placedOf.get(outline.id);
      if (!placed) ids.add(outline.id);
      else if (!taken.has(placed)) {
        taken.add(placed);
        for (const p of placed.pieces) ids.add(p.id);
      }
    }
    return ids;
  }

  // How far, in screen pixels, a press must move to become a drag: a finger is less steady than a mouse.
  const dragThreshold = (isTouch) => (isTouch ? 6 : 3);

  // ---------------------------------------------------------------- pointer interaction
  function onPointerDown(e) {
    clearMoveQueue();
    invalidateStageRect();
    svg.focus({ preventScroll: true });
    const isTouch = e.pointerType === 'touch';
    if (isTouch) {
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) {
        // Second finger: abandon whatever the first finger started and pinch instead.
        cancelDrag();
        startPinch();
        svg.setPointerCapture(e.pointerId);
        return;
      }
      if (touches.size > 2) return;
    }
    const world = clientToWorld(e);
    const target = e.target;

    if (e.button === 1 || (e.button === 0 && spaceDown) || e.button === 2) {
      drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: editor.view.x, vy: editor.view.y };
      stage.classList.add('panning');
    } else if (e.button !== 0) {
      return;
    } else if (target.closest('.rot-handle')) {
      const sel = selectedPieces();
      const b = selectionBounds(sel);
      const c = [b.minX + b.w / 2, b.minY + b.h / 2];
      drag = {
        mode: 'rotate',
        center: c,
        startAngle: Math.atan2(world[1] - c[1], world[0] - c[0]),
        ids: sel.map((p) => p.id),
        pieces: sel,
        preview: null,
        deg: 0,
      };
    } else if (target.closest('.piece')) {
      const id = target.closest('.piece').dataset.id;
      const isAdding = e.shiftKey || e.ctrlKey || e.metaKey || editor.multiSelect;
      if (isAdding) toggleOnPress(id);
      const single = isAdding ? null : selectOnPress(id);
      const sel = selectedPieces();
      // Either drag keeps `single` until the pointer passes the drag threshold, so a second click on a placed block
      // selects one piece while the layout is locked too, for a fabric to follow that part.
      const refusal = S().locked ? null : Q.quiltEdits.moveRefusal(S(), sel.map((p) => p.id));
      if (S().locked) {
        drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: editor.view.x, vy: editor.view.y, touch: isTouch, single };
      } else if (refusal) {
        // Nothing selected can move (laid strips, whole blocks of a larger grid): the press pans as it does while the
        // layout is locked, and the refusal shows once, as the pointer passes the drag threshold (design §9.1).
        drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: editor.view.x, vy: editor.view.y, touch: isTouch, single, refusal };
      } else if (sel.some(hasOutline)) {
        // A piece with no outline (its shape is missing) is not drawn, so a drag of only those has nothing to follow
        // and nothing to measure for a snap.
        drag = {
          mode: 'move',
          touch: isTouch,
          origin: world,
          ids: sel.map((p) => p.id),
          pieces: sel,
          offset: null,
          single,
        };
      }
    } else if (isTouch) {
      // One finger on empty space pans; a tap without moving clears the selection.
      drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: editor.view.x, vy: editor.view.y, tap: true };
    } else {
      const keep = e.shiftKey || editor.multiSelect;
      drag = {
        mode: 'marquee',
        origin: world,
        base: keep ? new Set(editor.selection) : new Set(),
        before: new Set(editor.selection),
        outlines: null,
        outlinesOf: null,
      };
      if (!keep) clearSelection();
    }
    if (drag) svg.setPointerCapture(e.pointerId);
  }

  // Ends whatever gesture is in progress without applying it (a second finger, Escape, pointercancel, a lost button or
  // finger): pieces are drawn back where the quilt has them, a box puts back the selection it started from, and the
  // view stays where it is. Returns whether there was a gesture to end.
  function cancelDrag() {
    clearMoveQueue();
    const d = drag;
    if (!d) return false;
    drag = null;
    stage.classList.remove('panning');
    if (d.preview || d.offset) updatePieceTransforms(d.pieces);
    if (d.mode === 'marquee') setSelection(d.before);
    else renderOverlay();
    return true;
  }

  // The browser took the pointer away (a touch turned into a scroll, say): nothing half-done is applied.
  function onPointerCancel(e) {
    touches.delete(e.pointerId);
    cancelDrag();
  }

  // A move or rotate drag is outdated once the layout is locked, or once the quilt no longer holds one of its pieces as
  // the same object (an undo, a load, a delete, a shape removed). `held` maps each piece id to the piece the quilt holds.
  function isDragOutdated(held) {
    if (!drag || !drag.pieces) return false;
    return S().locked || drag.pieces.some((p) => held.get(p.id) !== p);
  }

  function pinchState() {
    const [a, b] = [...touches.values()];
    return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dist: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) };
  }

  function startPinch() {
    const p = pinchState();
    const r = getStageRect();
    const v = editor.view;
    // World point under the fingers' midpoint stays under it while zooming.
    const anchor = [v.x + (p.mid[0] - r.left) / v.scale, v.y + (p.mid[1] - r.top) / v.scale];
    drag = { mode: 'pinch', dist: p.dist, scale: v.scale, anchor };
  }

  // Done on the first move past the drag threshold, not at the press, so a click that never drags pays nothing for it.
  function prepareMove(d) {
    const movingPts = [];
    const paths = [];
    for (const p of d.pieces) {
      const pts = worldPoints(p);
      if (!pts.length) continue;
      movingPts.push(...pts);
      paths.push(Q.geo.polygonPath(pts));
    }
    d.movingPts = movingPts;
    d.paths = paths;
    d.bounds = Q.geo.bounds(movingPts);
    d.targets = S().quilt.snapPieces ? Q.geo.snapTargets(staticCorners(d.ids)) : null;
  }

  // Every corner a moved group can snap to, in the order the snap search meets them: the other pieces' in quilt order,
  // then the quilt's own four.
  function staticCorners(movingIds) {
    const moving = new Set(movingIds);
    const q = S().quilt;
    const corners = [];
    for (const p of S().pieces) if (!moving.has(p.id)) corners.push(...worldPoints(p));
    corners.push([0, 0], [q.width, 0], [0, q.height], [q.width, q.height]);
    return corners;
  }

  function onPointerMove(e) {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) return;
    // A mouse button let go outside the window (after Alt-Tab) sends no pointerup, so the drag ends at the next move.
    if (touches.size === 0 && e.buttons === 0) {
      cancelDrag();
      return;
    }
    const snap = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey, shiftKey: e.shiftKey };
    if (!moveRaf) {
      applyPointerMove(snap);
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0;
        drainQueuedMove();
      });
    } else {
      queuedMove = snap;
    }
  }

  function applyPointerMove(e) {
    if (!drag) return;
    const world = clientToWorld(e);
    if (drag.mode === 'pinch') {
      if (touches.size < 2) return;
      const p = pinchState();
      const r = getStageRect();
      const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (drag.scale * p.dist) / drag.dist));
      editor.view = { scale, x: drag.anchor[0] - (p.mid[0] - r.left) / scale, y: drag.anchor[1] - (p.mid[1] - r.top) / scale };
      updateViewBox();
    } else if (drag.mode === 'pan') {
      const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
      if (drag.tap && moved > 6) drag.tap = false;
      if (drag.single && moved >= dragThreshold(drag.touch)) drag.single = null;
      if (drag.refusal && moved >= dragThreshold(drag.touch)) {
        if (Q.ui) Q.ui.toast(drag.refusal);
        drag.refusal = null;
      }
      editor.view.x = drag.vx - (e.clientX - drag.sx) / editor.view.scale;
      editor.view.y = drag.vy - (e.clientY - drag.sy) / editor.view.scale;
      updateViewBox();
    } else if (drag.mode === 'move') {
      let dx = world[0] - drag.origin[0];
      let dy = world[1] - drag.origin[1];
      if (!drag.movingPts) {
        if (Math.hypot(dx, dy) * editor.view.scale < dragThreshold(drag.touch)) return;
        drag.single = null;
        prepareMove(drag);
      }
      const snapped = e.altKey ? { dx, dy } : snapDelta(dx, dy, drag);
      const outlined = drag.offset !== null;
      drag.offset = [snapped.dx, snapped.dy];
      noteDrawnAway(drag);
      updatePieceTransforms(drag.pieces, drag.offset);
      if (outlined) shiftMoveOverlay(drag, snapped.snapPoint);
      else renderOverlay(snapped);
    } else if (drag.mode === 'rotate') {
      const c = drag.center;
      const a = Math.atan2(world[1] - c[1], world[0] - c[0]);
      let deg = ((a - drag.startAngle) * 180) / Math.PI;
      deg = e.shiftKey ? Math.round(deg) : Math.round(deg / 15) * 15;
      if (drag.drawnDeg === deg) return;
      // Turned back to 0° the drag shows, and on release applies, nothing.
      drag.deg = deg;
      drag.drawnDeg = deg;
      drag.preview = deg !== 0 ? Q.quiltEdits.rotatePieces(drag.pieces, c, deg) : null;
      const shown = drag.preview || drag.pieces;
      noteDrawnAway(drag);
      updatePieceTransforms(shown);
      renderOverlay({ angle: shown.length === 1 ? Q.geo.normAngle(shown[0].rotation || 0) : deg });
    } else if (drag.mode === 'marquee') {
      const [ox, oy] = drag.origin;
      const r = { x: Math.min(ox, world[0]), y: Math.min(oy, world[1]), width: Math.abs(world[0] - ox), height: Math.abs(world[1] - oy) };
      // Worked out on the first move, and again when the quilt's piece list is replaced (an undo mid-drag).
      if (drag.outlinesOf !== S().pieces) {
        drag.outlines = pieceOutlines(S().pieces);
        drag.outlinesOf = S().pieces;
      }
      const box = { minX: r.x, minY: r.y, maxX: r.x + r.width, maxY: r.y + r.height };
      const next = boxedSelection(drag.base, box, drag.outlines);
      const unchanged = sameSet(next, editor.selection);
      editor.selection = next;
      if (!unchanged || !shiftMarqueeOverlay(r)) renderOverlay({ marquee: r });
    }
  }

  function onPointerUp(e) {
    flushQueuedMove();
    touches.delete(e.pointerId);
    if (!drag) return;
    const d = drag;
    if (d.mode === 'pinch') {
      // Lifting one finger of a pinch: carry on panning with the other.
      const rest = [...touches.values()][0];
      drag = rest ? { mode: 'pan', sx: rest[0], sy: rest[1], vx: editor.view.x, vy: editor.view.y } : null;
      return;
    }
    // Cleared before the release applies, so the redraw on the change's own notice shows the quilt, not the preview.
    drag = null;
    stage.classList.remove('panning');
    if (d.offset || d.preview) {
      const redrawsBefore = redraws;
      applyEdit(d.offset ? Q.quiltEdits.moveBy(S(), d.ids, ...d.offset) : Q.quiltEdits.rotate(S(), d.ids, d.deg));
      Q.store.emit('selection');
      // The change's own notice redrew the pieces and the overlay, so building the overlay again would be wasted.
      if (redraws !== redrawsBefore) return;
      // Refused, or it changed nothing: the pieces go back where the quilt has them.
      updatePieceTransforms(d.pieces);
    } else if (d.single) {
      // A click on a piece of the placed block that was the whole selection.
      setSelection([d.single]);
    } else if (d.mode === 'marquee') {
      setSelection(editor.selection);
    } else if (d.mode === 'pan' && d.tap && !editor.multiSelect) {
      clearSelection();
    }
    renderOverlay();
  }

  function snapDelta(dx, dy, d) {
    const q = S().quilt;
    const thr = (d.touch ? 18 : 10) / editor.view.scale;
    const best = q.snapPieces && d.targets ? Q.geo.nearestSnap(d.targets, d.movingPts, dx, dy, thr) : null;
    if (best) return { dx: dx + best.ex, dy: dy + best.ey, snapPoint: best.point };
    if (q.snapGrid && q.snapStep > 0) {
      const st = q.snapStep;
      const mx = d.bounds.minX + dx, my = d.bounds.minY + dy;
      dx += Math.round(mx / st) * st - mx;
      dy += Math.round(my / st) * st - my;
    }
    return { dx, dy };
  }

  // The outline of each piece that has one, in quilt order: what Q.geo.boxHits reads.
  function pieceOutlines(pieces) {
    const outlines = [];
    for (const p of pieces) {
      const points = worldPoints(p);
      if (points.length) outlines.push({ id: p.id, points, bounds: Q.geo.bounds(points) });
    }
    return outlines;
  }

  // ---------------------------------------------------------------- placement
  // Where Q.quiltEdits puts new pieces: centred on `at` when given, else after the selection, else the middle of the view.
  const placement = (at) => ({ at, afterIds: [...editor.selection], centre: viewCentre() });

  // While the layout is locked nothing may move, appear or disappear; fabrics can still change.
  function layoutLocked() {
    if (!S().locked) return false;
    if (Q.ui) Q.ui.toast('The layout is locked — use the lock button to unlock it');
    return true;
  }

  // Applies a change worked out by Q.quiltEdits; a locked layout gets the lock toast, and a refusal that says why gets
  // that as a toast. Returns whether it was applied.
  function applyEdit(change) {
    const result = Q.quiltEdits.applyChange(change);
    if (result.reason === 'locked') layoutLocked();
    if (result.reason === 'refused' && result.message && Q.ui) Q.ui.toast(result.message);
    return result.applied;
  }

  // The pieces an applied change added become the selection; a change that added none keeps it. What the change says
  // of what it added (whole blocks left unlinked past the most grids a quilt holds) shows as a notice until the next edit.
  function applyAddition(change) {
    if (!applyEdit(change)) return;
    if (change.notice && Q.ui) Q.ui.notice(change.notice, [], { untilEdit: true });
    if (change.added.length) setSelection(change.added);
  }

  function addPiece(shapeId, at) {
    applyAddition(Q.quiltEdits.addPiece(S(), shapeId, placement(at), Q.store.uid));
  }

  function duplicateSelected() {
    applyAddition(Q.quiltEdits.duplicate(S(), [...editor.selection], Q.store.uid));
  }

  function copySelected() {
    if (!editor.selection.size) return false;
    clipboard = Q.quiltEdits.clipboardOf(S(), [...editor.selection]);
    return clipboard.length > 0;
  }

  function cutSelected() {
    if (layoutLocked()) return;
    if (copySelected()) deleteSelected();
  }

  function paste() {
    applyAddition(Q.quiltEdits.paste(S(), clipboard, placement(), Q.store.uid));
  }

  // With nothing selected nothing changes, so the selection is left alone: setting it would rebuild the panel and
  // take the focus off a panel button.
  function deleteSelected() {
    const ids = [...editor.selection];
    if (applyEdit(Q.quiltEdits.removePieces(S(), ids)) && ids.length) setSelection([]);
  }

  // ---------------------------------------------------------------- transforms
  // Each turns, mirrors, sizes, moves or reorders the selected pieces through Q.quiltEdits. With nothing selected
  // nothing changes, and a locked layout gets the lock toast.
  function rotateSelected(deg) {
    applyEdit(Q.quiltEdits.rotate(S(), [...editor.selection], deg));
  }

  // This and setScale and setPosition return whether the change was applied: false when it was refused or the layout
  // is locked.
  function setRotation(deg) {
    return applyEdit(Q.quiltEdits.setRotation(S(), [...editor.selection], deg));
  }

  // Mirror across the selection's vertical axis ('h') or horizontal axis ('v').
  function flipSelected(axis) {
    applyEdit(Q.quiltEdits.flip(S(), [...editor.selection], axis));
  }

  function setScale(scale) {
    return applyEdit(Q.quiltEdits.setScale(S(), [...editor.selection], scale));
  }

  function setPosition(left, top) {
    return applyEdit(Q.quiltEdits.moveTo(S(), [...editor.selection], left, top));
  }

  function nudge(dx, dy) {
    applyEdit(Q.quiltEdits.moveBy(S(), [...editor.selection], dx, dy));
  }

  function reorder(where) {
    applyEdit(Q.quiltEdits.reorder(S(), [...editor.selection], where));
  }

  // Both still apply while the layout is locked. With no pieces given they return false, so the caller can ask the
  // quilter to select some first.
  function applyFabric(fabricId, ids = [...editor.selection]) {
    if (!ids.length) return false;
    return applyEdit(Q.quiltEdits.assignFabric(S(), ids, fabricId));
  }

  function setFill(changes, ids = [...editor.selection]) {
    if (!ids.length) return false;
    return applyEdit(Q.quiltEdits.setFill(S(), ids, changes));
  }

  Object.assign(editor, {
    init,
    drawPieces,
    fit,
    zoomAt,
    frameSelection,
    zoomIn: () => zoomAt(1.25),
    zoomOut: () => zoomAt(0.8),
    selectedPieces,
    selectionBounds,
    setSelection,
    selectAll,
    clearSelection,
    cancelDrag,
    addPiece,
    duplicateSelected,
    copySelected,
    cutSelected,
    paste,
    deleteSelected,
    rotateSelected,
    setRotation,
    flipSelected,
    setScale,
    setPosition,
    nudge,
    reorder,
    applyFabric,
    setFill,
    layoutLocked,
    isTyping,
    // Whether a press on the canvas is under way: a move, a turn, a box, a pan or a pinch.
    isDragging: () => drag !== null,
    setValueView,
    valueView: () => valueView,
  });
  Q.editor = editor;
})((globalThis.Q = globalThis.Q || {}));
