// Takes the light away. The scene is drawn in daylight colours as palette numbers;
// this file decides what colour each number has, for each layer, at each step of
// darkness and lamplight. Between two steps the pixels are dithered in a 4x4 pattern.

import { BAYER, LAYER, LAYERS, clamp, seeded, smooth } from './frame.js';

export const DARK_STEPS = 10; // steps of evening light, 0 is almost nothing
export const LAMP_STEPS = 6; // steps of lamplight, 0 is none
const COLOURS = 128;

// Palette numbers above the art's own colours. These have no fixed colour: sky,
// sea, cloud and lamp change with the hour.
export const INK = {
  sky: 90, // 16 steps, top to horizon
  cloud: 106, // 4 steps, light to dark
  star: 110,
  land: 111, // land on the horizon
  sea: 112, // 9 steps, dark to light
  foam: 121, // 3 steps
  glass: 124, // 4 steps, bright to dark
};
const SKY_STEPS = 16;

// Colours by the hour, at darkness 0.3 (the first evening begins), 0.65 and 1.
const HOURS = [
  {
    at: 0.3,
    sky: [[34, 74, 98], [62, 112, 130], [120, 150, 148], [196, 166, 130]],
    skySea: [[34, 72, 100], [62, 104, 128], [116, 132, 146], [164, 146, 148]],
    cloud: [[214, 158, 128], [150, 124, 126], [104, 106, 122], [76, 92, 112]],
    shade: [0.42, 0.5, 0.64],
    lit: [0.86, 0.73, 0.62],
    grey: 0.06,
    lift: [6, 10, 18],
    sea: [[24, 52, 68], [120, 148, 150]],
    foam: [208, 206, 192],
    mist: [150, 152, 152],
    star: 0,
  },
  {
    at: 0.65,
    sky: [[18, 34, 62], [30, 56, 84], [52, 80, 100], [104, 104, 108]],
    skySea: [[18, 34, 62], [30, 54, 82], [50, 72, 96], [76, 86, 106]],
    cloud: [[88, 92, 110], [60, 72, 94], [44, 58, 82], [34, 48, 72]],
    shade: [0.28, 0.36, 0.52],
    lit: [0.5, 0.5, 0.56],
    grey: 0.25,
    lift: [5, 9, 18],
    sea: [[14, 30, 46], [74, 98, 112]],
    foam: [148, 164, 170],
    mist: [84, 98, 110],
    star: 0.35,
  },
  {
    at: 1,
    sky: [[10, 15, 31], [15, 24, 44], [23, 37, 58], [38, 55, 73]],
    skySea: [[10, 15, 31], [15, 25, 46], [25, 41, 63], [42, 61, 80]],
    cloud: [[42, 56, 78], [32, 45, 67], [25, 37, 58], [19, 30, 50]],
    shade: [0.2, 0.28, 0.41],
    lit: [0.41, 0.49, 0.57],
    grey: 0.36,
    lift: [4, 8, 16],
    sea: [[9, 19, 33], [46, 68, 86]],
    foam: [108, 130, 142],
    mist: [58, 76, 92],
    star: 0.8,
  },
];

// What each layer takes from the air between it and the eye, and from a lamp.
// Clothes and skin keep more of their own colour in the dark than sand does, so
// that a red jacket is still a red jacket.
const FIGURE_SHADE = [0.34, 0.33, 0.4];
const FIGURE_LIT = [0.58, 0.58, 0.62];
const HAZE = { [LAYER.far]: 0.42, [LAYER.mid]: 0.18 };
const LAMP_REACH = { [LAYER.sky]: 0, [LAYER.sea]: 0.35, [LAYER.far]: 0, [LAYER.mid]: 0.32, [LAYER.front]: 0.25, [LAYER.lit]: 0 };
// How much of the drifting mist lies in front of each layer.
const MISTY = [0.45, 0.95, 1, 0.85, 0.3, 0.12, 0, 0, 0.3];
const LAMP = [1.0, 0.76, 0.46];
const GLASS = [[255, 226, 150], [244, 184, 92], [206, 132, 58], [132, 78, 40]];

