import { strings } from './strings.js';
import { createSim } from './sim/sim.js';
import { loadArt } from './render/pack.js';
import { createScreen } from './render/screen.js';
import { INLAND_TO_SEA } from './render/strip.js';
import { createView } from './render/view.js';
import { createUI } from './ui.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { startRooms } from './rooms/play.js';

const STEP = 1 / 60;

// Puts the failure text on screen at once, instead of after the CSS delay.
function showFailure(err) {
  console.error(err);
  let box = document.getElementById('fail');
  if (!box) {
    box = document.createElement('div');
    box.id = 'fail';
    box.setAttribute('role', 'alert');
    document.body.append(box);
  }
  const main = document.createElement('p');
  main.textContent = strings.fail;
  const detail = document.createElement('p');
  detail.className = 'detail';
  detail.textContent = strings.failDetail(err && err.message ? err.message : String(err));
  box.replaceChildren(main, detail);
  box.classList.add('now');
}

function start() {
  const sim = createSim();
  const s = sim.state;
  const screen = createScreen();
  const view = createView(loadArt(), INLAND_TO_SEA);
  const ui = createUI();
  const audio = createAudio();

  const toggleNotebook = () => {
    if (s.phase === 'ended') return;
    ui.toggleNotebook(s);
    input.releaseAll();
  };
  const input = createInput({
    onFirstInput: audio.start,
    onNotebook: toggleNotebook,
    isNotebookOpen: ui.isNotebookOpen,
  });
  input.button(ui.buttons.left, 'left');
  input.button(ui.buttons.right, 'right');
  input.button(ui.buttons.jump, 'jump');
  input.button(ui.buttons.interact, 'interact');
  ui.buttons.notebook.addEventListener('click', toggleNotebook);
  ui.close.addEventListener('click', toggleNotebook);
  // Browsers only allow sound after certain events, so ask on each of them.
  window.addEventListener('pointerup', audio.start);

  const game = (window.__game = {
    sim,
    view,
    screen,
    state: s,
    timeScale: 1,
    paused: false,
    teleport(x, inside) {
      sim.debug.teleport(x, inside);
      view.snap();
    },
    setSand: sim.debug.setSand,
    setDark: sim.debug.setDark,
    giveLight: sim.debug.giveLight,
    carry: sim.debug.carry,
    notebook: toggleNotebook,
  });

  let last = null;
  let owed = 0;
  function frame(now) {
    try {
      const real = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!game.paused && !ui.isNotebookOpen()) {
        owed += real * game.timeScale;
        while (owed >= STEP) {
          sim.step(input.read(), STEP);
          owed -= STEP;
        }
      }
      view.render(s, real, screen.out, screen.w, screen.h);
      screen.show();
      ui.update(s);
      audio.update(s);
      if (now && document.getElementById('fail')) document.getElementById('fail').remove();
    } catch (err) {
      showFailure(err);
      return;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

try {
  // index.html?rooms opens the test rooms of step 1 in ROADMAP.md.
  if (new URLSearchParams(window.location.search).has('rooms')) startRooms(showFailure);
  else start();
} catch (err) {
  showFailure(err);
}
