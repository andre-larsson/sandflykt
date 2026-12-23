// Reads the simulation state and draws it. Never changes it.

import { BREATH, BUNKER, PLACE, TIME } from '../sim/tuning.js';
import { BAYER, LAYER, clamp, createFrame, smooth } from './frame.js';
import { createLight } from './light.js';
import { PPM, RIM, createGround, drawPlants, paintLand, plant, sandPainter } from './land.js';
import { ROOM, createProps } from './props.js';
import { createPuppets } from './figures.js';
import { createSky, drawSea } from './sea.js';

const EYE = 2.7; // the eye is this far above the ground the player stands on
const HORIZON = 127; // rows above the horizon in a picture 270 high

// Where things land on the screen. A place at factor f, height y: the horizon
// stays put, and everything else keeps its distance from the eye times f.
class Lens {
  constructor() {
    this.camX = 0;
    this.eyeY = 0;
  }
  aim(frame, x, y) {
    this.camPx = Math.round(x * PPM);
    this.eyePx = Math.round(y * PPM);
    this.camX = this.camPx / PPM;
    this.eyeY = this.eyePx / PPM;
    this.mid = frame.w >> 1;
    this.horizon = Math.round(HORIZON + (frame.h - 270) * (frame.h > 270 ? 0.32 : 0.47));
  }
  x(wx, f = 1) {
    return this.mid + Math.round(wx * PPM * f) - Math.round(this.camPx * f);
  }
  y(wy, f = 1) {
    return this.horizon + Math.round(this.eyePx * f) - Math.round(wy * PPM * f);
  }
  worldX(sx, f = 1) {
    return this.camX + (sx - this.mid) / (PPM * f);
  }
}

// The breath bar is drawn after the light, in its own colours: outline, empty,
// then the upper and lower row of what is left, pale or red.
const rgba = (hex) => (0xff000000 | (parseInt(hex.slice(4, 6), 16) << 16) | (parseInt(hex.slice(2, 4), 16) << 8) | parseInt(hex.slice(0, 2), 16)) >>> 0;
const BAR = {
  w: 24,
  h: 4,
  edge: rgba('14110f'),
  empty: rgba('2a2723'),
  left: [rgba('fff3d6'), rgba('dfb97f')],
  low: [rgba('e2664f'), rgba('c44b42')],
};

// How much light there is before any lamp, by place: the shelter of the wood.
function openAt(shelter, x, lit = false) {
  const { from, inFrom, inTo, to } = shelter;
  const least = lit ? shelter.leastLit : shelter.least;
  return 1 - (1 - least) * smooth(to, inTo, x) * smooth(from, inFrom, x);
}

