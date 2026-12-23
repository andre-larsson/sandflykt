// Text and overlays on top of the scene. Plain DOM.

import letters from './art/letters.woff?inline';
import { strings } from './strings.js';
import { RADIO } from './sim/tuning.js';

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const clamp01 = (v) => Math.min(1, Math.max(0, v));

const ICONS = {
  left: ['.......#...', '......##...', '.....##....', '....##.....', '...##......', '..##.......', '...##......', '....##.....', '.....##....', '......##...', '.......#...'],
  right: ['...#.......', '...##......', '....##.....', '.....##....', '......##...', '.......##..', '......##...', '.....##....', '....##.....', '...##......', '...#.......'],
  jump: ['...........', '...........', '.....#.....', '....###....', '...##.##...', '..##...##..', '.##.....##.', '##.......##', '...........', '...........', '...........'],
  interact: ['....#......', '...#.#.....', '...#.#.....', '...#.##.##.', '...#.#.#.##', '.#.#.....#.', '#.##.....#.', '#........#.', '.#.......#.', '..#.....#..', '...#####...'],
  notebook: ['.########..', '.#......##.', '.#.....###.', '.#.......#.', '.#.#####.#.', '.#.......#.', '.#.#####.#.', '.#.......#.', '.#.###...#.', '.#.......#.', '.#########.'],
};
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 11 11');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name].flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join(''));
  svg.append(path);
  return svg;
};

// The game's own letters. Without them the page falls back to a system font.
export function loadLetters() {
  if (!window.FontFace) return;
  const face = new FontFace('Letters', `url(${letters})`);
  document.fonts.add(face);
  face.load().catch((err) => console.warn('The letters did not load:', err));
}

function textOf(entry, ...args) {
  return typeof entry === 'function' ? entry(...args) : entry;
}

function lineFor(s) {
  if (s.radio.on) return strings.radio[RADIO[s.radio.line].id](s.sand);
  if (s.message) return textOf(strings.message[s.message.id], s.night);
  return '';
}

export function createUI() {
  loadLetters();
  const line = el('div', { id: 'line' });
  line.setAttribute('role', 'status');
  const prompt = el('div', { id: 'prompt' });
  const words = el('div', { id: 'words', className: 'layer' }, line, prompt);
  const ending = el('div', { id: 'ending', className: 'layer' });

  const button = (name, className = '') => {
    const b = el('button', { type: 'button', className, tabIndex: -1 }, icon(name));
    b.setAttribute('aria-label', strings.touch[name]);
    return b;
  };
  const buttons = {
    left: button('left'),
    right: button('right'),
    jump: button('jump'),
    interact: button('interact', 'act'),
    notebook: button('notebook', 'book'),
  };
  const touch = el(
    'div',
    { id: 'touch' },
    el('div', {}, buttons.left, buttons.right),
    el('div', {}, buttons.jump, buttons.interact),
    buttons.notebook,
  );

  const list = el('ol');
  const amber = el('footer');
  const close = el('button', { type: 'button', textContent: strings.notebook.close });
  const notebook = el(
    'div',
    { id: 'notebook', hidden: true },
    el('section', {}, el('header', {}, el('h1', { textContent: strings.notebook.title }), close), list, amber),
  );
  notebook.setAttribute('role', 'dialog');
  notebook.setAttribute('aria-label', strings.notebook.title);

  document.body.append(words, ending, touch, notebook);

  const coarse = window.matchMedia('(pointer: coarse)');
  const setTouch = (on) => document.body.classList.toggle('touch', on);
  setTouch(coarse.matches);
  coarse.addEventListener('change', () => setTouch(coarse.matches));
  // A laptop with a touch screen reports a fine pointer; a touch still counts.
  window.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && setTouch(true));

  let shownLine = null;
  let shownPrompt = null;

  return {
    buttons,
    close,
    isNotebookOpen: () => !notebook.hidden,
    toggleNotebook(s) {
      notebook.hidden = !notebook.hidden;
      if (notebook.hidden) return;
      const notes = s.notes.map((n) =>
        el(
          'li',
          {},
          el('span', { textContent: strings.notebook.night(n.night) }),
          el('div', { textContent: textOf(strings.note[n.id], n.amount, n.lost) }),
        ),
      );
      list.replaceChildren(...(notes.length ? notes : [el('div', { textContent: strings.notebook.empty })]));
      list.scrollTop = list.scrollHeight;
      amber.textContent = strings.notebook.amber(s.player.amber);
    },
    update(s) {
      const text = lineFor(s);
      if (text !== shownLine) line.textContent = shownLine = text;

      const label = s.prompt ? textOf(strings.prompt[s.prompt.id], s.prompt.amount) : '';
      if (label !== shownPrompt) {
        prompt.replaceChildren(...(label ? [el('kbd', { textContent: strings.key.interact }), label] : []));
        buttons.interact.classList.toggle('ready', !!label);
        shownPrompt = label;
      }

      if (s.phase === 'ended') {
        if (!ending.textContent) ending.textContent = strings.ending;
        ending.style.opacity = clamp01((s.phaseT - 5) / 3).toFixed(3);
        words.style.visibility = 'hidden';
        touch.style.visibility = 'hidden';
      }
    },
  };
}
