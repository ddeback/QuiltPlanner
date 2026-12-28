/* Project records contain data only. Named fields can arrive in any order.
 * Missing optional fields compare like undefined, while drawing and patch
 * order remain significant. Cross-project ID matching belongs to patch-library. */

// A preview can spread a project into a temporary layout. The symbol carries
// the source revision across those copies without becoming a saved field.
export const DESIGN_REVISION = Symbol('designRevision');
export const revisionOf = (project) => project[DESIGN_REVISION] ?? null;

// Publish owned records once. A shallow Object.freeze supplied by a caller
// does not guarantee that the points or parameters underneath are immutable.
const published = new WeakSet();
export function freezeRecord(value) {
  if (!value || typeof value !== 'object' || published.has(value)) return value;
  published.add(value);
  Object.freeze(value);
  for (const child of Object.values(value)) freezeRecord(child);
  return value;
}

export function sameValue(a, b) {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  if (Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && sameValue(a[k], b[k]));
}
