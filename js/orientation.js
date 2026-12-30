/* Format 3 orients an outline by mirroring its local axes, then turning
 * clockwise. Keep the two flip flags even when their effect on vertices
 * equals a half turn. A print follows the turn and ignores the flips. */
import { geo } from './geometry.js';

const sign = value => value < 0 ? -1 : 1;
const hand = pose => sign(pose.flipX) * sign(pose.flipY);

// Apply inner first. A reflection in the outer frame reverses its turn.
// Accept a part or placement directly, but never copy its position or IDs.
function compose(outer, inner) {
  return {
    rotation: geo.normAngle((outer.rotation || 0) + hand(outer) * (inner.rotation || 0)),
    flipX: sign(outer.flipX) * sign(inner.flipX),
    flipY: sign(outer.flipY) * sign(inner.flipY),
  };
}

// Preserve the signed angle until composition or a coordinate transform.
function inverse(pose) {
  return { rotation: -hand(pose) * (pose.rotation || 0), flipX: sign(pose.flipX), flipY: sign(pose.flipY) };
}

function offset(pose, [dx, dy]) {
  return geo.rotateAround([sign(pose.flipX) * dx, sign(pose.flipY) * dy], [0, 0], pose.rotation || 0);
}

// The row instructions reserve the final turn for the assembled block.
// Move only the placement mirror inside the core's quarter turn, keeping
// the original turn for the inner chart and its directional prints.
function chartMirror(placement, core = {}) {
  const { rotation = 0 } = core;
  const { flipX, flipY } = placement;
  const axes = rotation % 180 ? { flipX: flipY, flipY: flipX } : { flipX, flipY };
  return compose(core, axes);
}

export const orientation = { compose, inverse, offset, hand, chartMirror };
