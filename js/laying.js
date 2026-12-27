/* Laying: where each node of the layout lays its pieces (cells, copies, plain blocks, setting triangles, sashing and
 * border strips), and the layout shapes they are cut from. Pure: each answer comes from the node and the sizes given,
 * laid as v0.7's Repeat, Add sashing and Add border laid them. A grid's places and pieces are in the centre's frame, a
 * border's in the quilt's. A laid piece is { key, shape: { type, params, word }, pose }: its slot key (§7.5), the
 * layout shape it is cut from (layoutShape builds it), and its piece's x, y, rotation, flips and scale. All lengths are
 * in inches. */

import { blockMath } from './block-math.js';
import { borderPattern } from './border-pattern.js';
import { geo } from './geometry.js';

const { ON_POINT } = blockMath;
// What a layout shape's name starts with: the word for what it lays (§7.6).
const PLAIN_WORD = 'Plain', SASHING_WORD = 'Sashing', CORNERSTONE_WORD = 'Cornerstone', BORDER_WORD = 'Border', MITRED_BORDER_WORD = 'Mitred border';

const pose = (x, y, rotation) => ({ x, y, rotation, flipX: 1, flipY: 1, scale: 1 });
const boxPose = ({ left, top, w, h }, rotation) => pose(geo.round(left + w / 2), geo.round(top + h / 2), rotation);

// A strip or block whose box is w × h from (left, top): centred on its box, on a rectangle long × short, turned a
// quarter when taller than wide.
function laidRectangle(word, box) {
  const isUpright = box.h > box.w;
  const long = isUpright ? box.h : box.w, short = isUpright ? box.w : box.h;
  return { shape: { type: 'rectangle', params: { w: long, h: short }, word }, pose: boxPose(box, isUpright ? 90 : 0) };
}

const laidSquare = (word, box) => ({ shape: { type: 'square', params: { size: box.w }, word }, pose: boxPose(box, 0) });

// ---------------------------------------------------------------- cells
const sashingWidth = (grid) => (grid.sashing ? grid.sashing.width : 0);

// Recovery checks the exact extent. Edits round only the whole span when
// setting the size of the centre, never the individual cells.
const axisSpan = (n, size, gap) => n * size + (n - 1) * gap;
const gridSpan = (n, size, gap) => geo.round(axisSpan(n, size, gap));

function gridExtent(grid, w, h) {
  const { across, down } = grid;
  if (grid.arrangement === ON_POINT) {
    const { side } = blockMath.settingTriangleSizes(w);
    return { w: across * side, h: down * side };
  }
  const gap = sashingWidth(grid);
  return { w: axisSpan(across, w, gap), h: axisSpan(down, h, gap) };
}

function gridSize(grid, definition) {
  const { w, h } = gridExtent(grid, definition.width, definition.height);
  return { w: geo.round(w), h: geo.round(h) };
}

// One linked block may occupy a rectangle starting at its top-left cell.
// Cells retain their original indexes for saved member ids and selections.
function spanFits(grid) {
  if (!geo.isPlainObject(grid.span)) return false;
  const { index, across, down } = grid.span;
  return Number.isInteger(index) && index >= 0 && Number.isInteger(across) && across > 0 &&
    Number.isInteger(down) && down > 0 && (across > 1 || down > 1) &&
    index % grid.across + across <= grid.across && Math.floor(index / grid.across) + down <= grid.down;
}

function spanSize(grid, cellW, cellH) {
  const { across, down } = grid.span, gap = sashingWidth(grid);
  return { w: axisSpan(across, cellW, gap), h: axisSpan(down, cellH, gap) };
}

function inSpan(grid, row, col) {
  const { index, across, down } = grid.span;
  const left = index % grid.across, top = Math.floor(index / grid.across);
  return row >= top && row < top + down && col >= left && col < left + across;
}

