/* The quilt canvas controller: selection, pointer/touch gestures, snapping, clipboard, and piece transforms.
 * SVG rendering and viewport math live in editorStage (js/editor-stage.js). */

import { blockMath } from './block-math.js';
import { editorStage } from './editor-stage.js';
import { geo } from './geometry.js';
import { pastePreview } from './paste-preview.js';
import { patchLibrary } from './patch-library.js';
import { quiltEdits } from './quilt-edits.js';
import { store } from './store.js';
import { ui } from './ui.js';

const { MIN_ZOOM, MAX_ZOOM } = editorStage;

const editor = {
  selection: new Set(),
  multiSelect: false,
  view: { x: 0, y: 0, scale: 12 },
};

let stage, svg;
let drag = null;
let spaceDown = false;
const touches = new Map();
let clipboard = null;
let copiedElsewhere = false;
let moveRaf = 0;
let queuedMove = null;
let linked = null;

const stageApi = editorStage.createStage(editor, {
  getDrag: () => drag,
  placedBlockById: () => placedBlockById(),
});
const {
  mount,
  getRedraws,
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
  valueView,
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
} = stageApi;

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

function scheduleMoveFrame() {
  moveRaf = requestAnimationFrame(() => {
    if (queuedMove) {
      drainQueuedMove();
      scheduleMoveFrame();
    } else {
      moveRaf = 0;
    }
  });
}

const S = () => store.state;

// ---------------------------------------------------------------- setup
function init(stageEl) {
  stage = stageEl;
  svg = mount(stageEl);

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
      if (!g) return ui && ui.toast('Drop the fabric onto a piece');
      const id = g.dataset.id;
      applyFabric(fabricId, editor.selection.has(id) ? [...editor.selection] : [id]);
    }
  });

  store.onDesignChange((reason) => {
    const held = new Map(S().pieces.map((p) => [p.id, p]));
    // Dropped before anything is drawn (fit() may draw the overlay, and render() below always does), and not drawn
    // back: render() draws the quilt as it now is. A drag the notice left alone keeps showing its preview.
    if (isDragOutdated(held)) {
      clearMoveQueue();
      drag = null;
    }
    if (reason === 'load') {
      // A file may finish opening after the picker has listed the previous quilt.
      document.getElementById('piece-picker')?.close();
      copiedElsewhere = Boolean(clipboard);
      editor.selection.clear();
      fit();
    }
    for (const id of [...editor.selection]) if (!held.has(id)) editor.selection.delete(id);
    renderKeepingDrag();
  });
}

const SLIDER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
const isTyping = (e) => {
  const t = e.target;
  // Checkboxes keep focus when the inspector redraws. Undo and redo still apply to the quilt.
  if (t?.type === 'checkbox' && (e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) return false;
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


function sameSet(a, b) {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

// ---------------------------------------------------------------- selection
function setSelection(ids) {
  editor.selection = new Set(ids);
  renderOverlay();
  store.emit('selection');
}

function selectAll() {
  setSelection(S().pieces.map((p) => p.id));
}

function clearSelection() {
  if (editor.selection.size) setSelection([]);
}

// Build the keyboard list only while it is open. A block checkbox changes
// its own patches, and reflects a partial selection when just some are checked.
function pickPieces() {
  const { pieces, shapes, fabrics } = S();
  if (!pieces.length) return ui.toast('Add some pieces to the quilt first');
  const dialog = document.getElementById('piece-picker');
  const list = document.getElementById('piece-options');
  const selected = new Set(editor.selection);
  const names = new Map(shapes.map((shape) => [shape.id, shape.name]));
  const colours = new Map(fabrics.map((fabric) => [fabric.id, fabric.name]));
  const blocks = placedBlockById(), seen = new Set();
  const options = [];
  let patch = 0, current = 0;
  list.replaceChildren();

  function addChoice(label, ids, cls) {
    const row = document.createElement('label'), box = document.createElement('input');
    row.className = 'check ' + cls;
    box.type = 'checkbox';
    box.tabIndex = -1;
    const index = options.length;
    box.addEventListener('focus', () => {
      options[current].box.tabIndex = -1;
      current = index;
      box.tabIndex = 0;
    });
    box.addEventListener('change', () => {
      for (const id of ids) box.checked ? selected.add(id) : selected.delete(id);
      syncChecks();
    });
    row.append(box, label);
    list.append(row);
    options.push({ box, ids });
  }
  function syncChecks() {
    for (const { box, ids } of options) {
      box.checked = ids.every((id) => selected.has(id));
      box.indeterminate = !box.checked && ids.some((id) => selected.has(id));
    }
    document.getElementById('piece-count').textContent = selected.size + ' selected';
  }
  for (const piece of pieces) {
    const block = blocks.get(piece.id);
    if (block) {
      if (seen.has(block)) continue;
      seen.add(block);
      addChoice(`Block ${seen.size} · ${block.definition.name}`, block.pieces.map((p) => p.id), 'block-choice');
    }
    for (const p of block ? block.pieces : [piece]) {
      const shape = names.get(p.shapeId) || 'Unknown shape';
      const fabric = colours.get(p.fabricId) || 'No fabric yet';
      const position = `${geo.round(p.x)}″ across, ${geo.round(p.y)}″ down`;
      addChoice(`Patch ${++patch} · ${shape} · ${fabric} · ${position}`, [p.id], block ? 'block-part' : '');
    }
  }

  syncChecks();
  // One Tab stop for the list, so Cancel and Apply stay in easy reach on a large quilt.
  current = Math.max(0, options.findIndex(({ box }) => box.checked));
  options[current].box.tabIndex = 0;
  const apply = document.getElementById('piece-apply'), clear = document.getElementById('piece-clear');
  list.onkeydown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = { ArrowUp: current - 1, ArrowDown: current + 1, ArrowLeft: current - 1, ArrowRight: current + 1,
      Home: 0, End: options.length - 1 }[event.key];
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) apply.click();
    } else if (next !== undefined) {
      event.preventDefault();
      options[next]?.box.focus();
    }
  };
  clear.onclick = () => { selected.clear(); syncChecks(); options[0].box.focus(); };
  apply.onclick = () => {
    dialog.close();
    setSelection(selected);
    frameSelection();
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    list.replaceChildren();
    list.onkeydown = clear.onclick = apply.onclick = dialog.onclose = null;
  };
  dialog.showModal();
  options[current].box.focus();
}

