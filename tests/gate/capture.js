// The gate's view of a quilt, run inside the app's own page (capture.py adds it with add_script_tag). Every quilt is
// opened through the app's open path, Q.store.importProjectFile, so a later tree captures its view after any upgrade.
// Dev tooling only: nothing here ships with the app.
(function () {
  'use strict';

  const DEFAULT_SEWING = { triangles: 'cut', triangleSquares: 'twoAtATime', flyingGeese: 'fourAtATime' };
  const DEFAULT_SEAM = 0.25;
  const CANVAS_DPI = 20;
  const WARM_UP_MOVES = 5;
  const TIMED_ROUNDS = 3;
  const TIMED_MOVES = 20;
  const MOVE_STEP = 0.25;
  // The piece fields a view keeps in every format version (§7.8); origin and block are left out, as v2 adds or renames them.
  const VIEW_FIELDS = ['id', 'shapeId', 'x', 'y', 'rotation', 'flipX', 'flipY', 'scale', 'fabricId', 'fill'];

  // The matrix: each point is the file's own values with this seam allowance and this sewing choice.
  const point = (name, { seam = DEFAULT_SEAM, ...sewing } = {}) => ({ name, seam, sewing: { ...DEFAULT_SEWING, ...sewing } });
  const MATRIX = [
    point('defaults'),
    point('seam-0.125', { seam: 0.125 }),
    point('seam-0.375', { seam: 0.375 }),
    point('seam-0.5', { seam: 0.5 }),
    point('tri-sew', { triangles: 'sew' }),
    point('tri-sewAndTrim', { triangles: 'sewAndTrim' }),
    point('sew-hst8', { triangles: 'sew', triangleSquares: 'eightAtATime' }),
    point('sew-hst1', { triangles: 'sew', triangleSquares: 'oneAtATime' }),
    point('sew-geese-flip', { triangles: 'sew', flyingGeese: 'stitchAndFlip' }),
  ];

  const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

  // SHA-256 of the canvas's RGBA pixel bytes (getImageData), not of an encoded PNG.
  async function canvasSha256() {
    const canvas = await Q.exporter.renderCanvas({ dpi: CANVAS_DPI });
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return hex(await crypto.subtle.digest('SHA-256', pixels));
  }

  // A Map is written as its entries sorted by key, so JSON.stringify keeps what it holds (build's templateWhys).
  const byKey = ([a], [b]) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
  const mapsAsEntries = (key, value) => (value instanceof Map ? [...value].toSorted(byKey) : value);

  // The quilt's pieces in drawing order, each with the view fields only.
  const piecesView = () =>
    JSON.stringify(Q.store.state.pieces.map((p) => Object.fromEntries(VIEW_FIELDS.map((field) => [field, p[field]]))), null, 1);

  // The slice of the guide that holds the yardage, so a yardage difference is named on its own.
  const yardageOf = (build) => ({
    fabrics: build.fabrics.map((f) => ({ fabricId: f.fabricId, name: f.name, amount: f.amount, have: f.have, buy: f.buy })),
    packs: build.packs,
    finishing: build.finishing,
  });

  function capturePoint(text, { name, seam, sewing }) {
    Q.store.importProjectFile(text);
    Q.store.setCuttingSettings({ seamAllowance: seam });
    Q.store.setGuideState({ sewing });
    const state = Q.store.state, build = Q.cuttingPage.build(state);
    return {
      name,
      build: JSON.stringify(build, mapsAsEntries),
      guide: Q.cuttingPage.guideHtml(build, state, () => '', { print: true, picture: '' }),
      templates: Q.cuttingPage.templatesHtml(build, state),
      yardage: JSON.stringify(yardageOf(build), null, 1),
    };
  }

  // One quilt's view: its pieces and canvas hash, from the file's own values, and the guide at every matrix point.
  async function captureQuilt(text) {
    Q.store.importProjectFile(text);
    const pieces = piecesView();
    const canvas = await canvasSha256();
    return { pieces, canvas, points: MATRIX.map((p) => capturePoint(text, p)) };
  }

  const median = (values) => {
    const sorted = values.toSorted((a, b) => a - b), mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  // One move of the piece, through the app's apply step: the store's subscribers, the editor's redraw among them, run
  // inside it. Milliseconds.
  function timedMove(id, dx) {
    const start = performance.now();
    const result = Q.quiltEdits.applyChange(Q.quiltEdits.moveBy(Q.store.state, [id], dx, 0));
    const ms = performance.now() - start;
    if (!result.applied) throw new Error(`move of ${id} not applied: ${result.reason} ${result.message || ''}`);
    return ms;
  }

  // The open time of the quilt, then moves of its first piece: WARM_UP_MOVES untimed, then TIMED_ROUNDS rounds of
  // TIMED_MOVES. Each round's median, the median of those medians and their spread (largest less smallest). The moves
  // alternate right and left by MOVE_STEP.
  function timeQuilt(text) {
    const start = performance.now();
    Q.store.importProjectFile(text);
    const openMs = performance.now() - start;
    const id = Q.store.state.pieces[0].id;
    let moves = 0;
    const nextMove = () => timedMove(id, (moves++ % 2 ? -1 : 1) * MOVE_STEP);
    for (let i = 0; i < WARM_UP_MOVES; i++) nextMove();
    const rounds = Array.from({ length: TIMED_ROUNDS }, () => Array.from({ length: TIMED_MOVES }, nextMove));
    const roundMedians = rounds.map(median);
    return {
      openMs, movedId: id, isLinked: !!Q.store.state.pieces[0].block,
      medianOfMediansMs: median(roundMedians), spreadMs: Math.max(...roundMedians) - Math.min(...roundMedians), roundMedians, rounds,
    };
  }

  window.gate = { MATRIX: MATRIX.map((p) => p.name), captureQuilt, timeQuilt };
})();
