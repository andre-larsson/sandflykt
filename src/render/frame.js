// The picture before the light: one palette number per pixel, and beside it which
// layer the pixel belongs to. Number 0 is transparent in all art.

export const LAYER = { sky: 0, sea: 1, far: 2, mid: 3, play: 4, figure: 5, front: 6, lit: 7, sunk: 8 };
export const LAYERS = 9;

// Order for the dithering, 0 to 15, in a 4x4 pattern.
export const BAYER = Uint8Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);

export function createFrame(w, h) {
  const pix = new Uint8Array(w * h);
  const lay = new Uint8Array(w * h);

  return {
    w,
    h,
    pix,
    lay,

    dot(x, y, c, layer) {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = y * w + x;
      pix[i] = c;
      lay[i] = layer;
    },

    rect(x, y, rw, rh, c, layer) {
      const x0 = Math.max(0, x);
      const x1 = Math.min(w, x + rw);
      const y1 = Math.min(h, y + rh);
      for (let yy = Math.max(0, y); yy < y1; yy++) {
        pix.fill(c, yy * w + x0, yy * w + x1);
        lay.fill(layer, yy * w + x0, yy * w + x1);
      }
    },

    // Draws a sprite with its top left corner at x, y.
    // lean: how many pixels the top row is pushed aside, for wind.
    // bottom: rows from this screen line down are left out.
    // mesh: 0 to 1, the share of pixels left out in a pattern, to see through it.
    blit(s, x, y, layer, flip = false, lean = 0, bottom = h, mesh = 0) {
      const { w: sw, h: sh, data } = s;
      const pad = Math.abs(lean);
      if (x >= w + pad || x + sw <= -pad || y >= h || y + sh <= 0) return;
      const r1 = Math.min(sh, h - y, bottom - y);
      for (let r = Math.max(0, -y); r < r1; r++) {
        const xx = lean ? x + Math.round((lean * (sh - r) * (sh - r)) / (sh * sh)) : x;
        const c0 = Math.max(0, -xx);
        const c1 = Math.min(sw, w - xx);
        let to = (y + r) * w + xx + c0;
        if (flip) {
          for (let c = c0, from = r * sw + sw - 1 - c0; c < c1; c++, from--, to++) {
            const v = data[from];
            if (v && (mesh === 0 || BAYER[(((y + r) & 3) << 2) | ((xx + c) & 3)] >= mesh * 16)) {
              pix[to] = v;
              lay[to] = layer;
            }
          }
        } else {
          for (let c = c0, from = r * sw + c0; c < c1; c++, from++, to++) {
            const v = data[from];
            if (v && (mesh === 0 || BAYER[(((y + r) & 3) << 2) | ((xx + c) & 3)] >= mesh * 16)) {
              pix[to] = v;
              lay[to] = layer;
            }
          }
        }
      }
    },
  };
}

// A bitmap of its own, for things that are put together once and shown often.
export function createBitmap(w, h) {
  const frame = createFrame(w, h);
  return { w, h, data: frame.pix, frame };
}

export const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
