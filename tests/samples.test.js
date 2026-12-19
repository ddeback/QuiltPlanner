/* Q.samples (js/samples.js): the sample prints a new project starts with. */
(function () {
  'use strict';

  test('samples: the module\'s surface', () => {
    assert.deepEqual(Object.keys(Q.samples).sort(), ['makeSampleFabrics']);
  });
})();
