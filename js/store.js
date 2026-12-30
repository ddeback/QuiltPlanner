/* Active project, validated edits and notifications. History, image resources,
 * serialization and durable saves each have their own lifetime. */

import { cutPlan } from './cut-plan.js';
import { fabricAssets } from './fabric-assets.js';
import { geo } from './geometry.js';
import { layout as layoutApi } from './layout.js';
import { projectFiles } from './project-files.js';
import { projectHistory } from './project-history.js';
import { projectPersistence } from './project-persistence.js';
import { recordChecks } from './record-checks.js';
import { DESIGN_REVISION, freezeRecord, revisionOf, sameValue } from './record-values.js';
import { samples } from './samples.js';

const { isPlainObject } = geo;
const RC = recordChecks;
const {
  uid,
  defaultShapes,
  defaultFabrics,
  defaultQuilt,
  CUTTING_FIELDS,
  GUIDE_STATE_FIELDS,
  putGuideField,
  cleanedBindingGrain,
  cleanedSewing,
  unquoted,
  UNTITLED,
  nameOrUntitled,
  newFabric,
  colourOr,
  isStoredStep,
  RASTER_IMAGE_MIMES,
  recordFields,
  NO_REPAIRS,
  wasRepaired,
} = RC;

function blankTree() {
  const { width, height } = defaultQuilt();
  return layoutApi.emptyTree(width, height);
}

const state = {
  [DESIGN_REVISION]: 0,
  name: UNTITLED,
  quilt: defaultQuilt(),
  shapes: freezeRecord([]),
  fabrics: freezeRecord([]),
  pieces: [],
  blocks: [],
  layout: blankTree().layout,
  order: [],
  locked: false,
};

const storeOptions = globalThis.QUILT_STORE_OPTIONS || {};
const { readProjectFile, storedState, UNSUPPORTED_FILE } = projectFiles;
const exportProjectFile = (project = state) => projectFiles.exportProjectFile(project);
const pictures = fabricAssets.create(() => emit('fabrics'));
const { releaseFabricAsset } = pictures;
const history = projectHistory.create(state);
const persistence = projectPersistence.create(storeOptions,
  () => ({ project: projectFiles.storageRecord(state), fabrics: state.fabrics }),
  () => emit('save-status'));
const { markFabric, scheduleSave, saveProject, resumeWrites, holdWrites } = persistence;

function putTree(tree, library, fabrics = state.fabrics) {
  const { width, height, pieces, shapes } = layoutApi.view(tree, library);
  putPrepared({ ...tree, pieces, shapes, fabrics, name: state.name, quilt: { ...state.quilt, width, height } });
}

function putPrepared({ name, quilt, fabrics, blocks, layout, order, shapes, pieces }) {
  if (fabrics !== state.fabrics) putFabrics(fabrics);
  // Editor controls retain the current quilt reference across a normal edit.
  for (const key of Object.keys(state.quilt)) if (!Object.hasOwn(quilt, key)) delete state.quilt[key];
  Object.assign(state.quilt, quilt);
  Object.assign(state, { name, blocks, layout, order, shapes: freezeRecord(shapes), pieces });
  if (storeOptions.freezeTree) {
    freezeRecord(blocks);
    freezeRecord(layout);
    freezeRecord(order);
    freezeRecord(pieces);
  }
}

const listeners = new Set();
function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
// Previews capture the design and its libraries. Saving, selection and
// cutting preferences leave those inputs intact, replacing a project does not.
function onDesignChange(fn) {
  return subscribe((reason) => {
    if (!['save-status', 'selection', 'cutting', 'cut-progress'].includes(reason)) fn(reason);
  });
}
function emit(reason) {
  for (const fn of listeners) fn(reason);
}

