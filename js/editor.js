/* The quilt canvas controller: selection, pointer/touch gestures, snapping, clipboard, and piece transforms.
 * SVG rendering and viewport math live in editorStage (js/editor-stage.js). */

import { blockMath } from './block-math.js';
import { editCore } from './edit-core.js';
import { editorStage } from './editor-stage.js';
import { geo } from './geometry.js';
import { layout } from './layout.js';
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
let photoChoice = null;

const stageApi = editorStage.createStage(editor, {
  getDrag: () => drag,
  placedBlockById: () => placedBlockById(drag?.project),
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

// Library IDs are local to a project. Native transfers can outlive Open
// or cross tabs, where the generation counter can have the same value.
const dragPage = store.uid('page');
const dragProject = () => dragPage + ':' + store.projectGeneration();

function startLibraryDrag(transfer, kind, id) {
  transfer.setData('application/x-quilt-' + kind, id);
  transfer.setData('application/x-quilt-project', dragProject());
  transfer.effectAllowed = 'copy';
}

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
    if (!shapeId && !fabricId) return;
    e.preventDefault();
    if (e.dataTransfer.getData('application/x-quilt-project') !== dragProject()) return;
    if (shapeId) {
      invalidateStageRect();
      addPiece(shapeId, clientToWorld(e));
    } else {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const g = hit && hit.closest('.piece');
      if (!g) return ui.toast('Drop the fabric onto a piece');
      const id = g.dataset.id;
      applyFabric(fabricId, editor.selection.has(id) ? [...editor.selection] : [id]);
    }
  });

  store.onDesignChange((reason) => {
    // Once an affected patch changes, moving it back cannot revive a request.
    if (reason === 'history' || reason === 'load' ||
        (photoChoice && !photoChoice.painting && !photoChoice.targets.current(S()))) photoChoice = null;
    const held = new Map(S().pieces.map((p) => [p.id, p]));
    // Dropped before anything is drawn (fit() may draw the overlay, and render() below always does), and not drawn
    // back: render() draws the quilt as it now is. A drag the notice left alone keeps showing its preview.
    if (reason === 'load' || isDragOutdated(held)) {
      clearMoveQueue();
      drag = null;
      stage.classList.remove('panning');
    }
    if (reason === 'load') {
      touches.clear();
      // A file may finish opening after the picker has listed the previous quilt.
      document.getElementById('piece-picker')?.close();
      copiedElsewhere = Boolean(clipboard);
      editor.selection.clear();
      fit();
    }
    for (const id of editor.selection) if (!held.has(id)) editor.selection.delete(id);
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
function replaceSelection(next) {
  const changed = !sameSet(next, editor.selection);
  if (changed) photoChoice = null;
  editor.selection = next;
  return changed;
}

function setSelection(ids) {
  replaceSelection(new Set(ids));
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
function placedBlockById(s = S()) {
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
function panFrom(sx, sy) {
  return { mode: 'pan', sx, sy, vx: editor.view.x, vy: editor.view.y };
}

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
  if (e.button === 1 || (e.button === 0 && spaceDown) || e.button === 2) {
    drag = panFrom(e.clientX, e.clientY);
    stage.classList.add('panning');
  } else if (e.button === 0) {
    startPrimaryDrag(e, isTouch);
  } else {
    return;
  }
  if (drag) {
    drag.pointerId = e.pointerId;
    svg.setPointerCapture(e.pointerId);
  }
}

// A finger still down when a different quilt opens may lift during a
// new gesture. Only the active pointer or tracked fingers can end it.
function ownsPointer(e) {
  return e.pointerType === 'touch' ? touches.has(e.pointerId) : drag?.pointerId === e.pointerId;
}

function startPrimaryDrag(e, touch) {
  const hit = e.target.closest('.rot-handle, .piece');
  if (hit?.classList.contains('rot-handle')) return startRotation(clientToWorld(e));
  if (hit) return startPieceDrag(e, hit.dataset.id, touch);
  if (touch) {
    // One finger on empty space pans; a tap without moving clears the selection.
    drag = { ...panFrom(e.clientX, e.clientY), tap: true };
    return;
  }
  const keep = e.shiftKey || editor.multiSelect;
  const before = new Set(editor.selection);
  drag = {
    mode: 'marquee',
    origin: clientToWorld(e),
    base: keep ? before : new Set(),
    before,
    outlines: null,
    outlinesOf: null,
  };
  if (!keep) clearSelection();
}

function startRotation(world) {
  const pieces = selectedPieces();
  const ids = pieces.map((p) => p.id);
  const b = selectionBounds(pieces);
  const center = [b.minX + b.w / 2, b.minY + b.h / 2];
  drag = {
    mode: 'rotate',
    center,
    startAngle: Math.atan2(world[1] - center[1], world[0] - center[0]),
    ids,
    pieces,
    revision: store.revisionOf(S()),
    originals: pieces.some(p => p.block) ? quiltEdits.sharedDragTargets(S(), ids, 'rotate') : null,
  };
}

function startPieceDrag(e, id, touch) {
  const origin = clientToWorld(e);
  let single = null;
  if (e.shiftKey || e.ctrlKey || e.metaKey || editor.multiSelect) toggleOnPress(id);
  else single = selectOnPress(id);

  // A second click on a placed block selects one piece even while locked. Both pan and move keep `single`
  // until the drag threshold, when a refusal to move a laid strip or block also shows once (design §9.1).
  const state = S();
  if (state.locked) {
    drag = { ...panFrom(e.clientX, e.clientY), touch, single };
    return;
  }
  const pieces = selectedPieces();
  const ids = pieces.map((p) => p.id);
  const refusal = quiltEdits.moveRefusal(state, ids);
  if (refusal) {
    drag = { ...panFrom(e.clientX, e.clientY), touch, single, refusal };
  } else if (pieces.some(hasOutline)) {
    // A selection with no outline has nothing to follow or measure for a snap.
    drag = { mode: 'move', touch, origin, ids, pieces, offset: null, single };
  }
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
  if (d.preview || d.offset) updatePieceTransforms(d.originals || d.pieces);
  if (d.mode === 'marquee') setSelection(d.before);
  else renderOverlay();
  return true;
}

// The browser took the pointer away (a touch turned into a scroll, say): nothing half-done is applied.
function onPointerCancel(e) {
  if (!ownsPointer(e)) return;
  touches.delete(e.pointerId);
  cancelDrag();
}

// A move or rotate drag is outdated once the layout is locked, or once the quilt no longer holds one of its pieces as
// the same object (an undo, a load, a delete, a shape removed). `held` maps each piece id to the piece the quilt holds.
function isDragOutdated(held) {
  if (!drag || !drag.pieces) return false;
  // A prepared edit also depends on unselected placements and the grid.
  if (drag.revision !== undefined && drag.revision !== store.revisionOf(S())) return true;
  return S().locked || (drag.originals || drag.pieces).some((p) => held.get(p.id) !== p);
}

function pinchState() {
  const [a, b] = touches.values();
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
  if (d.pieces.some(p => p.block)) d.originals = quiltEdits.sharedDragTargets(S(), d.ids, 'move');
  if (d.originals) d.revision = store.revisionOf(S());
  const state = S(), { snapPieces, snapGrid } = state.quilt;
  const selected = new Set(d.ids);
  const moving = d.originals ? new Set(d.originals.map(p => p.id)) : selected;
  const movingPts = [], extents = [], paths = [], corners = [];
  // Resolve once per drag. Both sides of a snap use unrounded positions.
  const snapping = snapPieces || snapGrid;
  const shapes = snapping && geo.designShapesById(state.shapes);
  const pieces = snapping ? layout.piecesInQuilt(state, snapPieces ? state.pieces : d.pieces) : d.pieces;
  for (const p of pieces) {
    if (moving.has(p.id) && !selected.has(p.id)) continue;
    const shape = shapes ? shapes.get(p.shapeId) : store.shapeById(p.shapeId);
    if (!shape) continue;
    const pts = geo.pieceWorldPoints(p, shape);
    if (selected.has(p.id)) {
      geo.includePieceBounds(extents, p, shape, pts);
      movingPts.push(...pts);
      if (!d.originals) paths.push(geo.polygonPath(pts));
    } else corners.push(...pts);
  }
  d.movingPts = movingPts;
  d.paths = paths;
  d.bounds = geo.bounds(extents);
  if (snapPieces) {
    const { width, height } = layout.productionSize(state);
    corners.push([0, 0], [width, 0], [0, height], [width, height]);
    d.targets = geo.snapTargets(corners);
  }
}

function onPointerMove(e) {
  if (!ownsPointer(e)) return;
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
  switch (drag.mode) {
    case 'pinch': return updatePinch(drag);
    case 'pan': return updatePan(drag, e);
    case 'move': return previewMove(drag, clientToWorld(e), e.altKey);
    case 'rotate': return previewRotation(drag, clientToWorld(e), e.shiftKey);
    case 'marquee': return updateMarquee(drag, clientToWorld(e));
  }
}

function updatePinch(d) {
  if (touches.size < 2) return;
  const p = pinchState();
  const r = getStageRect();
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (d.scale * p.dist) / d.dist));
  editor.view = { scale, x: d.anchor[0] - (p.mid[0] - r.left) / scale, y: d.anchor[1] - (p.mid[1] - r.top) / scale };
  updateViewBox();
}

function updatePan(d, e) {
  const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
  if (d.tap && Math.hypot(dx, dy) > 6) d.tap = false;
  if ((d.single || d.refusal) && Math.hypot(dx, dy) >= dragThreshold(d.touch)) {
    d.single = null;
    if (d.refusal) ui.toast(d.refusal);
    d.refusal = null;
  }
  editor.view.x = d.vx - dx / editor.view.scale;
  editor.view.y = d.vy - dy / editor.view.scale;
  updateViewBox();
}

// Only selected pieces get handles, but every linked copy follows the
// proposal that release will submit. A refusal restores the last valid
// quilt, even if the previous pointer position showed an accepted edit.
function previewProposal(d, proposal) {
  d.proposal = proposal;
  const result = proposal && editCore.prepare(S(), proposal);
  if (result?.ok) {
    d.project = result.project;
    const byId = new Map(d.project.pieces.map(p => [p.id, p]));
    d.preview = d.ids.map(id => byId.get(id));
    d.shown = d.originals ? d.originals.map(p => byId.get(p.id)) : d.preview;
    noteDrawnAway(d);
  } else {
    d.project = undefined;
    d.preview = null;
    d.shown = d.originals || d.pieces;
  }
  updatePieceTransforms(d.shown);
}

function moveProposal(d) {
  const { dx, dy, exact } = d.delta;
  return quiltEdits.moveBy(S(), d.ids, dx, dy, { exact });
}

function previewMove(d, world, altKey) {
  const dx = world[0] - d.origin[0], dy = world[1] - d.origin[1];
  const first = !d.movingPts;
  if (first) {
    if (Math.hypot(dx, dy) * editor.view.scale < dragThreshold(d.touch)) return;
    d.single = null;
    prepareMove(d);
  }
  const reach = (d.touch ? 18 : 10) / editor.view.scale;
  const snapped = altKey ? { dx, dy } : quiltEdits.snapMove(S().quilt, d, dx, dy, reach);
  const last = d.delta;
  d.delta = snapped;
  if (d.originals) {
    if (last?.dx === snapped.dx && last.dy === snapped.dy && last.exact === snapped.exact) return;
    previewProposal(d, moveProposal(d));
    return renderOverlay(snapped);
  }
  d.offset = [snapped.dx, snapped.dy];
  noteDrawnAway(d);
  updatePieceTransforms(d.pieces, d.offset);
  if (first) renderOverlay(snapped);
  else shiftMoveOverlay(d, snapped.snapPoint);
}

function previewRotation(d, world, shiftKey) {
  const c = d.center;
  const a = Math.atan2(world[1] - c[1], world[0] - c[0]);
  const degrees = ((a - d.startAngle) * 180) / Math.PI;
  const deg = shiftKey ? Math.round(degrees) : Math.round(degrees / 15) * 15;
  if (d.drawnDeg === deg) return;
  // Turned back to 0° the drag shows, and on release applies, nothing.
  d.drawnDeg = deg;
  previewProposal(d, deg ? quiltEdits.rotate(S(), d.ids, deg) : null);
  const selected = d.preview || d.pieces;
  renderOverlay({ angle: selected.length === 1 ? geo.normAngle(selected[0].rotation || 0) : d.preview ? deg : 0 });
}

function updateMarquee(d, [x, y]) {
  const [ox, oy] = d.origin;
  const r = { x: Math.min(ox, x), y: Math.min(oy, y), width: Math.abs(x - ox), height: Math.abs(y - oy) };
  // Worked out on the first move, and again when the quilt's piece list is replaced (an undo mid-drag).
  const pieces = S().pieces;
  if (d.outlinesOf !== pieces) {
    d.outlines = pieceOutlines(pieces);
    d.outlinesOf = pieces;
  }
  const box = { minX: r.x, minY: r.y, maxX: r.x + r.width, maxY: r.y + r.height };
  const next = boxedSelection(d.base, box, d.outlines);
  if (replaceSelection(next) || !shiftMarqueeOverlay(r)) renderOverlay({ marquee: r });
}

function onPointerUp(e) {
  if (!ownsPointer(e)) return;
  flushQueuedMove();
  touches.delete(e.pointerId);
  if (!drag) return;
  const d = drag;
  if (d.mode === 'pinch') {
    // Lifting one finger of a pinch: carry on panning with the other.
    const [rest] = touches.values();
    drag = rest ? panFrom(...rest) : null;
    return;
  }
  // Cleared before the release applies, so the redraw on the change's own notice shows the quilt, not the preview.
  drag = null;
  stage.classList.remove('panning');
  if (d.offset || d.proposal) {
    const redrawsBefore = getRedraws();
    applyEdit(d.proposal || moveProposal(d));
    store.emit('selection');
    // The change's own notice redrew the pieces and the overlay, so building the overlay again would be wasted.
    if (getRedraws() !== redrawsBefore) return;
    // Refused, or it changed nothing: the pieces go back where the quilt has them.
    updatePieceTransforms(d.originals || d.pieces);
  } else if (d.single) {
    // A click on a piece of the placed block that was the whole selection.
    return setSelection([d.single]);
  } else if (d.mode === 'marquee') {
    return setSelection(editor.selection);
  } else if (d.mode === 'pan' && d.tap && !editor.multiSelect) {
    return clearSelection();
  }
  renderOverlay();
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
  ui.toast('The layout is locked — use the lock button to unlock it');
  return true;
}

// Applies a change worked out by quiltEdits; a locked layout gets the lock toast, and a refusal that says why gets
// that as a toast. Returns whether it was applied.
function applyEdit(change) {
  const result = quiltEdits.applyChange(change);
  if (result.reason === 'locked') layoutLocked();
  if (result.reason === 'refused' && result.message) ui.toast(result.message);
  return result.applied;
}

// The pieces an applied change added become the selection; a change that added none keeps it. What the change says
// of what it added (whole blocks left unlinked past the most grids a quilt holds) shows as a notice until the next edit.
function applyAddition(change) {
  if (!applyEdit(change)) return false;
  if (change.notice) ui.notice(change.notice, [], { untilEdit: true });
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
  applyEdit(quiltEdits.moveBy(S(), [...editor.selection], dx, dy, { exact: true }));
}

function reorder(where) {
  applyEdit(quiltEdits.reorder(S(), [...editor.selection], where));
}

// A chooser captures the current targets, but only a single photo competes
// to paint them. Order by launch, even if two choosers return out of order.
// A batch or cancellation leaves earlier choices alone.
function beginPhotoAssignment() {
  if (!editor.selection.size) return;
  if (!photoChoice) {
    const ids = new Set(editor.selection);
    photoChoice = { ids, targets: quiltEdits.fabricTargets(S(), ids), issued: 0, chosen: 0, pending: 0 };
  }
  const choice = photoChoice, order = ++choice.issued;
  choice.pending++;
  const current = () => photoChoice === choice && order === choice.chosen &&
    sameSet(editor.selection, choice.ids) && choice.targets.current(S());
  return {
    choose() { choice.chosen = Math.max(choice.chosen, order); },
    current,
    apply(id) {
      if (!current()) return;
      // A later chooser can still be open while this photo finishes.
      // Only this assignment can advance its target snapshot.
      choice.painting = true;
      try {
        applyEdit(quiltEdits.assignFabric(S(), choice.ids, id));
        if (choice === photoChoice && choice.pending > 1) choice.targets = quiltEdits.fabricTargets(S(), choice.ids);
      } finally {
        choice.painting = false;
      }
    },
    finish() {
      choice.pending--;
      if (!choice.pending && choice === photoChoice) photoChoice = null;
    },
  };
}

// Both still apply while the layout is locked. With no pieces given they return false, so the caller can ask the
// quilter to select some first.
function applyFabric(fabricId, ids = [...editor.selection]) {
  if (!(ids.size ?? ids.length)) return false;
  // Choosing even the fabric already on a targeted part supersedes an upload.
  if (photoChoice && [...ids].some(photoChoice.targets.includes)) photoChoice = null;
  return applyEdit(quiltEdits.assignFabric(S(), ids, fabricId));
}

function setFill(changes, ids = [...editor.selection]) {
  if (!(ids.size ?? ids.length)) return false;
  return applyEdit(quiltEdits.setFill(S(), ids, changes));
}

Object.assign(editor, {
  init,
  startLibraryDrag,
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
  beginPhotoAssignment,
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
