// @ts-check
/* A reload may interrupt IndexedDB before its commit. This tab can recover
 * one complete project against a known palette. Photos stay in IndexedDB. */

import { recordChecks } from './record-checks.js';

/** @typedef {{id: string, revisions: string[], project: unknown}} Checkpoint */

// A checkpoint has no palette of its own. Reject missing, duplicate or
// reordered IDs before the general file reader can repair the list.
/** @param {unknown} project @param {readonly {id:string}[]} fabrics */
function matchesPalette(project, fabrics) {
  if (!project || typeof project !== 'object' || !('fabricOrder' in project)) return false;
  const order = project.fabricOrder;
  return Array.isArray(order) && order.length === fabrics.length && fabrics.every((f, i) => f.id === order[i]);
}

/** @param {string} database */
function create(database) {
  const key = database + '.pending-project';

  /** @returns {Checkpoint | undefined} */
  function current() {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    /** @type {unknown} */
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' ||
        !('id' in value) || typeof value.id !== 'string' ||
        !('revisions' in value) || !Array.isArray(value.revisions) ||
        !value.revisions.every(id => typeof id === 'string') ||
        !('project' in value)) return;
    // The normal Format 3 reader checks this payload before publication.
    return { id: value.id, revisions: value.revisions, project: value.project };
  }

  // Only explicit replacement may clear a newer draft. A late acknowledgement
  // from a page in the back/forward cache owns just the checkpoint it wrote.
  /** @param {string} [id] */
  function discard(id) {
    try {
      if (id === undefined || current()?.id === id) sessionStorage.removeItem(key);
    } catch { /* Storage may be disabled. */ }
  }

  /** @param {string | undefined} revision @param {readonly {id:string}[]} fabrics */
  function read(revision, fabrics) {
    try {
      const entry = current();
      if (!entry) return;
      const nav = performance.getEntriesByType('navigation')[0];
      if (typeof PerformanceNavigationTiming !== 'undefined' && nav instanceof PerformanceNavigationTiming &&
          nav.type === 'reload' && revision !== undefined && entry.revisions.includes(revision) &&
          matchesPalette(entry.project, fabrics)) return entry;
      discard(entry.id);
    } catch { /* A malformed or inaccessible draft cannot replace a valid save. */ }
  }

  /** @param {unknown} project @param {string[]} revisions */
  function save(project, revisions) {
    const id = recordChecks.uid('draft');
    try {
      // setItem replaces atomically. Never delete the prior checkpoint before
      // knowing whether this version fits the browser's session storage.
      sessionStorage.setItem(key, JSON.stringify({ id, revisions, project }));
      return id;
    } catch {
      return undefined;
    }
  }

  return { read, save, discard };
}

export const reloadCheckpoint = { create };