// A published library never mutates. Build its lookup only if a tool
// asks for an individual entry, and release it with the library.
const indexes = new WeakMap();
function libraryRecord(records, id) {
  let index = indexes.get(records);
  if (!index) {
    index = new Map(records.map(record => [record.id, record]));
    indexes.set(records, index);
  }
  return index.get(id);
}
const shapeById = id => libraryRecord(state.shapes, id);
const fabricById = id => libraryRecord(state.fabrics, id);

// An undo entry or a closed dialog may hold older bytes for the same ID.
// Only the current photo can populate the active project's URL cache.
function fabricAsset(fabric) {
  if (fabric?.kind !== 'image') return null;
  const current = fabricById(fabric.id);
  return current?.dataUrl === fabric.dataUrl ? pictures.fabricAsset(current) : null;
}

// The active object is reused across projects. A pending field or upload
// lives through edits and undo, but never through a project replacement.
let projectGeneration = 0;
function resetHistory() {
  projectGeneration++;
  state[DESIGN_REVISION]++;
  history.reset();
}

function commit(reason = 'change') {
  if (!history.record()) return;
  state[DESIGN_REVISION]++;
  scheduleSave(reason);
  emit(reason);
}

function restore(result) {
  if (!result.applied) return result;
  const { name, quilt, blocks, layout, order, shapes, fabrics } = result.entry;
  if (!result.renameOnly && name !== state.name) persistence.resetNameTargets();
  state.name = name;
  state.quilt = quilt;
  putTree({ blocks, layout, order }, shapes, fabrics);
  state[DESIGN_REVISION]++;
  scheduleSave(result.renameOnly ? 'name' : undefined);
  emit('history');
  return { applied: true };
}

// Publish a prepared library or restore the exact array held by history.
// Only changed records need a write. Unchanged image bytes keep their URL.
function putFabrics(fabrics) {
  const current = new Map(state.fabrics.map((f) => [f.id, f]));
  for (const f of fabrics) {
    const old = current.get(f.id);
    current.delete(f.id);
    if (sameValue(old, f)) continue;
    if (old && old.dataUrl !== f.dataUrl) releaseFabricAsset(f.id);
    markFabric(f.id);
  }
  for (const id of current.keys()) {
    releaseFabricAsset(id);
    markFabric(id);
  }
  state.fabrics = freezeRecord(fabrics);
}

// ---------------- Format 3 open & project I/O ----------------
let repairsAtOpen = NO_REPAIRS;
function lastRepairs() {
  return JSON.parse(JSON.stringify(repairsAtOpen));
}

let shapesAddedAtOpen = 0;
let isLevelBehindAtOpen = false;
function lastShapesAdded() {
  return shapesAddedAtOpen;
}

function putOpened({ name, quilt, shapes, fabrics, tree, locked, unavailable }) {
  if (fabrics !== state.fabrics) pictures.clear(unavailable);
  state.name = name;
  state.quilt = quilt;
  state.fabrics = freezeRecord(fabrics);
  state.locked = locked;
  putTree(tree, shapes);
}

async function prepareRecord(stored) {
  if (!stored.ok || stored.empty) return stored;
  try {
    const record = storedState(stored.project, stored.fabrics);
    return { ok: true, ...await fabricAssets.checkPictures(record) };
  } catch (error) {
    return { ok: false, error };
  }
}

function openBlankQuilt(keepLibrary) {
  const library = layoutApi.libraryOf(state.shapes);
  const shapes = keepLibrary && library.length ? library : defaultShapes();
  const fabrics = keepLibrary && state.fabrics.length ? state.fabrics : defaultFabrics(samples.makeSampleFabrics);
  putOpened({ name: UNTITLED, quilt: defaultQuilt(), shapes, fabrics, tree: blankTree(), locked: false });
  repairsAtOpen = NO_REPAIRS;
  shapesAddedAtOpen = 0;
  isLevelBehindAtOpen = false;
}

const load = () => persistence.read(prepareRecord, openRecord);