export function createView(art, description) {
  const strip = { ...description, inks: art.gloom };
  const light = createLight(art.palette);
  const drawSky = createSky(strip, art);
  const sand = sandPainter(art);
  const puppets = createPuppets(art);
  const props = createProps(art);
  const lens = new Lens();

  let frame = null;
  let lastPoseTime = null;
  const grounds = {};
  const lands = {};
  const cam = { x: null, y: 0, inside: false };
  const front = layFront(strip, art);
  const trees = layTrees(art);

  function drawLand(land, bottom) {
    frame.blit(land, lens.mid + land.x0 - Math.round(lens.camPx * land.factor), lens.y(0, land.factor) - land.top, land.layer, false, 0, bottom);
  }

  function follow(s, dt) {
    const p = s.player;
    const jumped = cam.x === null || Math.abs(cam.x - p.x) > 14 || cam.inside !== p.inside;
    // Looks ahead, and further ahead the faster the player goes.
    const goalX = p.inside ? (p.x + (BUNKER.roomWest + BUNKER.roomEast) / 2) / 2 : p.x + p.facing * 1.2 + p.vx * 0.36;
    cam.x = jumped ? goalX : cam.x + (goalX - cam.x) * (1 - Math.exp(-dt * 3.2));
    // The eye stays with the ground through a jump.
    const goalY = p.y - p.air + (p.inside ? 1.6 : EYE);
    cam.y = jumped ? goalY : cam.y + (goalY - cam.y) * (1 - Math.exp(-dt * 3.5));
    cam.inside = p.inside;
    lens.aim(frame, cam.x, cam.y);
  }

  // Breath, over the player's head. It is only there while some is missing, and
  // comes and goes in a pattern of dots.
  const bar = { shown: 0, full: 9 };
  function drawBreath(s, out, w, h, feetX, feetY, dt) {
    const p = s.player;
    const missing = p.breath < BREATH.max;
    bar.full = missing ? 0 : bar.full + dt;
    const goal = s.phase === 'play' && bar.full < 0.5 ? 1 : 0;
    bar.shown += clamp(goal - bar.shown, -dt * 3, dt * 8);
    if (bar.shown <= 0) return;
    const x0 = clamp(feetX - (BAR.w >> 1), 2, w - BAR.w - 2);
    const y0 = clamp(feetY - (p.carrying ? 55 : 47), 2, h - BAR.h - 2);
    const left = Math.ceil(((BAR.w - 2) * p.breath) / BREATH.max);
    const ink = p.winded || p.breath < BREATH.runFrom ? BAR.low : BAR.left;
    for (let y = 0; y < BAR.h; y++) {
      for (let x = 0; x < BAR.w; x++) {
        if (BAYER[((y & 3) << 2) | (x & 3)] >= bar.shown * 16) continue;
        const rim = y === 0 || y === BAR.h - 1 || x === 0 || x === BAR.w - 1;
        out[(y0 + y) * w + x0 + x] = rim ? BAR.edge : x <= left ? ink[y - 1] : BAR.empty;
      }
    }
  }

  function lamps(s, feetX, feetY, ground) {
    const list = [];
    const p = s.player;
    const spent = 1 - p.breath / BREATH.max;
    // Concrete lets no light through.
    const walls = p.inside ? [lens.x(ROOM.west), lens.y(ROOM.roof), lens.x(ROOM.east + 0.8), lens.y(BUNKER.floorY) + 8] : null;
    if (!p.inside) {
      // The window of the ålabod falls on the sand in front of it.
      const flicker = Math.sin(s.time * 7.3) * Math.sin(s.time * 3.1) > 0.7 ? 0.03 : 0;
      const wx = lens.x(PLACE.radioX);
      const wy = lens.y(ground.at(PLACE.radioX * PPM) / PPM);
      list.push({ x: wx, y: wy - 8, r: 130, flat: 0.62, power: 0.98 - flicker });
      list.push({ x: wx, y: wy - 32, r: 34, flat: 1, power: 0.35 });
    }
    if (p.light) {
      const fade = s.phase === 'drown' ? Math.max(0, 1 - s.phaseT) : 1;
      const x = feetX + Math.round(puppets.hand.x * PPM);
      const y = feetY - Math.round(puppets.hand.y * PPM);
      const beat = Math.sin(s.time * 5.1) > 0.93 ? 1 : 0;
      list.push({ x, y, r: 104 - 42 * spent - beat, flat: 0.85, power: (0.86 - 0.44 * spent) * fade, walls });
    } else if (p.inside) {
      list.push({ x: lens.x(BUNKER.stoneX), y: lens.y(BUNKER.floorY + 1), r: 150, flat: 0.8, power: 0.66, walls });
    }
    return list;
  }

  return {
    lens,
    light,
    puppets,
    get frame() {
      return frame;
    },
    // Skips the easing, for a jump to another place.
    snap() {
      cam.x = null;
    },

    // Draws one picture of w x h into out, one RGBA number per pixel.
    render(s, dt, out, w, h) {
      if (!frame || frame.w !== w || frame.h !== h) frame = createFrame(w, h);
      const p = s.player;
      follow(s, dt);
      const ground = (grounds[s.sand] ||= createGround(s.sand, art));
      const land = (lands[s.sand] ||= strip.land.map((def) => paintLand(def, s.sand, art)));
      const feetX = lens.x(p.x);
      const feetY = lens.y(p.y);

      // From far to near. The water is drawn in slices between the layers of
      // land, so that the coast runs out into the distance.
      drawSky(frame, lens, s);
      const low = ground.lowest(frame, lens);
      if (!p.inside) {
        let done = 0;
        land.forEach((l) => {
          drawSea(frame, lens, strip, sand, s.time, done, l.factor, low);
          drawLand(l, low);
          done = l.factor;
        });
        drawSea(frame, lens, strip, sand, s.time, done, 1, low);
      } else land.forEach((l) => drawLand(l, low));

      props.back(frame, lens, s, ground);
      for (const t of trees) {
        if (p.inside) break;
        const x = lens.x(t.x) - (t.flip ? t.sprite.w - 1 - t.sprite.ax : t.sprite.ax);
        frame.blit(t.sprite, x, lens.y(ground.at(Math.round(t.x * PPM)) / PPM) - t.sprite.h - RIM + t.sink, LAYER.play, t.flip);
      }
      drawPlants(frame, lens, ground, s.time, true, p.inside);
      ground.draw(frame, lens, p.inside);
      props.front(frame, lens, s, ground);

      const v = s.vaskare;
      const showsHim = v.state === 'grave' || (v.state === 'surf' && !p.inside);
      if (showsHim) puppets.drawSailor(frame, s, lens.x(v.state === 'grave' ? v.x : v.x), lens.y(v.y) - (v.state === 'grave' ? 1 : 2));
      if (!p.inside) props.finds(frame, lens, s, ground);
      // Pose timing follows simulation time, including pause and slow motion.
      const poseDt = lastPoseTime === null ? dt : Math.max(0, s.time - lastPoseTime);
      puppets.drawPlayer(frame, s, feetX, feetY, poseDt);
      lastPoseTime = s.time;
      drawPlants(frame, lens, ground, s.time, false, p.inside);
      if (!p.inside) {
        // Water nearer than the playfield. With the sea behind the trunks there is none.
        if (strip.facing === 'along') drawSea(frame, lens, strip, sand, s.time, 1, 99);
        props.afloat(frame, lens, s);
        drawFront(frame, lens, front, ground, s.time, feetX);
      }

      const spent = 1 - p.breath / BREATH.max;
      const inWood = 1 - openAt(strip.shelter, p.x, p.light);
      const [seaFrom, seaTo] = strip.nearSea;
      const near = clamp((lens.camX - seaFrom) / (seaTo - seaFrom), 0, 1);
      const night = smooth(TIME.dusk0, 1, s.dark);
      const surface = lens.y(p.y - p.air);
      light.apply(frame, out, {
        hour: s.dark,
        sea: near,
        ox: lens.camPx & 3,
        oy: 0,
        ox0: Math.round(lens.camPx * 0.4),
        lamps: lamps(s, feetX, feetY, ground),
        open(layer, x) {
          if (p.inside) {
            const wx = lens.worldX(x);
            if (layer === LAYER.figure) return 0.55;
            return layer === LAYER.play ? 0.3 + 0.4 * smooth(112.8, 115.5, wx) : 0.7;
          }
          if (layer === LAYER.sky || layer === LAYER.sea) return 1 - 0.42 * inWood * (0.5 + 0.5 * night);
          const f = layer === LAYER.far ? 0.36 : layer === LAYER.mid ? 0.62 : layer === LAYER.front ? 1.5 : 1;
          // Far things keep some light, so that trunks stand out against them.
          const o = Math.max(openAt(strip.shelter, lens.worldX(x, f), p.light), layer === LAYER.far ? 0.42 : layer === LAYER.mid ? 0.27 : 0);
          // Dusk still finds its way in between the trunks.
          const dusk = 1 - (1 - o) * (0.62 + 0.38 * night);
          if (layer === LAYER.figure) return Math.max(dusk, 0.5);
          return layer === LAYER.front ? dusk * 0.62 : dusk;
        },
        below: (y) => 1 - 0.5 * clamp((y - surface - 24) / (h - surface - 10), 0, 1),
        narrow: s.phase === 'play' || s.phase === 'fallen' ? 0.64 * spent ** 1.9 : 0,
        sight: 176 - 84 * spent,
        eyeX: feetX,
        eyeY: feetY - 18,
        // Sea mist: thicker at night and towards the water, lying low.
        fog: p.inside ? null : { near, amount: 0.5 + 0.5 * night, top: lens.horizon - 34, low: lens.horizon + 10, bottom: feetY + 30, drift: s.time },
        fade: fadeFor(s),
      });
      drawBreath(s, out, w, h, feetX, feetY, dt);
    },
  };
}

