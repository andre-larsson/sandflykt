// Keyboard and touch, reduced to held left/right/interact plus a notebook toggle.

const KEYS = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  KeyE: 'interact',
  Space: 'interact',
};

export function createInput({ onFirstInput, onNotebook, isNotebookOpen }) {
  const held = new Set(); // sources: key codes and touch button names
  const down = { left: 0, right: 0, interact: 0 };
  let tapped = false; // an interact press shorter than one simulation step

  const press = (source, action) => {
    onFirstInput();
    if (held.has(source)) return;
    held.add(source);
    down[action] += 1;
    if (action === 'interact') tapped = true;
  };
  const release = (source, action) => {
    if (!held.delete(source)) return;
    down[action] -= 1;
  };
  const releaseAll = () => {
    held.clear();
    down.left = down.right = down.interact = 0;
    tapped = false;
  };

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyN' || e.code === 'Tab' || (e.code === 'Escape' && isNotebookOpen())) {
      e.preventDefault();
      onFirstInput();
      if (!e.repeat) onNotebook();
      return;
    }
    const action = KEYS[e.code];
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
    const action = KEYS[e.code];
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
      const input = { left: down.left > 0, right: down.right > 0, interact: down.interact > 0 || tapped };
      tapped = false;
      return input;
    },
  };
}