function openRecord(record, pendingName) {
  if (record.empty) return newProject(true);
  let renamed = false;
  try {
    if (!record.ok) throw record.error;
    putOpened(record.opened);
    if (!record.incomplete && pendingName && pendingName !== state.name) {
      state.name = pendingName;
      renamed = true;
    }
    repairsAtOpen = record.repairs;
    shapesAddedAtOpen = record.shapesAdded;
    isLevelBehindAtOpen = record.isLevelBehind;
  } catch (error) {
    // Keep storage protected even if deriving the visible layout fails.
    holdWrites(error, error instanceof projectFiles.UnsupportedFormat ? 'unsupported' : 'unread');
    openBlankQuilt(true);
  }
  if (!record.incomplete && (renamed || wasRepaired(repairsAtOpen) || isLevelBehindAtOpen)) {
    saveProject({ rewriteFabrics: wasRepaired(repairsAtOpen) });
  }
  resetHistory();
  emit('load');
}

function newProject(keepLibrary) {
  openBlankQuilt(keepLibrary);
  resumeWrites();
  saveProject({ rewriteFabrics: true });
  resetHistory();
  emit('load');
}

// The synchronous reader also runs in Node. Browser file pickers must
// finish decoding the detached file before publishing any of its records.
const { readBrowserFile } = fabricAssets;
const importProjectFile = (text) => openFile(readProjectFile(JSON.parse(text)));

// The chooser, file read and image decode all precede the same decision.
async function openBrowserFile(file, isCurrent, approveReplacement, finishEditing, started = persistence.editGeneration()) {
  if (!isCurrent()) return false;
  const text = await file.text();
  if (!isCurrent()) return false;
  const record = await readBrowserFile(JSON.parse(text));
  if (!isCurrent()) return false;
  // Let the outgoing project's focused input commit before measuring
  // the changes that a replacement confirmation will cover.
  finishEditing?.();
  if (!isCurrent()) return false;
  const ready = persistence.editGeneration();
  if (!await approveReplacement(ready !== started) || !isCurrent()) return false;
  if (ready !== persistence.editGeneration()) throw new Error('The quilt changed again. Open the file again to replace it.');
  openFile(record);
  return true;
}

function openFile({ opened, repairs }) {
  putOpened(opened);
  repairsAtOpen = repairs;
  shapesAddedAtOpen = 0;
  isLevelBehindAtOpen = false;
  resumeWrites();
  saveProject({ rewriteFabrics: true });
  resetHistory();
  emit('load');
}

// ---------------- mutations used by the UI ----------------
function applyDesign(change, prepare) {
  if (state.locked && change.layout !== false) return { applied: false, reason: 'locked' };
  if (change.ok && change.baseRevision !== revisionOf(state)) {
    return { applied: false, reason: 'stale', message: 'The quilt changed. Preview this edit again.' };
  }
  const prepared = prepare(state, change);
  if (!prepared.ok) return { applied: false, reason: 'refused', message: prepared.message };
  if (!prepared.unchanged) {
    // A command's layout flag can refuse an edit early. Only its prepared
    // geometry can establish that the lock permits the change.
    if (state.locked && !history.permits(prepared.project)) return { applied: false, reason: 'locked' };
    // A name supplied with a design (e.g. laying a sample) belongs to that design.
    if (prepared.project.name !== state.name) persistence.resetNameTargets();
    putPrepared(prepared.project);
    commit(prepared.changesLibrary ? 'shapes' : 'quilt');
  }
  return { applied: true };
}

function rename(name) {
  state.name = nameOrUntitled(name.trim());
  commit('name');
}

function setViewSettings(fields) {
  for (const key of ['showGrid', 'snapGrid', 'snapPieces', 'seams']) {
    if (typeof fields[key] === 'boolean') state.quilt[key] = fields[key];
  }
  for (const key of ['gridSize', 'snapStep']) {
    if (isStoredStep(fields[key])) state.quilt[key] = fields[key];
  }
  for (const key of ['background', 'seamColor']) {
    if (Object.hasOwn(fields, key)) state.quilt[key] = colourOr(fields[key], state.quilt[key]);
  }
  commit('quilt');
}

