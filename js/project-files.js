/* Format 2 file and browser records. Reading a project has no editing or storage effects. */

import { layout } from './layout.js';
import { layoutChecks } from './layout-checks.js';
import { mixedGrids } from './mixed-grids.js';
import { recordChecks } from './record-checks.js';

const { STARTER_LEVEL, starterLevelOf, starterShapesLacking, quiltFieldsOf,
  fileQuiltOf, nameOrUntitled, NO_REPAIRS, repairQuilt } = recordChecks;
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const FORMAT = 2;
const libraryOf = (shapes) => layout.libraryOf(shapes);
const withoutPoints = ({ points, ...shape }) => shape;
const storedShapes = (shapes) => libraryOf(shapes).map((shape) => (shape.type === 'custom' ? shape : withoutPoints(shape)));

function openedV2(data, fabrics, level, repairs) {
  const read = layoutChecks.readTree({ ...data, fabrics }, data.shapes, repairs);
  if (!read.ok) throw read.error;
  const added = level === null ? [] : starterShapesLacking(read.shapes, level);
  const quilt = quiltFieldsOf(repairQuilt(quiltFieldsOf(data.quilt), repairs));
  return { quilt, shapes: read.shapes.concat(added), fabrics: read.fabrics, tree: read.tree, added: added.length };
}

const UNKNOWN_RECORD = 'The saved quilt has a version Quilt Designer cannot read.';

function storedState(project, fabrics) {
  if (!project || !project.quilt) throw new Error('The saved project holds no quilt.');
  if (!hasOwn(project, 'version') || !(Number(project.version) >= FORMAT)) throw new Error(UNKNOWN_RECORD);
  const repairs = { ...NO_REPAIRS };
  const level = starterLevelOf(project);
  const opened = openedV2(project, fabrics, level, repairs);
  const byId = new Map(opened.fabrics.map((f) => [f.id, f]));
  const ordered = [];
  for (const id of Array.isArray(project.fabricOrder) ? project.fabricOrder : []) {
    if (!byId.has(id)) continue;
    ordered.push(byId.get(id));
    byId.delete(id);
  }
  for (const fabric of byId.values()) ordered.push(fabric);
  return {
    opened: { ...opened, name: nameOrUntitled(project.name), fabrics: ordered, locked: !!project.locked },
    repairs,
    shapesAdded: opened.added,
    isLevelBehind: level < STARTER_LEVEL,
  };
}

function exportProjectFile(project) {
  return JSON.stringify(
    {
      app: 'quilt-designer',
      version: FORMAT,
      name: project.name,
      quilt: fileQuiltOf(project.quilt),
      locked: project.locked,
      shapes: storedShapes(project.shapes),
      fabrics: project.fabrics,
      blocks: project.blocks,
      layout: mixedGrids.stored(project),
      order: project.order,
    },
    null,
    1
  );
}

const NOT_A_QUILT_FILE = 'This file is not a Quilt Designer project.';
const FORMAT_1_FILE =
  'This quilt was saved in format 1: convert it to format 2 with node scripts/upgrade-v1-quilt.mjs.';

// Reading a file for the block library must not open it, release the current
// quilt's pictures, change its undo history or queue an autosave.
function readProjectFile(data) {
  if (!data || data.app !== 'quilt-designer') throw new Error(NOT_A_QUILT_FILE);
  if (!(Number(data.version) >= FORMAT)) {
    if (Array.isArray(data.pieces)) throw new Error(FORMAT_1_FILE);
    throw new Error(NOT_A_QUILT_FILE);
  }
  const repairs = { ...NO_REPAIRS };
  const opened = openedV2(data, data.fabrics, null, repairs);
  return { opened: { ...opened, name: nameOrUntitled(data.name), locked: !!data.locked }, repairs };
}

function storageRecord(state) {
  return {
    version: FORMAT,
    name: state.name,
    quilt: quiltFieldsOf(state.quilt),
    shapes: storedShapes(state.shapes),
    blocks: state.blocks,
    layout: mixedGrids.stored(state),
    order: state.order,
    locked: state.locked,
    fabricOrder: state.fabrics.map((f) => f.id),
    starterLevel: STARTER_LEVEL,
  };
}

export const projectFiles = { storageRecord, storedState, exportProjectFile, readProjectFile, FORMAT_1_FILE };
