// The ground: the playfield's own, and the land behind it. All of it follows the
// simulation's height profile, so it changes with the sand.

import { groundHeight } from '../sim/terrain.js';
import { AMBER, PLACE } from '../sim/tuning.js';
import { BAYER, LAYER, clamp, createBitmap, seeded, smooth } from './frame.js';

export const PPM = 20; // native pixels per metre in the playfield
export const RIM = 3; // the ground's far edge is this much above the walking line

const DEEP = 460; // the ground is painted this many pixels down
const X0 = -24; // metres
const X1 = 216;
const mixTo = (a, b, k) => a + (b - a) * k;
const bayer = (x, y) => (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

// Smooth noise in 0..1, for patches of shade.
function noise2(seed) {
  const rnd = seeded(seed);
  const g = Float32Array.from({ length: 64 * 64 }, rnd);
  const at = (x, y) => g[((y & 63) << 6) | (x & 63)];
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
    return a + (b - a) * v;
  };
}

// The colour of open sand, from the sand tile. Used for the beach towards the horizon.
export function sandPainter(art) {
  const tile = art.tile('sand');
  const wet = art.shade('wet');
  return (u, v, isWet) => {
    const c = tile.data[(((v % tile.h) + tile.h) % tile.h) * tile.w + (((u % tile.w) + tile.w) % tile.w)];
    return isWet ? wet[c] : c;
  };
}

// ---- the land behind the playfield ----

// One layer of land with its trees, painted once per sand state.
export function paintLand(def, sand, art) {
  const f = def.factor;
  const s = PPM * f;
  const x0 = Math.round(def.from * s);
  const w = Math.round(def.to * s) - x0;
  const top = Math.round(26 * s); // row of height 0
  const deep = Math.round(70 + 95 * f);
  const bmp = createBitmap(w, top + deep);
  const { frame } = bmp;
  const rise = def.rise || 0;
  const drift = def.drift || 0;
  const height = (x) => {
    // It wanders a little from the profile the player walks on, but meets the shore.
    const y = groundHeight(clamp(x + drift * smooth(150, 125, x) * Math.sin(x * 0.05 + f * 9), -30, 215), sand);
    const h = rise ? y * 0.35 + rise * smooth(170, 120, x) : y;
    return h + (x < 150 ? 0.22 * Math.sin(x * 0.9 + f * 20) + 0.16 * Math.sin(x * 2.3) : 0);
  };
  const rowAt = (px) => top - Math.round(height((px + x0) / s) * s);

  const tile = { sand: art.tile('sand'), floor: art.tile('floor') };
  const dusk = art.shade('shade');
  const under = art.shade('deep');
  const wet = art.shade('wet');
  const n = noise2(3 + Math.round(f * 100));
  const row = def.row ? art.sprite(def.row) : null;

  // Trees behind the edge first, then the ground, then what grows on it.
  if (row) {
    for (let x = -10, i = 0; x < w; x += row.w - 6, i++) {
      const end = Math.min(w, x + row.w);
      for (let c = Math.max(0, x); c < end; c++) {
        const wx = (c + x0) / s;
        // The wood thins out and gets lower towards the shore.
        const low = Math.round(row.h * smooth(def.to - 80, def.to, wx));
        const base = rowAt(c) + 2 + low;
        let below = false;
        for (let r = 0; r < row.h; r++) {
          let v = row.data[r * row.w + (i & 1 ? row.w - 1 - (c - x) : c - x)];
          // Between the trunks it is dark, not sky.
          if (v) below = true;
          else if (below) v = art.gloom[(r >> 2) & 1];
          const y = base - row.h + r;
          if (v && y >= 0 && y < rowAt(c) + 2) frame.pix[y * w + c] = v;
        }
      }
    }
  }
  if (def.pines) plant(def.pines, (sprite, x, flip) => stand(frame, sprite, Math.round(x * s) - x0, rowAt, 3, flip), art);

  for (let px = 0; px < w; px++) {
    const wx = (px + x0) / s;
    const y0 = Math.max(0, rowAt(px));
    if (height(wx) < 0) continue;
    const wood = 1 - (def.cover === 'wood' ? smooth(120, 132, wx) : smooth(72, 86, wx));
    const steep = height(wx + 0.6) - height(wx - 0.6);
    // Near the shore only the edge is painted. The sand below it is drawn row by
    // row with the water (see sea.js), so that it runs along the coast.
    const end = Math.min(bmp.h, y0 + Math.round(mixTo(deep + 40, 5, def.cover === 'wood' ? smooth(110, 122, wx) : smooth(118, 140, wx))));
    for (let y = y0; y < end; y++) {
      const d = y - y0;
      const th = bayer(px, y);
      const t = wood > th * 0.9 + 0.05 ? tile.floor : tile.sand;
      let c = t.data[((d * 2 + 7) % t.h) * t.w + ((((px + x0) * 2) % t.w) + t.w) % t.w];
      // Far off the wood floor is only a dark tone with some life in it.
      if (t === tile.floor) c = f < 0.5 ? art.gloom[n(px / 5, d / 2) > 0.62 ? 2 : n(px / 13, d / 3) > 0.5 ? 1 : 0] : under[c];
      if (t === tile.sand) {
        const lit = n(px / 34, d / 9) + clamp(-steep * 0.4, -0.12, 0.14) - d / 160 + 0.22 * smooth(126, 140, wx);
        if (d > 1 && lit < 0.42 + 0.16 * th) c = dusk[c];
        if (smooth(154.6, 157.4, wx + d / s) > th) c = wet[c];
      }
      frame.pix[y * w + px] = d === 0 && t === tile.sand && wx < 156 ? art.rimSand : c;
    }
  }

  for (const p of def.props || []) {
    const sprite = art.sprite(p.art);
    const cx = Math.round(p.x * s) - x0;
    frame.blit(sprite, cx - (sprite.w >> 1), rowAt(cx) - sprite.h + p.sink, 0, p.flip);
  }
  if (def.tufts) {
    const small = art.set('tuft').filter((t) => t.w < 20 + 24 * f);
    const rnd = seeded(def.tufts.seed * 91);
    plant({ ...def.tufts, sprites: small }, (sprite, x, flip) => {
      const d = rnd() < 0.55 ? 0 : Math.round(rnd() * 60 * f);
      stand(frame, sprite, Math.round(x * s) - x0, rowAt, 2 + d, flip);
    }, art);
  }
  return { factor: f, x0, top, w: bmp.w, h: bmp.h, data: bmp.data, layer: LAYER[def.layer] };
}

