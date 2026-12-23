// The low-resolution picture and how it is fitted to the window.
//
// One native pixel is a whole number of device pixels. The number is chosen so
// that the shorter side of the window shows about 270 native pixels, so the
// player has nearly the same size on every screen. A wide window shows more of
// the coast, up to 640 pixels. A portrait window shows the picture at the top,
// at most 440 pixels high, and leaves the space under it to the text and the
// touch buttons.

const SHORT = 270; // native pixels wanted along the shorter side
const SHORT_MIN = 225;
const MAX_W = 640;
const MAX_H = 360;
const MAX_H_PORTRAIT = 440;
const UNDER = 215; // CSS pixels kept for text and buttons under a portrait picture

export function fit(cssW, cssH, dpr) {
  const dw = Math.max(1, Math.round(cssW * dpr));
  const dh = Math.max(1, Math.round(cssH * dpr));
  const short = Math.min(dw, dh);
  let scale = Math.round(short / SHORT);
  if (short / scale < SHORT_MIN) scale -= 1;
  // Too few device pixels for two per native pixel: only then a broken scale.
  if (scale < 2) scale = Math.max(1, short / SHORT);
  const w = Math.min(MAX_W, Math.ceil(dw / scale));
  const portrait = dh > dw * 1.1;
  let h = Math.min(MAX_H, Math.ceil(dh / scale));
  if (portrait) h = Math.min(MAX_H_PORTRAIT, Math.max(SHORT_MIN, Math.floor((dh - UNDER * dpr) / scale)));
  const left = Math.floor((dw - w * scale) / 2);
  const top = portrait ? 0 : Math.floor((dh - h * scale) / 2);
  return { w, h, scale, dpr, left: left / dpr, top: top / dpr, cssW: (w * scale) / dpr, cssH: (h * scale) / dpr, portrait };
}

export function createScreen() {
  const canvas = document.createElement('canvas');
  canvas.id = 'picture';
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('this browser cannot draw a 2D canvas');
  document.body.prepend(canvas);
  const screen = { canvas, w: 0, h: 0, out: null, show: null };

  function resize() {
    const f = fit(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
    if (f.w !== screen.w || f.h !== screen.h) {
      canvas.width = screen.w = f.w;
      canvas.height = screen.h = f.h;
      const image = ctx.createImageData(f.w, f.h);
      screen.out = new Uint32Array(image.data.buffer);
      screen.show = () => ctx.putImageData(image, 0, 0);
    }
    Object.assign(canvas.style, {
      left: `${f.left}px`,
      top: `${f.top}px`,
      width: `${f.cssW}px`,
      height: `${f.cssH}px`,
    });
    const root = document.documentElement.style;
    // One pixel of the lettering, in CSS pixels: whole device pixels, at least
    // 1.6 CSS pixels, so that capitals are at least 11 CSS pixels high.
    const letter = Math.max(Math.ceil(1.6 * f.dpr), Math.round(f.scale * 0.75)) / f.dpr;
    root.setProperty('--px', `${letter}px`);
    root.setProperty('--picture-h', `${f.top + f.cssH}px`);
    document.body.classList.toggle('below', f.portrait && window.innerHeight - f.cssH > 190);
  }
  window.addEventListener('resize', resize);
  resize();
  return screen;
}
