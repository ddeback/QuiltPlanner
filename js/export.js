/* Export the quilt to PNG / JPEG / PDF and print it. Everything is rendered with Canvas 2D
 * so it works offline and never taints the canvas. */
(function (Q) {
  'use strict';

  const MAX_SIDE = 12000;
  const MAX_PIXELS = 100e6;

  // Largest pixels-per-inch that keeps the canvas within browser limits.
  function maxDpi(quilt) {
    const bySide = MAX_SIDE / Math.max(quilt.width, quilt.height);
    const byArea = Math.sqrt(MAX_PIXELS / (quilt.width * quilt.height));
    return Math.floor(Math.min(bySide, byArea));
  }

  // Capture the name, size and drawing together before image decoding. Open
  // reuses the store object and can replace the quilt while an export waits.
  function snapshot() {
    const { name, quilt, pieces, shapes, fabrics } = Q.store.state;
    return { name, quilt: { ...quilt }, pieces, shapes, fabrics: fabrics.map((f) => ({ ...f })) };
  }

  function fabricAssets(st) {
    const used = new Set(st.pieces.map((p) => p.fabricId));
    return st.fabrics.filter((f) => used.has(f.id) && f.kind === 'image')
      .map((f) => [f.id, Q.store.fabricAsset(f)]);
  }

  async function renderCanvas(options = {}, st = snapshot()) {
    const assets = fabricAssets(st);
    const images = new Map(await Promise.all(assets.map(async ([id, asset]) => [id, await asset?.ready])));
    return drawCanvas(st, images, options);
  }

  function drawCanvas(st, images, { dpi = 100, seams = true, transparent = false }) {
    const q = st.quilt;
    dpi = Math.max(10, Math.min(dpi, maxDpi(q)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(q.width * dpi);
    canvas.height = Math.round(q.height * dpi);
    const ctx = canvas.getContext('2d');
    if (!transparent) {
      ctx.fillStyle = q.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const base = Q.M.scale(dpi);

    const trace = (pts) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    };

    const shapesById = new Map(st.shapes.map((s) => [s.id, s]));
    const fabricsById = new Map(st.fabrics.map((f) => [f.id, f]));
    const patterns = new Map();
    const patternFor = (fabric, img) => {
      if (!patterns.has(fabric.id)) patterns.set(fabric.id, ctx.createPattern(img, 'repeat'));
      return patterns.get(fabric.id);
    };

    for (const p of st.pieces) {
      const shape = shapesById.get(p.shapeId);
      if (!shape) continue;
      const m = Q.M.multiply(base, Q.geo.pieceMatrix(p, shape));
      const wire = Q.geo.shapeBulgeWire(shape);
      ctx.setTransform(...m);
      if (wire) Q.geo.traceBulgeWire(ctx, wire);
      else trace(shape.points);
      const fabric = p.fabricId && fabricsById.get(p.fabricId);
      const img = fabric && images.get(fabric.id);
      if (fabric && fabric.kind === 'image' && img) {
        const { w, h } = Q.geo.fabricTile(p, fabric);
        const pattern = patternFor(fabric, img);
        if (pattern) {
          const pm = Q.M.multiply(Q.geo.fabricMatrix(p, shape), Q.M.scale(w / img.naturalWidth, h / img.naturalHeight));
          pattern.setTransform(new DOMMatrix(pm));
          ctx.fillStyle = pattern;
        } else {
          ctx.fillStyle = '#e4ded3';
        }
      } else if (fabric && fabric.kind === 'color') {
        ctx.fillStyle = fabric.color;
      } else {
        ctx.fillStyle = '#e4ded3';
      }
      ctx.fill();
      // Hairline anti-aliasing gaps between neighbouring pieces: a matching stroke closes them.
      if (!seams) {
        ctx.setTransform(...base);
        if (wire) Q.geo.traceBulgeWire(ctx, Q.geo.transformBulgeWire(wire, Q.geo.pieceMatrix(p, shape)));
        else trace(Q.geo.pieceWorldPoints(p, shape));
        ctx.lineWidth = 0.6 / dpi;
        ctx.strokeStyle = ctx.fillStyle;
        ctx.stroke();
      }
    }

    if (seams) {
      ctx.setTransform(...base);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = q.seamColor;
      ctx.lineWidth = Math.max(1, dpi / 70) / dpi;
      for (const p of st.pieces) {
        const shape = shapesById.get(p.shapeId);
        if (!shape) continue;
        const wire = Q.geo.shapeBulgeWire(shape);
        if (wire) Q.geo.traceBulgeWire(ctx, Q.geo.transformBulgeWire(wire, Q.geo.pieceMatrix(p, shape)));
        else trace(Q.geo.pieceWorldPoints(p, shape));
        ctx.stroke();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return canvas;
  }

  // The browser answers null when it cannot encode the canvas, so say so rather than hand on a null.
  const toBlob = (canvas, type, quality) =>
    new Promise((res, rej) =>
      canvas.toBlob((blob) => (blob ? res(blob) : rej(new Error('The picture could not be made.'))), type, quality)
    );

  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  function safeFilename(name) {
    return (name || 'quilt').replace(/[\\/:*?"<>|]+/g, '').trim() || 'quilt';
  }

  async function exportImage({ format, dpi, seams }) {
    const st = snapshot();
    const canvas = await renderCanvas({ dpi, seams }, st);
    const type = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await toBlob(canvas, type, 0.92);
    download(blob, `${safeFilename(st.name)}.${format === 'jpeg' ? 'jpg' : 'png'}`);
  }

  // ------------------------------------------------------------ minimal PDF writer
  const PAGE_SIZES = {
    letter: [612, 792],
    legal: [612, 1008],
    tabloid: [792, 1224],
    a4: [595.28, 841.89],
    a3: [841.89, 1190.55],
  };

  // Binary comment after the version line, so tools treat the file as binary. Bytes, not UTF-8.
  const PDF_HEADER = Uint8Array.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', (c) => c.charCodeAt(0));

  // WinAnsiEncoding (cp1252) bytes 0x80–0x9F; 0x20–0x7E and 0xA0–0xFF are the code point itself.
  const WIN_ANSI_HIGH = new Map([
    [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86],
    [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c],
    [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95],
    [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
    [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
    [0x2033, 0x22], // ″ (inches) has no WinAnsi byte; a straight quote reads the same
  ]);
  const WIN_ANSI_MISSING = 0x3f; // ?

  function winAnsiByte(ch) {
    const cp = ch.codePointAt(0);
    if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff)) return cp;
    return WIN_ANSI_HIGH.get(cp) || WIN_ANSI_MISSING;
  }

  // The text in WinAnsiEncoding, the caption font's encoding: one byte per code point.
  const winAnsiBytes = (s) => Uint8Array.from(String(s), winAnsiByte);

  // The text as the caption font draws it: what WinAnsi lacks shows as "?".
  const winAnsiText = (s) => new TextDecoder('windows-1252').decode(winAnsiBytes(s));

  // A PDF hex string of the text in WinAnsiEncoding.
  function pdfText(s) {
    return `<${Array.from(winAnsiBytes(s), (b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')}>`;
  }

  const TITLE_FONT = '16px Arial, "Liberation Sans", Helvetica, sans-serif';
  const ELLIPSIS = '…';

  // The title, cut to end in "…" when it is wider than maxWidth. Canvas px at 16px stand in for
  // points at 16 pt, and Arial's widths for Helvetica's.
  function fitTitle(title, maxWidth) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = TITLE_FONT;
    const fits = (text) => ctx.measureText(text).width <= maxWidth;
    if (fits(title)) return title;
    const chars = [...title];
    const cut = (n) => chars.slice(0, n).join('') + ELLIPSIS;
    // Longest prefix that still fits with the ellipsis.
    let lo = 0, hi = chars.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(cut(mid))) lo = mid;
      else hi = mid - 1;
    }
    return cut(lo);
  }

  async function buildPdf({ dpi, seams, pageSize = 'letter', caption = true }, st = snapshot()) {
    const q = st.quilt;
    const canvas = await renderCanvas({ dpi, seams }, st);
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());

    let [pw, ph] = PAGE_SIZES[pageSize] || PAGE_SIZES.letter;
    if (q.width > q.height) [pw, ph] = [ph, pw];
    const margin = 36;
    const captionH = caption ? 40 : 0;
    const availW = pw - margin * 2, availH = ph - margin * 2 - captionH;
    const s = Math.min(availW / q.width, availH / q.height);
    const iw = q.width * s, ih = q.height * s;
    const ix = (pw - iw) / 2, iy = margin + (availH - ih) / 2;

    let content = `q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${ix.toFixed(2)} ${iy.toFixed(2)} cm /Im0 Do Q\n`;
    if (caption) {
      const title = pdfText(fitTitle(winAnsiText(st.name || 'Quilt'), availW));
      const dims = pdfText(`${+q.width.toFixed(2)} in x ${+q.height.toFixed(2)} in  -  ${st.pieces.length} pieces`);
      const ty = ph - margin - 14;
      content += `BT /F1 16 Tf ${margin} ${ty.toFixed(2)} Td ${title} Tj ET\n`;
      content += `BT /F1 10 Tf 0.4 g ${margin} ${(ty - 16).toFixed(2)} Td ${dims} Tj ET\n`;
    }

    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let length = 0;
    const push = (x) => {
      const bytes = typeof x === 'string' ? enc.encode(x) : x;
      parts.push(bytes);
      length += bytes.length;
    };
    const obj = (n, body) => {
      offsets[n] = length;
      push(`${n} 0 obj\n`);
      for (const b of [].concat(body)) push(b);
      push('\nendobj\n');
    };

    push(PDF_HEADER);
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(
      3,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Contents 4 0 R ` +
        `/Resources << /XObject << /Im0 5 0 R >> /Font << /F1 6 0 R >> >> >>`
    );
    obj(4, [`<< /Length ${enc.encode(content).length} >>\nstream\n`, content, '\nendstream']);
    obj(5, [
      `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      jpeg,
      '\nendstream',
    ]);
    obj(6, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

    const xref = length;
    let x = `xref\n0 7\n0000000000 65535 f \n`;
    for (let i = 1; i <= 6; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    push(x);
    push(`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  async function exportPdf(opts) {
    const st = snapshot();
    const blob = await buildPdf(opts, st);
    download(blob, `${safeFilename(st.name)}.pdf`);
  }

  // ------------------------------------------------------------ print
  function showPicture(st, picture, caption, cleanup) {
    const content = document.createDocumentFragment(), q = st.quilt;
    if (caption) {
      const h = document.createElement('h1');
      h.textContent = st.name;
      const p = document.createElement('p');
      p.textContent = `${+q.width.toFixed(2)}″ × ${+q.height.toFixed(2)}″ · ${st.pieces.length} pieces`;
      content.append(h, p);
    }
    content.append(picture);
    Q.printArea.show('picture-print', content, { landscape: q.width > q.height, cleanup });
  }

  // The browser menu cannot wait for a decode. Reuse the editor's loaded
  // images and the normal renderer. Never silently omit a pending print.
  function preparePicture() {
    const st = Q.store.state, images = new Map();
    for (const [id, asset] of fabricAssets(st)) {
      if (!asset?.img.naturalWidth || !asset.img.complete) {
        const note = document.createElement('p');
        note.textContent = 'A fabric image is unavailable. Check the fabric and use the quilt’s Print button to try again.';
        return showPicture(st, note, true);
      }
      images.set(id, asset.img);
    }
    const dpi = Math.min(150, 2400 / Math.max(st.quilt.width, st.quilt.height));
    showPicture(st, drawCanvas(st, images, { dpi, seams: st.quilt.seams }), true);
  }

  async function print({ dpi = 150, seams = true, caption = true } = {}) {
    const st = snapshot();
    const canvas = await renderCanvas({ dpi, seams }, st);
    const url = URL.createObjectURL(await toBlob(canvas, 'image/png'));
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
    showPicture(st, img, caption, () => URL.revokeObjectURL(url));
    window.print();
  }

  Q.exporter = { renderCanvas, exportImage, buildPdf, exportPdf, print, preparePicture, maxDpi, download, safeFilename, PAGE_SIZES };
})((globalThis.Q = globalThis.Q || {}));
