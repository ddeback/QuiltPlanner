/* Display labels for built-in shape types and their parameters.
 * Kept separate from js/geometry.js so pure polygon math carries no UI copy. */
(function (Q) {
  'use strict';

  const freezeEntry = ({ label, params }) =>
    Object.freeze({ label, params: Object.freeze(params) });

  const SHAPE_LABELS = Object.freeze({
    square: freezeEntry({ label: 'Square', params: { size: 'Size' } }),
    rectangle: freezeEntry({ label: 'Rectangle', params: { w: 'Width', h: 'Height' } }),
    hst: freezeEntry({ label: 'Half-square triangle', params: { size: 'Size' } }),
    qst: freezeEntry({ label: 'Quarter-square triangle', params: { size: 'Square size' } }),
    rightTriangle: freezeEntry({ label: 'Right triangle', params: { w: 'Base', h: 'Height' } }),
    isoTriangle: freezeEntry({ label: 'Flying geese triangle', params: { w: 'Base', h: 'Height' } }),
    equilateral: freezeEntry({ label: 'Equilateral triangle', params: { size: 'Side' } }),
    diamond: freezeEntry({ label: 'Diamond', params: { w: 'Width', h: 'Height' } }),
    angleDiamond: freezeEntry({ label: 'Diamond (side, angle)', params: { side: 'Side', angle: 'Angle' } }),
    halfDiamond: freezeEntry({ label: 'Half diamond', params: { side: 'Diamond side' } }),
    quarterDiamond: freezeEntry({ label: 'Quarter diamond', params: { side: 'Diamond side' } }),
    parallelogram: freezeEntry({ label: 'Parallelogram', params: { w: 'Width', h: 'Height', slant: 'Slant' } }),
    trapezoid: freezeEntry({ label: 'Trapezoid', params: { top: 'Top', bottom: 'Bottom', h: 'Height' } }),
    hexagon: freezeEntry({ label: 'Hexagon', params: { side: 'Side' } }),
    halfHexagon: freezeEntry({ label: 'Half hexagon', params: { side: 'Side' } }),
    octagon: freezeEntry({ label: 'Octagon', params: { side: 'Side' } }),
    polygon: freezeEntry({ label: 'Regular polygon', params: { sides: 'Sides', side: 'Side' } }),
    kite: freezeEntry({ label: 'Kite', params: { w: 'Width', h: 'Height', cross: 'Crossbar from top' } }),
    star: freezeEntry({ label: 'Star', params: { points: 'Points', outer: 'Outer radius', inner: 'Inner radius' } }),
    circle: freezeEntry({ label: 'Circle', params: { d: 'Diameter' } }),
    quarterCircle: freezeEntry({ label: 'Quarter circle', params: { r: 'Radius' } }),
    drunkardsPath: freezeEntry({ label: "Drunkard's path (L piece)", params: { size: 'Square size', r: 'Curve radius' } }),
  });

  function hydrateShapeTypes(specs, labels = SHAPE_LABELS) {
    const out = {};
    for (const [type, spec] of Object.entries(specs)) {
      const copy = labels && labels[type];
      out[type] = {
        label: (copy && copy.label) || type,
        params: spec.params.map((prm) => ({
          ...prm,
          label: (copy && copy.params && copy.params[prm.key]) || prm.key,
        })),
        build: spec.build,
      };
    }
    return out;
  }

  Q.shapeLabels = { labels: SHAPE_LABELS, hydrateShapeTypes };
})((globalThis.Q = globalThis.Q || {}));