const coveredBySpan = (grid, index) => Boolean(grid.span && grid.span.index !== index &&
  inSpan(grid, Math.floor(index / grid.across), index % grid.across));

// Row by row, across × down, the cells spread apart by the sashing.
function rowPlaces(grid, cellW, cellH) {
  const gap = sashingWidth(grid), places = [];
  for (let row = 0; row < grid.down; row++) {
    for (let col = 0; col < grid.across; col++) {
      places.push({ index: places.length, row, col, left: grid.left + col * (cellW + gap), top: grid.top + row * (cellH + gap), w: cellW, h: cellH });
    }
  }
  if (grid.span) Object.assign(places[grid.span.index], spanSize(grid, cellW, cellH));
  return places;
}

// On onPointLaying's lattice, in its order. Row and col count half steps of the lattice, so a cell's place stays its
// own when the counts change: the outer blocks lie on even ones, the blocks between them on odd ones.
function onPointPlaces(grid, cellW, cellH) {
  const halfStep = (cellW * Math.SQRT2) / 2;
  return blockMath.onPointLaying({ w: cellW }, grid).cells.map(({ placement: { x, y } }, index) => ({
    index, row: Math.round(y / halfStep) - 1, col: Math.round(x / halfStep) - 1,
    left: grid.left + x - cellW / 2, top: grid.top + y - cellH / 2, w: cellW, h: cellH,
  }));
}

// The places of a grid's cells in laying order (§7.4), each { index, row, col, left, top, w, h }: the box of the
// cell's block, unturned.
const cellPlaces = (grid, cellW, cellH) => (grid.arrangement === ON_POINT ? onPointPlaces : rowPlaces)(grid, cellW, cellH);

// Where a copy of the definition goes, as blocks.lay takes it: its centre on the place, at the cell's own turn and
// flips, which are the truth (§7.4). It is settled as Repeat settled it, so its parts land where Repeat laid them.
function copyPose(definition, place, { copy }) {
  const placement = { x: place.left + place.w / 2, y: place.top + place.h / 2, rotation: copy.rotation, flipX: copy.flipX, flipY: copy.flipY };
  return blockMath.settledPlacement(definition, placement);
}

// The plain blocks of the cells that hold one, keyed by cell index. Each is the size of its cell, rounded as Repeat
// rounded it, since a block measured round its pieces carries float noise.
const plainBlock = ({ index, left, top, w, h }) =>
  ({ key: index, ...laidRectangle(PLAIN_WORD, { left, top, w: geo.round(w), h: geo.round(h) }) });

const plainBlocks = (grid, places) => places.filter(({ index }) => grid.cells[index]?.plain).map(plainBlock);

// ---------------------------------------------------------------- which cell a box lies in
// Add sashing's sort rule (v0.7.1's sortIntoBlocks): a box lies in the cell holding its top left corner, nudged in by
// EDGE_SLACK (at most half a cell) so that float noise on an edge does not put it in the cell before, and counted in
// the first or last row or column when it lies past them. It lies in no cell when it passes that cell's far edge by
// more than EDGE_SLACK, or when its corner is in the sashing between two cells. An on-point grid's cells are turned,
// so no box lies in one.
const EDGE_SLACK = 0.01;

// The row or column, among `count` cells `size` long with `gap` between them, that a length from the grid's edge is
// in, the first or last past them; null in a gap.
function lineOf(length, size, gap, count) {
  const line = Math.min(count - 1, Math.max(0, Math.floor(length / (size + gap))));
  const isInGap = gap > 0 && line < count - 1 && length - line * (size + gap) >= size;
  return isInGap ? null : line;
}

