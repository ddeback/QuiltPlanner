/* A rectangular feature divides the centre into at most five rectangles.
 * Adjacent sashing belongs to the outer sections, so every section can be
 * made with straight seams. Join the sides before adding the full-width ends. */
(function (Q) {
  'use strict';

  const { html } = Q.markup;
  const F = Q.cutPlan.formatTarget;
  const near = (a, b) => Math.abs(a - b) <= 0.0005;

  // Confirm both edges of a frame against the actual outlines. A part name
  // alone is no guarantee that a user-edited block still has a frame.
  function frameOf(state, definition, measure, fabric) {
    const shapes = new Map(state.shapes.map((s) => [s.id, s]));
    const boxes = {};
    for (const part of definition.parts) {
      const side = /^frame_(left|right|top|bottom)$/.exec(part.id)?.[1];
      if (!side) continue;
      const shape = shapes.get(part.shapeId);
      if (shape?.type !== 'rectangle' || part.rotation % 90) return null;
      const box = Q.geo.bounds(Q.geo.pieceWorldPoints(part, shape));
      boxes[side] = { ...box, name: fabric(part.fabricId) };
    }
    const { width, height } = definition, { left, right, top, bottom } = boxes;
    const x = left?.w || 0, y = top?.h || 0;
    const fits = (box, l, t, w, h) => box && near(box.minX, l) && near(box.minY, t) && near(box.w, w) && near(box.h, h);
    if ((!x && !y) || x * 2 >= width || y * 2 >= height) return null;
    if ((left || right) && !(fits(left, 0, y, x, height - 2 * y) && fits(right, width - x, y, x, height - 2 * y))) return null;
    if ((top || bottom) && !(fits(top, 0, 0, width, y) && fits(bottom, 0, height - y, width, y))) return null;
    return {
      core: measure(width - 2 * x, height - 2 * y),
      sides: x > 0 && { strip: measure(x, height - 2 * y), after: measure(width, height - 2 * y), names: [left.name, right.name] },
      ends: y > 0 && { strip: measure(width, y), after: measure(width, height), names: [top.name, bottom.name] },
    };
  }

  // Read the layout's own physical slots. A row is valid only when every
  // item begins at the previous item's edge and fills the height of the row.
  function rowsOf(part, items, measure) {
    const rows = [];
    items.sort((a, b) => near(a.top, b.top) ? a.left - b.left : a.top - b.top);
    let row, y = part.top;
    for (const item of items) {
      if (!row || !near(row.top, item.top)) {
        if (!near(item.top, y)) return null;
        y += item.h;
        row = { top: item.top, items: [], widths: [], size: measure(part.width, item.h), joined: measure(part.width, y - part.top) };
        rows.push(row);
      }
      const previous = row.items.at(-1);
      if (!near(item.left, previous ? previous.left + previous.w : part.left) || !near(item.h, row.size.height)) return null;
      row.items.push(item);
      if (previous) row.widths.push(measure(item.left + item.w - part.left, item.h).unfinishedWidth);
    }
    if (!near(y, part.top + part.height) || !rows.length) return null;
    return rows.every((r) => {
      const last = r.items.at(-1);
      return near(last.left + last.w, part.left + part.width);
    }) ? rows : null;
  }

  function build(state, grid, base, seam, { cellItem, strips, slot, size, fabric }) {
    const { index } = grid.span, anchor = grid.cells[index];
    const measure = (w, h) => size(Q.geo.round(w), Q.geo.round(h), seam);
    const places = Q.laying.cellPlaces(grid, base.width, base.height);
    const { left, top, w, h } = places[index], { width, height } = state.layout.centre;
    const parts = [], joins = [];
    let joinedW = w, joinedH = h;
    function add(position, x, y, width, height) {
      if (near(width, 0) || near(height, 0)) return;
      const letter = Q.cuttingSvg.letterFor(parts.length);
      parts.push({ position, letter, left: x, top: y, ...measure(width, height), items: [] });
      if (position === 'feature') return;
      if (position === 'left' || position === 'right') joinedW += width;
      else joinedH += height;
      joins.push({ letter, position, size: measure(joinedW, joinedH) });
    }
    add('feature', left, top, w, h);
    add('left', 0, top, left, h);
    add('right', left + w, top, width - left - w, h);
    add('top', 0, 0, width, top);
    add('bottom', 0, top + h, width, height - top - h);

    function place(item, x, y, w, h) {
      const part = parts.find((p) => x + w / 2 >= p.left && x + w / 2 < p.left + p.width &&
        y + h / 2 >= p.top && y + h / 2 < p.top + p.height);
      if (!part || !item) return false;
      part.items.push({ ...item, left: x, top: y, w, h });
      return true;
    }
    for (const cell of places) {
      if (Q.laying.coveredBySpan(grid, cell.index)) continue;
      const item = cellItem(cell.index, { width: cell.w, height: cell.h });
      if (!place(item, cell.left, cell.top, cell.w, cell.h)) return null;
    }
    for (const { key, kind, shape, pose } of strips) {
      const { w = shape.params.size, h = shape.params.size } = shape.params;
      const [width, height] = pose.rotation === 90 ? [h, w] : [w, h];
      if (!place(slot(key, kind), pose.x - width / 2, pose.y - height / 2, width, height)) return null;
    }
    for (const part of parts) {
      part.rows = rowsOf(part, part.items, measure);
      if (!part.rows) return null;
      delete part.items;
    }
    const definition = state.blocks.find((b) => b.id === (anchor.block || grid.block));
    const frame = frameOf(state, definition, measure, fabric);
    const cornerstones = strips.filter((s) => s.kind === 'cornerstone').length;
    return { parts, joins, frame, cornerstones, strips: strips.length - cornerstones, block: measure(base.width, base.height) };
  }

  function mapHtml({ width, height }, parts) {
    const colors = ['#d6e6e2', '#f2dfbd', '#cddaed', '#ead3cb', '#e4dced'];
    return html`<svg class="as-section-map" viewBox="0 0 ${width} ${height}" aria-hidden="true" focusable="false">
      ${parts.map((p, i) => html`<rect x="${p.left}" y="${p.top}" width="${p.width}" height="${p.height}" fill="${colors[i]}"/>
        <text x="${p.left + p.width / 2}" y="${p.top + p.height / 2}"
          font-size="${Math.min(p.width / 2, p.height / 2, Math.max(width, height) / 9)}">${p.letter}</text>`)}
    </svg>`;
  }

  function sectionHtml(state, sections, { draw, rowText, unfinished }) {
    const { centre, borders } = state.layout;
    const { parts, joins, frame, block, strips, cornerstones } = sections;
    const frameStep = (pair, edges) => pair && html`<p>Sew the ${edges} frame strips
      (${pair.names[0] === pair.names[1] ? pair.names[0] : pair.names.join(' and ')}, ${unfinished(pair.strip)} each).
      Check for ${unfinished(pair.after)} unfinished.</p>`;
    function article(part) {
      const x = Q.layout.toQuilt(borders, part.left), y = Q.layout.toQuilt(borders, part.top, 'y');
      const units = part.rows.flatMap((row) => row.items.map((item) => item.ids));
      const feature = part.position === 'feature';
      return html`<article class="as-section">
        <h3>Section ${part.letter} · ${feature ? rowText(part.rows[0].items) : part.position} · ${unfinished(part)} unfinished</h3>
        <div class="as-section-work" style="--section-ratio:${part.width / part.height}">
          ${draw(x, y, part.width, part.height, units)}
          <div>${feature && frame && html`<p>Piece the inner block to ${unfinished(frame.core)} unfinished.</p>
            ${frameStep(frame.sides, 'left and right')}${frameStep(frame.ends, 'top and bottom')}`}
          ${!feature && part.rows.map((row, i) => html`<p><strong>Row ${i + 1}</strong> · ${rowText(row.items)}.
            Check for ${unfinished(row.size)}.
            ${row.widths.length > 1 && html`Widths after each seam · ${row.widths.map(F).join(' → ')}.`}
            ${i > 0 && html`After joining row ${i + 1}, check for ${unfinished(row.joined)}.`}</p>`)}
          </div>
        </div>
      </article>`;
    }
    return html`<section class="as-sections">
      <h3>Assemble the centre in sections</h3>
      <div class="as-section-key">${mapHtml(centre, parts)}
        <div><p>Start with the feature in A. The diagrams show each section with the top edge up. All checks are unfinished sizes.</p>
        ${parts.length > 1 && html`<p>Check the smaller blocks at ${unfinished(block)}. Sew each row left to right, then join rows from top to bottom.</p>`}
        ${strips > 0 && html`<p>Use ${Q.cuttingSvg.plural(strips, 'sashing strip')} and ${Q.cuttingSvg.plural(cornerstones, 'cornerstone')}.
          Press toward the strips so the seams nest.</p>`}</div>
      </div>
      ${parts.map(article)}
      ${joins.length > 0 && html`<h3>Join the sections</h3>
        <p>Start with A. Pin matching seams, sew and press after each addition.</p>
        <ol>${joins.map((j) => html`<li>Sew ${j.letter} to the ${j.position} edge. Check for <strong>${unfinished(j.size)}</strong> unfinished.</li>`)}</ol>`}
    </section>`;
  }

  Q.sectionAssembly = { build, html: sectionHtml };
})((globalThis.Q = globalThis.Q || {}));
