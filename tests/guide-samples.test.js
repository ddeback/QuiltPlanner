/* Cutting rows and quantities for saved samples. */
(function () {
  'use strict';
  const {
    CP,
  } = fx.guide;

  // The three triangle samples at the default (D1.1)
  // Cut first, as phase C left them: every row's words and tick key, and each fabric's NEEDED, per fabric in the guide's order.
  // A guard: what sewing first may change is pinned here before any of it exists. sampleGuide(slug) gives each fabric's
  // NEEDED and rows, keyed by the fabric's id as the sample file has it.
  const SAMPLE_GUIDES = {
    'churn-dash': {
      'fabric-cream': { needed: '2 yd', rows: [
        ['2 rectangles, cut 44½″ × 2½″ (finish 44″ × 2″), joined',
         '3 strips 2½″ × width of fabric; for each piece, sew 1 full strip and 1 piece 5″ end to end with a straight seam, 44½″ long when joined',
         'fabric-cream|rect|rectangle|||44.5x2.5|44x2|plain|segments2|straight|2|5|1|40|0.25'],
        ['4 rectangles, cut 40½″ × 2½″ (finish 40″ × 2″), joined',
         '8 strips 2½″ × width of fabric; for each piece, cut 2 pieces 20½″ and sew them end to end with a straight seam, 40½″ long when joined',
         'fabric-cream|rect|rectangle|||40.5x2.5|40x2|plain|segments2|straight|2|20.5|0|0.25'],
        ['6 rectangles, cut 12½″ × 2½″ (finish 12″ × 2″)',
         '2 strips 2½″ × width of fabric. 2 strips × 3 = 6 rectangles',
         'fabric-cream|rect|rectangle|||12.5x2.5|12x2|plain|0.25'],
        ['36 triangles from 18 squares 4⅞″ (finish 4″ on the short sides)',
         '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; cut each square once on the diagonal; if making a square, press and square up to 4½″. Reserve the last strip end for A5.',
         'fabric-cream|square-cut|triangle||once|4.875x4.875|4|plain|0.25'],
        ['9 squares, cut 4½″ (finish 4″)',
         'Use the A4 strip 3 end (30¼″ × 4⅞″). Trim the 4⅞″ side to 4½″, then cut 6 squares. For the other 3, use 1 strip 4½″ × width of fabric. Reserve this end for A6.',
         'fabric-cream|rect|square|||4.5x4.5|4|plain|0.25'],
        ['36 rectangles, cut 4½″ × 2½″ (finish 4″ × 2″)',
         'Use the A5 end (26½″ × 4½″). Cut 10 rectangles. For the other 26, use 4 strips 2½″ × width of fabric. 3 strips × 8 + last strip × 2 = 26 rectangles',
         'fabric-cream|rect|rectangle|||4.5x2.5|4x2|plain|0.25'],
      ] },
      'fabric-navy': { needed: '¾ yd', rows: [
        ['36 triangles from 18 squares 4⅞″ (finish 4″ on the short sides)',
         '3 strips 4⅞″ × width of fabric. 2 strips × 8 + last strip × 2 = 18 squares; cut each square once on the diagonal; if making a square, press and square up to 4½″. Reserve the last strip end for B2.',
         'fabric-navy|square-cut|triangle||once|4.875x4.875|4|plain|0.25'],
        ['36 rectangles, cut 4½″ × 2½″ (finish 4″ × 2″)',
         'Use the B1 strip 3 end (30¼″ × 4⅞″). Trim the 4⅞″ side to 4½″, then cut 12 rectangles. For the other 24, use 3 strips 2½″ × width of fabric. 3 strips × 8 = 24 rectangles',
         'fabric-navy|rect|rectangle|||4.5x2.5|4x2|plain|0.25'],
      ] },
    },
    'sawtooth-star': {
      'fabric-cream': { needed: '1⅞ yd', rows: [
        ['2 rectangles, cut 44½″ × 2½″ (finish 44″ × 2″), joined',
         '3 strips 2½″ × width of fabric; for each piece, sew 1 full strip and 1 piece 5″ end to end with a straight seam, 44½″ long when joined',
         'fabric-cream|rect|rectangle|||44.5x2.5|44x2|plain|segments2|straight|2|5|1|40|0.25'],
        ['4 rectangles, cut 40½″ × 2½″ (finish 40″ × 2″), joined',
         '8 strips 2½″ × width of fabric; for each piece, cut 2 pieces 20½″ and sew them end to end with a straight seam, 40½″ long when joined',
         'fabric-cream|rect|rectangle|||40.5x2.5|40x2|plain|segments2|straight|2|20.5|0|0.25'],
        ['6 rectangles, cut 12½″ × 2½″ (finish 12″ × 2″)',
         '2 strips 2½″ × width of fabric. 2 strips × 3 = 6 rectangles',
         'fabric-cream|rect|rectangle|||12.5x2.5|12x2|plain|0.25'],
        ['36 triangles from 9 squares 7¼″ (finish 6″ on the long side)',
         '2 strips 7¼″ × width of fabric. 1 strip × 5 + last strip × 4 = 9 squares; cut each square twice on the diagonal. Reserve both ends for A5.',
         'fabric-cream|square-cut|triangle||twice|7.25x7.25|6|plain|0.25'],
        ['36 squares, cut 3½″ (finish 3″)',
         'Use the A4 strip ends. Cut 8 squares in all, 2 from strip 1 (3¾″ wide) and 6 from strip 2 (11″ wide). For the other 28, use 3 strips 3½″ × width of fabric. 2 strips × 11 + last strip × 6 = 28 squares',
         'fabric-cream|rect|square|||3.5x3.5|3|plain|0.25'],
      ] },
      'fabric-navy': { needed: '⅞ yd', rows: [
        ['9 squares, cut 6½″ (finish 6″)',
         '2 strips 6½″ × width of fabric. 1 strip × 6 + last strip × 3 = 9 squares',
         'fabric-navy|rect|square|||6.5x6.5|6|plain|0.25'],
        ['72 triangles from 36 squares 3⅞″ (finish 3″ on the short sides)',
         '4 strips 3⅞″ × width of fabric. 3 strips × 10 + last strip × 6 = 36 squares; cut each square once on the diagonal; if making a square, press and square up to 3½″',
         'fabric-navy|square-cut|triangle||once|3.875x3.875|3|plain|0.25'],
      ] },
    },
    'ohio-star': {
      'fabric-cream': { needed: '2⅛ yd', rows: [
        ['2 rectangles, cut 44½″ × 2½″ (finish 44″ × 2″), joined',
         '3 strips 2½″ × width of fabric; for each piece, sew 1 full strip and 1 piece 5″ end to end with a straight seam, 44½″ long when joined',
         'fabric-cream|rect|rectangle|||44.5x2.5|44x2|plain|segments2|straight|2|5|1|40|0.25'],
        ['4 rectangles, cut 40½″ × 2½″ (finish 40″ × 2″), joined',
         '8 strips 2½″ × width of fabric; for each piece, cut 2 pieces 20½″ and sew them end to end with a straight seam, 40½″ long when joined',
         'fabric-cream|rect|rectangle|||40.5x2.5|40x2|plain|segments2|straight|2|20.5|0|0.25'],
        ['6 rectangles, cut 12½″ × 2½″ (finish 12″ × 2″)',
         '2 strips 2½″ × width of fabric. 2 strips × 3 = 6 rectangles',
         'fabric-cream|rect|rectangle|||12.5x2.5|12x2|plain|0.25'],
        ['72 triangles from 18 squares 5¼″ (finish 4″ on the long side)',
         '3 strips 5¼″ × width of fabric. 2 strips × 7 + last strip × 4 = 18 squares; cut each square twice on the diagonal. Reserve the last strip end for A5.',
         'fabric-cream|square-cut|triangle||twice|5.25x5.25|4|plain|0.25'],
        ['36 squares, cut 4½″ (finish 4″)',
         'Use the A4 strip 3 end (19″ × 5¼″). Trim the 5¼″ side to 4½″, then cut 4 squares. For the other 32, use 4 strips 4½″ × width of fabric. 4 strips × 8 = 32 squares',
         'fabric-cream|rect|square|||4.5x4.5|4|plain|0.25'],
      ] },
      'fabric-navy': { needed: '⅝ yd', rows: [
        ['72 triangles from 18 squares 5¼″ (finish 4″ on the long side)',
         '3 strips 5¼″ × width of fabric. 2 strips × 7 + last strip × 4 = 18 squares; cut each square twice on the diagonal. Reserve the last strip end for B2.',
         'fabric-navy|square-cut|triangle||twice|5.25x5.25|4|plain|0.25'],
        ['9 squares, cut 4½″ (finish 4″)',
         'Use the B1 strip 3 end (19″ × 5¼″). Trim the 5¼″ side to 4½″, then cut 4 squares. For the other 5, use 1 strip 4½″ × 22½″',
         'fabric-navy|rect|square|||4.5x4.5|4|plain|0.25'],
      ] },
    },
  };
  const sampleGuide = (slug) => {
    const st = fx.sampleFile(slug), g = CP.build(st), needed = CP.neededTextByFabric(st);
    return Object.fromEntries(g.fabrics.map((f) => [f.fabricId, { needed: needed.get(f.fabricId),
      rows: f.rows.map((row) => { const t = CP.rowText(row, g.settings); return [t.main, t.detail, row.key]; }) }]));
  };
  test.each('guide: default rows, keys and amounts', [
    { label: 'Churn Dash', slug: 'churn-dash' },
    { label: 'Sawtooth Star', slug: 'sawtooth-star' },
    { label: 'Ohio Star', slug: 'ohio-star' },
  ], ({ slug }) => assert.deepEqual(sampleGuide(slug), SAMPLE_GUIDES[slug]));
})();
