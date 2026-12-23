/* SVG canvas stage, viewport pan/zoom, value-view Rec. 709 filter, pattern fill sync, and selection overlays.
 * Extracted from js/editor.js so SVG DOM rendering is isolated from pointer/gesture and edit commands. */
(function (Q) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const EMPTY_FILL = '#e4ded3';
  const ROTATE_HANDLE_PX = 28;
  const SEL_BOX_PAD_PX = 4;
  const FRAME_MARGIN_PX = 32;
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 400;
  const fmt = (v) => +v.toFixed(2);

  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  function addValueFilter(viewDefs) {
    const filter = el('filter', { id: 'value-grey', 'color-interpolation-filters': 'sRGB' }, viewDefs);
    el('feColorMatrix', { type: 'saturate', values: '0' }, filter);
  }

  function createStage(editor, { getDrag, placedBlockById }) {
    const S = () => Q.store.state;
    let stage, svg, defs, gridG, quiltRect, quiltLabel, piecesG, overlayG;
    const pieceRecords = new Map();
    const patternRecords = new Map();
    let drawn = null;
    let redraws = 0;
    let overlayScale = null;
    let valueView = false;
    let stageRect = null;

    function invalidateStageRect() {
      stageRect = null;
    }

    function getStageRect() {
      return stageRect || (stageRect = stage.getBoundingClientRect());
    }

    function mount(stageEl) {
      stage = stageEl;
      stageRect = null;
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
      return svg;
    }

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
    const drag = getDrag();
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
    let d = pathCache.get(shape);
    if (!d) {
      const wire = Q.geo.shapeBulgeWire(shape);
      d = wire ? Q.geo.bulgeWireToSvgPath(wire) : Q.geo.polygonPath(shape.points);
      pathCache.set(shape, d);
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
  function pieceOutlinePath(p, pts) {
    const shape = Q.store.shapeById(p.shapeId);
    const wire = shape && Q.geo.shapeBulgeWire(shape);
    return wire ? Q.geo.bulgeWireToSvgPath(Q.geo.transformBulgeWire(wire, Q.geo.pieceMatrix(p, shape))) : Q.geo.polygonPath(pts);
  }

  function drawOutlines(pieces) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pieces) {
      const pts = worldPoints(p);
      if (!pts.length) continue;
      const d = pieceOutlinePath(p, pts);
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
    const { x, y, rotation } = Q.blockMath.placementOf(definition, part, piece);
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
    const drag = getDrag();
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


    return {
      mount,
      getRedraws: () => redraws,
      invalidateStageRect,
      getStageRect,
      updateViewBox,
      fit,
      zoomAt,
      frameSelection,
      clientToWorld,
      viewCentre,
      onWheel,
      setValueView,
      valueView: () => valueView,
      render,
      renderKeepingDrag,
      drawPieces,
      selectedPieces,
      worldPoints,
      hasOutline,
      selectionBounds,
      renderOverlay,
      shiftMoveOverlay,
      shiftMarqueeOverlay,
      updatePieceTransforms,
      noteDrawnAway,
    };
  }

  Q.editorStage = { MIN_ZOOM, MAX_ZOOM, createStage };
})((globalThis.Q = globalThis.Q || {}));