function stand(frame, sprite, cx, rowAt, sink, flip) {
  const y = rowAt(clamp(cx, 0, frame.w - 1));
  frame.blit(sprite, cx - (flip ? sprite.w - 1 - sprite.ax : sprite.ax), y - sprite.h + sink, 0, flip);
}

// Walks along a stretch and sets one sprite after the other, in an order that
// only depends on the seed.
export function plant(def, put, art) {
  const rnd = seeded(def.seed * 7919);
  for (let i = 0; i < 6; i++) rnd();
  const sprites = def.sprites || art.set(def.art);
  let last = -1;
  for (let x = def.from + rnd() * def.gap[0]; x < def.to; ) {
    let i = Math.floor(rnd() * sprites.length);
    if (i === last) i = (i + 1) % sprites.length;
    last = i;
    const flip = rnd() < (def.flip === undefined ? 0.4 : def.flip);
    const thin = def.thinFrom !== undefined && x > def.thinFrom ? smooth(def.thinFrom, def.to, x) : 0;
    if (rnd() >= thin * 0.8) put(sprites[i], x, flip, rnd());
    x += (def.gap[0] + rnd() * (def.gap[1] - def.gap[0])) * (1 + thin);
  }
}

// ---- the playfield ----

export function createGround(sand, art) {
  const n = (X1 - X0) * PPM;
  const start = X0 * PPM;
  // Height of the walking line above sea level, in pixels, for every pixel along.
  const line = new Int16Array(n);
  for (let i = 0; i < n; i++) line[i] = Math.round(groundHeight((i + start) / PPM, sand) * PPM);
  const at = (px) => line[clamp(px - start, 0, n - 1)];
  const steep = (px) => (at(px + 8) - at(px - 8)) / 16;

  const tile = { sand: art.tile('sand'), floor: art.tile('floor'), grass: art.tile('grass'), earth: art.tile('earth') };
  const shade = art.shade('shade');
  const wet = art.shade('wet');
  const deepShade = art.shade('deep');
  const patch = noise2(19);
  const rough = noise2(8);

  const plants = layPlants(sand, at, steep, art);

  // The ground's own colours from the surface down, worked out a column at a
  // time when the column first comes into sight.
  const columns = [new Map(), new Map()];
  function columnAt(px, inside) {
    const known = columns[inside ? 1 : 0];
    let column = known.get(px);
    if (!column) known.set(px, (column = paintColumn(px, inside)));
    return column;
  }

  function paintColumn(px, inside) {
    const out = new Uint8Array(DEEP);
    const wx = px / PPM;
    const slope = Math.abs(steep(px));
    const woodness = smooth(PLACE.pinesEast + 9, PLACE.pinesEast - 1, wx);
    const yard = smooth(PLACE.pinesWest + 1, PLACE.wallX - 0.5, wx);
    const beach = smooth(PLACE.duneEast - 6, PLACE.duneEast + 8, wx);
    for (let d = 0; d < DEEP; d++) {
      const th = bayer(px, d - at(px));
      let t = tile.sand;
      if (inside && d > 5) t = tile.earth;
      else if (yard > 0 || woodness > 0) {
        const r = 0.75 * rough(px / 9, d / 6) + 0.25 * th;
        if (yard > r) t = tile.grass;
        else if (woodness > r) t = tile.floor;
      }
      let c = t.data[(d % t.h) * t.w + (((px % t.w) + t.w) % t.w)];
      if (t === tile.sand) {
        // Honey sand where the slope faces up, violet shade under the brow, in
        // long patches that lie with the slope.
        const lit = patch(px / 74 - d / 60, d / 17 + px / 210) + 0.34 - d / 150 - slope * 0.34 + (d < 9 ? 0.4 : 0) + beach * 0.16;
        if (lit < 0.46 + 0.14 * th) c = shade[c];
        if (lit < 0.16 + 0.14 * th) c = shade[c];
      } else if (t === tile.earth) {
        if (d < 14 && th > d / 14) c = shade[c];
      } else if (d > 26 && patch(px / 60, d / 20) < 0.4 + 0.12 * th) c = deepShade[c];
      if (d === 0) c = t === tile.sand ? art.rimSand : t === tile.grass ? art.rimGrass : t === tile.earth ? c : art.rimFloor[(px >> 1) % art.rimFloor.length];
      else if (d === 1 && t === tile.sand) c = th > 0.5 ? art.rimSand : art.rimSand2;
      out[d] = c;
    }
    return out;
  }

  return {
    at,
    plants,

    // The lowest row where the ground begins. Nothing behind it shows below that.
    lowest(frame, lens) {
      const zero = lens.horizon + lens.eyePx;
      let y = 0;
      for (let x = 0; x < frame.w; x++) y = Math.max(y, Math.min(zero + 8, zero - at(lens.camPx + x - (frame.w >> 1))));
      return Math.min(frame.h, y + 2);
    },

    // Fills everything below the surface. cut: the dune is opened up, and shows
    // its inside instead of its slope.
    draw(frame, lens, cut) {
      const { w, h, pix, lay } = frame;
      const mid = w >> 1;
      const zero = lens.horizon + lens.eyePx;
      for (let x = 0; x < w; x++) {
        const px = lens.camPx + x - mid;
        const wx = px / PPM;
        // At the water's edge the ground lies flat with the water.
        const surface = zero - at(px) - Math.min(RIM, Math.max(0, at(px) >> 1));
        const y0 = Math.max(0, surface);
        if (y0 >= h) continue;
        const inside = cut && wx > PLACE.duneWest - 3 && wx < PLACE.duneEast;
        const column = columnAt(px, inside);
        let i = y0 * w + x;
        for (let y = y0; y < h; y++, i += w) {
          pix[i] = column[Math.min(DEEP - 1, y - surface)];
          lay[i] = LAYER.play;
        }
        if (wx < 140) continue;
        // The ground comes towards the eye below the walking line, so the wet
        // sand runs along the water's edge there and not straight down.
        const over = Math.max(30, lens.eyePx - at(px));
        i = y0 * w + x;
        for (let y = y0; y < h; y++, i += w) {
          const d = y - surface;
          const near = lens.camX + (wx - lens.camX) / (1 + d / over);
          if (near < PLACE.shoreX - 5.2) continue;
          if (smooth(PLACE.shoreX - 4.6, PLACE.shoreX - 2.4, near + 0.9 * (rough(px / 30, d / 14) - 0.5)) > bayer(px, y)) pix[i] = wet[pix[i]];
        }
      }
    },
  };
}

