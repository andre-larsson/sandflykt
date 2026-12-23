// What is drawn on top of the picture, after the light, in its own colours.

import { BAYER, clamp } from './frame.js';

const rgba = (hex) => (0xff000000 | (parseInt(hex.slice(4, 6), 16) << 16) | (parseInt(hex.slice(2, 4), 16) << 8) | parseInt(hex.slice(0, 2), 16)) >>> 0;

// Outline, empty, then the upper and lower row of what is left, pale or red.
const BAR = {
  w: 24,
  h: 4,
  edge: rgba('14110f'),
  empty: rgba('2a2723'),
  left: [rgba('fff3d6'), rgba('dfb97f')],
  low: [rgba('e2664f'), rgba('c44b42')],
};

// Breath, over the player's head. It is only there while some is missing, and
// comes and goes in a pattern of dots.
export function createBreathBar() {
  let shown = 0;
  let full = 9;
  return {
    // x, y: the middle of the upper edge. breath: 0 to 1.
    draw(out, w, h, { x, y, breath, low, show }, dt) {
      full = breath < 1 ? 0 : full + dt;
      const goal = show && full < 0.5 ? 1 : 0;
      shown += clamp(goal - shown, -dt * 3, dt * 8);
      if (shown <= 0) return;
      const x0 = clamp(x - (BAR.w >> 1), 2, w - BAR.w - 2);
      const y0 = clamp(y, 2, h - BAR.h - 2);
      const left = Math.ceil((BAR.w - 2) * breath);
      const ink = low ? BAR.low : BAR.left;
      for (let r = 0; r < BAR.h; r++) {
        for (let c = 0; c < BAR.w; c++) {
          if (BAYER[((r & 3) << 2) | (c & 3)] >= shown * 16) continue;
          const rim = r === 0 || r === BAR.h - 1 || c === 0 || c === BAR.w - 1;
          out[(y0 + r) * w + x0 + c] = rim ? BAR.edge : c <= left ? ink[r - 1] : BAR.empty;
        }
      }
    },
  };
}

const HEART = ['.##..##.', '#oo##oo#', '#oloooo#', '#oooooo#', '.#oooo#.', '..#oo#..', '...##...'];
const HEART_INK = { '#': rgba('14110f'), o: rgba('c44b42'), l: rgba('f3c7a2') };
const HEART_GONE = { '#': rgba('14110f'), o: rgba('2a2723'), l: rgba('2a2723') };

export function drawHearts(out, w, h, left, all, x = 8, y = 8) {
  for (let i = 0; i < all; i++) {
    const ink = i < left ? HEART_INK : HEART_GONE;
    HEART.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const px = x + i * 10 + c;
        if (row[c] !== '.' && px < w && y + r < h) out[(y + r) * w + px] = ink[row[c]];
      }
    });
  }
}
