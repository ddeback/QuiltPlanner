/* Sample quilt picker: the dialog of sample quilts, its cards, and laying the chosen sample as one undo step. */

import { editor } from './editor.js';
import { markup } from './markup.js';
import { quiltEdits } from './quilt-edits.js';
import { sampleQuiltFiles } from './sample-quilt-files.js';
import { sampleQuilts } from './sample-quilts.js';
import { store } from './store.js';
import { ui as uiApi } from './ui.js';

// After a pointer chooses a card the dialog closes under it, so the rest of a double click or double tap would land
// on the canvas it uncovered. Presses are stopped for this long after the choice.
const STRAY_PRESS_MS = 500;
const STRAY_PRESS_EVENTS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
// A click's detail counts the clicks or taps in a row; a keyboard press gives 0.
const POINTER_CLICK = 1;

let ui = null;

function cardHtml(card, index) {
  const esc = markup.esc, file = esc(card.file);
  const picture = sampleQuilts.picture(sampleQuiltFiles.files[card.file]);
  return `<li><button type="button" class="sample-card" data-sample="${file}"${index === 0 ? ' autofocus' : ''}
        aria-labelledby="sample-name-${file}" aria-describedby="sample-facts-${file} sample-line-${file}">
        <span class="sample-picture">${picture}</span>
        <span class="sample-name" id="sample-name-${file}">${esc(card.name)}</span>
        <span class="sample-facts" id="sample-facts-${file}">${esc(card.facts)}</span>
        <span class="sample-line" id="sample-line-${file}">${esc(card.line)}</span>
      </button></li>`;
}

// A click with detail 0 came from a key or a script (Ctrl+S and Ctrl+P press their buttons that way), not a pointer.
function stopStrayPress(e) {
  if (e.type === 'click' && e.detail < POINTER_CLICK) return;
  e.stopImmediatePropagation();
  e.preventDefault();
}

function endStrayPressStop() {
  for (const type of STRAY_PRESS_EVENTS) window.removeEventListener(type, stopStrayPress, true);
}

function stopStrayPresses() {
  clearTimeout(ui.strayTimer);
  for (const type of STRAY_PRESS_EVENTS) window.addEventListener(type, stopStrayPress, true);
  ui.strayTimer = setTimeout(endStrayPressStop, STRAY_PRESS_MS);
}

function open() {
  if (store.state.locked) {
    editor.layoutLocked();
    return;
  }
  if (!ui.list.childElementCount) ui.list.innerHTML = sampleQuilts.cards().map(cardHtml).join('');
  ui.dialog.showModal();
}

const nextStepText = (sample) => `${sample.name} added. To make it yours, select a piece, then choose a fabric in Fabrics.`;

// A sample laid starts with no ticks and no binding choice, so one laid again after the quilt was emptied does not come
// back ticked or with an old binding row. The amounts on hand stay: they are about the quilter's own fabrics. The
// guide's notice is no edit of pieces or libraries, so the sample's next-step notice stays.
function clearGuideChoices() {
  const quilt = store.state.quilt, holds = (key) => Object.prototype.hasOwnProperty.call(quilt, key);
  if (holds('cutDone') || holds('bindingFabricId')) store.setGuideState({ cutDone: {}, bindingFabricId: '' });
}

function lay(file) {
  const sample = sampleQuiltFiles.files[file];
  const result = quiltEdits.applyChange(sampleQuilts.changeFrom(store.state, sample, store.uid));
  if (result.applied) {
    editor.setSelection([]);
    document.querySelector('#stage .quilt-canvas').focus({ preventScroll: true });
    uiApi.notice(nextStepText(sample), ui.nextSteps, { untilEdit: true });
    clearGuideChoices();
    ui.afterLaid(); // after the notice: the quilt is fitted below it
  } else if (result.reason === 'locked') {
    editor.layoutLocked();
  } else {
    uiApi.toast(result.message);
  }
}

// The second click of a double click or tap is not a second choice.
function onCardClick(e) {
  const card = e.target.closest('.sample-card');
  if (!card || e.detail > POINTER_CLICK) return;
  if (e.detail === POINTER_CLICK) stopStrayPresses();
  ui.dialog.close();
  lay(card.dataset.sample);
}

// Held down, Enter and Space repeat: a repeat must not press the card the opening put the focus on.
function onKeydown(e) {
  if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
}

// afterLaid() follows a laid sample; nextSteps are the actions of the notice that gives the next step.
function init({ afterLaid, nextSteps }) {
  ui = {
    dialog: document.getElementById('sample-dialog'), list: document.getElementById('sample-cards'),
    afterLaid, nextSteps, strayTimer: 0,
  };
  document.getElementById('btn-sample').addEventListener('click', open);
  ui.list.addEventListener('click', onCardClick);
  ui.dialog.addEventListener('keydown', onKeydown);
}

export const samplePicker = { init };
