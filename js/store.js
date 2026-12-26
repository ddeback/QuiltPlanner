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
  UNNAMED_FABRIC,
  nameOr,
  colourOr,
  FALLBACK_FABRIC_COLOUR,
  DEFAULT_PICTURE_WIDTH,
  isOwnId,
  isSize,
  positiveOr,
  knownFieldsOf,
  RASTER_IMAGE_MIMES,
  normalizedDataUrl,
  recordFields,
  NO_REPAIRS,
  wasRepaired,
} = RC;

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function blankTree() {
  const { width, height } = defaultQuilt();
  return layoutApi.emptyTree(width, height);
}

// Temporary layouts such as a joined sampler spread the project before proposing an
// edit. Carry its original revision through those copies, outside the saved JSON.
const DESIGN_REVISION = Symbol('designRevision');
const state = {
  [DESIGN_REVISION]: 0,
  name: UNTITLED,
  quilt: defaultQuilt(),
  shapes: [],
  fabrics: [],
  pieces: [],
  blocks: [],
  layout: blankTree().layout,
  order: [],
  locked: false,
};

const storeOptions = globalThis.QUILT_STORE_OPTIONS || {};
const { readProjectFile, storedState, FORMAT_1_FILE } = projectFiles;
const exportProjectFile = (project = state) => projectFiles.exportProjectFile(project);
const { fabricAsset, releaseFabricAsset, clear: clearAssets } = fabricAssets.create();
const history = projectHistory.create(state);
const { sameValue } = projectHistory;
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
  for (const key of Object.keys(state.quilt)) if (!hasOwn(quilt, key)) delete state.quilt[key];
  Object.assign(state.quilt, quilt);
  Object.assign(state, { name, blocks, layout, order, shapes, pieces });
  if (storeOptions.freezeTree) freezeWritten();
}