// The index of the cell the box ({ minX, minY, maxX, maxY }) lies in, among `places` (cellPlaces' answer), or null.
function cellOfBox(grid, places, box) {
  if (grid.arrangement === ON_POINT || !places.length) return null;
  if (grid.span) {
    const anchor = places[grid.span.index];
    if (box.minX >= anchor.left - EDGE_SLACK && box.minY >= anchor.top - EDGE_SLACK &&
        box.maxX <= anchor.left + anchor.w + EDGE_SLACK && box.maxY <= anchor.top + anchor.h + EDGE_SLACK)
      return anchor.index;
  }
  const { w, h } = places[grid.span?.index === 0 ? 1 : 0], gap = sashingWidth(grid);
  const col = lineOf(box.minX + Math.min(EDGE_SLACK, w / 2) - grid.left, w, gap, grid.across);
  const row = lineOf(box.minY + Math.min(EDGE_SLACK, h / 2) - grid.top, h, gap, grid.down);
  if (col === null || row === null) return null;
  const place = places[row * grid.across + col];
  const crosses = box.maxX > place.left + place.w + EDGE_SLACK || box.maxY > place.top + place.h + EDGE_SLACK;
  return crosses || coveredBySpan(grid, place.index) ? null : place.index;
}

// ---------------------------------------------------------------- setting triangles
// onPointLaying lays the side triangles edge by edge, each along its edge from its start, then the corners clockwise
// from the top left.
const EDGES = ['top', 'right', 'bottom', 'left'];
const CORNERS = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

function triangleKeys({ across, down }) {
  const sideCount = { top: across - 1, right: down - 1, bottom: across - 1, left: down - 1 };
  const sides = EDGES.flatMap((edge) => Array.from({ length: sideCount[edge] }, (_, k) => `side:${edge}:${k}`));
  return [...sides, ...CORNERS.map((corner) => `corner:${corner}`)];
}

// The setting triangles round an on-point grid whose blocks lie d apart, keyed by their place; none once they were
// deleted. Each is onPointLaying's, its centre rounded as Repeat rounded it.
function triangles(grid, d) {
  if (!grid.triangles) return [];
  const keys = triangleKeys(grid);
  return blockMath.onPointLaying({ w: d / Math.SQRT2 }, grid).triangles.map(({ kind, size, x, y, rotation }, i) => ({
    key: keys[i],
    shape: { type: kind.type, params: { size }, word: kind.word },
    pose: pose(geo.round(grid.left + x), geo.round(grid.top + y), rotation),
  }));
}

// ---------------------------------------------------------------- sashing
// The strips and cornerstones laying.sashing lays between `across` × `down` blocks.
function sashingCount(across, down, cornerstones) {
  const gapsAcross = across - 1, gapsDown = down - 1;
  return down * gapsAcross + (cornerstones ? gapsDown * across + gapsDown * gapsAcross : gapsDown);
}

const sashingStrip = (key, role, box) => ({ key, kind: 'strip', role, box, ...laidRectangle(SASHING_WORD, box) });
const cornerstone = (key, box) => ({ key, kind: 'cornerstone', role: 'cornerstone', box, ...laidSquare(CORNERSTONE_WORD, box) });

