/* Cutting guide: the dialog, its settings boxes, the quilt picture and printing. The page itself is built by js/cutting-page.js. */
(function (Q) {
  'use strict';

  const settingField = (field) => Q.cutPlan.settingFields.find((f) => f.field === field);

  // ---------------------------------------------------------------- picture
  // Pixels along the picture's longer side: small enough that a queen-size quilt stays a light image.
  const PICTURE_MAX_PIXELS = 1200;
  // Never under the 10 dpi renderCanvas allows, so a very large quilt's picture is longer than that.
  const pictureDpi = (w, h) => Math.max(10, Math.min(100, Math.floor(PICTURE_MAX_PIXELS / Math.max(w, h))));

  // A blob URL keeps the picture's bytes out of the page HTML, which every re-render writes again.
  // toBlob passes null when it cannot make the image, for example on a canvas too big for the browser.
  function pictureUrl(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob((blob) => {
      if (blob) resolve(URL.createObjectURL(blob));
      else reject(new Error('the quilt picture could not be encoded'));
    }, 'image/png'));
  }

  // '' means no picture, so there is nothing to release.
  function releasePicture(url) {
    if (url) URL.revokeObjectURL(url);
  }

  async function renderPicture(state) {
    const q = state.quilt;
    const canvas = await Q.exporter.renderCanvas({ dpi: pictureDpi(q.width, q.height), seams: q.seams });
    return pictureUrl(canvas);
  }

  // The picture, or '' when it cannot be drawn; the quilter hears of a failure only while its opening is current.
  function drawPicture(state, isCurrent) {
    return renderPicture(state).catch((err) => {
      console.error(err);
      if (isCurrent()) Q.ui.toast('The quilt picture could not be drawn; the guide will print without it');
      return '';
    });
  }

  // ---------------------------------------------------------------- printing
  const PRINT_CLASS = 'cutting-guide';
  const PAGE_RULE = '@page { size: portrait; margin: 12mm; }';

  function fillPrintArea(area, styleEl, html) {
    area.innerHTML = html;
    area.classList.add(PRINT_CLASS);
    styleEl.textContent = PAGE_RULE;
  }

  function clearPrintArea(area) {
    area.innerHTML = '';
    area.classList.remove(PRINT_CLASS);
  }

  // ---------------------------------------------------------------- dialog
  let ui = null;

  // Store notices that change nothing on the page.
  const shouldRerender = (reason) => reason !== 'save-status' && reason !== 'selection';

  const reportError = (err) => {
    console.error(err);
    Q.ui.toast('The cutting guide could not be built: ' + err.message);
  };

  const printPageHtml = (picture) => {
    const state = Q.store.state;
    return Q.cuttingPage.guideHtml(Q.cuttingPage.build(state), state, ui.swatchStyle, { print: true, picture });
  };

  // A box being typed in keeps its text; the others show the setting in use.
  function showSettings(settings) {
    for (const input of ui.settingInputs) {
      if (input !== document.activeElement) input.value = String(settings[settingField(input.dataset.setting).key]);
    }
  }

  // Returns false, after telling the quilter, when the guide could not be built.
  function render() {
    try {
      const state = Q.store.state;
      ui.guide = Q.cuttingPage.build(state);
      ui.page.innerHTML = Q.cuttingPage.guideHtml(ui.guide, state, ui.swatchStyle, { picture: ui.picture });
      showSettings(ui.guide.settings);
      return true;
    } catch (err) {
      reportError(err);
      return false;
    }
  }

  // One picture per opening: re-renders reuse it, the next opening draws a fresh one. A picture that arrives
  // after its opening has closed is released at once; the current one is released when the dialog closes.
  function startPicture() {
    const opening = ++ui.opening;
    ui.picture = '';
    ui.printBtn.disabled = true;
    ui.picturePending = drawPicture(Q.store.state, () => opening === ui.opening)
      .then((url) => {
        if (opening !== ui.opening) {
          releasePicture(url);
          return '';
        }
        ui.picture = url;
        ui.printBtn.disabled = false;
        if (url && ui.dialog.open) render();
        return url;
      });
  }

  async function print() {
    saveFocusedSetting();
    const picture = await ui.picturePending;
    fillPrintArea(ui.printArea, ui.pageStyle, printPageHtml(picture));
    // decode() rejects (EncodingError) when the image failed to load or is corrupt; print the guide without it rather than not at all.
    await Promise.all([...ui.printArea.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
    window.print();
  }

  // Ctrl+P while the guide is open prints the guide, not the hidden picture-print area.
  function onBeforePrint() {
    if (!ui.dialog.open || ui.printArea.classList.contains(PRINT_CLASS)) return;
    try {
      saveFocusedSetting();
      fillPrintArea(ui.printArea, ui.pageStyle, printPageHtml(ui.picture));
    } catch (err) {
      reportError(err);
    }
  }

  function onAfterPrint() {
    if (ui.printArea.classList.contains(PRINT_CLASS)) clearPrintArea(ui.printArea);
  }

  // The message sits beside the box's label, not inside it, so it is not read as part of the box's name.
  const settingMessage = (input) => input.closest('.cg-setting').querySelector('.cg-setting-msg');

  // Checks one box's typed value and updates the messages: a refusal says why beside its box, and an accepted
  // value clears every message, so only current refusals show. Returns acceptSetting's result.
  function checkSettingBox(inputs, input) {
    const result = Q.cuttingPage.acceptSetting(input.dataset.setting, input.value);
    if (result.ok) {
      clearSettingMessages(inputs);
    } else {
      settingMessage(input).textContent = result.message;
      input.setAttribute('aria-invalid', 'true');
    }
    return result;
  }

  const settingInUse = (field) => String(Q.cutPlan.settings(Q.store.state.quilt)[settingField(field).key]);

  // A refused value leaves the setting as it was.
  function saveSettingBox(input) {
    const field = input.dataset.setting;
    const result = checkSettingBox(ui.settingInputs, input);
    if (result.ok) Q.store.setCuttingSettings({ [field]: result.value });
    input.value = settingInUse(field);
  }

  function onSettingChange(e) {
    if (e.target.dataset.setting) saveSettingBox(e.target);
  }

  // Ctrl+P fires no change event, so a box still being typed in is saved here before the guide is built for printing.
  function saveFocusedSetting() {
    const input = document.activeElement;
    if (ui.settingInputs.includes(input) && input.value !== settingInUse(input.dataset.setting)) saveSettingBox(input);
  }

  function clearSettingMessages(inputs) {
    for (const input of inputs) {
      input.removeAttribute('aria-invalid');
      settingMessage(input).textContent = '';
    }
  }

  function onShow(e) {
    const btn = e.target.closest('[data-check]');
    if (!btn) return;
    const check = ui.guide.checks[Number(btn.dataset.check)];
    ui.dialog.close();
    ui.select(check.pieceIds);
  }

  // Opens Tips over the guide with its Quilting words at the top of the view. Escape closes Tips alone.
  function showQuiltingWords() {
    document.getElementById('help-dialog').showModal();
    document.getElementById('help-words').scrollIntoView({ block: 'start' });
  }

  function init({ select, swatchStyle }) {
    const $ = (id) => document.getElementById(id);
    ui = {
      select, swatchStyle,
      dialog: $('cutting-dialog'), page: $('cutting-page'), printBtn: $('cutting-print'),
      printArea: $('print-area'), pageStyle: $('print-page-style'),
      settingInputs: [...document.querySelectorAll('#cutting-settings [data-setting]')],
      guide: null, picture: '', picturePending: Promise.resolve(''), opening: 0,
    };
    for (const list of document.querySelectorAll('#cutting-settings select[data-setting]')) list.innerHTML = Q.cuttingPage.settingOptionsHtml(list.dataset.setting);
    $('btn-cutting').addEventListener('click', () => {
      clearSettingMessages(ui.settingInputs);
      if (!render()) return;
      ui.dialog.showModal();
      startPicture();
    });
    ui.dialog.addEventListener('close', () => {
      ui.opening++;
      releasePicture(ui.picture);
      ui.picture = '';
    });
    ui.printBtn.addEventListener('click', () => print().catch(reportError));
    $('cutting-settings').addEventListener('change', onSettingChange);
    // The test page's mock dialog has no such button.
    const wordsBtn = $('cg-words');
    if (wordsBtn) wordsBtn.addEventListener('click', showQuiltingWords);
    ui.page.addEventListener('click', onShow);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    Q.store.subscribe((reason) => {
      if (ui.dialog.open && shouldRerender(reason)) render();
    });
  }

  Q.cuttingGuide = { checkSettingBox, pictureDpi, pictureUrl, releasePicture, drawPicture, shouldRerender, fillPrintArea, clearPrintArea, print, init };
})((window.Q = window.Q || {}));