// What grows on the playfield. depth: pixels below the ground's far edge. Plants
// at depth 0 stand behind the player, the others in front of the feet.
function layPlants(sand, at, steep, art) {
  const list = [];
  const rnd = seeded(sand * 131 + 9);
  for (let i = 0; i < 9; i++) rnd();
  const amber = AMBER[sand];
  // Things that must stay in sight.
  const kept = [
    ...amber.map((x) => [x - 0.7, x + 0.7]),
    [PLACE.radioX - 1.6, PLACE.radioX + 1.6],
    [PLACE.restX - 1.2, PLACE.restX + 1.2],
    [PLACE.graveX - 1.6, PLACE.wallX + 1.4],
    ...(sand === 2 ? [[110.6, 115]] : []),
  ];
  const free = (x) => kept.every(([a, b]) => x < a || x > b);

  const put = (sprite, x, depth, flip) => {
    const px = Math.round(x * PPM);
    list.push({ sprite, px, depth, flip, y: at(px) - depth, sway: sprite.sway || 0, phase: rnd() * 6 });
  };
  const strew = (names, from, to, gap, depths, chance = () => 1) => {
    const sprites = names.flatMap((n) => art.set(n));
    let last = -1;
    for (let x = from + rnd() * gap; x < to; x += gap * (0.45 + rnd() * 1.1)) {
      let i = Math.floor(rnd() * sprites.length);
      if (i === last) i = (i + 1) % sprites.length;
      last = i;
      const sprite = sprites[i];
      const depth = Math.round(depths[0] + rnd() * (depths[1] - depths[0]));
      const flip = rnd() < 0.35;
      if (rnd() > chance(x, depth)) continue;
      const px = Math.round(x * PPM);
      const half = sprite.w / PPM / 2;
      // Behind the player anything goes, away from doors and finds. In front of
      // the feet a plant may not reach higher than the ankles.
      if (depth < 5 ? !(free(x) && free(x - half) && free(x + half)) : sprite.h > depth + 3) continue;
      if (Math.abs(steep(px)) > 1.0 && sprite.w > 26) continue;
      put(sprite, x, depth, flip);
    }
  };

  // The wood: lichen, heather, moss, fallen branches.
  strew(['heath'], 17, 86, 1.5, [0, 2]);
  strew(['litter'], 20, 82, 5.5, [0, 2]);
  strew(['heath'], 16, 88, 0.4, [10, 200]);
  strew(['litter'], 20, 84, 4, [34, 200]);
  // Kyrkogård: hardly anything.
  strew(['heath'], -20, 15, 1.7, [16, 200], () => 0.6);
  strew(['tuft'], -20, 16, 1.6, [22, 200], () => 0.5);
  strew(['grave'], -20, 13, 2.1, [44, 52]);
  strew(['grave'], -20, 13, 2.4, [92, 100]);
  strew(['grave'], -20, 13, 2.4, [146, 154]);
  // The dune: marram, thick on the brow and in lines down the slope.
  const lines = (x, d) => 0.35 + 0.65 * (Math.sin(x * 0.55 + d * 0.045) > -0.1 ? 1 : 0);
  strew(['tuft'], 79, 129, 0.95, [0, 2], (x) => (Math.abs(steep(Math.round(x * PPM))) > 1.15 ? 0.25 : 0.95));
  strew(['tuft'], 80, 131, 0.3, [9, 210], lines);
  strew(['heath'], 82, 96, 2, [12, 180]);
  strew(['heath'], 116, 128, 3, [18, 180]);
  strew(['shrub'], 84, 126, 13, [0, 2]);
  // Round the ålabod and down the beach it thins out.
  strew(['tuft'], 129, 153, 2.1, [0, 2], (x) => 1 - 0.8 * smooth(144, 153, x));
  strew(['tuft'], 129, 153, 0.55, [12, 210], (x, d) => (1 - 0.92 * smooth(136, 153, x)) * lines(x, d));
  strew(['beach'], 146.5, 159, 3.1, [0, 3]);
  strew(['wrack'], 130, 158, 2.4, [18, 180]);

  // Roots where the wind has torn the brow open: a few, high up on the steep side.
  for (let x = 84; x < 124; x += 0.5) {
    const s = steep(Math.round(x * PPM));
    if (Math.abs(s) < 0.8 || at(Math.round(x * PPM)) < 6.4 * PPM) continue;
    const roots = art.set('roots');
    put(roots[Math.floor(rnd() * roots.length)], x, 24 + Math.round(rnd() * 26), rnd() < 0.5);
    x += 3 + rnd() * 2;
  }
  list.sort((a, b) => a.depth - b.depth);
  return list;
}

export function drawPlants(frame, lens, ground, time, behind, cut) {
  const zero = lens.horizon + lens.eyePx;
  const mid = frame.w >> 1;
  for (const p of ground.plants) {
    if (p.depth < 5 !== behind) continue;
    const { sprite } = p;
    const x = p.px - lens.camPx + mid - (p.flip ? sprite.w - 1 - sprite.ax : sprite.ax);
    if (x > frame.w + 4 || x + sprite.w < -4) continue;
    if (cut && p.depth > 4 && p.px > (PLACE.duneWest - 3) * PPM && p.px < PLACE.duneEast * PPM) continue;
    // Gusts travel over the grass. One pixel at a time, never smoothly.
    const lean = p.sway ? Math.round(p.sway * (Math.sin(time * 1.3 + p.px * 0.012 + p.phase * 0.3) + 0.6 * Math.sin(time * 2.9 + p.phase))) : 0;
    const base = p.depth < 5 ? RIM - 2 : RIM + 1;
    frame.blit(sprite, x, zero - p.y - sprite.h - RIM + base, LAYER.play, p.flip, lean);
  }
}