function freezeWritten() {
  deepFreeze({ blocks: state.blocks, layout: state.layout, order: state.order });
  deepFreeze(state.pieces);
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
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

const shapeById = (id) => state.shapes.find((s) => s.id === id);
const fabricById = (id) => state.fabrics.find((f) => f.id === id);

// A project replacement invalidates proposals even for identical files.
const revisionOf = (project) => project[DESIGN_REVISION] ?? null;

function resetHistory() {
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
  state.name = name;
  state.quilt = quilt;
  putTree({ blocks, layout, order }, shapes, fabrics);
  state[DESIGN_REVISION]++;
  scheduleSave();
  emit('history');
  return { applied: true };
}

// The full next library is valid before this runs. Keep unchanged records
// and image assets. Queue differences for the same save as the new tree.
function putFabrics(fabrics) {
  const current = new Map(state.fabrics.map((f) => [f.id, f]));
  state.fabrics = fabrics.map((f) => {
    const old = current.get(f.id);
    current.delete(f.id);
    if (sameValue(old, f)) return old;
    if (old && old.dataUrl !== f.dataUrl) releaseFabricAsset(f.id);
    markFabric(f.id);
    return { ...f };
  });
  for (const id of current.keys()) {
    releaseFabricAsset(id);
    markFabric(id);
  }
}

// ---------------- Format 2 open & project I/O ----------------
let repairsAtOpen = NO_REPAIRS;
function lastRepairs() {
  return JSON.parse(JSON.stringify(repairsAtOpen));
}

let shapesAddedAtOpen = 0;
let isLevelBehindAtOpen = false;
function lastShapesAdded() {
  return shapesAddedAtOpen;
}

function putOpened({ name, quilt, shapes, fabrics, tree, locked }) {
  if (fabrics !== state.fabrics) clearAssets();
  state.name = name;
  state.quilt = quilt;
  state.fabrics = fabrics;
  state.locked = locked;
  putTree(tree, shapes);
}

async function prepareRecord(stored) {
  if (!stored.ok || stored.project === undefined) return stored;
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

function openRecord(record) {
  if (record.ok && !record.opened) return newProject(true);
  try {
    if (!record.ok) throw record.error;
    putOpened(record.opened);
    repairsAtOpen = record.repairs;
    shapesAddedAtOpen = record.shapesAdded;
    isLevelBehindAtOpen = record.isLevelBehind;
  } catch (error) {
    // Keep storage protected even if deriving the visible layout fails.
    holdWrites(error);
    openBlankQuilt(true);
  }
  if (wasRepaired(repairsAtOpen) || isLevelBehindAtOpen) {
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
const readBrowserFile = (data) => fabricAssets.checkPictures(readProjectFile(data));
const importProjectFile = (text) => openFile(readProjectFile(JSON.parse(text)));

async function openBrowserFile(text, isCurrent) {
  const record = await readBrowserFile(JSON.parse(text));
  if (!isCurrent()) return false;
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
    if (isSize(fields[key])) state.quilt[key] = fields[key];
  }
  for (const key of ['background', 'seamColor']) {
    if (hasOwn(fields, key)) state.quilt[key] = colourOr(fields[key], state.quilt[key]);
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
  for (const key of CUTTING_FIELDS) if (hasOwn(changes, key)) raw[key] = unquoted(changes[key]);
  const used = cutPlan.settings(raw);
  for (const { field, key } of cutPlan.settingFields) {
    if (hasOwn(raw, field)) state.quilt[field] = used[key];
  }
  saveProject();
  emit('cutting');
}

const guideValueWritten = (key, value) => (key === 'sewing' ? cleanedSewing(value) : key === 'bindingGrain' ? cleanedBindingGrain(value) : value);

function setGuideState(changes) {
  if (!isPlainObject(changes)) return;
  const fields = GUIDE_STATE_FIELDS.filter((key) => hasOwn(changes, key));
  if (!fields.length) return;
  for (const key of fields) putGuideField(state.quilt, key, guideValueWritten(key, changes[key]));
  saveProject();
  // A batch that also changes stock or sewing must still refresh fabric amounts.
  emit(fields.length === 1 && fields[0] === 'cutDone' ? 'cut-progress' : 'cutting');
}

const FABRIC_MUTABLE_LIST = Object.freeze({
  color: Object.freeze(recordFields.colorFabric.filter((k) => k !== 'id')),
  image: Object.freeze(recordFields.imageFabric.filter((k) => k !== 'id')),
});
const MUTABLE_FABRIC_FIELDS = Object.freeze({
  color: new Set(FABRIC_MUTABLE_LIST.color),
  image: new Set(FABRIC_MUTABLE_LIST.image),
});

function newFabric(fabric, id) {
  if (!isPlainObject(fabric)) throw new TypeError('Fabric must be an object.');
  const kind = fabric.kind;
  if (!hasOwn(FABRIC_MUTABLE_LIST, kind)) throw new TypeError('Unsupported fabric kind.');
  if (!isOwnId(id)) throw new TypeError('Invalid fabric identifier.');
  const rest = knownFieldsOf(fabric, FABRIC_MUTABLE_LIST[kind]);
  const f = {
    id,
    ...rest,
    name: nameOr(rest.name, UNNAMED_FABRIC),
    kind,
    ...(kind === 'color'
      ? { color: colourOr(rest.color, FALLBACK_FABRIC_COLOUR) }
      : { dataUrl: normalizedDataUrl(rest.dataUrl), widthIn: positiveOr(rest.widthIn, DEFAULT_PICTURE_WIDTH) }),
  };
  if (typeof f.boughtAs !== 'string') delete f.boughtAs;
  if (f.directional !== true) delete f.directional;
  return f;
}

// Prepare a compound edit without writes, notifications or object URL changes.
// Additions need explicit ids because the proposed layout already refers to them.
function fabricsAfter({ fabrics = [], removedFabricIds = [] }, current) {
  if (!fabrics.length && !removedFabricIds.length) return current;
  const taken = new Set(current.map((f) => f.id));
  const removed = new Set(removedFabricIds);
  const kept = current.filter((f) => !removed.has(f.id));
  for (const fabric of fabrics) {
    const f = newFabric(fabric, fabric?.id);
    if (taken.has(f.id)) throw new TypeError('Fabric id must be unique.');
    if (f.kind === 'image' && (!isSize(f.imgW) || !isSize(f.imgH))) throw new TypeError('Missing fabric image dimensions.');
    taken.add(f.id);
    kept.push(f);
  }
  return kept;
}

function addFabric(fabric, options = {}) {
  const f = newFabric(fabric, fabric?.id === undefined ? uid('fab') : fabric.id);
  if (fabricById(f.id)) throw new TypeError('Fabric id must be unique.');
  state.fabrics.push(f);
  markFabric(f.id);
  if (options.commit !== false) commit('fabrics');
  return f;
}

function updateFabric(id, changes) {
  const f = fabricById(id);
  if (!f || !isPlainObject(changes)) return;
  const nextKind = hasOwn(changes, 'kind') && changes.kind !== undefined ? changes.kind : f.kind;
  if (!hasOwn(MUTABLE_FABRIC_FIELDS, nextKind)) throw new TypeError('Unsupported fabric kind.');
  const allowed = MUTABLE_FABRIC_FIELDS[nextKind];
  const nextDataUrl =
    nextKind === 'image' && (hasOwn(changes, 'dataUrl') || f.kind !== 'image')
      ? normalizedDataUrl(hasOwn(changes, 'dataUrl') ? changes.dataUrl : f.dataUrl)
      : null;
  const kindChanged = nextKind !== f.kind;
  const hadImage = f.kind === 'image';
  let touched = false;
  for (const [k, v] of Object.entries(changes)) {
    if (!allowed.has(k)) continue;
    touched = true;
    if (k === 'directional') {
      if (v === true) f.directional = true;
      else delete f.directional;
    } else if (k === 'boughtAs') {
      if (typeof v === 'string') f.boughtAs = v;
      else delete f.boughtAs;
    } else if (k === 'color') {
      f.color = colourOr(v, FALLBACK_FABRIC_COLOUR);
    } else if (k === 'dataUrl') {
      f.dataUrl = nextDataUrl;
    } else if (k === 'widthIn') {
      f.widthIn = positiveOr(v, DEFAULT_PICTURE_WIDTH);
    } else if (k === 'name') {
      if (typeof v === 'string') f.name = v;
    } else if (k === 'imgW' || k === 'imgH') {
      if (isSize(v)) f[k] = v;
    } else if (v === undefined) {
      delete f[k];
    } else {
      f[k] = v;
    }
  }
  if (!touched) return;
  if (kindChanged) {
    if (nextKind === 'image') {
      delete f.color;
      f.dataUrl = nextDataUrl;
      f.widthIn = positiveOr(f.widthIn, DEFAULT_PICTURE_WIDTH);
    } else {
      delete f.dataUrl;
      delete f.imgW;
      delete f.imgH;
      delete f.widthIn;
      f.color = colourOr(f.color, FALLBACK_FABRIC_COLOUR);
    }
  }
  if (hadImage && (kindChanged || hasOwn(changes, 'dataUrl'))) releaseFabricAsset(id);
  markFabric(f.id);
  commit('fabrics');
}

function removeFabric(id, options = {}) {
  state.fabrics = state.fabrics.filter((f) => f.id !== id);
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
  applyDesign,
  rename,
  setViewSettings,
  fabricsAfter,
  sameValue,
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
  onPending: persistence.onPending,
  saveStatus: persistence.saveStatus,
  lastRepairs,
  lastShapesAdded,
  NO_REPAIRS,
  recordFields,
  FORMAT_1_FILE,
  closeDatabase: persistence.closeDatabase,
  exportProjectFile,
  readProjectFile,
  readBrowserFile,
  openBrowserFile,
  importProjectFile,
  shapeById,
  fabricById,
  fabricAsset,
  addFabric,
  updateFabric,
  removeFabric,
  defaultShapes,
};