// How black the picture is while the night passes. 0.75 leaves a quarter of the light.
function fadeFor(s) {
  const t = s.phaseT;
  if (s.phase === 'sleep') return clamp(t / (TIME.sleep * 0.75), 0, 1);
  if (s.phase === 'drown') return clamp((t - 0.9) / (TIME.drown - 1.2), 0, 1);
  if (s.phase === 'wake') return 1 - clamp(t / TIME.wake, 0, 1);
  if (s.phase === 'fallen') return 0.35 * Math.sin(Math.PI * clamp(t / TIME.fallen, 0, 1));
  if (s.phase === 'ended') return 0.75 * clamp((t - 3) / 4, 0, 1);
  return 0;
}

// The pines the player walks past. Only trunks near the edge of the wood and out
// on the dune show their tops; the others run out of the picture.
function layTrees(art) {
  const list = [];
  const big = art.set('bigpine');
  const whole = art.set('pine');
  const clear = (x) => Math.abs(x - PLACE.cottageX) > 5.2;
  const add = (sprite, x, flip, sink = 4) => list.push({ sprite, x, flip, sink });
  plant({ sprites: whole, from: 17.5, to: 81, gap: [3.4, 7.5], seed: 3 }, (sprite, x, flip) => clear(x) && add(sprite, x, flip, 5), art);
  plant({ sprites: [big[0], big[0], big[1], big[0]], from: 20, to: 77, gap: [4.6, 8.5], seed: 12 }, (sprite, x, flip) => clear(x) && add(sprite, x, flip), art);
  // Alone on the lee side of the dune, bent by the wind.
  add(whole[1], 86.5, true, 5);
  add(whole[1], 121.6, false, 5);
  return list;
}

