// @ts-check
/* The editor, library and file share a single tagged occupant. */

/** @typedef {{rotation:number, flipX:1|-1, flipY:1|-1}} BlockPose */
/** @typedef {{id:string, fabricId?:string|null, fill?:object}} PlainPatch */
/** @typedef {{id:string, shapeId:string, x:number, y:number}} CellPiece */
/** @typedef {{kind:'linked', block:string, copy:BlockPose, ids:Record<string,string>}} BlockInstance */
/** @typedef {BlockInstance | {kind:'plain', plain:PlainPatch} | {kind:'independent', pieces:CellPiece[]} | {kind:'empty'}} GridCell */

/** Validate the tag before any reader or edit treats this cell as a
 * destination. The grid also checks pose, dimensions and physical IDs.
 * @param {GridCell} cell @returns {GridCell|null} */
export function cellOf(cell) {
  if (!cell || typeof cell !== 'object' || Array.isArray(cell)) return null;
  const has = /** @param {string} key */ key => Object.hasOwn(cell, key);
  const linked = has('copy') || has('block') || has('ids');
  switch (cell.kind) {
    case 'linked':
      return !has('plain') && !has('pieces') && cell.block && cell.copy && cell.ids &&
        typeof cell.ids === 'object' && !Array.isArray(cell.ids) ? cell : null;
    case 'plain': return !linked && !has('pieces') && cell.plain ? cell : null;
    case 'independent': return !linked && !has('plain') && Array.isArray(cell.pieces) && cell.pieces.length ? cell : null;
    case 'empty': return !linked && !has('plain') && !has('pieces') ? cell : null;
    default: return null;
  }
}

/** Local references have no saved drawing order or pose. A snapshot's ids
 * belong to its own library and must be resolved before placement.
 * @template {object} Snapshot
 * @param {string|Snapshot} entry
 * @returns {{kind:'local', block:string} | {kind:'snapshot', entry:Snapshot}} */
export function placementIntent(entry) {
  return typeof entry === 'string' ? { kind: 'local', block: entry } : { kind: 'snapshot', entry };
}