function setLocked(locked) {
  state.locked = !!locked;
  saveProject();
  emit('lock');
}

function setCuttingSettings(changes) {
  if (!isPlainObject(changes)) return;
  const raw = {};
  for (const key of CUTTING_FIELDS) if (Object.hasOwn(changes, key)) raw[key] = unquoted(changes[key]);
  const used = cutPlan.settings(raw);
  for (const { field, key } of cutPlan.settingFields) {
    if (Object.hasOwn(raw, field)) state.quilt[field] = used[key];
  }
  saveProject();
  emit('cutting');
}

const guideValueWritten = (key, value) => (key === 'sewing' ? cleanedSewing(value) : key === 'bindingGrain' ? cleanedBindingGrain(value) : value);

function setGuideState(changes) {
  if (!isPlainObject(changes)) return;
  const fields = GUIDE_STATE_FIELDS.filter((key) => Object.hasOwn(changes, key));
  if (!fields.length) return;
  for (const key of fields) putGuideField(state.quilt, key, guideValueWritten(key, changes[key]));
  saveProject();
  // A batch that also changes stock or sewing must still refresh fabric amounts.
  emit(fields.length === 1 && fields[0] === 'cutDone' ? 'cut-progress' : 'cutting');
}

function addFabric(fabric, options = {}) {
  const f = newFabric(fabric, fabric?.id === undefined ? uid('fab') : fabric.id);
  if (fabricById(f.id)) throw new TypeError('Fabric id must be unique.');
  state.fabrics = freezeRecord([...state.fabrics, f]);
  markFabric(f.id);
  if (options.commit !== false) commit('fabrics');
  return f;
}

function updateFabric(id, changes) {
  const index = state.fabrics.findIndex(f => f.id === id);
  if (index < 0 || !isPlainObject(changes)) return;
  const current = state.fabrics[index];
  const next = RC.editedFabric(current, changes);
  if (!next || sameValue(current, next)) return;
  state.fabrics = freezeRecord(state.fabrics.with(index, next));
  if (current.dataUrl !== next.dataUrl) releaseFabricAsset(id);
  markFabric(id);
  commit('fabrics');
}

function removeFabric(id, options = {}) {
  state.fabrics = freezeRecord(state.fabrics.filter((f) => f.id !== id));
  releaseFabricAsset(id);
  markFabric(id);
  if (options.commit !== false) commit('fabrics');
}

export const store = {
  state,
  uid,
  RASTER_IMAGE_MIMES,
  subscribe,
  onDesignChange,
  emit,
  revisionOf,
  projectGeneration: () => projectGeneration,
  editGeneration: persistence.editGeneration,
  applyDesign,
  rename,
  setViewSettings,
  commit,
  undo: () => restore(history.undo()),
  redo: () => restore(history.redo()),
  snapshot: history.snapshot,
  canUndo: history.canUndo,
  canRedo: history.canRedo,
  pieceOrLibraryEdits: history.pieceOrLibraryEdits,
  setLocked,
  setCuttingSettings,
  setGuideState,
  load,
  newProject,
  saveNow: persistence.saveNow,
  flushPending: persistence.flushPending,
  flushOnExit: () => persistence.flushOnExit(state.name),
  onPending: persistence.onPending,
  saveStatus: persistence.saveStatus,
  lastRepairs,
  lastShapesAdded,
  NO_REPAIRS,
  recordFields,
  UNSUPPORTED_FILE,
  closeDatabase: persistence.closeDatabase,
  exportProjectFile,
  readProjectFile,
  readBrowserFile,
  openBrowserFile,
  importProjectFile,
  shapeById,
  fabricById,
  fabricAsset,
  pictureUnavailable: pictures.unavailable,
  retryPicture: (id) => pictures.retry(fabricById(id)),
  addFabric,
  updateFabric,
  removeFabric,
  defaultShapes,
};