// A grid's sashing strips and cornerstones, none when it has no sashing, in the order Add sashing laid them: the
// upright strips row by row, then the strips across (one the grid's full width per gap, or one under each block with
// cornerstones), then the cornerstones. borders' Add sashing keys the slots by this too.
function sashingPlaces(grid, cellW, cellH) {
  if (!grid.sashing) return [];
  const { width, cornerstones } = grid.sashing, { across, down } = grid;
  const blockLeft = (c) => grid.left + c * (cellW + width), blockTop = (r) => grid.top + r * (cellH + width);
  const gapLeft = (c) => blockLeft(c) - width, gapTop = (r) => blockTop(r) - width;
  // An internal seam disappears only when the feature covers both ends.
  // For a cornerstone the two opposite cells determine all four.
  const internal = (r, c, dr, dc) => grid.span && inSpan(grid, r, c) && inSpan(grid, r + dr, c + dc);
  const slots = [];
  for (let r = 0; r < down; r++) {
    for (let c = 1; c < across; c++) {
      if (internal(r, c, 0, -1)) continue;
      slots.push(sashingStrip(`u:r${r}:c${c - 1}`, 'upright', { left: gapLeft(c), top: blockTop(r), w: width, h: cellH }));
    }
  }
  if (!cornerstones) {
    const fullWidth = gridSpan(across, cellW, width);
    for (let r = 1; r < down; r++) {
      slots.push(sashingStrip(`a:r${r - 1}`, 'across', { left: grid.left, top: gapTop(r), w: fullWidth, h: width }));
    }
    return slots;
  }
  for (let r = 1; r < down; r++) {
    for (let c = 0; c < across; c++) {
      if (internal(r, c, -1, 0)) continue;
      slots.push(sashingStrip(`a:r${r - 1}:c${c}`, 'across', { left: blockLeft(c), top: gapTop(r), w: cellW, h: width }));
    }
  }
  for (let r = 1; r < down; r++) {
    for (let c = 1; c < across; c++) {
      if (internal(r, c, -1, -1)) continue;
      slots.push(cornerstone(`k:r${r - 1}:c${c - 1}`, { left: gapLeft(c), top: gapTop(r), w: width, h: width }));
    }
  }
  return slots;
}

// Keep the shape-and-pose contract used by editing and file repair.
const sashing = (grid, w, h) => sashingPlaces(grid, w, h).map(({ key, kind, shape, pose }) => ({ key, kind, shape, pose }));

// ---------------------------------------------------------------- borders
// One border's strips round a quilt width × height, from the border's own top left corner: the sides the height inside
// them, then the top and bottom the full width. Add border's arithmetic.
function borderBoxes(width, height, { width: side, endWidth: end = side }) {
  const fullWidth = geo.round(width + 2 * side);
  return [
    ['left', { left: 0, top: end, w: side, h: height }],
    ['right', { left: side + width, top: end, w: side, h: height }],
    ['top', { left: 0, top: 0, w: fullWidth, h: end }],
    ['bottom', { left: 0, top: end + height, w: fullWidth, h: end }],
  ];
}

// 45° mitred border strips round an inner frame width × height: four isosceles trapezoids meeting along the four 45°
// corner diagonals from (0, 0) to (b, b) and their mirrors.
function mitredBorderLaids(width, height, b) {
  const fullWidth = geo.round(width + 2 * b), fullHeight = geo.round(height + 2 * b);
  const horiz = { type: 'trapezoid', params: { top: width, bottom: fullWidth, h: b }, word: MITRED_BORDER_WORD, mitredBorder: true };
  const vert = { type: 'trapezoid', params: { top: height, bottom: fullHeight, h: b }, word: MITRED_BORDER_WORD, mitredBorder: true };
  const halfW = geo.round(fullWidth / 2), halfH = geo.round(fullHeight / 2), halfB = geo.round(b / 2);
  return [
    ['left', { shape: vert, pose: pose(halfB, halfH, 90) }],
    ['right', { shape: vert, pose: pose(geo.round(b + width + b / 2), halfH, 270) }],
    ['top', { shape: horiz, pose: pose(halfW, halfB, 180) }],
    ['bottom', { shape: horiz, pose: pose(halfW, geo.round(b + height + b / 2), 0) }],
  ];
}

// Where a length measured inside these borders lies on the quilt: v0.7's Add border moved every piece already there in
// by the new border's width, rounding its place each time, so a place is rounded once per border. Rounding the widths'
// sum once would put some strips of odd widths 0.0001″ off where v0.7.1 laid them (§12.3: nothing moves).
const borderWidth = (border, axis) => axis === 'y' ? border.endWidth ?? border.width : border.width;
const inBorders = (borders, length, axis) => borders.reduce((at, border) => geo.round(at + borderWidth(border, axis)), length);

