// What flies about when something is hit: water, splinters, sparks and dust.
// Only for show; the rules know nothing about it. Places are in pixels on the
// common grid, y upwards.

import { BAYER, LAYER, clamp, seeded } from '../render/frame.js';
import { PPM } from '../render/land.js';
import { TILE } from './tuning.js';

const MOST = 160; // bits in the air at one time
const FLASH = 0.07; // seconds he turns pale
const SHAKE = 0.22; // seconds the boards shake

export function createEffects(ink, world) {
  const rnd = seeded(5);
  const between = (a, b) => a + (b - a) * rnd();
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const inks = (...list) => list.map(ink);
  const WATER = inks('c7d5ce', 'a0a89a', '73837a', '839990');
  const WEED = inks('24372b', '36483f');
  const WOOD = inks('a05934', 'd0793d', '7f5537', 'dfb97f');
  const PLANK = inks('a05934', '7f5537');
  const SPARK = inks('fff3d6', 'f8db8f', 'f0c35d');
  const DUST = inks('928184', '80706e', 'b59874');

  let bits = [];
  let marks = []; // the star where something was struck
  let fresh = []; // happened since the last picture
  const flash = { t: 0 };
  const shakes = {}; // by board: { t, x, y }
  let kick = { t: 0, time: 1, far: 0 };

  // bit: { x, y, vx, vy, w, h, ink, life, falls, layer, rests, turns, soft }
  const add = (bit) => bits.length < MOST && bits.push({ t: 0, w: 1, h: 1, falls: 260, layer: LAYER.figure, ...bit });
  const push = (far, time) => {
    if (far >= kick.far * (kick.t / kick.time)) kick = { t: time, time, far };
  };
  const star = (x, y, size, layer = LAYER.lit) => marks.push({ x, y, size, layer, t: 0, turn: rnd() * 0.6 });
  const splash = (x, y, dir, n, speed) => {
    for (let i = 0; i < n; i++) add({ x, y: y + between(-2, 2), vx: dir * between(-0.35, 1) * speed, vy: between(10, 80), ink: pick(WATER), h: rnd() < 0.3 ? 2 : 1, life: between(0.35, 0.8) });
  };
  const sparks = (x, y, dir, n) => {
    for (let i = 0; i < n; i++) add({ x, y, vx: -dir * between(15, 95), vy: between(-20, 85), ink: pick(SPARK), life: between(0.12, 0.3), falls: 200, layer: LAYER.lit });
  };
  const dust = (x, y, dir, n, spread) => {
    for (let i = 0; i < n; i++) add({ x: x + between(-3, 3), y: y + between(-spread, spread), vx: dir * between(-6, 26), vy: between(-4, 14), w: 3, h: 3, ink: pick(DUST), life: between(0.45, 1.1), falls: 6, soft: true });
  };
  const splinters = (x, y, dir, n) => {
    for (let i = 0; i < n; i++) add({ x, y: y + between(-3, 3), vx: dir * between(-75, 30), vy: between(5, 95), ink: pick(WOOD), w: rnd() < 0.5 ? 2 : 1, life: between(0.5, 1), turns: true });
  };

  const shows = {
    hit({ x, y, dir }) {
      star(x, y, 6);
      splash(x, y, dir, 16, 75);
      flash.t = FLASH;
      push(2, 0.12);
    },
    fall({ x, y, dir }) {
      star(x, y, 8);
      splash(x, y, dir, 28, 100);
      for (let i = 0; i < 7; i++) add({ x, y, vx: dir * between(-20, 70), vy: between(20, 90), ink: pick(WEED), w: 2, life: between(0.6, 1.1), turns: true });
      flash.t = FLASH * 1.4;
      push(3, 0.2);
    },
    glance({ x, y, dir }) {
      star(x, y, 4);
      sparks(x, y, dir, 9);
      push(1, 0.08);
    },
    clank({ x, y, dir }) {
      sparks(x, y, dir, 5);
      dust(x - dir * 2, y, -dir, 2, 2);
    },
    wood({ x, y, dir, key }) {
      splinters(x, y, dir, 12);
      dust(x, y, -dir, 5, 5);
      shakes[key] = { t: SHAKE, y };
      push(2, 0.12);
    },
    break({ x, y, dir, top, bottom }) {
      const [y0, y1] = [bottom * PPM, top * PPM];
      star(x, y, 8);
      // Half planks that stay where they land.
      for (let at = y0 + 3; at < y1; at += 4) add({ x: x + dir * 3, y: at, vx: dir * between(25, 120), vy: between(0, 85), w: 2, h: Math.round(between(4, 8)), ink: pick(PLANK), falls: 320, life: Infinity, rests: true, turns: true });
      splinters(x + dir * 3, (y0 + y1) / 2, -dir, 22);
      dust(x + dir * 3, (y0 + y1) / 2, dir, 20, (y1 - y0) / 2);
      push(4, 0.26);
    },
    stick({ x, y, dir }) {
      star(x, y, 6);
      splinters(x, y, dir, 10);
      dust(x, y - 3, -dir, 3, 2);
      push(2, 0.12);
    },
    hatch({ x, y, dir }) {
      dust(x, y - 6, dir, 12, 3);
      splinters(x, y - 4, dir, 6);
      push(2, 0.14);
    },
    off({ x, y, dir }) {
      splash(x, y + 24, -dir, 9, 60);
      push(2, 0.12);
    },
    grab: () => push(3, 0.25),
    heart: () => push(3, 0.25),
  };

  function move(b, dt) {
    b.t += dt;
    if (b.still) return;
    b.vy -= b.falls * dt;
    const x = b.x + b.vx * dt;
    const y = b.y + b.vy * dt;
    const solid = (px, py) => world.solid(world.col(px / PPM), world.row(py / PPM));
    if (solid(x, b.y)) b.vx *= -0.3;
    else b.x = x;
    if (!solid(b.x, y)) b.y = y;
    else if (b.vy > 0) b.vy = 0;
    else if (b.rests) {
      // Flat on the floor.
      b.y = Math.floor(b.y / (TILE * PPM)) * TILE * PPM;
      if (b.h > b.w) [b.w, b.h] = [b.h, b.w];
      b.still = true;
    } else b.t = Math.max(b.t, b.life - 0.08);
  }

  return {
    get count() {
      return bits.length;
    },
    get pale() {
      return flash.t > 0;
    },
    // How far the picture is pushed aside, in pixels.
    get kick() {
      return kick.t > 0 ? Math.round(Math.sin(kick.t * 90) * kick.far * (kick.t / kick.time)) : 0;
    },
    // How far these boards are pushed aside just now.
    shake: (key) => (shakes[key]?.t > 0 ? Math.round(Math.sin(shakes[key].t * 75) * 2 * (shakes[key].t / SHAKE)) : 0),
    // The height of the blow that cracked them.
    crack: (key) => shakes[key]?.y,

    happened(events) {
      fresh.push(...events);
    },

    // frozen: the picture stands still for the blow; only the star and the pale
    // figure pass.
    step(dt, frozen) {
      flash.t = Math.max(0, flash.t - dt);
      kick.t = Math.max(0, kick.t - dt);
      for (const m of marks) m.t += dt;
      marks = marks.filter((m) => m.t < 0.1);
      if (!frozen) {
        for (const k of Object.keys(shakes)) shakes[k].t = Math.max(0, shakes[k].t - dt);
        for (const b of bits) move(b, dt);
        bits = bits.filter((b) => b.t < b.life);
      }
      // What is new starts now, so that it is seen at least once, however slow
      // the pictures come.
      for (const e of fresh) shows[e.id]?.({ ...e, x: e.x * PPM, y: e.y * PPM });
      fresh = [];
    },

    // X and Y turn places on the grid into places in the picture.
    draw(frame, X, Y, here) {
      for (const b of bits) {
        if (!here(b.x, b.y)) continue;
        const x = X(b.x);
        const y = Y(b.y);
        if (b.soft) {
          // Dust thins out dot by dot.
          const thin = clamp(b.t / b.life, 0.25, 1) * 16;
          for (let r = 0; r < b.h; r++) for (let c = 0; c < b.w; c++) if (BAYER[(((y - r) & 3) << 2) | ((x + c) & 3)] >= thin) frame.dot(x + c, y - r, b.ink, b.layer);
          continue;
        }
        const over = b.turns && !b.still && Math.floor(b.t * 14) % 2 === 1;
        const [w, h] = over ? [b.h, b.w] : [b.w, b.h];
        frame.rect(x, y - h, w, h, b.ink, b.layer);
      }
      for (const m of marks) {
        if (!here(m.x, m.y)) continue;
        // Six rays that move outwards and are gone in a moment.
        const from = m.size * (m.t / 0.1) * 0.8;
        const to = m.size * (0.6 + (m.t / 0.1) * 0.6);
        for (let i = 0; i < 6; i++) {
          const a = m.turn + (i * Math.PI) / 3;
          for (let d = from; d <= to; d += 0.8) frame.dot(Math.round(X(m.x) + Math.cos(a) * d), Math.round(Y(m.y) - Math.sin(a) * d), SPARK[0], m.layer);
        }
      }
    },
  };
}
