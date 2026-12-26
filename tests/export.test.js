/* Q.exporter (js/export.js): the pure helpers, and the PDF bytes buildPdf writes for the store's quilt. */
(function () {
  'use strict';

  const { safeFilename, maxDpi, buildPdf, exportImage } = Q.exporter;

  // The PDF buildPdf writes while the quilt is called `name`; the store's name is put back afterwards.
  async function pdfBytesNamed(name) {
    const st = Q.store.state;
    const saved = st.name;
    st.name = name;
    try {
      const blob = await buildPdf({ dpi: 30, seams: false });
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      st.name = saved;
    }
  }

  // One character per byte, so string offsets are byte offsets.
  function byteString(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return s;
  }

  function titleHex(pdf) {
    const m = /\/F1 16 Tf [^\n]*?<([0-9A-Fa-f]*)> Tj/.exec(pdf);
    assert.ok(m, 'the title is written as a hex string');
    return m[1].toUpperCase();
  }

  const hexBytes = (hex) => Uint8Array.from(hex.match(/../g) || [], (h) => parseInt(h, 16));
  const hexOf = (ascii) => [...ascii].map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join('');

  test('pdf: the caption stays with the quilt that started the export', async () => {
    const original = Q.store.state.name;
    try {
      Q.store.state.name = 'Ohio Star';
      const pending = buildPdf({ dpi: 15 });
      Q.store.state.name = 'A later quilt';
      const bytes = new Uint8Array(await (await pending).arrayBuffer());
      assert.equal(titleHex(byteString(bytes)), hexOf('Ohio Star'));
    } finally {
      Q.store.state.name = original;
    }
  });

  test('pdf: the file starts with the binary comment bytes', async () => {
    const bytes = await pdfBytesNamed('Baby quilt');
    assert.deepEqual(
      Array.from(bytes.subarray(0, 15)),
      [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]
    );
  });

  test('pdf: an accented title is written in WinAnsi', async () => {
    const pdf = byteString(await pdfBytesNamed('Café “Étoile” – naïve'));
    assert.ok(pdf.includes('<436166E92093C9746F696C65942096206E61EF7665>'), 'WinAnsi hex string in the content stream');
  });

  test('pdf: characters WinAnsi lacks become question marks', async () => {
    const pdf = byteString(await pdfBytesNamed('雪 Quilt'));
    assert.ok(pdf.includes('<3F205175696C74>'), 'unknown character written as 3F');
  });

  test('pdf: a title wider than the page is cut with an ellipsis', async () => {
    const hex = titleHex(byteString(await pdfBytesNamed('W'.repeat(200))));
    assert.ok(hex.length / 2 < 200, `title is ${hex.length / 2} bytes`);
    assert.equal(hex.slice(-2), '85', 'ends with the WinAnsi ellipsis');
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = '16px Arial';
    const width = ctx.measureText(new TextDecoder('windows-1252').decode(hexBytes(hex))).width;
    assert.ok(width <= 612 - 72, `cut title measures ${width}`);
    assert.equal(titleHex(byteString(await pdfBytesNamed('Baby quilt'))), hexOf('Baby quilt'), 'a short title is kept whole');
  });

  test('pdf: a title is cut by the width of the characters as written', async () => {
    // Each ı (narrow in Arial) is written as a wider ?, so measuring the original under-counts.
    const hex = titleHex(byteString(await pdfBytesNamed('ı'.repeat(300))));
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = '16px Arial';
    const width = ctx.measureText(new TextDecoder('windows-1252').decode(hexBytes(hex))).width;
    assert.ok(width <= 612 - 72, `written title measures ${width}`);
  });

  test('pdf: every xref offset points at its object', async () => {
    const pdf = byteString(await pdfBytesNamed('Baby quilt'));
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)[1]);
    assert.ok(pdf.startsWith('xref\n', start), 'startxref points at the xref table');
    const rows = [...pdf.slice(start).matchAll(/(\d{10}) (\d{5}) ([nf]) \n/g)];
    assert.equal(rows.length, 7);
    rows.forEach(([, offset, , kind], n) => {
      if (kind === 'n') assert.ok(pdf.startsWith(`${n} 0 obj`, Number(offset)), `object ${n} at ${offset}`);
    });
  });

  test('safeFilename keeps an ordinary name', () => {
    assert.equal(safeFilename('My Quilt'), 'My Quilt');
    assert.equal(safeFilename('Log cabin (v2) – blue'), 'Log cabin (v2) – blue');
  });

  test('safeFilename removes characters Windows and macOS forbid', () => {
    assert.equal(safeFilename('a/b\\c:d*e?f"g<h>i|j'), 'abcdefghij');
  });

  test('safeFilename trims surrounding spaces', () => {
    assert.equal(safeFilename('  spaced  '), 'spaced');
    assert.equal(safeFilename('a / b'), 'a  b');
  });

  test('safeFilename falls back to "quilt" for empty or all-forbidden names', () => {
    assert.equal(safeFilename(''), 'quilt');
    assert.equal(safeFilename(null), 'quilt');
    assert.equal(safeFilename(undefined), 'quilt');
    assert.equal(safeFilename('///'), 'quilt');
    assert.equal(safeFilename('   '), 'quilt');
  });

  test('maxDpi keeps the canvas under the side and pixel limits', () => {
    // 60 × 80 in: 12000 / 80 = 150 by side, √(100e6 / 4800) ≈ 144.3 by area.
    assert.equal(maxDpi({ width: 60, height: 80 }), 144);
    // 10 × 100 in: 12000 / 100 = 120 by side, √(100e6 / 1000) ≈ 316 by area.
    assert.equal(maxDpi({ width: 10, height: 100 }), 120);
  });

  // guard: the 10 pixels-per-inch export floor equals maxDpi at the widest stored side (1,000 in).
  test('maxDpi: a 1,000 × 1,000 in quilt gets exactly the 10 pixels per inch the export floor allows', () => {
    assert.equal(maxDpi({ width: 1000, height: 1000 }), 10);
  });

  // The error `make()` rejects with while the browser's toBlob answers null (a canvas it cannot encode).
  async function rejectionWithoutBlob(make) {
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done) { done(null); };
    let rejected = null;
    try {
      await make().catch((err) => { rejected = err; });
    } finally {
      HTMLCanvasElement.prototype.toBlob = real;
    }
    return rejected;
  }

  test('exportImage: a picture the browser cannot make is reported in words', async () => {
    const rejected = await rejectionWithoutBlob(() => exportImage({ format: 'png', dpi: 30, seams: false }));
    assert.ok(rejected instanceof Error, 'exportImage rejects');
    assert.equal(rejected.message, 'The picture could not be made.');
  });

  test('buildPdf: a picture the browser cannot make is reported in words', async () => {
    const rejected = await rejectionWithoutBlob(() => buildPdf({ dpi: 30, seams: false }));
    assert.ok(rejected instanceof Error, 'buildPdf rejects');
    assert.equal(rejected.message, 'The picture could not be made.');
  });

  test('export: refuse an unreadable print in use, but ignore damaged pictures outside the top', async () => {
    const saved = Q.store.exportProjectFile();
    try {
      const file = JSON.parse(Q.blockLibrary.toFile(fx.sampleBlocks().find((b) => b.slug === 'nine-patch')));
      const damaged = { name: 'Damaged print', kind: 'image', widthIn: 6, imgW: 1, imgH: 1, dataUrl: 'data:image/png;base64,iVBORw0KGgo=' };
      file.fabrics.push({ ...damaged, id: 'unused' });
      Q.store.importProjectFile(JSON.stringify(file));
      assert.ok(await Q.exporter.renderCanvas({ dpi: 20 }));
      const id = Q.store.state.pieces[0].fabricId;
      file.fabrics = file.fabrics.map((f) => f.id === id ? { ...damaged, id } : f);
      // Simulate an asset failing after Open, before rendering a picture or PDF.
      Q.store.importProjectFile(JSON.stringify(file));
      for (const render of [Q.exporter.renderCanvas, Q.exporter.buildPdf]) {
        const error = await render({ dpi: 20 }).then(() => null, (e) => e);
        assert.ok(error?.message.includes('Damaged print'), 'identify the affected fabric instead of drawing a placeholder');
      }
    } finally {
      Q.store.importProjectFile(saved);
    }
  });

  test('renderCanvas caches one CanvasPattern per image fabric across multiple pieces and applies distinct transforms per piece', async () => {
    // 2×2 multi-color PNG tile: (0,0)=red, (1,0)=green, (0,1)=blue, (1,1)=yellow
    const tile = document.createElement('canvas');
    tile.width = 2;
    tile.height = 2;
    const tctx = tile.getContext('2d');
    tctx.fillStyle = '#ff0000';
    tctx.fillRect(0, 0, 1, 1);
    tctx.fillStyle = '#00ff00';
    tctx.fillRect(1, 0, 1, 1);
    tctx.fillStyle = '#0000ff';
    tctx.fillRect(0, 1, 1, 1);
    tctx.fillStyle = '#ffff00';
    tctx.fillRect(1, 1, 1, 1);
    const PNG_2X2 = tile.toDataURL('image/png');

    const saved = Q.store.exportProjectFile();
    const proto = CanvasRenderingContext2D.prototype;
    const realCreatePattern = proto.createPattern;
    let createPatternCalls = 0;
    proto.createPattern = function (...args) {
      createPatternCalls += 1;
      return realCreatePattern.apply(this, args);
    };
    try {
      Q.store.importProjectFile(JSON.stringify({
        app: 'quilt-designer',
        version: 2,
        name: 'Pattern Cache Test',
        quilt: {},
        shapes: [{ id: 'sq', name: 'Square', type: 'square', params: { size: 2 } }],
        fabrics: [
          { id: 'f_img1', name: 'Print 1', kind: 'image', dataUrl: PNG_2X2, imgW: 2, imgH: 2, widthIn: 2 },
          { id: 'f_img2', name: 'Print 2', kind: 'image', dataUrl: PNG_2X2, imgW: 2, imgH: 2, widthIn: 4 },
        ],
        blocks: [],
        layout: {
          centre: {
            width: 12,
            height: 4,
            pieces: [
              // Three consecutive 2×2 squares sharing f_img1 with distinct fill offsets so local (1.5, 1.5)
              // lands squarely on distinct texel centers: red, green, and blue.
              { id: 'p1', shapeId: 'sq', fabricId: 'f_img1', x: 1, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: {} },
              { id: 'p2', shapeId: 'sq', fabricId: 'f_img1', x: 3, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: { offsetX: 1 } },
              { id: 'p3', shapeId: 'sq', fabricId: 'f_img1', x: 5, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: { offsetY: 1 } },
              { id: 'p4', shapeId: 'sq', fabricId: 'f_img2', x: 7, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: {} },
              { id: 'p5', shapeId: 'sq', fabricId: 'f_img2', x: 9, y: 1, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: { zoom: 2 } },
            ],
            grids: [],
          },
          borders: [],
        },
        order: ['p1', 'p2', 'p3', 'p4', 'p5'],
      }));
      const dpi = 20;
      const canvas = await Q.exporter.renderCanvas({ dpi, seams: false });
      assert.equal(createPatternCalls, 2, 'two image fabrics across five pieces create exactly two CanvasPatterns');

      // Sample the center of each piece's bottom-right quadrant (local (1.5, 1.5) -> world (x + 0.5, y + 0.5))
      const ctx = canvas.getContext('2d');
      const pixelAt = (wx, wy) => Array.from(ctx.getImageData(Math.round(wx * dpi), Math.round(wy * dpi), 1, 1).data);
      const px1 = pixelAt(1.5, 1.5);
      const px2 = pixelAt(3.5, 1.5);
      const px3 = pixelAt(5.5, 1.5);
      assert.ok(px1[0] > 200 && px1[1] < 50 && px1[2] < 50, `p1 samples red texel, got ${px1}`);
      assert.ok(px2[1] > 200 && px2[0] < 50 && px2[2] < 50, `p2 samples green texel (offsetX=1), got ${px2}`);
      assert.ok(px3[2] > 200 && px3[0] < 50 && px3[1] < 50, `p3 samples blue texel (offsetY=1), got ${px3}`);
    } finally {
      proto.createPattern = realCreatePattern;
      Q.store.importProjectFile(saved);
    }
  });

  test('renderCanvas (R22): traces analytical ctx.arc curves for circle, quarterCircle, and drunkardsPath', async () => {
    const saved = Q.store.exportProjectFile();
    const proto = CanvasRenderingContext2D.prototype;
    const realArc = proto.arc;
    let arcCalls = 0;
    proto.arc = function (...args) {
      arcCalls += 1;
      return realArc.apply(this, args);
    };
    try {
      Q.store.importProjectFile(JSON.stringify({
        app: 'quilt-designer',
        version: 2,
        name: 'Curved Export Test',
        quilt: {},
        shapes: [
          { id: 'qc', name: 'Quarter circle', type: 'quarterCircle', params: { r: 3 } },
          { id: 'dp', name: "Drunkard's path", type: 'drunkardsPath', params: { size: 3, r: 2 } },
        ],
        fabrics: [{ id: 'f1', name: 'Navy', kind: 'color', color: '#1d3557' }],
        blocks: [],
        layout: {
          centre: {
            width: 6,
            height: 6,
            pieces: [
              { id: 'p1', shapeId: 'qc', fabricId: 'f1', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fill: {} },
              { id: 'p2', shapeId: 'dp', fabricId: 'f1', x: 4.5, y: 1.5, rotation: 0, flipX: -1, flipY: 1, scale: 1, fill: {} },
            ],
            grids: [],
          },
          borders: [],
        },
        order: ['p1', 'p2'],
      }));
      await Q.exporter.renderCanvas({ dpi: 20, seams: true });
      assert.ok(arcCalls >= 2, `expected analytical ctx.arc calls for curved shapes, got ${arcCalls}`);
    } finally {
      proto.arc = realArc;
      Q.store.importProjectFile(saved);
    }
  });
})();