const mix = (a, b, k) => a + (b - a) * k;
const mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

function hourAt(dark) {
  const d = clamp(dark, HOURS[0].at, 1);
  const i = d < HOURS[1].at ? 0 : 1;
  const [a, b] = [HOURS[i], HOURS[i + 1]];
  const k = (d - a.at) / (b.at - a.at);
  const blend = (x, y) => (Array.isArray(x) ? x.map((v, j) => blend(v, y[j])) : mix(x, y, k));
  return Object.fromEntries(Object.keys(a).map((key) => [key, blend(a[key], b[key])]));
}

const rgb = (c) =>
  ((255 << 24) | (clamp(Math.round(c[2]), 0, 255) << 16) | (clamp(Math.round(c[1]), 0, 255) << 8) | clamp(Math.round(c[0]), 0, 255)) >>> 0;

function ramp(stops, k) {
  const p = clamp(k, 0, 1) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(p));
  return mix3(stops[i], stops[i + 1], p - i);
}

// Long flat banks of mist, as one repeating patch of soft noise.
const BANK_W = 256;
const BANK_H = 64;
function mistBanks() {
  const rnd = seeded(21);
  const gw = 8;
  const gh = 8;
  const g = Array.from({ length: gw * gh }, rnd);
  const at = (x, y) => g[(((y % gh) + gh) % gh) * gw + (((x % gw) + gw) % gw)];
  const out = new Float32Array(BANK_W * BANK_H);
  for (let y = 0; y < BANK_H; y++) {
    for (let x = 0; x < BANK_W; x++) {
      const u = (x / BANK_W) * gw;
      const v = (y / BANK_H) * gh;
      const [a, b] = [Math.floor(u), Math.floor(v)];
      const [fx, fy] = [smooth(0, 1, u - a), smooth(0, 1, v - b)];
      const top = mix(at(a, b), at(a + 1, b), fx);
      const low = mix(at(a, b + 1), at(a + 1, b + 1), fx);
      out[y * BANK_W + x] = mix(top, low, fy);
    }
  }
  return out;
}

