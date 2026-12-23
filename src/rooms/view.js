// Draws the rooms as plain boxes, with the old game's figures and light. Only
// the room the player is in can be seen. Never changes the state.

import { BAYER, LAYER, clamp, createFrame } from '../render/frame.js';
import { createPuppets } from '../render/figures.js';
import { createBreathBar, drawHearts } from '../render/hud.js';
import { INK, createLight } from '../render/light.js';
import { PPM } from '../render/land.js';
import { createPlayerMotion } from '../render/motion.js';
import { createSky } from '../render/sea.js';
import { INLAND_TO_SEA } from '../render/strip.js';
import { createEffects } from './effects.js';
import { ROPE_AT, blendPose, guardFor, himPose, isFlat, playerPose, settle } from './poses.js';
import { BODY, BREATH, HEARTS, SPEAR, TILE, TIME } from './tuning.js';

const SIZE = TILE * PPM; // pixels to a tile
const BLEND = 0.1; // seconds from one kind of movement to the next
const mix = (a, b, k) => a + (b - a) * k;

export function createRoomsView(art, world) {
  const light = createLight(art.palette);
  const puppets = createPuppets(art);
  const animate = createPlayerMotion();
  const breathBar = createBreathBar();
  const ink = Object.fromEntries(
    Object.entries({ rock: '14110f', wall: '525460', lip: '839990', side: '2a2723', air: '2e3737', plank: 'a05934', gap: '3a2620', wood: '977b5d', cut: 'dfb97f', rope: 'dfb97f', strand: 'a38b7a', bolt: 'a0a89a', sand: '80706e', sandLip: 'b59874', sandDeep: '47434c' }).map(([k, v]) => [k, art.ink(v)]),
  );
  let frame = null;
  let room = null;
  let cut = 1; // seconds since the picture changed rooms
  const effects = createEffects(art.ink, world);
  const pale = art.ink('c7d5ce');
  let left = 0; // the picture's corner on the common grid, in pixels
  let top = 0;
  let lastTime = null;
  const drawSky = createSky(INLAND_TO_SEA, art);
  const motion = { shown: null, from: null, k: 1, guard: 0.35, push: 0 };

  const X = (x) => Math.round(x * PPM) - left;
  const Y = (y) => world.h * SIZE - Math.round(y * PPM) - top;

  function aim(p, w, h) {
    const along = (at, from, size, view) => (size <= view ? from - ((view - size) >> 1) : clamp(Math.round(at - view / 2), from, from + size - view));
    left = along(p.x * PPM, room.cx * SIZE, room.cw * SIZE, w);
    top = along(world.h * SIZE - (p.y + 1) * PPM, room.cy * SIZE, room.ch * SIZE, h);
    left += effects.kick;
  }

  // Rotten boards. A blow that does not break them leaves them cracked.
  function drawBoards(s, c, r, x, y) {
    let head = r;
    while (world.at(c, head - 1) === 'B') head -= 1;
    const key = `${c},${head}`;
    x += 2 + effects.shake(key);
    frame.rect(x, y, 6, SIZE, ink.plank, LAYER.play);
    frame.rect(x, y + SIZE - 1, 6, 1, ink.gap, LAYER.play);
    frame.rect(x + 3, y + 2, 1, 5, ink.gap, LAYER.play);
    if (!s.boards[key]) return;
    const flip = (r - head) % 2;
    for (let i = 0; i < 6; i++) frame.dot(x + (flip ? 5 - i : i), y + 2 + ((i * 5) >> 2), ink.rock, LAYER.play);
    // The hole where the spear went in.
    const at = effects.crack(key);
    const row = at === undefined ? 1 : world.row(at / PPM) - head;
    if (r - head === row) {
      frame.rect(x + 1, y + 3, 4, 4, ink.air, LAYER.play);
      frame.dot(x + 1, y + 3, ink.plank, LAYER.play);
      frame.dot(x + 4, y + 6, ink.plank, LAYER.play);
    }
  }

  // Night over the water, with the old game's sky. The sea is a plain band.
  function drawOpen(s) {
    const horizon = Math.round((room.cy + room.ch - 5.4) * SIZE - top);
    const camX = (left + frame.w / 2) / PPM + 180;
    const mid = frame.w >> 1;
    drawSky(frame, { horizon, camX, x: (wx, f) => mid + Math.round(wx * PPM * f) - Math.round(camX * PPM * f) }, { time: s.time, dark: 1 });
    for (let y = Math.max(0, horizon); y < frame.h; y++) {
      const deep = clamp((y - horizon) / 40, 0, 1);
      const slide = Math.floor(s.time * (1 + 3 * deep) + left * 0.1);
      for (let x = 0; x < frame.w; x++) {
        const dash = (Math.imul(((x + slide) >> 3) + y * 57, 668265263) >>> 24) / 256;
        const v = 4.6 - 2.6 * deep + (dash < 0.2 ? -1 : dash > 0.86 ? 1 : 0) + (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
        frame.dot(x, y, INK.sea + clamp(v | 0, 0, 8), LAYER.sea);
      }
    }
  }

  // Old art in the plain rooms: { art, at: column of its middle, up: tiles over
  // the lowest floor, down: pixels it is sunk }.
  function drawProps() {
    for (const { art: name, at, up = 0, down = 0, flip = false, bare } of room.props) {
      const sprite = bare ? (bared[name] ||= strip(art.sprite(name), bare)) : art.sprite(name);
      const floor = (room.cy + room.ch - 3 - up) * SIZE - top;
      frame.blit(sprite, (room.cx + at) * SIZE + (SIZE >> 1) - left - (sprite.w >> 1), floor + down - sprite.h, LAYER.play, flip);
    }
  }

  // The same wall without what hangs on it, mended with wall from further along.
  const bared = {};
  function strip(sprite, { from, to, top: y0, bottom, wall }) {
    const data = sprite.data.slice();
    for (let y = y0; y < bottom; y++) for (let x = from; x < to; x++) data[y * sprite.w + x] = sprite.data[y * sprite.w + x - from + wall];
    return { ...sprite, data };
  }

  const lampAt = ({ at, up }) => [(room.cx + at) * SIZE + (SIZE >> 1) - left, Math.round((room.cy + room.ch - 3 - up) * SIZE) - top];
  function drawLanterns() {
    for (const lamp of room.lamps) {
      if (!lamp.glass) continue;
      const [x, y] = lampAt(lamp);
      frame.rect(x - 2, y - 3, 5, 1, ink.gap, LAYER.play);
      frame.rect(x - 2, y + 3, 5, 1, ink.gap, LAYER.play);
      frame.rect(x - 1, y - 2, 3, 5, INK.glass + 1, LAYER.lit);
      frame.rect(x, y - 1, 1, 3, INK.glass, LAYER.lit);
    }
  }

  function drawBeam(c, r, x, y) {
    if (!room.outside) frame.rect(x, y, SIZE, SIZE, ink.air, LAYER.play);
    frame.rect(x, y, SIZE, 7, ink.wood, LAYER.play);
    frame.rect(x, y, SIZE, 1, ink.cut, LAYER.play);
    frame.rect(x, y + 6, SIZE, 1, ink.gap, LAYER.play);
    frame.rect(x + 2, y + 3, 5, 1, ink.plank, LAYER.play);
    // The free end is fresh wood.
    if (!world.solid(c - 1, r)) frame.rect(x, y, 2, 7, ink.cut, LAYER.play);
    if (!world.solid(c + 1, r)) frame.rect(x + SIZE - 2, y, 2, 7, ink.cut, LAYER.play);
  }

  function drawHatch(x, y) {
    frame.rect(x, y, SIZE, SIZE, ink.gap, LAYER.play);
    frame.rect(x, y, SIZE, 4, ink.plank, LAYER.play);
    frame.rect(x, y, SIZE, 1, ink.cut, LAYER.play);
    for (const dx of [3, 6]) frame.rect(x + dx, y + 1, 1, 3, ink.gap, LAYER.play);
    frame.rect(x + 1, y + 5, 8, 1, ink.bolt, LAYER.play);
  }

  function drawTiles(s) {
    // Lamplight does not reach the far layer, so the rock stays black.
    if (room.outside) drawOpen(s);
    else frame.rect(0, 0, frame.w, frame.h, ink.rock, LAYER.far);
    drawProps();
    drawLanterns();
    const open = (c, r) => !world.solid(c, r) || world.at(c, r) === '!';
    // Out of doors, what has ground over it is a way in.
    const roofed = (c, r) => {
      while (r > room.cy && open(c, r)) r--;
      return world.at(c, r) === '#';
    };
    const [face, lip] = room.outside ? [ink.sand, ink.sandLip] : [ink.wall, ink.lip];
    for (let r = room.cy; r < room.cy + room.ch; r++) {
      for (let c = room.cx; c < room.cx + room.cw; c++) {
        const x = c * SIZE - left;
        const y = r * SIZE - top;
        const sign = world.at(c, r);
        if (sign === '=') {
          drawBeam(c, r, x, y);
          continue;
        }
        if (sign === 'D') {
          drawHatch(x, y);
          continue;
        }
        if (room.outside && (sign === '!' || (sign === '.' && !roofed(c, r)))) continue;
        if (sign === '#') {
          let edge = false;
          for (let k = 0; k < 9; k++) edge ||= open(c + (k % 3) - 1, r + Math.floor(k / 3) - 1);
          if (!edge) {
            if (room.outside) frame.rect(x, y, SIZE, SIZE, ink.sandDeep, LAYER.play);
            continue;
          }
          frame.rect(x, y, SIZE, SIZE, face, LAYER.play);
          if (open(c, r - 1)) frame.rect(x, y, SIZE, 1, lip, LAYER.play);
          if (!world.solid(c, r + 1)) frame.rect(x, y + SIZE - 1, SIZE, 1, ink.side, LAYER.play);
          continue;
        }
        frame.rect(x, y, SIZE, SIZE, ink.air, LAYER.play);
        if (sign === 'B') {
          drawBoards(s, c, r, x, y);
        } else if (sign !== '.') {
          frame.rect(x, y, 1, SIZE, ink.wood, LAYER.play);
          frame.rect(x + SIZE - 1, y, 1, SIZE, ink.wood, LAYER.play);
          frame.rect(x, y + 2, SIZE, 1, ink.wood, LAYER.play);
          frame.rect(x, y + 7, SIZE, 1, ink.wood, LAYER.play);
          // The hatch over a ladder: planks that carry.
          if (world.ladderTop(c, r)) {
            frame.rect(x, y, SIZE, 2, ink.plank, LAYER.play);
            // Out of doors the lid stands open beside it.
            if (room.outside) {
              frame.rect(x - 2, y - 9, 2, 9, ink.plank, LAYER.play);
              frame.rect(x - 2, y - 9, 2, 1, ink.cut, LAYER.play);
            }
          }
        }
      }
    }
  }

  // Two strands, so that it reads as rope and not as a line.
  function strand(x0, y0, x1, y1, sag = 0) {
    const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      frame.dot(Math.round(x0 + (x1 - x0) * k + sag * 4 * k * (1 - k)), Math.round(y0 + (y1 - y0) * k), i % 3 === 2 ? ink.strand : ink.rope, LAYER.figure);
    }
  }
  function coil(x, y) {
    for (const [dx, dy, w] of [[-7, 0, 14], [-8, -1, 16], [-7, -2, 14], [-7, -3, 5], [3, -3, 5], [-6, -4, 4], [3, -4, 4], [-5, -5, 10]]) frame.rect(x + dx, y + dy - 1, w, 1, dy % 2 ? ink.rope : ink.strand, LAYER.figure);
    frame.rect(x + 7, y - 1, 6, 1, ink.rope, LAYER.figure);
  }

  // The spear on its rope: on the way up, in the beam, or on the way back.
  function drawLine(s) {
    const l = s.line;
    const p = s.player;
    const hand = [X(p.x) + p.facing * 4, Y(p.y) - 24];
    if (l.state === 'stuck') {
      // The point is in the end of the beam, and the shaft hangs down from it
      // where the hands will be.
      const end = X(l.x - l.dir * BODY.half);
      const at = X(l.x) - l.dir * Math.round(ROPE_AT);
      const y = Y(l.y);
      showSpear(at, y + 31, false, [end - at - l.dir, 32], [0, 0]);
      const on = p.mode === 'rope';
      const foot = Y(l.foot);
      strand(at, y + 31, at, foot - 1, on ? 0 : Math.sin(s.time * 1.7) * 1.4);
      frame.rect(at - 2, foot - 1, 5, 1, ink.rope, LAYER.figure);
      return;
    }
    let x = X(l.x);
    if (l.state === 'up') {
      const from = l.foot + BODY.stand;
      const k = clamp((l.y - from) / Math.max(0.01, l.to - from), 0, 1);
      x = Math.round(mix(X(p.x) + p.facing * 4, X(l.x) - (l.top === null ? 0 : l.dir * Math.round(ROPE_AT)), k));
    }
    const y = Y(l.y);
    showSpear(x, y + 31, false, [0, 32], [0, 0]);
    strand(x, y + 31, ...hand, 3);
  }

  // What is around the player, for the poses. Pixels.
  function around(s) {
    const p = s.player;
    const f = p.facing;
    const wallAt = (y) => {
      const r = world.row(p.y + y);
      let c = world.col(p.x);
      while (!world.solid(c, r)) c += f;
      return ((f > 0 ? c : c + 1) * TILE - p.x) * f * PPM;
    };
    const wall = p.crawl ? wallAt(SPEAR.low) : Math.min(wallAt(SPEAR.high), wallAt(1.5));
    // The point stops in him, not behind him.
    const h = s.him;
    const to = (h.x - p.x) * f * PPM;
    const inHim = p.thrust && !['on', 'down'].includes(h.state) && Math.abs(h.y - p.y) < 0.6 && to > 0 ? to + 2 : Infinity;
    const goal = guardFor(wall);
    const top = p.mode === 'ladder' ? (world.ladderEnd(p.x, p.y) - p.y) * PPM : p.mode === 'rope' ? (s.line.top - p.y) * PPM : 0;
    const low = p.mode === 'heave' && !world.free(p.heave.x1, p.heave.y1, BODY.stand, BODY.half);
    // On hands and knees the head is further ahead than the body is wide, so
    // the figure is drawn further back when there is a wall.
    const push = p.crawl ? clamp(15 - wall, 0, 9) : 0;
    return { ahead: Math.min(p.thrust && !p.crawl ? wallAt(SPEAR.high) : wall, inHim) + push, push, goal, top, low };
  }

  const LIFT = 24; // the figure is drawn this much higher in its own picture, for legs that hang
  function showFigure(pose, p, x, y) {
    // The parts of a pixel that x and y have been rounded by, so that what is
    // planted stays on the same pixel of the floor.
    const dx = (p.x * PPM - Math.round(p.x * PPM)) * p.facing;
    const dy = p.y * PPM - Math.round(p.y * PPM);
    const move = ([a, b]) => [a + dx, b + dy + LIFT];
    const pair = (list) => list && list.map((v) => v && move(v));
    puppets.figure({ ...pose, hip: move(pose.hip), neck: move(pose.neck), feet: pair(pose.feet), hands: pair(pose.hands), knees: pair(pose.knees), spear: pose.spear && { ...pose.spear, tip: move(pose.spear.tip), butt: move(pose.spear.butt) } });
    puppets.show(frame, x, y + LIFT, p.facing < 0, 0, LAYER.figure);
  }
  const showSpear = (x, y, flip, tip, butt) => {
    puppets.loose(tip, butt);
    puppets.show(frame, x, y, flip, 0, LAYER.figure);
  };

  function drawPlayer(s, dt) {
    const p = s.player;
    let air = 0;
    if (!p.grounded && p.mode === 'free') {
      let r = world.row(p.y);
      while (!world.solid(world.col(p.x), r) && !world.ladderTop(world.col(p.x), r)) r++;
      air = Math.max(0.001, p.y - world.topOf(r));
    }
    const walking = animate({ time: s.time, player: { ...p, air, inside: true, light: false, running: false, winded: false, carrying: !!p.grab } }, dt);
    let x = X(p.x);
    const y = Y(p.y);
    const flip = p.facing < 0;
    const f = p.facing;
    let chest = [5, 21];
    if (s.phase === 'dead') {
      if (p.spear) showSpear(x + f * 4, y, flip, [22, 1], [-10, 1]);
      puppets.person(puppets.player, { ...walking, lean: 0, hipY: 14.65, feet: [[2, 0], [-3, 0]], arms: [[0.2, 0.4], [-0.1, 0.1]] });
      puppets.show(frame, x, y - 3, flip, 1, LAYER.figure);
      motion.shown = null;
    } else if (p.grab) {
      // The spear hangs in the far hand while he is on the back.
      if (p.spear) showSpear(x, y, flip, [17, 5], [-12, 18]);
      puppets.pair(walking);
      puppets.show(frame, x, y, flip, 0, LAYER.figure);
      motion.shown = null;
    } else {
      const near = around(s);
      motion.guard += (near.goal - motion.guard) * (1 - Math.exp(-dt * 16));
      const target = playerPose(p, walking, { ...near, guard: motion.guard });
      if (motion.shown && motion.shown.kind !== target.kind) {
        motion.from = motion.shown;
        motion.k = 0;
      }
      motion.k = Math.min(1, motion.k + dt / BLEND);
      const pose = blendPose(motion.from, target, motion.k);
      motion.shown = { ...pose, kind: target.kind };
      motion.push += (near.push - motion.push) * (1 - Math.exp(-dt * 20));
      if (p.mode === 'free') x -= f * Math.round(motion.push);
      const points = settle(pose);
      showFigure(points, p, x, y);
      const { hip, neck } = points;
      chest = pose.behind ? [0, 20] : [mix(hip[0], neck[0], 0.62) + 3.4, mix(hip[1], neck[1], 0.62) - (p.crawl ? 3 : 0)];
    }
    // The vätteljus hangs at the chest.
    const cx = x + f * Math.round(chest[0]);
    const cy = y - Math.round(chest[1]);
    if (s.phase !== 'dead' && p.mode !== 'ladder') {
      frame.dot(cx, cy, INK.glass, LAYER.lit);
      frame.dot(cx, cy + 1, INK.glass + 1, LAYER.lit);
    }
    return { x, y, cx, cy };
  }

  function drawHim(s) {
    const h = s.him;
    if (h.state === 'on') return;
    if (world.roomAt(h.x, h.y + 0.4)?.id !== room.id) return;
    const flat = isFlat(h);
    puppets.person(puppets.sailor, himPose(h, s.time));
    if (effects.pale) {
      // The blow: all of him pale for a moment.
      const { pix } = puppets.bmp.frame;
      for (let i = 0; i < pix.length; i++) if (pix[i]) pix[i] = pale;
    }
    // He falls on his back, with his head away from the player.
    puppets.show(frame, X(h.x), Y(h.y) - (flat ? 3 : 0), flat ? h.facing > 0 : h.facing < 0, flat ? 1 : 0, LAYER.figure);
  }

  const windows = () => room.lamps.map((lamp) => ({ ...lamp, x: lampAt(lamp)[0], y: lampAt(lamp)[1] }));
  const openAir = (layer) => (layer === LAYER.sky || layer === LAYER.sea ? 1 : layer === LAYER.far ? 0 : layer === LAYER.figure ? 0.7 : 0.62);

  return {
    light,
    effects,

    render(s, dt, out, w, h) {
      if (!frame || frame.w !== w || frame.h !== h) frame = createFrame(w, h);
      const p = s.player;
      if (!room || room.id !== s.room) {
        room = world.rooms.find((r) => r.id === s.room);
        cut = 0;
      }
      cut += dt;
      effects.step(dt, s.freeze > 0);
      aim(p, w, h);
      drawTiles(s);
      if (s.spear && world.roomAt(s.spear.x, s.spear.y + 0.1)?.id === room.id) showSpear(X(s.spear.x), Y(s.spear.y), true, [16, 1], [-16, 1]);
      if (s.rope && world.roomAt(s.rope.x, s.rope.y + 0.1)?.id === room.id) coil(X(s.rope.x), Y(s.rope.y));
      if (s.line) drawLine(s);
      drawHim(s);
      const poseDt = lastTime === null ? dt : s.freeze > 0 ? 0 : Math.max(0, s.time - lastTime);
      lastTime = s.time;
      const at = drawPlayer(s, poseDt);
      effects.draw(frame, (x) => Math.round(x) - left, (y) => world.h * SIZE - Math.round(y) - top, (x, y) => world.roomAt(x / PPM, y / PPM)?.id === room.id);

      const spent = 1 - p.breath / BREATH.max;
      const beat = Math.sin(s.time * 5.1) > 0.93 ? 1 : 0;
      const t = s.phaseT;
      let fade = clamp(1 - cut / 0.22, 0, 1);
      if (s.phase === 'dead') fade = clamp((t - 1) / (TIME.dead - 1.4), 0, 1);
      else if (s.phase === 'wake') fade = 1 - clamp(t / TIME.wake, 0, 1);
      else if (s.phase === 'done') fade = 0.75 * clamp(t / 1.5, 0, 1);
      light.apply(frame, out, {
        hour: 1,
        sea: 0,
        ox: left & 3,
        oy: top & 3,
        ox0: 0,
        lamps: [...windows(), { x: at.cx, y: at.cy, r: 112 - 40 * spent - beat, flat: 0.9, power: 0.95 - 0.4 * spent }],
        open: room.outside ? openAir : (layer) => (layer === LAYER.figure ? 0.3 : layer === LAYER.sky ? 1 : layer === LAYER.far ? 0 : 0.16),
        below: () => 1,
        narrow: 0.6 * spent ** 1.9,
        sight: 176 - 84 * spent,
        eyeX: at.x,
        eyeY: at.y - 18,
        fog: null,
        fade,
      });
      const on = s.phase === 'play';
      breathBar.draw(out, w, h, { x: at.x, y: at.y - (p.grab ? 55 : p.crawl ? 26 : 47), breath: p.breath / BREATH.max, low: p.breath < BREATH.low, show: on }, dt);
      if (s.phase !== 'done') drawHearts(out, w, h, p.hearts, HEARTS);
    },
  };
}