function layFront(strip, art) {
  const list = [];
  const { front } = strip;
  const trunk = art.sprite('closetrunk');
  plant({ ...front.trunks, sprites: [trunk] }, (sprite, x, flip) => list.push({ sprite, x, flip, trunk: true, low: 0, phase: 0 }), art);
  for (const def of front.plants) {
    plant({ ...def, gap: def.gap }, (sprite, x, flip, r) => list.push({ sprite, x, flip, trunk: false, low: r, phase: r * 6 }), art);
  }
  return list;
}

function drawFront(frame, lens, list, ground, time, playerX) {
  const f = 1.5;
  for (const t of list) {
    const x = lens.x(t.x, f) - (t.sprite.w >> 1);
    if (x > frame.w || x + t.sprite.w < 0) continue;
    if (t.trunk) {
      // The player may stop to rest behind one, so it turns to mesh in front of him.
      const off = Math.abs(x + t.sprite.w / 2 - playerX);
      // Only whole quarters: anything finer shows as stray dots on the bark.
      const mesh = off < 30 ? 0.5 : off < 37 ? 0.25 : 0;
      for (let y = 0; y < frame.h; y += t.sprite.h) frame.blit(t.sprite, x, y, LAYER.front, t.flip, 0, frame.h, mesh);
      continue;
    }
    // Their feet are under the lower edge of the picture or close to it, and
    // follow the ground so that they never climb over the player.
    const here = lens.y(ground.at(Math.round(lens.worldX(x + (t.sprite.w >> 1)) * PPM)) / PPM);
    const top = Math.max(here + 22, frame.h - t.sprite.h - 6 + Math.round(t.low * 16));
    const lean = t.sprite.sway ? Math.round(t.sprite.sway * Math.sin(time * 1.2 + t.phase)) : 0;
    frame.blit(t.sprite, x, top, LAYER.front, t.flip, lean);
    if (top + t.sprite.h < frame.h) {
      // Never let one float: its foot goes on down in the same dark tone.
      const from = top + t.sprite.h;
      for (let c = 0; c < t.sprite.w; c++) {
        const v = t.sprite.data[(t.sprite.h - 1) * t.sprite.w + c];
        if (v && x + c >= 0 && x + c < frame.w) frame.rect(x + c, from, 1, frame.h - from, v, LAYER.front);
      }
    }
  }
}

