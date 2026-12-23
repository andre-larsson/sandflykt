// Sky, horizon and water. All drawn in code, in the numbers that light.js colours
// by the hour.

import { INK } from './light.js';
import { BAYER, LAYER, clamp, seeded } from './frame.js';

const hash = (a, b) => {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

export function createSky(strip, art) {
  let back = null;
  let w = 0;
  let horizon = 0;
  let stars = [];
  const rnd = seeded(77);
  // The four tones of the cloud art become the four that change with the hour.
  const tones = ['e6f4ee', 'c3b4ae', 'a99aa0', '839990'].map(art.ink);
  const banks = art.set('cloud').map((c) => ({ ...c, data: c.data.map((v) => (v ? INK.cloud + Math.max(0, tones.indexOf(v)) : 0)) }));
  const clouds = Array.from({ length: strip.sky.clouds }, (_, i) => ({
    art: banks[(i * 3 + 1) % banks.length],
    x: rnd() * 1500,
    y: 0.34 + 0.52 * rnd() ** 0.8,
    flip: rnd() < 0.5,
  }));

  function fit(frame, hy) {
    w = frame.w;
    horizon = hy;
    back = new Uint8Array(frame.w * frame.h);
    for (let y = 0, i = 0; y < frame.h; y++) {
      // The steps get closer together towards the horizon.
      const v = clamp(y / hy, 0, 1) ** 1.5 * 15;
      for (let x = 0; x < w; x++, i++) {
        const t = (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
        back[i] = INK.sky + Math.min(15, (v + t) | 0);
      }
    }
    const r = seeded(5);
    stars = Array.from({ length: strip.sky.stars }, () => [
      Math.floor(r() * w),
      Math.floor(r() ** 1.3 * hy * 0.8),
      r() * 6,
      r() < 0.12,
    ]);
  }

  return function drawSky(frame, lens, s) {
    if (!back || back.length !== frame.pix.length || w !== frame.w || horizon !== lens.horizon) fit(frame, lens.horizon);
    frame.pix.set(back);
    frame.lay.fill(LAYER.sky);
    if (s.dark > 0.5) {
      for (const [x, y, phase, big] of stars) {
        if (Math.sin(s.time * 0.8 + phase) < -0.93) continue;
        frame.dot(x, y, INK.star, LAYER.sky);
        if (big) frame.dot(x + 1, y, INK.star, LAYER.sky);
      }
    }
    const span = frame.w + 220;
    for (const c of clouds) {
      const x = c.x + s.time * 0.9 - lens.camX * 20 * 0.025;
      frame.blit(c.art, Math.round((((x % span) + span) % span) - 200), Math.round(c.y * lens.horizon) - c.art.h, LAYER.sky, c.flip);
    }
    island(frame, lens, s, strip.island);
  };
}

// Far land with a light on it.
function island(frame, lens, s, isle) {
  const cx = lens.x(isle.x, isle.factor);
  const hy = lens.horizon;
  for (let dx = -isle.half; dx <= isle.half; dx++) {
    const k = 1 - (dx / isle.half) ** 2;
    const top = Math.round(4.4 * k ** 0.7 + 0.7 * Math.sin(dx * 0.7));
    for (let y = 0; y < top; y++) frame.dot(cx + dx, hy - 1 - y, INK.land, LAYER.sky);
  }
  const ty = hy - 9;
  for (let y = ty; y < hy - 3; y++) frame.dot(cx + 3, y, INK.land, LAYER.sky);
  const t = s.time % isle.lighthouse.every;
  const on = isle.lighthouse.flashes.some((f) => t >= f && t < f + isle.lighthouse.length);
  if (!on) return;
  frame.rect(cx + 2, ty - 1, 3, 2, INK.glass, LAYER.lit);
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [-1, -1], [1, -1], [-4, 0], [4, 0], [0, -4], [-1, 1], [1, 1]])
    frame.dot(cx + 3 + dx, ty + dy, INK.glass + (Math.abs(dx) + Math.abs(dy) > 2 ? 2 : 1), LAYER.lit);
  // A broken streak on the water.
  for (let y = 1; y < 18; y++) if (hash(y, Math.floor(s.time * 6)) < 0.6 - y * 0.02) frame.rect(cx + 2 + (y % 3) - 1, hy + y, 2 + (y & 1), 1, INK.glass + 2, LAYER.lit);
}

