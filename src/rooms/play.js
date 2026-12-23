// The page for the rooms: input, clock, picture, text and sound.

import { strings } from '../strings.js';
import { createInput } from '../input.js';
import { loadArt } from '../render/pack.js';
import { createScreen } from '../render/screen.js';
import { loadLetters } from '../ui.js';
import { createRooms } from './sim.js';
import { createSound } from './sound.js';
import { createRoomsView } from './view.js';

const STEP = 1 / 60;
const KEYS = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'jump',
  KeyX: 'thrust',
  KeyJ: 'thrust',
};

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function lineFor(s) {
  const { hint, message, done } = strings.rooms;
  if (s.phase === 'done') return done(clock(s.stats.time), clock(s.stats.time - (s.stats.roped ?? 0)), s.stats.grabs, s.stats.lost, s.stats.deaths);
  if (s.hint === 'shake') return hint.shake;
  if (s.message) return message[s.message.id];
  if (s.hint) return hint[s.hint];
  return '';
}

export function startRooms(showFailure) {
  loadLetters();
  const screen = createScreen();
  const art = loadArt();
  const sound = createSound();
  const line = Object.assign(document.createElement('div'), { id: 'line' });
  line.setAttribute('role', 'status');
  const words = Object.assign(document.createElement('div'), { id: 'words', className: 'layer' });
  words.append(line);
  document.body.append(words);
  const keyboard = !window.matchMedia('(pointer: coarse)').matches;

  let sim;
  let view;
  const game = (window.__game = { timeScale: 1, paused: false, runs: [] }); // runs: the stats of every round since the page was opened
  function begin() {
    sim = createRooms(undefined, Date.now() >>> 0);
    view = createRoomsView(art, sim.world);
    game.runs.push(sim.state.stats);
    Object.assign(game, { sim, view, screen, state: sim.state });
  }
  begin();

  const input = createInput({ keys: KEYS, onFirstInput: sound.start, onNotebook() {}, isNotebookOpen: () => false });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) begin();
  });

  let last = null;
  let owed = 0;
  let shown = null;
  function frame(now) {
    try {
      const real = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!game.paused) {
        owed += real * game.timeScale;
        while (owed >= STEP) {
          sim.step(input.read(), STEP);
          owed -= STEP;
        }
      }
      const s = sim.state;
      const events = s.events.splice(0);
      view.effects.happened(events);
      view.render(s, real, screen.out, screen.w, screen.h);
      screen.show();
      sound.update(s, events.map((e) => e.id), sim.world.rooms.find((r) => r.id === s.room).outside ? 1 : 0);
      const text = lineFor(s) || (keyboard ? '' : strings.rooms.keyboard);
      if (text !== shown) line.textContent = shown = text;
      if (now && document.getElementById('fail')) document.getElementById('fail').remove();
    } catch (err) {
      showFailure(err);
      return;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
