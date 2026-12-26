/* Opening, printing and closing the guide. */
(function () {
  'use strict';
  const {
    attachDialogPage, dialogPage, openWithPicture, closeDialog, settled, inStore, navyQuilt,
  } = fx.guide;

  // Opens the dialog on a 40″ width, types into the focused box and fires beforeprint as Ctrl+P does (no change event);
  // afterwards it clears the print area, closes the dialog, detaches the page and puts the store's width back.
  async function ctrlPWithTyped(typed, check) {
    attachDialogPage();
    const dialog = dialogPage.querySelector('dialog'), input = dialogPage.querySelector('input'), area = dialogPage.querySelector('#print-area');
    const width = Q.store.state.quilt.fabricWidth;
    try {
      Q.store.setCuttingSettings({ fabricWidth: 40 });
      dialog.showModal(); input.value = typed; input.focus(); assert.equal(document.activeElement, input, 'the box has focus');
      window.dispatchEvent(new Event('beforeprint'));
      await check({ input, area, msg: input.closest('.cg-setting').querySelector('.cg-setting-msg').textContent });
    } finally {
      window.dispatchEvent(new Event('afterprint')); dialogPage.querySelector('#print-page-style').textContent = '';
      dialog.close(); input.value = ''; input.removeAttribute('aria-invalid'); input.closest('.cg-setting').querySelector('.cg-setting-msg').textContent = '';
      dialogPage.remove(); Q.store.setCuttingSettings({ fabricWidth: width });
    } }
  test('guide: Ctrl+P while a settings box is being typed in saves the box and prints with it', () => ctrlPWithTyped('42', ({ area, msg }) => {
    assert.equal(Q.store.state.quilt.fabricWidth, 42); assert.equal(msg, '');
    assert.ok(area.classList.contains('cutting-guide')); assert.ok(area.innerHTML.includes('Amounts assume 42″ of usable fabric width.'), 'printed with 42″'); }));
  test('guide: Ctrl+P with a refused value in the box keeps the setting, says why and prints with the setting in use', () => ctrlPWithTyped('42,5', ({ input, area, msg }) => {
    assert.equal(Q.store.state.quilt.fabricWidth, 40); assert.equal(msg, 'Fabric width: 20″ to 120″'); assert.equal(input.value, '40');
    assert.ok(area.classList.contains('cutting-guide')); assert.ok(area.innerHTML.includes('Amounts assume 40″ of usable fabric width.'), 'printed with 40″'); }));
  test('guide: init fills the seam allowance list from the table, and a re-render selects the setting in use', async () => {
    const seam = Q.store.state.quilt.seamAllowance;
    Q.store.setCuttingSettings({ seamAllowance: 0.375 });
    try {
      await ctrlPWithTyped('42', () => {
        const list = dialogPage.querySelector('select[data-setting="seamAllowance"]');
        assert.deepEqual([...list.options].map((o) => [o.value, o.textContent]), [['0.125', '⅛″'], ['0.25', '¼″'], ['0.375', '⅜″'], ['0.5', '½″']]);
        assert.equal(list.value, '0.375');
      });
    } finally { Q.store.setCuttingSettings({ seamAllowance: seam }); } });

  // Opens the guide with its button, as the quilter does, with the picture stubbed: renderCanvas answers with the promise canvas (which
  // a test may hold back), the picture's blob URL is url, and each URL released is logged in released. run({ page, dialog, released })
  // works the dialog; afterwards it is closed, the stubs go back and the page is detached. settled() lets every waiting promise callback
  // run. closeDialog(dialog) closes the dialog and settles on its own close event, which Chrome sends with an animation frame.
  // inStore(state, fn) puts state's quilt, shapes, fabrics and pieces in the store, which the dialog reads, while fn runs.
  const pictureCanvas = { toBlob: (done) => done(new Blob(['png'], { type: 'image/png' })) };
  // pictured(page) resolves as an img is written into the page's .cg-picture-slot (a MutationObserver callback, so no task runs first).
  const pictured = (page) => new Promise((resolve) => {
    const watch = new MutationObserver(() => {
      const slot = page.querySelector('#cutting-page .cg-picture-slot');
      if (slot && slot.querySelector('img')) { watch.disconnect(); resolve(); }
    });
    watch.observe(page.querySelector('#cutting-page'), { childList: true, subtree: true });
  });
  test('guide: a picture that arrives after the guide has closed is released at once', () => {
    let arrive = null;
    const held = new Promise((resolve) => { arrive = resolve; });
    return openWithPicture(held, 'blob:late-picture', async ({ dialog, released }) => {
      await closeDialog(dialog);
      assert.deepEqual(released, [], 'nothing to release while the picture is still being drawn');
      arrive(pictureCanvas); await settled();
      assert.deepEqual(released, ['blob:late-picture']);
    }); });
  // The picture is written into its own place; the page is not drawn again for it.
  // The picture's URL is a data URL a page opened from disk can show, since the stub's URL is put in an img that loads.
  const OPEN_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  test('guide: closing the guide releases its picture', () => inStore(navyQuilt(), () => openWithPicture(Promise.resolve(pictureCanvas), OPEN_PICTURE, async ({ page, dialog, released }) => {
    const drawn = page.querySelector('.cg-page');
    assert.ok(await Promise.race([pictured(page).then(() => true), settled().then(() => false)]), 'the picture is written into its place');
    assert.equal(page.querySelector('.cg-page'), drawn, 'the page itself is the same node');
    assert.equal(page.querySelector('.cg-picture-slot img').getAttribute('src'), OPEN_PICTURE);
    assert.deepEqual(released, [], 'kept while the guide is open');
    await closeDialog(dialog);
    assert.deepEqual(released, [OPEN_PICTURE]);
  })));
})();