// Water between two depths. Each screen row under the horizon is one depth: its
// factor says how fast the row slides past. Rows nearer than the playfield
// (factor over 1) lie in front of whoever stands in the water.
//
//   facing 'along': the coast runs away from the eye, crests run towards the horizon
//   facing 'sea':   the coast runs across the picture, crests lie along the rows
export function drawSea(frame, lens, strip, sand, time, from, to, bottom = frame.h) {
  const { w, pix, lay } = frame;
  const { horizon, eyePx } = lens;
  const y0 = Math.max(horizon + 1, Math.ceil(horizon + eyePx * from));
  const y1 = Math.min(bottom, Math.ceil(horizon + eyePx * to));
  const front = from >= 1;
  const mid = w >> 1;
  const swash = 0.9 * Math.sin(time * 0.7) + 0.35 * Math.sin(time * 1.13);
  for (let y = y0; y < y1; y++) {
    const f = (y - horizon) / eyePx;
    const k = 1 / (20 * f);
    const z = 23 * (1 / f - 1);
    const shore = strip.sea.shore(f) + swash * Math.min(1, f * 1.4) + 0.45 * Math.sin(z * 0.33) + 0.25 * Math.sin(z * 0.9 + 1);
    const far = clamp(1 - f / 0.5, 0, 1);
    const base = 2.2 + 3.4 * far;
    const sway = 1.2 * Math.sin(z * 0.12 + 0.6) + 0.5 * Math.sin(z * 0.41);
    const shift = Math.floor(lens.camX * 20 * f);
    const cellW = 7 + ((y * 5) % 6);
    const crestOn = clamp((f - 0.12) / 0.2, 0, 1);
    const edge = 2.5 / (20 * f); // width of the foam at the edge, in metres
    const jag = 0.35 * hash(Math.floor(z / 0.7), 5);
    const slide = shift + time * 5 * f;
    const patchRow = Math.floor((z + 40) / 1.9);
    let cell = NaN;
    let n = 0;
    let torn = 0;
    let crestNow = NaN;
    let height = 0;
    let patch = 0;
    for (let x = 0, i = y * w; x < w; x++, i++) {
      const wx = lens.camX + (x - mid) * k;
      if (wx < shore) {
        if (front) continue;
        // Open sand up to the water, where no land has been drawn yet, and over
        // the floor of the far wood where that reaches out under the beach.
        if (lay[i] !== LAYER.sky && lay[i] !== LAYER.sea && !(f > 0.2 && wx > strip.sea.open && strip.inks.includes(pix[i]))) continue;
        if (f < 0.17 && wx < shore - strip.sea.beach) {
          // Beyond the beach: the tops of the wood, far off.
          const n = hash((x + shift) >> 2, y);
          pix[i] = strip.inks[n < 0.3 ? 0 : n < 0.8 ? 1 : 2];
          lay[i] = LAYER.far;
          continue;
        }
        const wet = wx > shore - 2.2;
        pix[i] = sand(Math.floor(wx * 20 * Math.max(f, 0.3)), y * 2, wet);
        lay[i] = f < 0.45 ? LAYER.far : LAYER.mid;
        continue;
      }
      if (front && lay[i] === LAYER.figure && y - (horizon + eyePx) < 7) {
        lay[i] = LAYER.sunk;
        if (hash(x + (time * 3) | 0, y) > 0.12) continue;
      }
      const off = wx - shore;
      const th = (BAYER[((y & 3) << 2) | ((x + shift) & 3)] + 0.5) / 16;
      // Short level dashes, as in the mockup.
      const c = Math.floor((x + slide) / cellW);
      if (c !== cell) {
        cell = c;
        n = hash(c, y + (Math.floor(time * 0.9 + hash(c, y) * 4) << 9));
        torn = hash(c, 9);
      }
      let v = base + (n < 0.24 ? -1 : n > 0.8 ? 1 : 0);
      let foam = 0;
      if (strip.facing === 'along') {
        // Crests roll in towards the land and break when it gets shallow.
        // `behind` counts pixels out to sea from the crest: a crisp front, then
        // foam that tears up into dashes.
        const roll = (wx + sway + jag + time * 1.15) / 6.5;
        const crest = Math.floor(roll);
        const p = roll - crest;
        const behind = p * 130 * f;
        const broken = clamp(1.15 - off / 12, 0, 1);
        if (crest !== crestNow) {
          crestNow = crest;
          height = 0.5 + 0.8 * hash(crest, 3);
          patch = hash(patchRow, crest * 7 + 1);
        }
        const tall = crestOn * height * clamp(off / 3, 0.2, 1);
        if (p < 0.24) v += tall * 1.9 * (1 - p / 0.24);
        else if (p > 0.84) v -= tall * 1.7 * ((p - 0.84) / 0.16);
        if (crestOn > 0.25 && patch + 0.5 * (torn - 0.5) < 0.2 + 0.9 * broken) {
          if (behind < 1.2 + 2.2 * broken * f) foam = 1;
          else if (behind < 4 + 34 * broken * f && n > 0.42 + 0.5 * (behind / (4 + 34 * f))) foam = n > 0.86 ? 1 : n > 0.7 ? 2 : 3;
        }
      } else {
        const roll = (z * 0.16 + 0.8 * Math.sin(wx * 0.05)) % 1;
        if (roll > 0.8) v += 1.6;
        if (roll > 0.9 && n > 0.7) foam = 2;
      }
      if (off < edge * (1 + 0.8 * torn)) foam = 1;
      else if (off < edge * 3 && n > 0.6) foam = 2;
      pix[i] = foam ? INK.foam + foam - 1 : INK.sea + clamp((v + th) | 0, 0, 8);
      lay[i] = LAYER.sea;
    }
  }
}