// ---------------------------------------------------------------- linked blocks
// Each linked piece's placed block ({ definition, placedId, pieces }), by piece id. Worked out again only when the
// quilt holds another piece list or other definitions: every edit replaces the list.
function placedBlockById() {
  const s = S();
  if (!linked || linked.pieces !== s.pieces || linked.definitions !== s.blocks) {
    const byId = new Map();
    if (s.blocks.length) {
      for (const placed of blockMath.placedBlocks(s).values()) for (const p of placed.pieces) byId.set(p.id, placed);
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
    if (!geo.boxHits(box, outline)) continue;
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
    const refusal = S().locked ? null : quiltEdits.moveRefusal(S(), sel.map((p) => p.id));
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
    paths.push(geo.polygonPath(pts));
  }
  d.movingPts = movingPts;
  d.paths = paths;
  d.bounds = geo.bounds(movingPts);
  d.targets = S().quilt.snapPieces ? geo.snapTargets(staticCorners(d.ids)) : null;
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
    scheduleMoveFrame();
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
      if (ui) ui.toast(drag.refusal);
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
    drag.preview = deg !== 0 ? quiltEdits.rotatePieces(drag.pieces, c, deg) : null;
    const shown = drag.preview || drag.pieces;
    noteDrawnAway(drag);
    updatePieceTransforms(shown);
    renderOverlay({ angle: shown.length === 1 ? geo.normAngle(shown[0].rotation || 0) : deg });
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
    const redrawsBefore = getRedraws();
    applyEdit(d.offset ? quiltEdits.moveBy(S(), d.ids, ...d.offset) : quiltEdits.rotate(S(), d.ids, d.deg));
    store.emit('selection');
    // The change's own notice redrew the pieces and the overlay, so building the overlay again would be wasted.
    if (getRedraws() !== redrawsBefore) return;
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
  const best = q.snapPieces && d.targets ? geo.nearestSnap(d.targets, d.movingPts, dx, dy, thr) : null;
  if (best) return { dx: dx + best.ex, dy: dy + best.ey, snapPoint: best.point };
  if (q.snapGrid && q.snapStep > 0) {
    const st = q.snapStep;
    const mx = d.bounds.minX + dx, my = d.bounds.minY + dy;
    dx += Math.round(mx / st) * st - mx;
    dy += Math.round(my / st) * st - my;
  }
  return { dx, dy };
}

// The outline of each piece that has one, in quilt order: what geo.boxHits reads.
function pieceOutlines(pieces) {
  const outlines = [];
  for (const p of pieces) {
    const points = worldPoints(p);
    if (points.length) outlines.push({ id: p.id, points, bounds: geo.bounds(points) });
  }
  return outlines;
}

// ---------------------------------------------------------------- placement
// Where quiltEdits puts new pieces: centred on `at` when given, else after the selection, else the middle of the view.
const placement = (at) => ({ at, afterIds: [...editor.selection], centre: viewCentre() });

// While the layout is locked nothing may move, appear or disappear; fabrics can still change.
function layoutLocked() {
  if (!S().locked) return false;
  if (ui) ui.toast('The layout is locked — use the lock button to unlock it');
  return true;
}

// Applies a change worked out by quiltEdits; a locked layout gets the lock toast, and a refusal that says why gets
// that as a toast. Returns whether it was applied.
function applyEdit(change) {
  const result = quiltEdits.applyChange(change);
  if (result.reason === 'locked') layoutLocked();
  if (result.reason === 'refused' && result.message && ui) ui.toast(result.message);
  return result.applied;
}

// The pieces an applied change added become the selection; a change that added none keeps it. What the change says
// of what it added (whole blocks left unlinked past the most grids a quilt holds) shows as a notice until the next edit.
function applyAddition(change) {
  if (!applyEdit(change)) return false;
  if (change.notice && ui) ui.notice(change.notice, [], { untilEdit: true });
  if (change.added.length) setSelection(change.added);
  return true;
}

function addPiece(shapeId, at) {
  applyAddition(quiltEdits.addPiece(S(), shapeId, placement(at), store.uid));
}

function duplicateSelected() {
  applyAddition(quiltEdits.duplicate(S(), [...editor.selection], store.uid));
}

function copySelected() {
  if (!editor.selection.size) return false;
  const snapshot = quiltEdits.clipboardOf(S(), [...editor.selection]);
  const absent = patchLibrary.missing(snapshot);
  if (absent) {
    ui.toast('Cannot copy. The selection is missing a ' + absent + '.');
    return false;
  }
  clipboard = snapshot;
  copiedElsewhere = false;
  return clipboard.pieces.length > 0;
}

function cutSelected() {
  if (layoutLocked()) return;
  if (copySelected()) deleteSelected();
}

function paste() {
  if (!clipboard || layoutLocked()) return;
  if (copiedElsewhere) {
    pastePreview.open(clipboard, placeSelection);
    return;
  }
  applyAddition(quiltEdits.paste(S(), clipboard, placement(), store.uid));
}

function placeSelection(change) {
  if (applyAddition(change)) frameSelection();
}

// With nothing selected nothing changes, so the selection is left alone: setting it would rebuild the panel and
// take the focus off a panel button.
function deleteSelected() {
  const ids = [...editor.selection];
  if (applyEdit(quiltEdits.removePieces(S(), ids)) && ids.length) setSelection([]);
}

// ---------------------------------------------------------------- transforms
// Each turns, mirrors, sizes, moves or reorders the selected pieces through quiltEdits. With nothing selected
// nothing changes, and a locked layout gets the lock toast.
function rotateSelected(deg) {
  applyEdit(quiltEdits.rotate(S(), [...editor.selection], deg));
}

// This and setScale and setPosition return whether the change was applied: false when it was refused or the layout
// is locked.
function setRotation(deg) {
  return applyEdit(quiltEdits.setRotation(S(), [...editor.selection], deg));
}

// Mirror across the selection's vertical axis ('h') or horizontal axis ('v').
function flipSelected(axis) {
  applyEdit(quiltEdits.flip(S(), [...editor.selection], axis));
}

function setScale(scale) {
  return applyEdit(quiltEdits.setScale(S(), [...editor.selection], scale));
}

function setPosition(left, top) {
  return applyEdit(quiltEdits.moveTo(S(), [...editor.selection], left, top));
}

function nudge(dx, dy) {
  applyEdit(quiltEdits.moveBy(S(), [...editor.selection], dx, dy));
}

function reorder(where) {
  applyEdit(quiltEdits.reorder(S(), [...editor.selection], where));
}

// Both still apply while the layout is locked. With no pieces given they return false, so the caller can ask the
// quilter to select some first.
function applyFabric(fabricId, ids = [...editor.selection]) {
  if (!ids.length) return false;
  return applyEdit(quiltEdits.assignFabric(S(), ids, fabricId));
}

function setFill(changes, ids = [...editor.selection]) {
  if (!ids.length) return false;
  return applyEdit(quiltEdits.setFill(S(), ids, changes));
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
  pickPieces,
  selectAll,
  clearSelection,
  cancelDrag,
  addPiece,
  duplicateSelected,
  copySelected,
  clipboardSize: () => clipboard ? clipboard.pieces.length : 0,
  cutSelected,
  paste,
  placeSelection,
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
  valueView,
});
export { editor };