export function createLight(palette) {
  const day = [];
  for (let i = 0; i < palette.length / 3; i++) day.push([palette[i * 3], palette[i * 3 + 1], palette[i * 3 + 2]]);

  const table = new Uint32Array(LAYERS * DARK_STEPS * LAMP_STEPS * COLOURS);
  let made = '';
  let mist = 0;

  // hour: darkness 0..1. sea: 0 inland, 1 at the shore; the last light is inland.
  function make(hour, sea) {
    const h = hourAt(hour);
    const sky = h.sky.map((c, i) => mix3(c, h.skySea[i], sea));
    const haze = ramp(sky, 0.8);
    mist = rgb(mix3(h.mist, haze, 0.25));

    // Open-air colours before any darkness, one list per number.
    const own = new Array(COLOURS).fill(null);
    for (let i = 0; i < SKY_STEPS; i++) own[INK.sky + i] = ramp(sky, i / (SKY_STEPS - 1));
    h.cloud.forEach((c, i) => (own[INK.cloud + i] = mix3(c, ramp(sky, 0.6), 0.25)));
    own[INK.star] = mix3(ramp(sky, 0.2), [214, 222, 232], h.star);
    own[INK.land] = mix3(ramp(sky, 1), h.sea[0], 0.55);
    for (let i = 0; i < 9; i++) own[INK.sea + i] = mix3(h.sea[0], h.sea[1], (i / 8) ** 1.15);
    for (let i = 0; i < 3; i++) own[INK.foam + i] = mix3(h.foam, h.sea[1], i * 0.36);

    for (let c = 1; c < COLOURS; c++) {
      const isGlass = c >= INK.glass;
      const base = isGlass ? GLASS[c - INK.glass] : own[c] || day[c];
      if (!base) continue;
      let open = base;
      if (!own[c] && !isGlass) {
        const lum = (0.3 * base[0] + 0.59 * base[1] + 0.11 * base[2]) / 255;
        const k = smooth(0.1, 0.85, lum);
        open = base.map((v, i) => mix(v, lum * 255, h.grey) * mix(h.shade[i], h.lit[i], k) + h.lift[i]);
      }
      for (let layer = 0; layer < LAYERS; layer++) {
        let hazy = own[c] ? open : mix3(open, haze, (HAZE[layer] || 0) * (0.8 + 0.4 * sea));
        if (layer === LAYER.figure && !own[c] && !isGlass) {
          const lum = (0.3 * base[0] + 0.59 * base[1] + 0.11 * base[2]) / 255;
          const k = smooth(0.1, 0.85, lum);
          const kept = base.map((v, i) => mix(v, lum * 255, 0.16) * mix(FIGURE_SHADE[i], FIGURE_LIT[i], k) + h.lift[i]);
          // At dusk the grade alone would turn the jacket brown and the trousers bright blue.
          const grey = 0.3 * hazy[0] + 0.59 * hazy[1] + 0.11 * hazy[2];
          const warm = base[0] > base[2] * 1.15;
          const evening = hazy.map((v) => Math.max(0, mix(grey, v, warm ? 1.45 : 0.7)) * (warm ? 1.2 : 0.95));
          hazy = mix3(evening, kept, smooth(0.35, 0.9, hour));
        }
        const reach = LAMP_REACH[layer] === undefined ? 1 : LAMP_REACH[layer];
        for (let a = 0; a < DARK_STEPS; a++) {
          const dim = 0.13 + 0.87 * (a / (DARK_STEPS - 1)) ** 1.1;
          const at = ((layer * DARK_STEPS + a) * LAMP_STEPS) * COLOURS + c;
          for (let w = 0; w < LAMP_STEPS; w++) {
            const glow = (w / (LAMP_STEPS - 1)) * reach;
            let out;
            if (layer === LAYER.lit) out = base;
            else if (layer === LAYER.sunk) out = mix3(hazy, own[INK.sea + 1], 0.72).map((v) => v * dim);
            else out = hazy.map((v, i) => Math.max(v * dim, 0) + Math.max(0, base[i] * LAMP[i] - v * dim * 0.5) * glow * (own[c] ? 0.35 : 0.92));
            table[at + w * COLOURS] = rgb(out);
          }
        }
      }
    }
  }

  let lamp = new Float32Array(0);
  let across = [];
  const banks = mistBanks();

  return {
    // frame: palette numbers and layers. out: the picture, one RGBA number per pixel.
    // light, all in screen pixels:
    //   hour, sea      see `make`
    //   lamps          [{ x, y, r, flat, power, walls }], walls: [x0, y0, x1, y1] that stop the light
    //   open(layer, x) how much evening light a column of a layer gets, 0..1
    //   below(y)       the same for the depth of the ground
    //   narrow, sight  how strongly, and how far out, the view closes round eyeX, eyeY
    //   fog            { near, amount, top, low, bottom, drift } or null
    //   fade           0 clear, 1 black
    //   ox, oy         keeps the dither pattern still against the ground
    //   ox0            how far the mist has slid past
    apply(frame, out, light) {
      const { w, h, pix, lay } = frame;
      const key = `${Math.round(light.hour * 90)}/${Math.round(light.sea * 24)}`;
      if (key !== made) {
        make(light.hour, light.sea);
        made = key;
      }
      if (lamp.length !== w * h) lamp = new Float32Array(w * h);
      else lamp.fill(0);
      for (const l of light.lamps) {
        const [wallL, wallT, wallR, wallB] = l.walls || [0, 0, w - 1, h - 1];
        const x0 = Math.max(0, wallL, Math.floor(l.x - l.r));
        const x1 = Math.min(w - 1, wallR, Math.ceil(l.x + l.r));
        const ry = l.r * l.flat;
        const y0 = Math.max(0, wallT, Math.floor(l.y - ry));
        const y1 = Math.min(h - 1, wallB, Math.ceil(l.y + ry));
        for (let y = y0; y <= y1; y++) {
          const dy = (y - l.y) / ry;
          for (let x = x0; x <= x1; x++) {
            const dx = (x - l.x) / l.r;
            const d = dx * dx + dy * dy;
            if (d < 1) lamp[y * w + x] += l.power * 1.12 * (1 - Math.sqrt(d)) ** 1.15;
          }
        }
      }

      // Open light per column and layer, given by the place in the world.
      if (across.length !== LAYERS || across[0].length !== w) across = Array.from({ length: LAYERS }, () => new Float32Array(w));
      for (let l = 0; l < LAYERS; l++) for (let x = 0; x < w; x++) {
        const a = light.open(l, x) * (DARK_STEPS - 1);
        across[l][x] = l === LAYER.sky ? Math.round(a) : a;
      }

      const { ox, oy, ox0, eyeX, eyeY, narrow, below, fog, fade } = light;
      const inner = light.sight * light.sight;
      const drift = fog ? Math.floor(fog.drift * 3.2) : 0;
      const mr = mist & 255;
      const mg = (mist >>> 8) & 255;
      const mb = (mist >>> 16) & 255;
      for (let y = 0, i = 0; y < h; y++) {
        const bay = ((y + oy) & 3) << 2;
        const sink = below(y);
        const dy = y - eyeY;
        const band = fog ? 3.1 * fog.amount * smooth(fog.top, fog.low, y) * (1 - smooth(fog.low, fog.bottom, y)) : 0;
        const bank = (Math.floor(y / 1.3) & (BANK_H - 1)) * BANK_W;
        for (let x = 0; x < w; x++, i++) {
          const l = lay[i];
          const th = (BAYER[bay | ((x + ox) & 3)] + 0.5) / 16;
          let a = across[l][x];
          if (l === LAYER.play || l === LAYER.front) a *= sink;
          let glow = lamp[i];
          if (narrow > 0) {
            const dx = x - eyeX;
            const d = (dx * dx + dy * dy * 1.7) / inner;
            const k = 1 - narrow * (d > 1.6 ? 1 : d < 0.12 ? 0 : (d - 0.12) / 1.48);
            a *= k;
            glow *= k;
          }
          // Only the middle of each step is dithered, so that even light stays flat.
          a = (a + 0.5 + (th - 0.5) * 0.6) | 0;
          let g = (glow * (LAMP_STEPS - 1) + th) | 0;
          if (g > LAMP_STEPS - 1) g = LAMP_STEPS - 1;
          if (a > DARK_STEPS - 1) a = DARK_STEPS - 1;
          let v = table[((l * DARK_STEPS + a) * LAMP_STEPS + g) * COLOURS + pix[i]];
          if (band > 0.05 && MISTY[l] > 0) {
            const thick = band * MISTY[l] * clampMist(fog.near + (x / w - 0.5) * 0.5 - 0.3) * banks[bank + ((x + ox0 + drift) & (BANK_W - 1))];
            const n = Math.min(3, (thick + th) | 0);
            if (n > 0) {
              // One, two or three quarters of the way to the colour of the mist.
              const m = 4 - n;
              v = (0xff000000 | (((((v >>> 16) & 255) * m + mb * n) >> 2) << 16) | (((((v >>> 8) & 255) * m + mg * n) >> 2) << 8) | (((v & 255) * m + mr * n) >> 2)) >>> 0;
            }
          }
          if (fade > 0) {
            const n = Math.max(0, 4 - ((fade * 4 + th) | 0));
            v = (0xff000000 | (((((v >>> 16) & 255) * n) >> 2) << 16) | (((((v >>> 8) & 255) * n) >> 2) << 8) | (((v & 255) * n) >> 2)) >>> 0;
          }
          out[i] = v;
        }
      }
    },
  };
}

const clampMist = (v) => (v < 0 ? 0 : v > 0.7 ? 1 : v / 0.7);
