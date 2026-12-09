/* Sample content for a new project: a few procedurally drawn prints to play with, and a sample quilt, Tumbling Blocks, to open the app's tools on. */
(function (Q) {
  'use strict';

  function tile(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    draw(ctx, size);
    return c.toDataURL('image/png');
  }

  const prints = [
    {
      name: 'Gingham',
      widthIn: 1,
      draw(ctx, s) {
        ctx.fillStyle = '#fbf6ee';
        ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = 'rgba(196, 72, 72, 0.45)';
        ctx.fillRect(0, 0, s / 2, s);
        ctx.fillRect(0, 0, s, s / 2);
      },
    },
    {
      name: 'Polka dot',
      widthIn: 1,
      draw(ctx, s) {
        ctx.fillStyle = '#26415e';
        ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = '#f4ecdc';
        const r = s * 0.09;
        for (const [x, y] of [[0.25, 0.25], [0.75, 0.75]]) {
          ctx.beginPath();
          ctx.arc(x * s, y * s, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    },
    {
      name: 'Ticking stripe',
      widthIn: 1.5,
      draw(ctx, s) {
        ctx.fillStyle = '#f2ead9';
        ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = '#4c6a7d';
        ctx.fillRect(s * 0.1, 0, s * 0.12, s);
        ctx.fillRect(s * 0.3, 0, s * 0.03, s);
        ctx.fillRect(s * 0.62, 0, s * 0.12, s);
        ctx.fillRect(s * 0.82, 0, s * 0.03, s);
      },
    },
    {
      name: 'Chevron',
      widthIn: 1.5,
      draw(ctx, s) {
        ctx.fillStyle = '#f7f1e3';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = '#d9a441';
        ctx.lineWidth = s * 0.14;
        ctx.lineJoin = 'miter';
        for (const y of [-0.5, 0, 0.5, 1]) {
          ctx.beginPath();
          ctx.moveTo(-0.1 * s, (y + 0.35) * s);
          ctx.lineTo(0.5 * s, (y + 0.1) * s);
          ctx.lineTo(1.1 * s, (y + 0.35) * s);
          ctx.stroke();
        }
      },
    },
    {
      name: 'Ditsy floral',
      widthIn: 2,
      draw(ctx, s) {
        ctx.fillStyle = '#a9bfa0';
        ctx.fillRect(0, 0, s, s);
        const flower = (x, y, r, petal, centre) => {
          ctx.fillStyle = petal;
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2;
            ctx.beginPath();
            ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = centre;
          ctx.beginPath();
          ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
          ctx.fill();
        };
        const spots = [
          [0.2, 0.2, '#fbf3e6'], [0.7, 0.35, '#f1c6bd'], [0.35, 0.72, '#f1c6bd'],
          [0.85, 0.85, '#fbf3e6'], [0.55, 0.05, '#fbf3e6'], [0.05, 0.55, '#fbf3e6'],
        ];
        for (const [x, y, c] of spots) {
          // Draw wrapped copies so the tile repeats seamlessly.
          for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) flower((x + dx) * s, (y + dy) * s, s * 0.035, c, '#d9a441');
        }
      },
    },
  ];

  function makeSampleFabrics(uid) {
    const size = 256;
    return prints.map((p) => ({
      id: uid('fab'),
      name: p.name,
      kind: 'image',
      dataUrl: tile(size, p.draw),
      imgW: size,
      imgH: size,
      widthIn: p.widthIn,
    }));
  }

  // ---------------------------------------------------------------- the sample quilt: Tumbling Blocks
  // Each block is three 60° diamonds round a point, the top one lying flat and the left and right ones standing, so the
  // quilt reads as a heap of cubes. Lengths are in inches, y pointing down. A row is a row of blocks; odd rows are
  // shifted half a block.
  const DIAMOND_SIDE = 2;
  const BLOCK_WIDTH = 2 * Math.sqrt(3); // from one block to the next along a row: the diamond's long diagonal
  const ROW_STEP = 3;
  const BLOCKS_ACROSS = 10;
  const ROWS = 12;
  const FIRST_ROW_Y = DIAMOND_SIDE; // the first block's centre
  // The quilt's straight edges: down the middle of the first block of every other row, and along the long diagonal of
  // the first row's top faces. A face the box cuts becomes an edge piece; a face outside it is left out.
  const QUILT_BOX = {
    left: BLOCK_WIDTH / 2,
    right: (BLOCKS_ACROSS + 0.5) * BLOCK_WIDTH,
    top: FIRST_ROW_Y - DIAMOND_SIDE / 2,
    bottom: FIRST_ROW_Y - DIAMOND_SIDE / 2 + ROW_STEP * ROWS,
  };
  // A face is the block's centre and corners at these angles round it (degrees, y down). `rotation` turns the library's
  // diamond, long axis upright, onto the face.
  const FACES = [
    { angles: [210, 270, 330], rotation: 90, fabric: { name: 'Pine green', color: '#3e6554' } },
    { angles: [210, 150, 90], rotation: 150, fabric: { name: 'Rust', color: '#b46b43' } },
    { angles: [330, 30, 90], rotation: 30, fabric: { name: 'Ink navy', color: '#26385c' } },
  ];
  // Float noise: a point this close to a side of the box is on it.
  const EDGE_TOLERANCE = 1e-6;
  // Float noise: a clipped face with less area (square inches) than this is a sliver on the box's edge, not a piece.
  const SLIVER_AREA = 1e-6;
  const EMPTY_QUILT_MESSAGE = 'The sample quilt goes on an empty quilt';

  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  // Rows -1 to ROWS and columns -1 to BLOCKS_ACROSS + 1 reach every face that touches the box.
  const BLOCK_CENTRES = range(-1, ROWS).flatMap((row) =>
    range(-1, BLOCKS_ACROSS + 1).map((col) => [(col + (row % 2 !== 0 ? 1 : 0.5)) * BLOCK_WIDTH, FIRST_ROW_Y + ROW_STEP * row]));

  function cornerAt([x, y], degrees) {
    const radians = (degrees * Math.PI) / 180;
    return [x + DIAMOND_SIDE * Math.cos(radians), y + DIAMOND_SIDE * Math.sin(radians)];
  }

  // The polygon's part on the inside of one side of the box, `distance` being how far inside a point is (Sutherland-Hodgman).
  function clipToSide(polygon, distance) {
    const isInside = (p) => distance(p) >= -EDGE_TOLERANCE;
    return polygon.flatMap((p, i) => {
      const q = polygon[(i + 1) % polygon.length];
      const kept = isInside(p) ? [p] : [];
      if (isInside(p) !== isInside(q)) {
        const along = distance(p) / (distance(p) - distance(q));
        kept.push([p[0] + along * (q[0] - p[0]), p[1] + along * (q[1] - p[1])]);
      }
      return kept;
    });
  }
  const BOX_SIDES = [
    (p) => p[0] - QUILT_BOX.left,
    (p) => QUILT_BOX.right - p[0],
    (p) => p[1] - QUILT_BOX.top,
    (p) => QUILT_BOX.bottom - p[1],
  ];

  // What is left of a face the box cuts, from the sides it reaches past: a triangle at the left or right edge, a half
  // diamond at the top or bottom, a quarter diamond at a corner (drawn for the top left, flipped for the others).
  // The shape is chosen from which box sides the face crosses: correct only because the left edge runs through the even
  // rows' centres and ROWS is even.
  function edgePiece({ left, right, top, bottom }) {
    if (!left && !right) return { shape: 'half', rotation: top ? 0 : 180, flipX: 1, flipY: 1 };
    if (!top && !bottom) return { shape: 'triangle', rotation: left ? 90 : 270, flipX: 1, flipY: 1 };
    return { shape: 'quarter', rotation: 0, flipX: right ? -1 : 1, flipY: bottom ? -1 : 1 };
  }

  // The piece that fills a face inside the box, which of the four shapes it is cut from and where it lies in the quilt;
  // null when the face is outside the box. x and y are where the shape's own bounding box centre lands.
  function pieceOnFace(centre, face) {
    const corners = [centre, ...face.angles.map((angle) => cornerAt(centre, angle))];
    const box = Q.geo.bounds(corners);
    const past = {
      left: box.minX < QUILT_BOX.left - EDGE_TOLERANCE,
      right: box.maxX > QUILT_BOX.right + EDGE_TOLERANCE,
      top: box.minY < QUILT_BOX.top - EDGE_TOLERANCE,
      bottom: box.maxY > QUILT_BOX.bottom + EDGE_TOLERANCE,
    };
    const isWhole = !Object.values(past).some(Boolean);
    const kept = isWhole ? corners : BOX_SIDES.reduce(clipToSide, corners);
    if (Q.geo.polygonArea(kept) < SLIVER_AREA) return null;
    const middle = Q.geo.bounds(kept);
    const placed = isWhole ? { shape: 'diamond', rotation: face.rotation, flipX: 1, flipY: 1 } : edgePiece(past);
    return {
      shape: placed.shape,
      x: Q.geo.round((middle.minX + middle.maxX) / 2 - QUILT_BOX.left),
      y: Q.geo.round((middle.minY + middle.maxY) / 2 - QUILT_BOX.top),
      rotation: placed.rotation,
      flipX: placed.flipX,
      flipY: placed.flipY,
    };
  }

  // Finds a colour fabric by its colour or makes it, as Q.quiltEdits.shapeMaker does shapes. fabricFor gives the first
  // colour fabric of `fabrics`, or of those it has made, of this colour (case ignored); else a new one, made once and
  // listed in `made`, named for the face ("Pine green") or, when another fabric has that name, numbered: Pine green 2, 3.
  // `fabrics` itself is left alone.
  function fabricMaker(fabrics, uid) {
    const known = fabrics.slice();
    const made = [];
    function fabricFor({ name, color }) {
      const found = known.find((f) => f.kind === 'color' && String(f.color).toLowerCase() === color);
      if (found) return found;
      const taken = new Set(known.map((f) => f.name));
      let free = name;
      for (let i = 2; taken.has(free); i++) free = `${name} ${i}`;
      const fabric = { id: uid('fab'), name: free, kind: 'color', color };
      known.push(fabric);
      made.push(fabric);
      return fabric;
    }
    return { fabricFor, made };
  }

  // Pure: the change that lays the Tumbling Blocks quilt on an empty one: 377 pieces on a 34.641″ × 36″ canvas, with the
  // fabrics and shapes the library lacks. Refused, as { ok: false, message }, when the quilt has pieces. `state` is left alone.
  function tumblingBlocks(state, uid) {
    if (state.pieces.length) return { ok: false, message: EMPTY_QUILT_MESSAGE };
    // Read here: js/samples.js loads before js/quilt-edits.js.
    const { shapeFor, outlineFor, made: shapes } = Q.quiltEdits.shapeMaker(state.shapes, uid);
    const shapeIds = {
      diamond: shapeFor('diamond', { w: 2, h: 3.4641 }, () => '60° diamond').id,
      triangle: shapeFor('equilateral', { size: 2 }, () => 'Equilateral triangle 2″').id,
      // The outlines start at the same corner every time, or the library's matcher would not find them again.
      half: outlineFor([[0, 0], [3.4641, 0], [1.7321, 1]], 'Half diamond').id,
      quarter: outlineFor([[0, 0], [1.7321, 0], [0, 1]], 'Quarter diamond').id,
    };
    const { fabricFor, made: fabrics } = fabricMaker(state.fabrics, uid);
    const fabricIds = FACES.map((face) => fabricFor(face.fabric).id);
    const pieces = BLOCK_CENTRES.flatMap((centre) => FACES.flatMap((face, i) => {
      const onFace = pieceOnFace(centre, face);
      if (!onFace) return [];
      const { shape, ...placement } = onFace;
      return [{ id: uid('pc'), shapeId: shapeIds[shape], ...placement, scale: 1, fabricId: fabricIds[i], fill: {} }];
    }));
    return {
      ok: true,
      quilt: { width: Q.geo.round(BLOCKS_ACROSS * BLOCK_WIDTH), height: Q.geo.round(QUILT_BOX.bottom - QUILT_BOX.top) },
      fabrics,
      shapes,
      pieces,
      added: pieces.map((p) => p.id),
    };
  }

  Q.samples = { makeSampleFabrics, tumblingBlocks };
})((window.Q = window.Q || {}));
