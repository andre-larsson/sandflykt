// Keyboard and touch, reduced to held left/right/run/jump/interact plus a notebook toggle.
// Running is Shift, or a direction pressed twice quickly and held the second time.

const KEYS = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  KeyE: 'interact',
  Space: 'jump',
  ArrowUp: 'jump',
  KeyW: 'jump',
  ShiftLeft: 'run',
  ShiftRight: 'run',
};
const DOUBLE = 320; // ms between two presses that count as one double press

// keys: which key does what. The rooms use their own, with up, down and thrust.
export function createInput({ onFirstInput, onNotebook, isNotebookOpen, keys = KEYS }) {
  const held = new Set(); // sources: key codes and touch button names
  const down = { left: 0, right: 0, interact: 0, run: 0, jump: 0, up: 0, down: 0, thrust: 0 };
  const tapped = { interact: false, jump: false, thrust: false }; // presses shorter than one simulation step
  let last = { action: null, at: 0 }; // the latest press of a direction
  let dash = null; // the direction that was pressed twice, while it is held
  const shown = {}; // touch buttons by action, to show which one runs

  const show = () => {
    for (const [action, el] of Object.entries(shown)) el.classList.toggle('run', dash === action);
  };
  const press = (source, action) => {
    onFirstInput();
    if (held.has(source)) return;
    held.add(source);
    down[action] += 1;
    if (action in tapped) tapped[action] = true;
    if (action === 'left' || action === 'right') {
      const now = performance.now();
      if (last.action === action && now - last.at < DOUBLE) dash = action;
      else if (dash !== action) dash = null;
      last = { action, at: now };
      show();
    }
  };
  const release = (source, action) => {
    if (!held.delete(source)) return;
    down[action] -= 1;
    if (action === dash && down[action] === 0) {
      dash = null;
      show();
    }
  };
  const releaseAll = () => {
    held.clear();
    for (const action in down) down[action] = 0;
    for (const action in tapped) tapped[action] = false;
    dash = null;
    show();
  };

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyN' || e.code === 'Tab' || (e.code === 'Escape' && isNotebookOpen())) {
      e.preventDefault();
      onFirstInput();
      if (!e.repeat) onNotebook();
      return;
    }
    const action = keys[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    if (isNotebookOpen()) {
      if (action === 'interact') onNotebook();
      return;
    }
    press(e.code, action);
  });
  window.addEventListener('keyup', (e) => {
    const action = keys[e.code];
    if (!action) return;
    e.preventDefault();
    release(e.code, action);
  });
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => document.hidden && releaseAll());

  return {
    releaseAll,
    // Hooks a touch button to an action.
    button(el, action) {
      shown[action] = el;
      const end = (e) => {
        el.classList.remove('held');
        release(`touch-${action}-${e.pointerId}`, action);
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        el.classList.add('held');
        press(`touch-${action}-${e.pointerId}`, action);
      });
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('lostpointercapture', end);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    },
    // Read once per simulation step.
    read() {
      const input = {
        left: down.left > 0,
        right: down.right > 0,
        run: down.run > 0 || dash !== null,
        jump: down.jump > 0 || tapped.jump,
        interact: down.interact > 0 || tapped.interact,
        up: down.up > 0,
        down: down.down > 0,
        thrust: down.thrust > 0 || tapped.thrust,
      };
      for (const action in tapped) tapped[action] = false;
      return input;
    },
  };
}
