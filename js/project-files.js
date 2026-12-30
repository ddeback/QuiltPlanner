/* Format 3 file and browser records. Reading a project has no editing or storage effects. */

import { layout } from './layout.js';
import { layoutChecks } from './layout-checks.js';
import { recordChecks } from './record-checks.js';

const { STARTER_LEVEL, starterLevelOf, starterShapesLacking, quiltFieldsOf,
  fileQuiltOf, nameOrUntitled, NO_REPAIRS, repairQuilt } = recordChecks;
const FORMAT = layoutChecks.version;

const libraryOf = (shapes) => layout.libraryOf(shapes);
const withoutPoints = ({ points, ...shape }) => shape;
const storedShapes = (shapes) => libraryOf(shapes).map((shape) => (shape.type === 'custom' ? shape : withoutPoints(shape)));

function openedProject(data, fabrics, level, repairs) {
  if (!Array.isArray(data.shapes) || !Array.isArray(fabrics)) throw new Error('This quilt is missing its shapes or fabrics.');
  const read = layoutChecks.readTree({ ...data, fabrics }, data.shapes, repairs);
  if (!read.ok) throw read.error;
  const added = level === null ? [] : starterShapesLacking(read.shapes, level);
  const quilt = quiltFieldsOf(repairQuilt(quiltFieldsOf(data.quilt), repairs));
  return { quilt, shapes: read.shapes.concat(added), fabrics: read.fabrics, tree: read.tree, added: added.length };
}

class UnsupportedFormat extends Error {}

function storedState(project, fabrics) {
  let incomplete;
  if (project === undefined) {
    // The database was not empty. Let the quilter view and download the
    // surviving library through the same validation as a complete save.
    const quilt = recordChecks.defaultQuilt();
    project = { version: FORMAT, quilt, ...layout.emptyTree(quilt.width, quilt.height),
      shapes: recordChecks.defaultShapes(), starterLevel: STARTER_LEVEL };
    incomplete = 'The saved quilt is missing. A blank quilt shows any recovered fabrics.';
  }
  if (!project || !project.quilt) throw new Error('The saved project holds no quilt.');
  if (!Object.hasOwn(project, 'version') || project.version !== FORMAT) {
    throw new UnsupportedFormat('The saved quilt has a version Quilt Designer cannot read.');
  }
  const repairs = { ...NO_REPAIRS };
  const level = starterLevelOf(project);
  const opened = openedProject(project, fabrics, level, repairs);
  const byId = new Map(opened.fabrics.map((f) => [f.id, f]));
  const ordered = [];
  const listed = new Set(Array.isArray(project.fabricOrder) ? project.fabricOrder : []);
  for (const id of listed) {
    if (!byId.has(id)) continue;
    ordered.push(byId.get(id));
    byId.delete(id);
  }
  const missing = listed.size - ordered.length;
  if (missing) incomplete = `${missing} ${missing === 1 ? 'fabric is' : 'fabrics are'} missing from the saved library.`;
  for (const fabric of byId.values()) ordered.push(fabric);
  return {
    opened: { ...opened, name: nameOrUntitled(project.name), fabrics: ordered, locked: !!project.locked },
    incomplete,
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
      layout: project.layout,
      order: project.order,
    },
    null,
    1
  );
}

const NOT_A_QUILT_FILE = 'This file is not a Quilt Designer project.';
const UNSUPPORTED_FILE = 'This app opens only Format 3 quilt files.';

// Reading a file for the block library must not open it, release the current
// quilt's pictures, change its undo history or queue an autosave.
function readProjectFile(data) {
  if (!data || data.app !== 'quilt-designer') throw new Error(NOT_A_QUILT_FILE);
  if (data.version !== FORMAT) throw new UnsupportedFormat(UNSUPPORTED_FILE);
  const repairs = { ...NO_REPAIRS };
  const opened = openedProject(data, data.fabrics, null, repairs);
  return { opened: { ...opened, name: nameOrUntitled(data.name), locked: !!data.locked }, repairs };
}

function storageRecord(state) {
  return /** @type {const} */ ({
    version: FORMAT,
    name: state.name,
    quilt: quiltFieldsOf(state.quilt),
    shapes: storedShapes(state.shapes),
    blocks: state.blocks,
    layout: state.layout,
    order: state.order,
    locked: state.locked,
    fabricOrder: state.fabrics.map((f) => f.id),
    starterLevel: STARTER_LEVEL,
  });
}

export const projectFiles = { storageRecord, storedState, exportProjectFile, readProjectFile, UnsupportedFormat, UNSUPPORTED_FILE };