// The rectangle inside each border, followed by the size of the quilt.
// A proportional resize can leave a repeating decimal inside a pieced
// border. Keep the full lengths through the layers so both runs still
// measure whole units. Plain layouts keep Add border's rounding.
function borderSizes({ centre, borders }) {
  let width = Number(centre?.width), height = Number(centre?.height);
  const sizes = [{ width, height }], pieced = borders.some((b) => b.pattern);
  for (const [index, border] of borders.entries()) {
    width += 2 * border.width;
    height += 2 * borderWidth(border, 'y');
    if (!pieced || index === borders.length - 1) {
      width = geo.round(width);
      height = geo.round(height);
    }
    sizes.push({ width, height });
  }
  return sizes;
}

// Every border's strips or patches, innermost border first, each { border, key, shape, pose }. A border goes round the
// centre and the borders inside it, and the borders outside it move it out by their widths.
function borderPlaces({ centre, borders }) {
  const strips = [], sizes = borderSizes({ centre, borders });
  borders.forEach((border, i) => {
    const { width, height } = sizes[i];
    const outside = borders.slice(i + 1);
    const diagExtra = border.diagonalJoin === true ? { diagonalJoin: true } : {};
    const entries = border.pattern ? borderPattern.entries(width, height, border.width, border.pattern)
      : border.mitred === true
      ? mitredBorderLaids(width, height, border.width)
      : borderBoxes(width, height, border).map(([key, box]) => [key, laidRectangle(BORDER_WORD, box)]);
    for (const [key, { shape, pose: laid, role }] of entries) {
      const side = role === 'corner' ? undefined : key.split(':', 1)[0];
      strips.push({ border: i, key, role, side, shape: border.diagonalJoin === true ? { ...shape, ...diagExtra } : shape,
        pose: { ...laid, x: inBorders(outside, laid.x), y: inBorders(outside, laid.y, 'y') } });
    }
  });
  return strips;
}

const borderStrips = (layout) => borderPlaces(layout).map(({ border, key, shape, pose }) => ({ border, key, shape, pose }));

// ---------------------------------------------------------------- layout shapes
// Use the same parameter order and construction flags for exact geometry and the traditional rounded layout id.
function shapeId(type, sizes, { mitredBorder, diagonalJoin }) {
  const prefix = blockMath.LAYOUT_PREFIX + (mitredBorder === true ? 'mitred:' : '') + (diagonalJoin === true ? 'diag:' : '');
  return prefix + type + ':' + sizes.join('x');
}

const dimensions = (type, params) => geo.SHAPE_TYPES[type].params.map((param) => params[param.key]);
const exactShapeId = (shape) => shapeId(shape.type, dimensions(shape.type, shape.params), shape);

// A layout shape (§7.6): a typed built-in that laid pieces are cut from, never in the library. Its id is rounded
// as built outlines are. The view distinguishes exact dimensions when two different sizes would share this id.
function layoutShape(type, params, word = geo.SHAPE_TYPES[type].label, options = {}) {
  const sizes = dimensions(type, params);
  const nameSizes = type === 'square' ? [params.size, params.size] : sizes;
  const mitredBorder = options.mitredBorder === true;
  const diagonalJoin = options.diagonalJoin === true;
  return {
    id: shapeId(type, sizes.map(geo.round), options),
    name: word + ' ' + nameSizes.map((size) => +size.toFixed(3)).join('×'),
    type,
    params,
    points: geo.buildShape(type, params),
    layout: true,
    ...(mitredBorder ? { mitredBorder: true } : {}),
    ...(diagonalJoin ? { diagonalJoin: true } : {}),
  };
}

export const laying = { gridSpan, gridExtent, gridSize, sashingCount, cellPlaces, cellOfBox, EDGE_SLACK, spanFits, spanSize, coveredBySpan, copyPose, plainBlock, plainBlocks,
  triangleKeys, triangles, sashingPlaces, sashing, borderWidth, inBorders, borderSizes, borderPlaces, borderStrips, layoutShape, exactShapeId };
