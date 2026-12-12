/* Borders and sashing: works out the change that adds a border round the quilt or sashing between its blocks, changes,
 * removes or unlinks either, and the centre once sashing is taken off. Pure functions of the quilt state; no DOM, no
 * store. All lengths are in inches. The tree keeps the centre's loose pieces and grids in the centre's frame, and the
 * view lays them inside the borders, so the sashing reads the loose pieces in the centre (looseItemsInCentre). */
(function (Q) {
  'use strict';

  const MIN_WIDTH = 0.5, MAX_WIDTH = 24;
  const SNAP_STEPS = [1, 0.5, 0.25, 0.125];   // the "Snap every" choices a width can drop the step to, largest first
  const MAX_BLOCKS = 100;    // blocks across or down
  const MAX_NEW_PIECES = 5000;

  const SASHING_WIDTH_REFUSAL = 'Sashing width: ½″ to 24″';
  const BORDER_WIDTH_REFUSAL = 'Border width: ½″ to 24″';

  // Q.blocks loads before this file and owns the words every Change's line is made of.
  const { plural, takesText, sentences } = Q.blocks;
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  const isWidth = (width) => typeof width === 'number' && Number.isFinite(width) && width >= MIN_WIDTH && width <= MAX_WIDTH;
  const isBlockCount = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_BLOCKS;

  // A border's width as the tree stores it: rounded to Q.geo.round's 0.0001″, as Resize stores one. The view rounds a
  // place once per border (Q.laying.inBorders) and the centre's frame takes the widths' sum away (Q.layout.inCentre);
  // the two agree only on such widths, so a piece moved 1″ inside borders typed in 32nds is stored 1″ further.
  const storedWidth = (width) => Q.geo.round(width);

  // The refusal of a change that adds more than MAX_NEW_PIECES pieces, or null: Add sashing, Change sashing, Repeat and
  // Change blocks refuse alike. Its count is written as Q.quiltEdits' piece-count refusal beside it writes its own (5,616);
  // Q.quiltEdits loads after this file, so it is read when a change is worked out.
  const newPiecesRefusal = (count) =>
    (count > MAX_NEW_PIECES ? { ok: false, message: `That would add ${Q.quiltEdits.figureText(count)} pieces: use fewer blocks` } : null);

  // The step "Snap every" must drop to so pieces a width apart stay on the grid; null when it can stay.
  function loweredSnapStep(step, width) {
    const isMultiple = Q.cutPlan.isMultiple;
    if (!(typeof step === 'number' && step > 0) || isMultiple(width, step)) return null;
    return SNAP_STEPS.find((s) => s <= step && isMultiple(width, s)) ?? null;
  }

  // Q.quiltEdits keeps the quilt's size limit and loads after this file, so the limit is read when a change is worked out.
  function tooBig(width, height) {
    const { max } = Q.quiltEdits.canvasSide;
    if (width <= max && height <= max) return null;
    const f = Q.cutPlan.formatInches;
    return { ok: false, message: `That would make the quilt ${f(width)} × ${f(height)}: the limit is ${max}″ each way` };
  }

  // tooBig of the quilt a layout makes. The limit is the whole quilt's, the borders round the centre included, so a
  // change asks it of the layout it makes, never of a size it worked out from the centre alone.
  function quiltTooBig(layout) {
    const { width, height } = Q.layout.quiltSize(layout);
    return tooBig(width, height);
  }

  // items: Q.quiltChecks.readable's, so this refusal and the quilt check agree on which pieces are outside.
  function outsideRefusal(items, quilt) {
    const out = items.filter((it) => Q.quiltChecks.reachesOutside(it.box, quilt.width, quilt.height));
    if (!out.length) return null;
    return {
      ok: false,
      message: plural(out.length, "1 piece reaches outside the quilt: move it in or change the quilt's size first",
        "N pieces reach outside the quilt: move them in or change the quilt's size first"),
      pieceIds: out.map((it) => it.piece.id),
    };
  }

  function piecesBox(state) {
    const items = Q.quiltChecks.readable(state);
    if (!items.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { box: b } of items) {
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  // The fabric id when the quilt holds that fabric, else null (Choose later).
  const knownFabric = (state, fabricId) => (state.fabrics.some((f) => f.id === fabricId) ? fabricId : null);

  // The refusal of one more border round these, or null: a quilt opens with at most Q.layout.MAX_BORDERS (§11 row 5).
  function bordersRefusal(borders) {
    const max = Q.layout.MAX_BORDERS;
    return borders.length < max ? null : { ok: false, message: `That would make ${borders.length + 1} borders: the most a quilt can hold is ${max}` };
  }

  // A new border goes round the quilt as it is (design §9.2): appended to the borders, outermost, in the fabric chosen.
  // Its four strips are its slots (Q.laying.borderStrips: the sides first, then the top and bottom), each with a new id,
  // on top of the drawing order; the view lays them on layout shapes, so the library gains none. The centre and
  // everything in it stay as the tree stores them. A width off the snap step lowers the step, as v0.7 did. The width is
  // stored rounded (storedWidth).
  function addBorder(state, { width: typed, fabricId }, uid) {
    const limit = bordersRefusal(state.layout.borders);
    if (limit) return limit;
    if (!isWidth(typed)) return { ok: false, message: BORDER_WIDTH_REFUSAL };
    const old = state.quilt, width = storedWidth(typed);
    const newW = Q.geo.round(old.width + 2 * width), newH = Q.geo.round(old.height + 2 * width);
    const refusal = tooBig(newW, newH) || outsideRefusal(Q.quiltChecks.readable(state), old);
    if (refusal) return refusal;

    const { centre } = state.layout;
    const keys = Q.laying.borderStrips({ centre, borders: [{ width }] }).map((strip) => strip.key);
    const added = keys.map(() => Q.layout.freshId(state, uid));
    const border = { width, fabric: knownFabric(state, fabricId), own: Object.fromEntries(keys.map((key, i) => [key, { id: added[i] }])) };
    const snapStep = loweredSnapStep(old.snapStep, width);
    return Q.quiltEdits.changeWith(state, {
      quilt: snapStep === null ? {} : { snapStep },
      tree: { blocks: state.blocks, layout: { ...state.layout, borders: state.layout.borders.concat(border) }, order: state.order.concat(added) },
      added,
    });
  }

  const newSashingCount = (cols, rows, cornerstones) =>
    rows * (cols - 1) + (cornerstones ? (rows - 1) * cols + (rows - 1) * (cols - 1) : rows - 1);

  // Refusals that need only the dialog's answers, in the order the quilter is told them.
  function sashingAnswersRefusal({ cols, rows, width, cornerstones }) {
    if (!isWidth(width)) return { ok: false, message: SASHING_WIDTH_REFUSAL };
    if (!isBlockCount(cols) || !isBlockCount(rows)) return { ok: false, message: 'Blocks across and down: whole numbers from 1 to 100' };
    if (cols === 1 && rows === 1)
      return { ok: false, message: 'One block across and one down is the whole quilt: there is nothing to put sashing between' };
    return newPiecesRefusal(newSashingCount(cols, rows, cornerstones));
  }

  // ---------------------------------------------------------------- Add sashing (design §9.2)
  // The one refusal whose words depend on how the quilt is divided, so the dialog's line puts the division before it.
  const CROSSING = 'crossing';
  const PIECED = 'pieced', ON_POINT = 'onPoint';
  // How near a grid's size must be to the centre's, and how far past it a loose piece may reach, for the grid to fill
  // the centre (§7.4).
  const FILL_SLACK = 0.01;
  // How far a loose piece may reach onto a grid's blocks, or the band its sashing spreads them into, and still lie
  // beside them: the edge noise Q.laying's sort allows.
  const BESIDE_SLACK = 0.01;

  const definitionOf = (state, grid) => state.blocks.find((definition) => definition.id === grid.block);

  // True when Add sashing goes on loose pieces, so the quilter types how many blocks across and down; on a grid it goes
  // between the grid's own blocks.
  const asksForCounts = (state) => state.layout.centre.grids.length === 0;

  // How Add sashing divides the centre into blocks, { across, down, w, h }: the counts and cell size of the centre's
  // grid when it has one (the first when it has more, which Add sashing refuses), else the typed counts over the whole
  // centre.
  function sashingCells(state, { cols, rows }) {
    const { centre } = state.layout, [grid] = centre.grids;
    if (!grid) return { across: cols, down: rows, w: centre.width / cols, h: centre.height / rows };
    const [place] = Q.layout.placesOf(grid, definitionOf(state, grid));
    return { across: grid.across, down: grid.down, w: place.w, h: place.h };
  }

  // The size a grid of these cells lays with sashing this wide between them.
  const sashedSize = ({ across, down, w, h }, width) =>
    ({ w: Q.geo.round(across * w + (across - 1) * width), h: Q.geo.round(down * h + (down - 1) * width) });

  // True when the grid, laying `size` ({ w, h }), fills the centre (§7.4): it is the centre's only grid, at 0,0, and its
  // size is the centre's within FILL_SLACK.
  const fillsCentre = (centre, grid, size) => centre.grids.length === 1 && grid.left === 0 && grid.top === 0 &&
    Math.abs(size.w - centre.width) <= FILL_SLACK && Math.abs(size.h - centre.height) <= FILL_SLACK;

  // The refusal of a centre whose grids Add sashing cannot go on, or null (design §9.2). The Add sashing dialog opens
  // Change sashing on a grid with sashing instead, so only a caller of the model meets that refusal.
  function gridRefusal(grids) {
    if (grids.length > 1) return { ok: false, message: 'Sashing goes on one grid of blocks: Unlink the others first' };
    const [grid] = grids;
    if (grid && grid.arrangement === ON_POINT)
      return { ok: false, message: 'Sashing cannot go between blocks set on point: use Change blocks to set them straight, or add a border instead' };
    if (grid && grid.sashing) return { ok: false, message: 'These blocks have sashing already: to change it, click Change sashing' };
    return null;
  }

  // The readable items (Q.quiltChecks.readable's, measured on the quilt) of the centre's loose pieces among `items`, as
  // { piece, box } with the box measured in the centre as the tree stores it: it moves as Q.layout.inCentre moves its
  // piece's place, so no piece is copied and measured again. A grid's place is in the centre too, so this is what lies
  // on it.
  function looseItemsInCentre(layout, items) {
    const loose = items.filter(({ piece }) => Q.blocks.isLoose(piece));
    if (!layout.borders.length) return loose;
    return loose.map(({ piece, box }) => {
      const dx = Q.layout.inCentre(layout, piece.x) - piece.x, dy = Q.layout.inCentre(layout, piece.y) - piece.y;
      return { piece, box: { ...box, minX: box.minX + dx, maxX: box.maxX + dx, minY: box.minY + dy, maxY: box.maxY + dy } };
    });
  }

  // The same for a state that has not measured its pieces: only the loose pieces are measured.
  const looseInCentre = (state) =>
    looseItemsInCentre(state.layout, Q.quiltChecks.readable({ ...state, pieces: state.pieces.filter(Q.blocks.isLoose) }));

  // The readable items of loose pieces whose box reaches onto `area` ({ left, top, w, h }) by more than BESIDE_SLACK.
  const looseOn = (items, { left, top, w, h }) => items.filter(({ piece, box }) => Q.blocks.isLoose(piece) &&
    box.minX < left + w - BESIDE_SLACK && box.maxX > left + BESIDE_SLACK && box.minY < top + h - BESIDE_SLACK && box.maxY > top + BESIDE_SLACK);

  // The refusal naming these items' pieces for Show, in the words for one piece or for N; null when there are none.
  const piecesRefusal = (items, one, many) =>
    (items.length ? { ok: false, message: plural(items.length, one, many), pieceIds: items.map((it) => it.piece.id) } : null);

  // The refusal of loose pieces (their readable items, measured in the centre) that reach past the centre onto a border,
  // or null: inside the quilt, as the quilt check says, but in no block of a pieced grid of the centre. None without a
  // border, where the centre is the quilt and outsideRefusal has named them.
  const onBorderRefusal = (items, centre) => piecesRefusal(items.filter((it) => Q.quiltChecks.reachesOutside(it.box, centre.width, centre.height)),
    '1 piece lies on a border: move it inside the border first', 'N pieces lie on a border: move them inside the border first');

  // The refusal of loose pieces in the grid's way, or null: first those over its blocks, then those in the band its
  // sashing spreads the blocks into (`spread`, the grid's size once sashed). v0.7.1 divided the whole quilt by the typed
  // counts and sashed round such pieces; the sashing now goes only between the grid's own blocks.
  function inTheWayRefusal(items, grid, cells, spread) {
    const corner = { left: grid.left, top: grid.top };
    return piecesRefusal(looseOn(items, { ...corner, ...sashedSize(cells, 0) }),
      '1 piece lies over the blocks: move it off, or delete it', 'N pieces lie over the blocks: move them off, or delete them') ||
      piecesRefusal(looseOn(items, { ...corner, ...spread }), '1 piece lies where the sashing spreads the blocks: move it further away, or delete it',
        'N pieces lie where the sashing spreads the blocks: move them further away, or delete them');
  }

  // The centre's size once the grid lays `size` from its corner: a grid that filled the centre keeps filling it, as a
  // new grid of the whole centre does; otherwise the centre grows to take the grid in, and never shrinks (§7.4).
  function centreSizeFor(centre, grid, cells, size) {
    if (!grid || fillsCentre(centre, grid, sashedSize(cells, 0))) return { width: size.w, height: size.h };
    return centreGrownTo(centre, grid, size);
  }

  // The centre's size once it has taken in a grid that lays `size` from its corner; it never shrinks.
  const centreGrownTo = (centre, grid, size) =>
    ({ width: Math.max(centre.width, Q.geo.round(grid.left + size.w)), height: Math.max(centre.height, Q.geo.round(grid.top + size.h)) });

  // The centre's loose pieces, their readable `items` measured in the centre (looseItemsInCentre), sorted once into a
  // pieced grid of `cells` from the centre's corner by v0.7.1's rule (Q.laying.cellOfBox): each cell holds its pieces in
  // drawing order, measured from its corner, and a piece with no readable shape goes with the cell holding its centre.
  // { ok, grid }, or the crossing refusal naming the readable pieces that pass their cell's far edge.
  function piecedGrid(state, items, { across, down, w, h }, uid) {
    const grid = { id: Q.blocks.freshGridId(state, uid), left: 0, top: 0, cellWidth: w, cellHeight: h, arrangement: PIECED, across, down,
      cells: [], plainFabric: null, triangles: null, sashing: null };
    const places = Q.laying.cellPlaces(grid, w, h);
    const line = (length, size, count) => Math.min(count - 1, Math.max(0, Math.floor(length / size)));
    const boxOf = new Map(items.map((it) => [it.piece, it.box])), stored = new Map(state.layout.centre.pieces.map((p) => [p.id, p]));
    const held = places.map(() => []), crossing = [];
    for (const piece of state.pieces.filter(Q.blocks.isLoose)) {
      const box = boxOf.get(piece);
      const cell = box ? Q.laying.cellOfBox(grid, places, box)
        : line(Q.layout.inCentre(state.layout, piece.y), h, down) * across + line(Q.layout.inCentre(state.layout, piece.x), w, across);
      if (cell === null) crossing.push(piece.id);
      else held[cell].push(stored.get(piece.id));
    }
    if (crossing.length) {
      return { ok: false, kind: CROSSING, message: plural(crossing.length, '1 piece crosses a block edge', 'N pieces cross a block edge'), pieceIds: crossing };
    }
    const inCell = ({ left, top }) => (piece) => ({ ...piece, x: Q.geo.round(piece.x - left), y: Q.geo.round(piece.y - top) });
    return { ok: true, grid: { ...grid, cells: held.map((pieces, i) => (pieces.length ? { pieces: pieces.map(inCell(places[i])) } : {})) } };
  }

  // The grid's sashing as Add sashing sets it, its strips and cornerstones in the fabric chosen for each kind, and the
  // ids of its new pieces in laying order: each slot's own entry holds only its piece's id.
  function newSashing(state, grid, cells, { width, cornerstones, fabricId, cornerFabricId }, uid) {
    const hasCornerstones = Boolean(cornerstones);
    const node = { width, fabric: knownFabric(state, fabricId), cornerstones: hasCornerstones,
      cornerFabric: hasCornerstones ? knownFabric(state, cornerFabricId) : null, own: {} };
    const keys = Q.laying.sashing({ ...grid, sashing: node }, cells.w, cells.h).map((laid) => laid.key);
    const added = keys.map(() => Q.layout.freshId(state, uid));
    return { sashing: { ...node, own: Object.fromEntries(keys.map((key, i) => [key, { id: added[i] }])) }, added };
  }

  // Spreads the blocks apart by the sashing width and fills the gaps between them; nothing goes round the outside. On
  // loose pieces it sorts them into the typed counts once and makes a pieced grid of the whole centre; on the centre's
  // one grid of blocks it gives that grid its sashing, between the grid's own blocks whatever counts were typed. The
  // strips and cornerstones go on top of the drawing order (§7.7). A piece's reach is measured against the whole quilt
  // (design §9.2): a loose piece on a border stays where it is beside a grid, and is refused on loose pieces.
  function addSashing(state, answers, uid) {
    const { centre } = state.layout, [grid = null] = centre.grids;
    const refusal = gridRefusal(centre.grids);
    if (refusal) return refusal;
    const cells = sashingCells(state, answers);
    const answersRefusal = sashingAnswersRefusal({ ...answers, cols: cells.across, rows: cells.down });
    if (answersRefusal) return answersRefusal;
    const size = sashedSize(cells, answers.width), grown = centreSizeFor(centre, grid, cells, size);
    const sizeRefusal = quiltTooBig({ ...state.layout, centre: { ...centre, ...grown } });
    if (sizeRefusal) return sizeRefusal;
    const items = Q.quiltChecks.readable(state), outside = outsideRefusal(items, state.quilt);
    if (outside) return outside;
    const loose = looseItemsInCentre(state.layout, items);
    const crowded = grid ? inTheWayRefusal(loose, grid, cells, size) : onBorderRefusal(loose, centre);
    if (crowded) return crowded;
    const sorted = grid ? { ok: true, grid } : piecedGrid(state, loose, cells, uid);
    if (!sorted.ok) return sorted;

    const { sashing, added } = newSashing(state, sorted.grid, cells, answers, uid);
    const sashed = { ...centre, ...grown, pieces: grid ? centre.pieces : [], grids: [{ ...sorted.grid, sashing }] };
    const snapStep = loweredSnapStep(state.quilt.snapStep, answers.width);
    return Q.quiltEdits.changeWith(state, {
      quilt: snapStep === null ? {} : { snapStep },
      tree: { blocks: state.blocks, layout: { ...state.layout, centre: sashed }, order: state.order.concat(added) },
      added,
    });
  }

  // ---------------------------------------------------------------- Change, Remove and Unlink sashing (design §9.3)
  const STRIP = 'strip', CORNERSTONE = 'cornerstone';
  const GRID_GONE = 'Those blocks are no longer in the quilt';
  const NO_SASHING = 'These blocks have no sashing: to put some between them, click Add sashing';

  // { grid, cells } of the grid with sashing the id names, cells being its blocks' count and size as Q.laying.sashing
  // takes them; else { refusal } saying why not.
  function sashedGridOf(state, gridId) {
    const grid = state.layout.centre.grids.find((g) => g.id === gridId);
    const [place] = grid ? Q.layout.placesOf(grid, definitionOf(state, grid)) : [];
    if (!place) return { refusal: { ok: false, message: GRID_GONE } };
    if (!grid.sashing) return { refusal: { ok: false, message: NO_SASHING } };
    return { grid, cells: { across: grid.across, down: grid.down, w: place.w, h: place.h } };
  }

  // The fabric a field takes under an answer: undefined keeps what the field has, null is Choose later, a string is a
  // fabric the quilt holds (one it lacks means Choose later too).
  const answeredFabric = (state, kept, answer) => (answer === undefined ? kept : knownFabric(state, answer));

  // A slot's own entry without the fabric and print placement a quilter gave it, so its field's fabric shows.
  const unstyled = (entry) => (Q.blocks.hasOwnFabric(entry) ? { id: entry.id } : entry);

  // The sashing's own entries once it lays `laid` (Q.laying.sashing's answer for the new width and cornerstones): a slot
  // that stays keeps its entry, and its fabric and print placement unless its kind's fabric was answered (`answered`,
  // by kind); a new slot gets a new id. { own, added, gone }, the ids of the slots that appear and of those that go.
  // `own` is the sashing's own object when nothing in it changes.
  function ownAfter(state, was, laid, answered, uid) {
    const own = {}, added = [];
    for (const { key, kind } of laid) {
      const entry = was.own[key];
      if (entry) {
        own[key] = answered[kind] ? unstyled(entry) : entry;
      } else {
        own[key] = { id: Q.layout.freshId(state, uid) };
        added.push(own[key].id);
      }
    }
    const gone = Object.keys(was.own).filter((key) => !hasOwn(own, key)).map((key) => was.own[key].id);
    const isSame = !added.length && !gone.length && laid.every(({ key }) => own[key] === was.own[key]);
    return { own: isSame ? was.own : own, added, gone };
  }

  // How many slots of this kind that stay hold a fabric other than `fabric`, or a print placement, of their own, which
  // the fabric chosen for their kind takes from them (as Change blocks counts them).
  const overriddenCount = (was, laid, kind, fabric) => laid.filter(({ key, kind: laidKind }) =>
    laidKind === kind && was.own[key] && Q.blocks.isOverridden(was.own[key], fabric)).length;

  // The line's note on the strips a tick or untick of Cornerstones replaces that held a fabric or print placement of
  // their own, which goes with them; null when none did. The cornerstones an untick takes go with the box unticked.
  function lostStripsNote(grid, cells, own) {
    const was = grid.sashing.own, lost = Q.laying.sashing(grid, cells.w, cells.h).filter(({ key, kind }) =>
      kind === STRIP && !hasOwn(own, key) && was[key] && Q.blocks.hasOwnFabric(was[key])).length;
    return lost ? plural(lost, '1 sashing strip with its own fabric will lose it', 'N sashing strips with their own fabric will lose it') : null;
  }

  // The line's notes on what the answered fabrics take from slots that chose their own, strips first, in Change blocks'
  // words: Choose later leaves them none.
  function overrideNotes(was, laid, answered, fabrics) {
    const strips = answered[STRIP] ? overriddenCount(was, laid, STRIP, fabrics.fabric) : 0;
    const corners = answered[CORNERSTONE] ? overriddenCount(was, laid, CORNERSTONE, fabrics.cornerFabric) : 0;
    const stripsTake = takesText(fabrics.fabric), cornersTake = takesText(fabrics.cornerFabric);
    return [
      strips && plural(strips, `1 strip with its own fabric ${stripsTake}`, `N strips with their own fabric ${stripsTake}`),
      corners && plural(corners, `1 cornerstone with its own fabric ${cornersTake}`, `N cornerstones with their own fabric ${cornersTake}`),
    ].filter(Boolean);
  }

  // The centre's size once a grid that laid `was` ({ w, h }) from its corner now lays `size` (§7.4): a grid that filled
  // the centre keeps filling it, unless a loose piece lies past its new size; otherwise the centre only grows.
  function centreSizeAfter(state, grid, was, size) {
    const { centre } = state.layout, keptIds = new Set(centre.pieces.map((piece) => piece.id));
    const isFilled = fillsCentre(centre, grid, was) && !hasLoosePiecePast(state, keptIds, size.w, size.h);
    return isFilled ? { width: size.w, height: size.h } : centreGrownTo(centre, grid, size);
  }

  // Changes a grid's sashing as the Change sashing dialog's answers say: { width, cornerstones, fabricId, cornerFabricId }.
  // A width or cornerstones left undefined stays; a fabric left undefined keeps each strip's or cornerstone's own, null
  // is Choose later, and a fabric the quilt holds goes to every one of that kind whatever it had (§9.3). Slots that stay
  // keep their ids, fabrics and print placements; the slots a width or a cornerstone change adds sit just above the
  // grid's topmost piece. Loose pieces never move, and the line counts those over the grid. The change carries
  // `line` (what it takes and leaves, in sentences), `pieceIds` (the loose pieces the line counts, for Show) and, when
  // it changes nothing, `unchanged`; it carries layout: false when it lays no slot new, moves none and leaves Cornerstones
  // as it is, so it applies on a locked quilt. Only a new width keeps to ½″ to 24″: Resize scales the sashing past that range.
  function changeSashing(state, gridId, answers, uid) {
    const found = sashedGridOf(state, gridId);
    if (found.refusal) return found.refusal;
    const { grid, cells } = found, was = grid.sashing, { centre } = state.layout;
    const isNewWidth = answers.width !== undefined && answers.width !== was.width;
    if (isNewWidth && !isWidth(answers.width)) return { ok: false, message: SASHING_WIDTH_REFUSAL };
    const width = isNewWidth ? answers.width : was.width;
    const cornerstones = answers.cornerstones === undefined ? was.cornerstones : Boolean(answers.cornerstones);

    const laid = Q.laying.sashing({ ...grid, sashing: { width, cornerstones } }, cells.w, cells.h);
    const answered = { [STRIP]: answers.fabricId !== undefined, [CORNERSTONE]: cornerstones && answers.cornerFabricId !== undefined };
    const fabrics = {
      fabric: answeredFabric(state, was.fabric, answers.fabricId),
      cornerFabric: cornerstones ? answeredFabric(state, was.cornerFabric, answers.cornerFabricId) : null,
    };
    const slots = ownAfter(state, was, laid, answered, uid);
    const sashing = { width, fabric: fabrics.fabric, cornerstones, cornerFabric: fabrics.cornerFabric, own: slots.own };
    const isUnchanged = width === was.width && cornerstones === was.cornerstones && fabrics.fabric === was.fabric &&
      fabrics.cornerFabric === was.cornerFabric && slots.own === was.own;
    if (isUnchanged) return Q.blocks.unchangedChange(state);

    const isResized = width !== was.width, size = sashedSize(cells, width);
    const sized = isResized ? { ...centre, ...centreSizeAfter(state, grid, sashedSize(cells, was.width), size) } : centre;
    const layout = { ...state.layout, centre: { ...sized, grids: centre.grids.map((g) => (g === grid ? { ...grid, sashing } : g)) } };
    const sizeRefused = (isResized ? quiltTooBig(layout) : null) || newPiecesRefusal(slots.added.length);
    if (sizeRefused) return sizeRefused;
    const tree = { blocks: state.blocks, layout, order: Q.blocks.gridOrderAfter(state.order, grid, slots) };
    const tooMany = slots.added.length ? Q.quiltEdits.countRefusal(Q.layout.view(tree, state.shapes), state) : null;
    if (tooMany) return { ok: false, message: tooMany };

    const staying = isResized ? looseOn(looseInCentre(state), { left: grid.left, top: grid.top, ...size }) : [];
    const notes = overrideNotes(was, laid, answered, fabrics);
    const lost = slots.gone.length ? lostStripsNote(grid, cells, slots.own) : null;
    if (lost) notes.push(lost);
    if (staying.length) notes.push(plural(staying.length, '1 piece over the blocks stays where it is', 'N pieces over the blocks stay where they are'));
    const snapStep = isResized ? loweredSnapStep(state.quilt.snapStep, width) : null;
    // The lock guards Cornerstones (Q.store's layoutOf keeps it), so a tick is a layout change even where it lays nothing new.
    const isRelaid = isResized || slots.added.length > 0 || slots.gone.length > 0 || cornerstones !== was.cornerstones;
    return Q.quiltEdits.changeWith(state, {
      quilt: snapStep === null ? {} : { snapStep },
      tree,
      added: slots.added,
      line: sentences(notes),
      pieceIds: staying.map((it) => it.piece.id),
      ...(isRelaid ? {} : { layout: false }),
    });
  }

  // Takes the sashing off a grid and closes the gaps (design §9.3): a block grid keeps its place; a pieced grid returns
  // its pieces to the centre, ids and drawing order kept; the centre follows §7.4. A grid the sashing alone kept, its
  // blocks all deleted, then lays nothing and goes with its definition. The tree a Delete of every strip and cornerstone
  // makes. It mints no id, so it takes no uid.
  function removeSashing(state, gridId) {
    const found = sashedGridOf(state, gridId);
    if (found.refusal) return found.refusal;
    const { grid } = found, { centre } = state.layout, gone = new Set(Object.values(grid.sashing.own).map((entry) => entry.id));
    const tidy = Q.quiltEdits.withoutEmptyNodes(state.blocks, centre.grids.map((g) => (g === grid ? { ...grid, sashing: null } : g)));
    for (const id of tidy.gone) gone.add(id);
    const order = state.order.filter((id) => !gone.has(id));
    const closed = gapsClosed(state, { ...centre, grids: tidy.grids });
    return Q.quiltEdits.changeWith(state, { tree: { blocks: tidy.blocks, layout: { ...state.layout, centre: closed }, order } });
  }

  // Unlink of the sashing (design §9.3) is Unlink of the whole grid, since the gaps exist only while the sashing does;
  // its change carries the line that says what it takes.
  const unlinkSashing = (state, gridId, uid) => Q.blocks.unlinkGrid(state, gridId, uid);

  // ---------------------------------------------------------------- Change, Remove and Unlink border (design §9.3)
  // A border is named by its index in the borders, innermost 0, as its strips' node names it (Q.layout.borderIndexOf).
  const BORDER_GONE = 'That border is no longer in the quilt';

  // Changes a border as the Change border dialog's answers say: { width, fabricId }. A width left undefined stays; a
  // fabric left undefined keeps each strip's own, null is Choose later, and a fabric the quilt holds goes to every strip
  // whatever it had, the line first counting those that had their own (§9.3). The strips keep their ids, so it mints
  // none and takes no uid, and the centre and the drawing order stay. The change carries `line`, `pieceIds` (none) and,
  // when it changes nothing, `unchanged`, as Change sashing's does; a fabric alone carries layout: false, so it applies
  // on a locked quilt. Only a new width keeps to ½″ to 24″: Resize scales a border past that range. A width is stored as
  // Add border stores it (storedWidth), so one typed again that rounds to the width there changes nothing.
  function changeBorder(state, index, { width: answeredWidth, fabricId }) {
    const { borders } = state.layout, was = borders[index];
    if (!was) return { ok: false, message: BORDER_GONE };
    const isTyped = answeredWidth !== undefined && answeredWidth !== was.width;
    if (isTyped && !isWidth(answeredWidth)) return { ok: false, message: BORDER_WIDTH_REFUSAL };
    const width = isTyped ? storedWidth(answeredWidth) : was.width, isNewWidth = width !== was.width;
    const isAnswered = fabricId !== undefined, fabric = answeredFabric(state, was.fabric, fabricId);
    const isRestyled = isAnswered && Object.values(was.own).some(Q.blocks.hasOwnFabric);
    const own = isRestyled ? Object.fromEntries(Object.entries(was.own).map(([key, entry]) => [key, unstyled(entry)])) : was.own;
    if (!isNewWidth && fabric === was.fabric && own === was.own) return Q.blocks.unchangedChange(state);

    const layout = { ...state.layout, borders: borders.map((border) => (border === was ? { ...was, width, fabric, own } : border)) };
    const sizeRefused = isNewWidth ? quiltTooBig(layout) : null;
    if (sizeRefused) return sizeRefused;
    const strips = Object.keys(was.own).map((key) => ({ key, kind: STRIP }));
    const snapStep = isNewWidth ? loweredSnapStep(state.quilt.snapStep, width) : null;
    return Q.quiltEdits.changeWith(state, {
      quilt: snapStep === null ? {} : { snapStep },
      tree: { blocks: state.blocks, layout, order: state.order },
      line: sentences(overrideNotes(was, strips, { [STRIP]: isAnswered }, { fabric })),
      pieceIds: [],
      ...(isNewWidth ? {} : { layout: false }),
    });
  }

  // The ids of the pieces that reach outside the quilt the tree lays and did not reach outside the quilt as it is, by
  // the quilt check's own measure (Q.quiltChecks.readable), so the two name the same pieces. The quilt as it is is
  // measured only when some piece reaches outside the one the tree lays.
  function leftOutside(state, tree) {
    const outsideIds = (pieces, shapes, { width, height }) => Q.quiltChecks.readable({ pieces, shapes })
      .filter((it) => Q.quiltChecks.reachesOutside(it.box, width, height)).map((it) => it.piece.id);
    const seen = Q.layout.view(tree, state.shapes), outside = outsideIds(seen.pieces, seen.shapes, seen);
    if (!outside.length) return outside;
    const before = new Set(outsideIds(state.pieces, state.shapes, state.quilt));
    return outside.filter((id) => !before.has(id));
  }

  // Takes a border away (design §9.3): its strips leave the drawing order, and the borders outside it close in on the
  // ones inside, so the quilt shrinks by twice its width. The centre and everything in it stay, so a loose piece that
  // lay on a border can reach outside the quilt after: the change names those in `pieceIds`. The tree a Delete of its
  // four strips makes. It mints no id, so it takes no uid.
  function removeBorder(state, index) {
    const { borders } = state.layout, border = borders[index];
    if (!border) return { ok: false, message: BORDER_GONE };
    const gone = new Set(Object.values(border.own).map((entry) => entry.id));
    const layout = { ...state.layout, borders: borders.filter((b) => b !== border) };
    const tree = { blocks: state.blocks, layout, order: state.order.filter((id) => !gone.has(id)) };
    return Q.quiltEdits.changeWith(state, { tree, pieceIds: leftOutside(state, tree) });
  }

  // What Unlink of the border at `index` takes, as its line and the question before it name it, counting from the
  // inside as the side panel names the borders: "Borders 1 to 3 become plain pieces."
  function unlinkBorderLine(index, count) {
    if (index === 0) return count === 1 ? 'The border becomes plain pieces.' : 'The inner border becomes plain pieces.';
    return `Borders 1 ${index === 1 ? 'and' : 'to'} ${index + 1} become plain pieces.`;
  }

  // Unlink of a border (design §9.3) takes it and every border inside it: the centre grows to take them in, everything
  // it held moves in by their widths, and their strips become loose pieces of the centre, keeping their ids, places in
  // the drawing order, fabrics and print placements, so nothing moves on the quilt. A strip cut from a layout shape is
  // cut from the library's shape of that outline, else from a new one with the layout shape's name, made for the change.
  // The borders outside stay. Each place moves in as the view lays it (Q.laying.inBorders, rounded once per border), so
  // the borders outside put every piece back where it was. The change's line names the borders it takes.
  function unlinkBorder(state, index, uid) {
    const { centre, borders } = state.layout;
    if (!borders[index]) return Q.quiltEdits.changeWith(state, { unchanged: true, line: '', pieceIds: [] });
    const inner = borders.slice(0, index + 1), movedIn = (length) => Q.laying.inBorders(inner, length);
    // Each inner strip's pose as the inner borders lay it round the centre: in the frame of the centre they make.
    const slotOf = (node, key) => node + ' ' + key;
    const laid = Q.laying.borderStrips({ centre, borders: inner });
    const poseOf = new Map(laid.map((strip) => [slotOf(Q.layout.BORDER_NODE + strip.border, strip.key), strip.pose]));
    const strips = state.pieces.filter((piece) => poseOf.has(slotOf(piece.origin.node, piece.origin.slot)));
    const { shapeIdOf, made } = Q.quiltEdits.libraryShapes(state, strips, uid);
    const freed = strips.map((strip) => {
      const { origin, ...piece } = strip, { x, y } = poseOf.get(slotOf(origin.node, origin.slot));
      return { ...piece, x, y, shapeId: shapeIdOf(strip), fill: piece.fill || {} };
    });
    const size = Q.layout.quiltSize({ centre, borders: inner });
    const grown = {
      ...centre, width: size.width, height: size.height,
      pieces: centre.pieces.map((piece) => ({ ...piece, x: movedIn(piece.x), y: movedIn(piece.y) })).concat(freed),
      grids: centre.grids.map((grid) => ({ ...grid, left: movedIn(grid.left), top: movedIn(grid.top) })),
    };
    return Q.quiltEdits.changeWith(state, {
      shapes: made,
      tree: { blocks: state.blocks, layout: { ...state.layout, centre: grown, borders: borders.slice(index + 1) }, order: state.order },
      line: unlinkBorderLine(index, borders.length),
      pieceIds: [],
    });
  }

  // ---------------------------------------------------------------- sashing taken off (design §9.3, Remove sashing)
  // True when a loose piece of the centre among keptIds, by its readable box measured in the centre, reaches past w × h.
  function hasLoosePiecePast(state, keptIds, w, h) {
    const kept = looseInCentre(state).filter(({ piece }) => keptIds.has(piece.id));
    return kept.some(({ box }) => box.maxX > w + FILL_SLACK || box.maxY > h + FILL_SLACK);
  }

  // A pieced grid's cells' pieces as loose pieces of the centre, where its places lay them.
  const piecesLoosed = (grid, places) => grid.cells.flatMap((cell, i) =>
    (cell.pieces || []).map((piece) => ({ ...piece, x: Q.geo.round(places[i].left + piece.x), y: Q.geo.round(places[i].top + piece.y) })));

  // The centre an edit leaves (`centre`, every other change of the edit made) once each grid it took the sashing off
  // closes its gaps. A block grid keeps its place. A pieced grid lays nothing but its cells and its sashing, so it
  // dissolves: its cells' pieces become loose pieces of the centre where they then lie, keeping their ids and their
  // places in the drawing order. A grid that filled the centre leaves the centre its size without the sashing, unless a
  // loose piece lies past that (§7.4). The same centre when no grid lost its sashing.
  function gapsClosed(state, centre) {
    const before = state.layout.centre;
    if (centre.grids === before.grids) return centre;
    const sashedBefore = new Map(before.grids.filter((grid) => grid.sashing).map((grid) => [grid.id, grid]));
    const closed = centre.grids.filter((grid) => !grid.sashing && sashedBefore.has(grid.id));
    if (!closed.length) return centre;
    const keptIds = new Set(centre.pieces.map((piece) => piece.id)), dissolved = new Set(), loosed = [];
    let { width, height } = centre;
    for (const grid of closed) {
      const was = sashedBefore.get(grid.id), places = Q.layout.placesOf(grid, definitionOf(state, grid));
      const cells = { across: grid.across, down: grid.down, w: places[0].w, h: places[0].h }, size = sashedSize(cells, 0);
      if (fillsCentre(before, was, sashedSize(cells, was.sashing.width)) && !hasLoosePiecePast(state, keptIds, size.w, size.h)) {
        width = size.w;
        height = size.h;
      }
      if (grid.arrangement === PIECED) {
        dissolved.add(grid);
        loosed.push(...piecesLoosed(grid, places));
      }
    }
    const grids = dissolved.size ? centre.grids.filter((grid) => !dissolved.has(grid)) : centre.grids;
    return { ...centre, width, height, pieces: loosed.length ? centre.pieces.concat(loosed) : centre.pieces, grids };
  }

  Q.borders = {
    addBorder,
    changeBorder,
    removeBorder,
    unlinkBorder,
    addSashing,
    changeSashing,
    removeSashing,
    unlinkSashing,
    // The dialog's line reads how Add sashing divides the quilt, whether the counts are typed, and the refusal kind
    // that depends on them.
    asksForCounts,
    sashingCells,
    CROSSING,
    // Q.quiltEdits' piecesChange closes the gaps of the sashing a Delete takes off by it.
    gapsClosed,
    // Q.blocks' Change blocks sizes the centre, and counts the loose pieces over the blocks, by the rules Change sashing
    // does (§7.4).
    centreSizeAfter,
    looseInCentre,
    looseOn,
    piecesBox,
    // The limits Repeat (Q.blocks) shares with Sashing, so the two tools refuse alike.
    tooBig,
    quiltTooBig,
    newPiecesRefusal,
    MAX_BLOCKS,
    MAX_NEW_PIECES,
    // Repeat's plain blocks and setting triangles take their fabric as a border's strips and the sashing take theirs.
    knownFabric,
  };
})((window.Q = window.Q || {}));
