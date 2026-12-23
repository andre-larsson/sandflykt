// Plays the rooms through the simulation with the same input a keyboard gives.
// No browser. Exits non-zero if anything fails.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRooms } from '../src/rooms/sim.js';
import { BODY, BREATH, GRAB, HEARTS, HIM, ROPE, SPEAR, TILE, TIME } from '../src/rooms/tuning.js';
import { PPM } from '../src/render/land.js';
import { ROPE_AT, SHAFT, blendPose, cast, climb, crawl, ends, guardFor, heave, playerPose, settle, shin, thrustAt } from '../src/rooms/poses.js';
import { createEffects } from '../src/rooms/effects.js';
import { strings } from '../src/strings.js';

const DT = 1 / 60;
const NONE = {};
const REACT = 0.3; // seconds a player needs to answer what they see

class Player {
  constructor(seed) {
    this.sim = createRooms(undefined, seed);
    this.s = this.sim.state;
    this.p = this.s.player;
    this.h = this.s.him;
    this.world = this.sim.world;
  }
  step(input = NONE) {
    this.sim.step(input, DT);
    const p = this.p;
    if (p.mode === 'free') assert.ok(this.world.free(p.x, p.y, p.crawl ? BODY.crawl : BODY.stand, BODY.half), `the body fits at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`);
    this.pose();
  }
  // Whatever happens, the figure can be drawn. An error there stops the game.
  pose() {
    const { p, s } = this;
    if (p.grab || s.phase === 'dead') return;
    const top = p.mode === 'ladder' ? this.world.ladderEnd(p.x, p.y) - p.y : p.mode === 'rope' ? s.line.top - p.y : 0;
    const walking = { hipY: 15, lean: 0.02, feet: [[1, 0], [-2, 0]], arms: [[0.1, 0.2], [0, 0.1]] };
    const { hip, neck, feet, hands, spear } = settle(playerPose(p, walking, { ahead: 20, guard: 0.5, top: top * PPM, low: false }));
    for (const v of [hip, neck, ...feet, ...hands, ...(spear ? [spear.tip, spear.butt] : [])].flat()) assert.ok(Number.isFinite(v), `a pose without numbers: ${p.mode}`);
  }
  for(seconds, input = NONE) {
    for (let t = 0; t < seconds; t += DT) this.step(input);
  }
  until(done, limit, what, input = NONE) {
    for (let t = 0; t < limit; t += DT) {
      if (done()) return t;
      this.step(typeof input === 'function' ? input() : input);
    }
    return assert.fail(`waited ${limit} s for ${what}: x=${this.p.x.toFixed(2)} y=${this.p.y.toFixed(2)} ${this.p.mode}, him ${this.h.state} at ${this.h.x.toFixed(2)}`);
  }
  // A place in a room, by the column and row of its map: the middle of the
  // tile, with the feet on its lower edge.
  place(room, c, r) {
    const { cx, cy } = this.world.rooms.find((k) => k.id === room);
    return { x: (cx + c + 0.5) * TILE, y: this.world.topOf(cy + r + 1) };
  }
  go(room, c, more = NONE, limit = 20) {
    const { x } = this.place(room, c, 0);
    const west = x < this.p.x;
    this.until(() => (west ? this.p.x <= x : this.p.x >= x), limit, `${room} ${c}`, { left: west, right: !west, ...more });
    this.until(() => this.p.vx === 0 || !this.p.grounded, 1, 'standing still');
  }
  thrust() {
    this.step({ thrust: true });
    this.until(() => !this.p.thrust, 2, 'the thrust to end');
  }
  put(room, c, r) {
    const at = this.place(room, c, r);
    this.sim.debug.teleport(at.x, at.y);
  }
  // In the corridor with him some metres to the west, on his feet and awake.
  meet(gap = 3, c = 24) {
    this.sim.debug.giveSpear();
    this.put('corridor', c, 10);
    Object.assign(this.h, { x: this.p.x - gap, y: this.p.y, facing: 1, state: 'walk', t: 0 });
    this.p.facing = -1;
  }
  // Up on an edge in direction dir, to the height of the floor under row r.
  heave(room, r, dir) {
    const { y } = this.place(room, 0, r);
    this.until(() => this.p.y >= y - 0.01 && this.p.mode === 'free', 4, `to be up in ${room} ${r}`, { [dir]: true, jump: true });
  }
  // Throws the spear up from here and climbs to the top of the beam.
  rope(what) {
    this.step({ up: true, thrust: true });
    this.until(() => this.s.line?.state === 'stuck', 1.5, `the spear to stick, ${what}`);
    const { top, x } = this.s.line;
    const [west, east] = [x < this.p.x - 0.1, x > this.p.x + 0.1];
    this.until(() => Math.abs(this.p.x - x) < 0.3, 2, 'the rope', { left: west, right: east });
    this.until(() => this.p.mode === 'rope', 1, 'to hold the rope', { up: true });
    this.until(() => this.p.mode === 'free' && this.p.y >= top - 0.01, 8, `the beam, ${what}`, { up: true });
    this.until(() => this.p.spear, 2, 'the spear to come back');
  }
  // From the shaft past him through the trench, and up into the cellar.
  toRope() {
    this.go('corridor', 37);
    this.until(() => this.p.grounded, 3, 'the corridor floor');
    this.go('corridor', 27);
    this.until(() => this.p.crawl && this.p.mode === 'free', 5, 'the trench', { down: true });
    this.go('corridor', 10, NONE, 30);
    this.until(() => this.p.mode === 'free' && !this.p.crawl, 5, 'the hatch', { up: true });
    this.go('corridor', 4);
    this.until(() => this.p.mode === 'ladder', 1, 'the ladder', { up: true });
    this.until(() => this.p.mode === 'free', 9, 'the cellar', { up: true });
    this.go('cellar', 9);
    this.go('cellar', 21, { down: true });
    this.go('cellar', 35);
    this.until(() => this.p.grounded, 3, 'the pit');
    assert.ok(this.p.rope, 'the rope lay in the pit');
  }
  // Out of the pit and back to the floor of the shaft.
  toShaftAgain() {
    this.go('cellar', 29);
    this.rope('cellar');
    this.go('cellar', 21);
    this.go('cellar', 10, { down: true });
    this.go('cellar', 4);
    this.until(() => this.p.mode === 'ladder', 1, 'the ladder', { down: true });
    this.until(() => this.p.mode === 'free', 9, 'the corridor', { down: true });
    this.go('corridor', 10);
    this.until(() => this.p.crawl && this.p.mode === 'free', 5, 'the trench', { down: true });
    this.go('corridor', 27, NONE, 30);
    // Not while he stands over the hatch.
    this.until(() => Math.abs(this.h.x - this.p.x) > 2, 60, 'him to go away');
    this.until(() => this.p.mode === 'free' && !this.p.crawl, 5, 'the hatch', { up: true });
    this.go('corridor', 38);
    this.heave('corridor', 7, 'right');
    this.go('shaft', 4);
  }
  toBunkerEnd() {
    this.go('bunker', 23, NONE, 30);
    assert.ok(this.p.spear, 'the spear lay on the way');
    this.go('bunker', 13, { down: true });
    this.until(() => this.p.mode === 'free' && this.p.y >= this.place('bunker', 0, 7).y - 0.01, 3, 'to be up on the block', { left: true, jump: true });
    this.go('bunker', 7);
    this.thrust();
    this.thrust();
    this.go('bunker', 2);
  }
  toShaftFloor() {
    this.go('shaft', 5);
    this.until(() => this.p.mode === 'ladder', 1, 'the ladder', { down: true });
    this.until(() => this.p.mode === 'free', 10, 'the floor', { down: true });
  }
  toShaftTop() {
    this.go('shaft', 5);
    this.until(() => this.p.mode === 'ladder', 1, 'the ladder', { up: true });
    this.until(() => this.p.mode === 'free', 10, 'the top', { up: true });
  }
}

const tests = [];
const test = (name, run) => tests.push({ name, run });

// Shakes from side to side, so many presses a second.
const shaking = (g, rate) => {
  let t = 0;
  return () => {
    t += DT;
    return Math.floor(t * rate) % 2 ? { left: true } : { right: true };
  };
};
// Fights him the way he is meant to be fought: strike when his arms are down,
// go back when they are up.
function fight(g, away) {
  let seen = 0;
  g.until(() => g.h.state === 'down', 60, 'him to lie still', () => {
    const { h, p } = g;
    const d = Math.abs(h.x - p.x);
    const to = h.x < p.x ? 'left' : 'right';
    const from = h.x < p.x ? 'right' : 'left';
    seen = h.state === 'raise' || h.state === 'lunge' ? seen + DT : 0;
    if (seen > REACT) return away === 'duck' ? { down: true } : { [from]: true };
    if (seen > 0 || h.state === 'hurt') return NONE;
    const facing = p.facing === Math.sign(h.x - p.x);
    if (h.state === 'stumble') return d > 1.5 || !facing ? { [to]: true } : { thrust: !p.thrust };
    if (h.state === 'walk') return !facing ? { [to]: true } : d < 1.88 ? { thrust: !p.thrust } : NONE;
    return NONE;
  });
}

test('1. the loop can be walked from the beach to the top of the dune, past him through the trench', () => {
  const g = new Player();
  g.toBunkerEnd();
  g.toShaftFloor();
  g.toRope();
  g.toShaftAgain();
  g.go('shaft', 11);
  g.rope('shaft');
  g.go('gallery', 22);
  g.until(() => g.p.grounded, 3, 'the gallery floor');
  g.go('gallery', 33, { down: true });
  g.go('under', 24, { down: true }, 30);
  g.go('under', 42);
  g.until(() => g.p.mode === 'ladder', 1, 'the last ladder', { up: true });
  g.until(() => g.p.mode === 'free', 6, 'the open air', { up: true });
  assert.equal(g.s.room, 'beach');
  g.go('beach', 12);
  g.rope('stair');
  g.until(() => g.s.phase === 'done', 20, 'the top of the dune', { left: true, up: true });
  assert.equal(g.s.stats.grabs, 0);
  assert.deepEqual(g.s.stats.trail.map((k) => k.room), ['beach', 'bunker', 'shaft', 'corridor', 'cellar', 'corridor', 'shaft', 'gallery', 'under', 'beach', 'dune']);
  return `${g.s.stats.time.toFixed(0)} s, never held; ${(g.s.stats.time - g.s.stats.roped).toFixed(0)} s from the rope`;
});

test('2. every room can be walked back again', () => {
  const g = new Player();
  g.toBunkerEnd();
  g.toShaftFloor();
  g.go('corridor', 37);
  g.until(() => g.p.grounded, 3, 'the corridor floor');
  const up = (y, dir) => g.until(() => g.p.y >= y - 0.01 && g.p.mode === 'free', 4, `to be up at ${y}`, { [dir]: true, jump: true });
  up(g.place('corridor', 0, 7).y, 'right');
  g.toShaftTop();
  g.go('bunker', 7);
  up(g.place('bunker', 0, 7).y, 'right');
  g.go('bunker', 13);
  g.go('bunker', 31, { down: true }, 30);
  g.go('beach', 47, NONE, 30);
});

test('3. walls and ceilings hold', () => {
  const g = new Player();
  g.put('bunker', 31, 9);
  g.go('bunker', 18, { down: true });
  g.for(0.5);
  assert.ok(g.p.crawl, 'nobody stands up under the slab');
  g.for(0.3, { jump: true });
  assert.equal(g.p.y, g.place('bunker', 0, 9).y, 'or jumps there');
  const k = new Player();
  k.until(() => false || k.p.x < k.place('bunker', 22, 0).x + 0.2, 20, 'the slab', { left: true });
  k.for(1, { left: true });
  assert.ok(k.p.x > k.place('bunker', 21, 0).x, 'nobody walks through the slab standing');
  // The ceiling of the corridor cuts a jump short.
  k.put('corridor', 30, 10);
  k.h.state = 'down';
  let high = 0;
  for (let t = 0; t < 1; t += DT) {
    k.step({ jump: t < 0.5 });
    high = Math.max(high, k.p.y - k.place('corridor', 0, 10).y);
  }
  assert.ok(high <= 2 - BODY.stand + 1e-6, `${high}`);
  return `a jump in the corridor is ${high.toFixed(2)} m`;
});

test('4. the boards take two thrusts, and nothing opens them without the spear', () => {
  const g = new Player();
  g.put('bunker', 7, 9);
  g.for(1, { left: true });
  g.thrust();
  g.thrust();
  g.for(1, { left: true });
  assert.ok(g.p.x > g.place('bunker', 5, 0).x);
  g.sim.debug.giveSpear();
  g.thrust();
  assert.ok(g.world.solid(62 + 5, 27 + 8));
  g.thrust();
  assert.ok(!g.world.solid(62 + 5, 27 + 6) && !g.world.solid(62 + 5, 27 + 9));
});

test('5. a player who stands still sees the arms go up well before the grab', () => {
  const g = new Player();
  g.meet();
  g.until(() => g.h.state === 'raise', 5, 'him to reach');
  const t = g.until(() => g.p.grab, 3, 'the grab');
  assert.ok(t >= 0.55, `${t}`);
  return `${t.toFixed(2)} s`;
});

// From every distance he may begin at, with a wall behind the player or not.
const starts = [0.55, 0.7, 0.9, 1.1, 1.3, 1.45, 1.8, 2.4];
const walls = { open: 24, wall: 3 };
function reachFrom(gap, where, crawl) {
  const g = new Player();
  g.meet(gap, walls[where]);
  // Against the wall in the west he comes from the east.
  if (where === 'wall') {
    g.p.x = 1 + BODY.half;
    g.h.x = g.p.x + gap;
  }
  g.p.crawl = crawl;
  Object.assign(g.h, { state: 'raise', t: 0, aim: crawl ? 'low' : 'high', facing: Math.sign(g.p.x - g.h.x) });
  g.for(REACT, crawl ? { down: true } : NONE);
  return g;
}

test('6a. ducking late gets out of a high grab, also with a wall behind', () => {
  for (const where of Object.keys(walls)) {
    for (const gap of starts) {
      const g = reachFrom(gap, where, false);
      g.until(() => g.h.state === 'stumble', 2, 'the miss', { down: true });
      assert.ok(!g.p.grab, `${where}, ${gap} m`);
    }
  }
});

test('6b. standing up late gets out of a low grab, also with a wall behind', () => {
  for (const where of Object.keys(walls)) {
    for (const gap of starts) {
      const g = reachFrom(gap, where, true);
      g.until(() => g.h.state === 'stumble', 2, 'the miss');
      assert.ok(!g.p.grab, `${where}, ${gap} m`);
    }
  }
});

test('6c. backing off late gets out of a high grab in the open', () => {
  const caught = starts.filter((gap) => {
    const g = reachFrom(gap, 'open', false);
    g.until(() => g.h.state !== 'raise' && g.h.state !== 'lunge', 2, 'the end of it', { right: true });
    return g.p.grab;
  });
  // From where he starts by himself it must work.
  assert.ok(caught.every((gap) => gap < 1.3), `caught from ${caught}`);
  return caught.length ? `too late from ${caught.join(', ')} m, where only ducking helps` : 'from every distance';
});

test('7a. shaking gets him off before he takes a heart, also with no breath', () => {
  const took = [];
  for (const breath of [BREATH.max, 0]) {
    for (const rate of [4, 5, 7]) {
      const g = new Player();
      g.meet(1);
      g.until(() => g.p.grab, 5, 'the grab');
      g.p.breath = breath;
      const t = g.until(() => !g.p.grab, 8, 'him to let go', shaking(g, rate));
      assert.equal(g.p.hearts, HEARTS, `${rate} presses a second, breath ${breath}`);
      if (breath === 0) took.push(`${rate}/s ${t.toFixed(1)} s`);
    }
  }
  return `with no breath: ${took.join(', ')}`;
});

test('7a2. the same for a player who needs a second to understand, with four presses a second', () => {
  const g = new Player();
  g.meet(1);
  g.until(() => g.p.grab, 5, 'the grab');
  g.p.breath = 0;
  g.step();
  assert.equal(g.s.hint, 'shake', 'the help is there at once');
  g.for(1);
  const t = g.until(() => !g.p.grab, 8, 'him to let go', shaking(g, 4));
  assert.equal(g.p.hearts, HEARTS);
  return `${(t + 1).toFixed(1)} s of ${GRAB.least}`;
});

test('7b. who does nothing loses one heart for each grab, and never more', () => {
  const g = new Player();
  g.meet(1);
  for (let n = 1; n < HEARTS; n++) {
    const from = g.until(() => g.p.grab, 20, `grab ${n}`);
    const t = g.until(() => !g.p.grab, 10, 'him to let go');
    assert.equal(g.p.hearts, HEARTS - n);
    assert.ok(t >= GRAB.least - 0.05, `held ${t}`);
    assert.ok(from >= 0);
  }
  g.until(() => g.s.phase === 'dead', 20, 'the last heart');
  g.until(() => g.s.phase === 'play', TIME.dead + TIME.wake + 1, 'to wake');
  assert.equal(g.s.room, 'shaft');
  assert.equal(g.p.hearts, HEARTS);
  assert.ok(g.p.spear, 'the spear is kept');
  assert.equal(g.h.hits, HIM.hits);
});

test('7c. he cannot get on again at once', () => {
  const g = new Player();
  g.meet(1);
  g.until(() => g.p.grab, 5, 'the grab');
  g.until(() => !g.p.grab, 8, 'him to let go', shaking(g, 7));
  const t = g.until(() => g.p.grab, 20, 'the next grab');
  assert.ok(t > 2, `${t}`);
  return `${t.toFixed(1)} s until the next, standing still`;
});

test('8a. he can be beaten without a scratch by backing off', () => {
  const g = new Player();
  g.meet(3, 30);
  fight(g, 'back');
  assert.equal(g.s.stats.grabs, 0);
  return `${g.s.stats.time.toFixed(1)} s`;
});

test('8b. and by ducking', () => {
  const g = new Player();
  g.meet(3, 30);
  fight(g, 'duck');
  assert.equal(g.s.stats.grabs, 0);
  return `${g.s.stats.time.toFixed(1)} s`;
});

test('8c. thrusting without looking does not beat him', () => {
  const g = new Player();
  g.meet(3, 30);
  let i = 0;
  g.until(() => g.p.grab || g.h.state === 'down', 30, 'an end', () => ({ thrust: i++ % 3 === 0 }));
  assert.ok(g.p.grab, 'he got hold first');
  return `held after ${HIM.hits - g.h.hits} hits`;
});

test('8d. shaking him off is no short way to beat him', () => {
  const g = new Player();
  g.meet(1);
  g.until(() => g.p.grab, 5, 'the grab');
  g.until(() => !g.p.grab, 8, 'him to let go', shaking(g, 7));
  const before = g.h.hits;
  let i = 0;
  g.until(() => g.h.state === 'raise' || g.p.grab, 10, 'him to reach again', () => (g.p.facing !== Math.sign(g.h.x - g.p.x) ? { [g.h.x < g.p.x ? 'left' : 'right']: true } : { thrust: i++ % 3 === 0 }));
  assert.ok(before - g.h.hits <= 1, `${before - g.h.hits} hits while he lay`);
});

test('8d2. walking into him is no way past him, with or without shaking', () => {
  const out = [];
  for (const shakes of [false, true]) {
    const g = new Player();
    g.sim.debug.giveSpear();
    g.put('corridor', 38, 10);
    const shake = shaking(g, 6);
    let west = g.p.x;
    for (let t = 0; t < 40 && g.s.phase === 'play'; t += DT) {
      g.step(g.p.grab && shakes ? shake() : { left: true, up: true });
      west = Math.min(west, g.p.x);
    }
    assert.notEqual(g.s.phase, 'done');
    assert.ok(west > g.place('corridor', 5, 0).x, `got to ${west}`);
    out.push(`${shakes ? 'shaking' : 'not shaking'}: ${g.s.stats.grabs} grabs, ${g.s.stats.lost} hearts`);
  }
  return out.join('; ');
});

test('8d3. ducking under him is a way past', () => {
  const g = new Player();
  g.meet(1.4);
  g.until(() => g.h.state === 'raise', 3, 'him to reach');
  g.for(REACT);
  g.until(() => g.h.state === 'stumble', 2, 'the miss', { down: true });
  g.until(() => g.p.x < g.h.x - 1, 3, 'to be past him', { left: true });
  assert.ok(!g.p.grab);
});

test('8e. he cannot be hit from where he cannot answer', () => {
  const g = new Player();
  g.sim.debug.giveSpear();
  g.put('corridor', 40, 7);
  g.p.facing = -1;
  g.h.state = 'walk';
  let i = 0;
  g.for(12, NONE);
  for (let t = 0; t < 8; t += DT) g.step({ down: true, thrust: i++ % 3 === 0 });
  assert.equal(g.h.hits, HIM.hits);
  assert.equal(g.s.stats.grabs, 0);
});

test('9. he stays on his floor and in his room, and goes home when left', () => {
  const g = new Player();
  g.meet(2, 27);
  g.until(() => g.p.mode === 'free' && g.p.crawl && g.p.y < g.h.y, 5, 'the trench', { down: true });
  for (let i = 0; i < 1800; i++) {
    g.step(i % 600 < 300 ? { left: true } : { right: true });
    assert.equal(g.h.y, g.place('corridor', 0, 10).y);
    assert.ok(!g.p.grab);
  }
  g.put('shaft', 8, 22);
  g.until(() => g.h.state === 'still', 40, 'him to go home');
  assert.ok(Math.abs(g.h.x - g.place('corridor', 18, 0).x) < 0.2);
});

// Goes down through the hatch in the east before his eyes.
function hide(seed) {
  const g = new Player(seed);
  g.meet(3, 27);
  g.until(() => g.p.crawl && g.p.mode === 'free', 3, 'the trench', { down: true });
  return g;
}

test('9b. he does not know where the player is under the floor: his way is the same wherever that is', () => {
  for (const seed of [1, 2, 3]) {
    const a = hide(seed);
    const b = hide(seed);
    for (let t = 0; t < 40; t += DT) {
      a.step(a.p.x > a.place('corridor', 11, 0).x ? { left: true } : NONE); // to the other end
      b.step();
      assert.equal(a.h.x, b.h.x, `after ${t.toFixed(1)} s, seed ${seed}`);
      assert.equal(a.h.state, b.h.state);
    }
    assert.ok(Math.abs(a.p.x - b.p.x) > 7);
    assert.equal(a.s.stats.grabs + b.s.stats.grabs, 0);
  }
});

test('9c. he goes to where the player vanished, stoops over it, and then wanders', () => {
  const spans = [];
  for (let seed = 1; seed <= 8; seed++) {
    const g = hide(seed);
    const at = g.place('corridor', 27, 0).x;
    g.until(() => g.h.state === 'look', 6, 'him to look');
    assert.ok(Math.abs(g.h.x - at) < 0.7, `looks at ${g.h.x}, not ${at}`);
    assert.ok(g.h.stoops);
    let [lo, hi, turns, still, facing] = [99, 0, 0, 0, g.h.facing];
    for (let t = 0; t < 30; t += DT) {
      const before = g.h.x;
      g.step();
      assert.ok(['search', 'look'].includes(g.h.state), g.h.state);
      [lo, hi] = [Math.min(lo, g.h.x), Math.max(hi, g.h.x)];
      if (g.h.facing !== facing) turns++;
      facing = g.h.facing;
      // He never walks on the spot.
      still = g.h.state === 'search' && g.h.x === before ? still + 1 : 0;
      assert.ok(still < 3, 'walks on the spot');
    }
    assert.ok(hi - lo > 2.5 && hi - lo <= 2 * HIM.strays + 0.1, `covers ${hi - lo}`);
    assert.ok(turns >= 4, `${turns} turns`);
    spans.push((hi - lo).toFixed(0));
  }
  return `covers ${spans.join(', ')} m in 30 s`;
});

test('9d. coming up behind his back is not noticed, in front of him it is, and he wakes before he hunts', () => {
  const up = (gap, facing) => {
    const g = hide(1);
    const hatch = g.place('corridor', 27, 0).x;
    Object.assign(g.h, { x: hatch - gap, facing, state: 'look', t: 0, wait: 9, stoops: true });
    const states = new Set();
    g.until(() => { states.add(g.h.state); return g.p.mode === 'free' && !g.p.crawl; }, 4, 'the hatch', { up: true });
    for (let t = 0; t < 0.3; t += DT) {
      g.step();
      states.add(g.h.state);
    }
    return [...states].slice(0, 2).join(' ');
  };
  assert.equal(up(2, -1), 'look');
  assert.equal(up(4, -1), 'look');
  assert.equal(up(0.9, -1), 'look wake');
  assert.equal(up(3, 1), 'look wake');
  assert.equal(up(6, 1), 'look');
});

test('8f. pressing thrust all the time does not beat him, from wherever it starts', () => {
  const counts = {};
  for (let gap = 0.6; gap < 6; gap += 0.05) {
    const g = new Player();
    g.meet(gap, 30);
    let i = 0;
    g.until(() => g.p.grab || g.h.state === 'down', 30, 'an end', () => ({ thrust: i++ % 3 === 0 }));
    assert.ok(g.p.grab, `he got hold first, from ${gap.toFixed(2)} m`);
    const hits = HIM.hits - g.h.hits;
    counts[hits] = (counts[hits] || 0) + 1;
  }
  return Object.entries(counts).map(([hits, n]) => `${hits} hits before he held: ${n} times`).join(', ');
});

test('8g. a hit from as far as the spear reaches is still answered', () => {
  const g = new Player();
  g.meet(1.89, 30);
  g.h.state = 'stumble';
  g.thrust();
  assert.equal(g.h.hits, HIM.hits - 1);
  assert.equal(g.until(() => g.h.state !== 'hurt', 1, 'him to recover') < HIM.hurt, true);
  assert.equal(g.h.state, 'raise');
});

test('13. what is struck says where, once, and the effects of it come to an end', () => {
  const g = new Player();
  const seen = [];
  const effects = createEffects(() => 1, g.world);
  const step = (input) => {
    g.step(input);
    const events = g.s.events.splice(0);
    seen.push(...events);
    effects.happened(events);
    effects.step(DT, g.s.freeze > 0);
  };
  const jab = () => {
    step({ thrust: true });
    for (let t = 0; t < 0.8; t += DT) step();
  };
  g.sim.debug.giveSpear();
  g.put('bunker', 7, 9);
  jab();
  jab();
  const struck = seen.filter((e) => ['wood', 'break', 'clank'].includes(e.id));
  assert.deepEqual(struck.map((e) => e.id), ['wood', 'break'], 'one effect for each blow');
  const face = g.place('bunker', 5, 0).x + TILE / 2;
  for (const e of struck) assert.ok(Math.abs(e.x - face) < 0.01 && Math.abs(e.y - g.p.y - SPEAR.high) < 0.01, `${e.x}, ${e.y}`);
  g.meet(1.5, 30);
  g.h.state = 'stumble';
  jab();
  const hit = seen.find((e) => e.id === 'hit');
  assert.ok(Math.abs(hit.x - g.p.x) < SPEAR.reach + 0.01 && hit.y > g.p.y);
  assert.ok(effects.count > 0);
  effects.step(1, false);
  effects.happened([hit]);
  effects.step(0.1, true);
  assert.ok(effects.pale && effects.kick !== undefined && effects.count > 0, 'a blow shows also at ten pictures a second');
  for (let i = 0; i < 400; i++) effects.happened([{ ...hit, id: ['hit', 'fall', 'glance', 'clank', 'off'][i % 5] }]);
  effects.step(0, false);
  assert.ok(effects.count <= 160, `${effects.count}`);
  for (let t = 0; t < 4; t += DT) effects.step(DT, false);
  assert.ok(effects.count <= 12, `only planks are left, not ${effects.count}`);
  assert.equal(effects.kick, 0);
  assert.ok(!effects.pale);
});

test('9e. he never stops on the line between two floor tiles', () => {
  const g = new Player();
  const { y } = g.place('corridor', 20, 10);
  for (let x = 5; x <= 18; x += TILE) for (const off of [-1e-7, 0, 1e-7]) assert.ok(g.world.floorAt(x + off, y), `floor at ${x}`);
  for (let start = 0; start < 0.5; start += 0.01) {
    const k = new Player();
    k.meet(6 + start, 34);
    let x = k.h.x;
    for (let t = 0; t < 2; t += DT) {
      k.step();
      assert.ok(k.h.x > x, `stands at ${x}`);
      x = k.h.x;
    }
  }
});

// Where a rope is needed: a place under the free end, and the floor to reach.
const ROPES = [
  { what: 'stair', room: 'beach', c: 12, r: 23, top: 12, side: -1 },
  { what: 'shaft', room: 'shaft', c: 11, r: 22, top: 14, side: 1 },
  { what: 'cellar', room: 'cellar', c: 29, r: 13, top: 6, side: -1 },
];

test('14a. without the rope nobody gets up there, on foot, by jumping or off a ladder', () => {
  let tries = 0;
  for (const { what, room, c, r, top, side } of ROPES) {
    const goal = new Player().place(room, c, top).y;
    const starts = [];
    for (let off = 0; off <= 5; off += 0.25) starts.push({ x: -side * off, y: 0 });
    // From every height of the ladder in the shaft, and the floor above it.
    if (room === 'shaft') for (let y = 0; y <= 5.4; y += 0.1) starts.push({ ladder: y });
    for (const from of starts) {
      for (const wait of [0, 0.05, 0.1, 0.2, 0.35, 0.5]) {
        for (const keys of [{ jump: true }, { up: true }, { jump: true, up: true }]) {
          const g = new Player();
          g.sim.debug.giveSpear();
          g.put(room, c, r);
          g.h.state = 'down';
          if (from.ladder !== undefined) {
            g.p.x = g.place(room, 5, 0).x;
            g.p.y += from.ladder;
            g.p.mode = 'ladder';
          } else g.p.x += from.x;
          if (!g.world.free(g.p.x, g.p.y, BODY.crawl, BODY.ladderHalf)) continue;
          const dir = side > 0 ? 'right' : 'left';
          for (let t = 0; t < 2; t += DT) {
            g.sim.step({ [dir]: true, ...(t >= wait ? keys : NONE) }, DT);
            // Standing on the beam, or on the way up on to it.
            const over = g.p.mode === 'heave' ? g.p.heave.y1 : g.p.mode === 'free' && g.p.grounded ? g.p.y : -1;
            assert.ok(Math.abs(over - goal) > 0.01, `${what}: up from ${JSON.stringify(from)}, ${wait} s, ${Object.keys(keys)}`);
          }
          tries++;
        }
      }
    }
  }
  return `${tries} tries`;
});

test('14b. with it everybody gets up, from anywhere near the end of the beam, whichever key comes first', () => {
  for (const { what, room, c, r, top } of ROPES) {
    for (const off of [-0.6, -0.3, 0, 0.3, 0.6]) {
      for (const order of ['both', 'up', 'thrust']) {
        const g = new Player();
        g.sim.debug.giveSpear();
        g.sim.debug.giveRope();
        g.h.state = 'down';
        g.put(room, c, r);
        g.p.x += off;
        if (!g.world.free(g.p.x, g.p.y, BODY.stand, BODY.half)) continue;
        if (order !== 'both') for (let i = 0; i < 4; i++) g.step({ [order]: true });
        g.rope(`${what} ${off} ${order}`);
        assert.ok(Math.abs(g.p.y - g.place(room, 0, top).y) < 0.01, what);
        assert.ok(g.p.spear && !g.s.line);
      }
    }
  }
});

test('14c. the way back through the bunker works too: the gallery is a choice', () => {
  const g = new Player();
  g.toBunkerEnd();
  g.toShaftFloor();
  g.toRope();
  g.toShaftAgain();
  g.toShaftTop();
  g.go('bunker', 7);
  g.heave('bunker', 7, 'right');
  g.go('bunker', 13);
  g.go('bunker', 31, { down: true }, 30);
  g.go('beach', 12, NONE, 30);
  g.rope('stair');
  g.until(() => g.s.phase === 'done', 20, 'the top of the dune', { left: true, up: true });
});

test('14d. a spear that meets no wood falls back into the hand, and one left behind comes after', () => {
  const g = new Player();
  g.sim.debug.giveSpear();
  g.sim.debug.giveRope();
  g.put('beach', 50, 23);
  g.step({ up: true, thrust: true });
  g.until(() => !g.p.spear, 1, 'the throw');
  g.until(() => g.p.spear, 2, 'the spear');
  // Against a ceiling it rings.
  g.put('gallery', 20, 9);
  g.s.events.length = 0;
  g.step({ up: true, thrust: true });
  g.until(() => !g.p.spear, 1, 'the throw');
  g.until(() => g.p.spear, 2, 'the spear');
  assert.ok(g.s.events.some((e) => e.id === 'clank'));
  // Walking off, and pulling it back.
  for (const leave of [true, false]) {
    g.put('beach', 12, 23);
    g.step({ up: true, thrust: true });
    g.until(() => g.s.line?.state === 'stuck', 2, 'the spear to stick');
    g.for(1);
    assert.equal(g.s.line.state, 'stuck', 'it stays while the player is there');
    if (leave) g.go('beach', 22);
    else g.step({ thrust: true });
    g.until(() => g.p.spear, 2, 'the spear');
    assert.equal(g.p.thrust, null, 'pulling is no thrust');
  }
});

test('14d2. a throw under a low ceiling is finished before the spear is in the hand again', () => {
  for (const [room, c, r] of [['cellar', 22, 6], ['cellar', 28, 6], ['corridor', 8, 10], ['under', 7, 7], ['beach', 5, 23]]) {
    const g = new Player();
    g.sim.debug.giveSpear();
    g.sim.debug.giveRope();
    g.h.state = 'down';
    g.put(room, c, r);
    g.step({ up: true, thrust: true });
    g.until(() => !g.p.spear, 1, 'the throw');
    g.until(() => { assert.ok(!(g.p.cast && g.p.spear) || !g.p.cast.thrown, `${room} ${c}`); return g.p.spear; }, 2, 'the spear');
    assert.equal(g.p.cast, null);
  }
});

test('14e. the hatch is bolted from above, opens from below, and stays open', () => {
  const g = new Player();
  g.go('beach', 42);
  g.for(0.5, { down: true });
  assert.equal(g.s.room, 'beach');
  assert.equal(g.s.message.id, 'bolted');
  g.put('under', 42, 7);
  g.until(() => g.s.room === 'beach' && g.p.mode === 'free', 8, 'the beach', { up: true });
  g.go('beach', 46);
  g.go('beach', 42);
  g.until(() => g.s.room === 'under' && g.p.mode === 'free', 8, 'the way down', { down: true });
});

test('14f. the spear is never lost, whatever is pressed', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 24; run++) {
    const g = new Player(run + 1);
    g.sim.debug.giveSpear();
    g.sim.debug.giveRope();
    if (run % 4 === 3) g.meet(3, 24);
    else g.put(ROPES[run % 4].room, ROPES[run % 4].c, ROPES[run % 4].r);
    let keys = NONE;
    let next = 0;
    for (let t = 0; t < 40; t += DT) {
      if (t >= next) {
        keys = { left: rnd() < 0.35, right: rnd() < 0.35, up: rnd() < 0.5, down: rnd() < 0.15, jump: rnd() < 0.2, thrust: rnd() < 0.4 };
        next = t + 0.05 + rnd() * 0.5;
      }
      g.step(keys);
      assert.ok(g.p.spear || g.s.line, 'in the hand or on the rope');
      if (g.s.phase === 'done') break;
    }
    if (g.s.phase !== 'done') g.until(() => g.p.spear || g.s.line?.state === 'stuck', 6, 'the spear');
  }
});

test('10. no keys, however pressed, put anybody inside a wall', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const keys = ['left', 'right', 'up', 'down', 'jump', 'thrust'];
  const seen = new Set();
  const places = [['bunker', 31, 9], ['bunker', 13, 9], ['shaft', 10, 9], ['shaft', 4, 22], ['corridor', 38, 10], ['corridor', 27, 10], ['corridor', 15, 13], ['corridor', 6, 10]];
  for (let run = 0; run < 64; run++) {
    const g = new Player();
    if (run % 2) g.sim.debug.giveSpear();
    g.put(...places[run % places.length]);
    let input = {};
    for (let i = 0; i < 3600; i++) {
      if (rnd() < 0.08) input = Object.fromEntries(keys.map((k) => [k, rnd() < (k === 'left' || k === 'right' ? 0.45 : 0.25)]));
      g.step(input);
      const { p, h } = g;
      assert.ok([p.x, p.y, p.vx, p.vy, p.breath, h.x, h.y].every(Number.isFinite));
      if (h.state !== 'on') assert.ok(g.world.free(h.x, h.y, HIM.tall, HIM.half), `he fits at ${h.x}`);
      seen.add(p.mode).add(h.state).add(g.s.phase);
    }
  }
  for (const k of ['ladder', 'heave', 'on', 'lying', 'dead']) assert.ok(seen.has(k), `${k} came up`);
});

// ---- the poses: hands and knees are where they hold ----

const ARM = 11;
const far = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);
const shoulder = (pose) => [pose.neck[0] - 0.6, pose.neck[1] - 1.5];
const STAND = { hipY: 14.65, lean: 0, sag: 0, feet: [[2, 0], [-3, 0]], arms: [[0, 0.2], [0, 0.2]] };
const body = (more) => ({ x: 10, y: 3, vx: 0, vy: 0, facing: 1, mode: 'free', grounded: true, crawl: false, spear: true, thrust: null, heave: null, ...more });
const around = { ahead: 200, guard: 0.46, top: 99, low: false };
const onShaft = (hand, { tip, butt }) => {
  const n = far(tip, butt);
  return Math.abs((hand[0] - butt[0]) * (tip[1] - butt[1]) - (hand[1] - butt[1]) * (tip[0] - butt[0])) / n < 0.01 && far(hand, butt) <= n && far(hand, tip) <= n;
};

test('12a. the spear is out when it can hit, at the reach the rules have, with both hands on it', () => {
  assert.equal(thrustAt(SPEAR.ready).out, 1);
  assert.equal(thrustAt(SPEAR.ready + SPEAR.out).out, 1);
  for (const crawls of [false, true]) {
    // The figure is moved back from a wall when it crawls, so 15 is as near as it gets.
    for (const ahead of crawls ? [200, 24, 15] : [200, 24, 14, 8]) {
      for (let t = 0; t < SPEAR.ready + SPEAR.out + SPEAR.back; t += DT) {
        const pose = settle(playerPose(body({ thrust: { t }, crawl: crawls }), STAND, { ...around, ahead, guard: guardFor(ahead) }));
        const { tip, butt } = pose.spear;
        const what = `crawl ${crawls}, ${ahead} px, ${t.toFixed(2)} s`;
        assert.ok(Math.abs(far(tip, butt) - SHAFT.ahead - SHAFT.behind) < 0.01, `keeps its length: ${what}`);
        assert.ok(tip[0] <= ahead + 0.01, `point through the wall at ${tip[0].toFixed(1)}: ${what}`);
        assert.ok(onShaft(pose.hands[0], pose.spear), `near hand on the shaft: ${what}`);
        if (!crawls) assert.ok(onShaft(pose.hands[1], pose.spear), `far hand on the shaft: ${what}`);
        for (const hand of crawls ? [pose.hands[0]] : pose.hands) assert.ok(far(shoulder(pose), hand) <= ARM + 0.8, `within reach, ${far(shoulder(pose), hand).toFixed(1)}: ${what}`);
        if (t >= SPEAR.ready && t <= SPEAR.ready + SPEAR.out) {
          assert.ok(Math.abs(tip[0] - Math.min(ahead, SPEAR.reach * PPM)) < 0.01, `point at ${tip[0]}: ${what}`);
          assert.ok(Math.abs(tip[1] - (crawls ? SPEAR.low : SPEAR.high) * PPM) < 0.01, `height ${tip[1]}: ${what}`);
        }
      }
    }
  }
});

test('12b. crawling, a planted hand or knee does not slide and nothing goes through the floor', () => {
  let last = null;
  let planted = 0;
  for (let i = 0; i < 200; i++) {
    const p = body({ x: 10 + i * 1.3 * DT, vx: 1.3, crawl: true });
    const pose = crawl(p, 200);
    const points = [...pose.hands, ...pose.knees];
    const now = points.map(([x, y], n) => (y <= (n < 2 ? 2 : 2.5) + 1e-6 ? p.x * PPM + x : null));
    now.forEach((x, n) => {
      if (x === null || last?.[n] == null) return;
      assert.ok(Math.abs(x - last[n]) < 0.01, `${n} slid ${x - last[n]}`);
      planted++;
    });
    assert.ok(now.filter((x) => x !== null).length >= 2, 'two of four hold the weight');
    for (const [, y] of [...points, ...pose.feet, ends(pose.spear).butt]) assert.ok(y >= -0.01);
    last = now;
  }
  assert.ok(planted > 300);
});

test('12c. climbing, hands and feet that carry stay on a rung', () => {
  let held = 0;
  let last = null;
  for (let i = 0; i < 200; i++) {
    const p = body({ y: 3 + i * 2 * DT, mode: 'ladder' });
    const pose = climb(p, 99);
    const now = [...pose.hands, ...pose.feet].map(([, y]) => p.y * PPM + y);
    now.forEach((y, n) => {
      if (!last || Math.abs(y - last[n]) > 0.01) return;
      held++;
      // Rungs are at 3 and 8 of every 10 pixels. A boot stands on top of one.
      assert.ok(Math.abs(((y - (n < 2 ? 3 : 4)) / 5) - Math.round((y - (n < 2 ? 3 : 4)) / 5)) < 0.01, `${n} holds at ${y}`);
    });
    last = now;
  }
  assert.ok(held > 300, `${held}`);
});

test('12e. up the rope one hand always holds it, does not slide, and is within reach', () => {
  let last = null;
  let holds = 0;
  for (let i = 0; i < 200; i++) {
    const p = body({ y: 3 + i * ROPE.climb * DT, mode: 'rope' });
    const pose = shin(p, 200);
    const now = pose.hands.map(([x, y]) => {
      assert.equal(x, ROPE_AT);
      assert.ok(Math.hypot(x - pose.neck[0] + 0.6, y - pose.neck[1] + 1.5) < 11.6, `hand at ${y}`);
      return p.y * PPM + y;
    });
    // The hand that does not move upwards is the one that holds.
    if (last) {
      const still = now.filter((y, n) => Math.abs(y - last[n]) < 0.01).length;
      if (still >= 1) holds++;
    }
    last = now;
  }
  assert.ok(holds > 185, `${holds} of 199`);
});

test('12f. the throw goes from the held spear to both arms up, without a jump on the way', () => {
  const p = body({ spear: true, rope: true });
  const walking = { hipY: 15, lean: 0.02, feet: [[1, 0], [-2, 0]], arms: [[0.1, 0.2], [0, 0.1]] };
  let last = null;
  for (let t = 0; t <= ROPE.ready + ROPE.after; t += DT / 2) {
    p.spear = t < ROPE.ready;
    p.cast = { t, thrown: !p.spear };
    const pose = settle(playerPose(p, walking, { ahead: 200, guard: 0.47, top: 0 }));
    if (last) for (const [n, [x, y]] of [pose.hip, pose.neck].entries()) assert.ok(Math.hypot(x - last[n][0], y - last[n][1]) < 4, `${n} jumps at ${t.toFixed(3)} s`);
    if (p.spear) assert.ok(pose.spear.tip[1] > pose.spear.butt[1] && pose.spear.butt[1] > -1, 'never through the floor');
    last = [pose.hip, pose.neck];
  }
  assert.ok(cast(body({ cast: { t: ROPE.ready, thrown: true } }), { hip: [0, 15], neck: [0, 26], hands: [[0, 14], [0, 14]], feet: [] }).hands[0][1] > 30);
});

test('12c2. at the hatch the hands are never over the floor, going up or down', () => {
  const g = new Player();
  const floor = g.place('shaft', 5, 9).y;
  let seen = 0;
  const look = () => {
    if (g.p.mode !== 'ladder') return;
    assert.ok(Math.abs(g.world.ladderEnd(g.p.x, g.p.y) - floor) < 1e-6, `at ${g.p.y}`);
    const top = (floor - g.p.y) * PPM;
    for (const [, y] of climb(g.p, top).hands) assert.ok(y <= top + 1.01, `hand ${y} over ${top}`);
    seen++;
  };
  g.put('shaft', 5, 9);
  g.until(() => { look(); return g.p.mode === 'free' && g.p.y < floor - 1; }, 5, 'the way down', { down: true });
  g.until(() => { look(); return g.p.mode === 'free' && g.p.y === floor; }, 5, 'the way up', () => ({ up: true }));
  assert.ok(seen > 150);
});

test('12c3. on to a ladder and off it the player turns by way of a stoop, not at once', () => {
  const stand = { kind: 'stand', ...playerPose(body(), STAND, around) };
  const ladder = { kind: 'climb', ...climb(body({ mode: 'ladder' }), 99) };
  for (const [from, to] of [[stand, ladder], [ladder, stand]]) {
    for (const k of [0, 0.5, 0.9]) {
      const { behind, spear } = settle(blendPose(from, to, k));
      assert.ok(!behind);
      assert.ok(Math.abs(far(spear.tip, spear.butt) - SHAFT.ahead - SHAFT.behind) < 0.01);
    }
    assert.equal(!!blendPose(from, to, 1).behind, to === ladder);
  }
});

test('12d. heaving, the hands stay on the edge until a knee is over it, and nothing goes through it', () => {
  for (const tall of [0.5, 1, 1.5]) {
    for (const facing of [1, -1]) {
      const corner = 10;
      const x0 = corner - facing * BODY.half;
      const x1 = corner + facing * (BODY.half + 0.02);
      for (let k = 0; k <= 1; k += 0.05) {
        const p = body({ facing, mode: 'heave', heave: { t: k, time: 1, x0, y0: 3, x1, y1: 3 + tall }, y: 3 + tall * Math.min(1, k / 0.7), x: x0 + (x1 - x0) * Math.max(0, (k - 0.7) / 0.3) });
        const pose = heave(p, false);
        // Back from the soles to the corner.
        const edge = ([x, y]) => [x + (p.x - corner) * facing * PPM, y + (p.y - 3 - tall) * PPM];
        if (tall >= 1 && k < 0.7) pose.hands.map(edge).forEach(([x, y]) => assert.ok(x > 0 && x < 4 && Math.abs(y - 1) < 0.01, `hand at ${x}, ${y}`));
        for (const [x, y] of pose.feet.map(edge)) assert.ok(x <= 0 || y >= -0.01, `foot in the ledge at ${x.toFixed(1)}, ${y.toFixed(1)}, ${tall} m, ${k.toFixed(2)}`);
      }
    }
  }
});

test('11. every id has a string, and the rules have no DOM in them', () => {
  const dir = new URL('../src/rooms/', import.meta.url);
  const src = readFileSync(new URL('sim.js', dir), 'utf8');
  for (const [, id] of src.matchAll(/say\('(\w+)'\)/g)) assert.ok(id in strings.rooms.message, `message ${id}`);
  for (const [, id] of readFileSync(new URL('maps.js', dir), 'utf8').matchAll(/{ id: '(\w+)', from/g)) assert.ok(id in strings.rooms.hint, `hint ${id}`);
  assert.ok('shake' in strings.rooms.hint);
  for (const file of readdirSync(dir).filter((f) => ['sim.js', 'world.js', 'maps.js', 'tuning.js'].includes(f))) {
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bdocument\b|\bwindow\b|\bnavigator\b/, file);
    for (const [, from] of code.matchAll(/from '([^']+)'/g)) assert.match(from, /^\.\/\w+\.js$/, file);
  }
});

let failed = 0;
for (const { name, run } of tests) {
  try {
    const info = run();
    console.log(`ok    ${name}${info ? ` (${info})` : ''}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${err.message.split('\n').join('\n      ')}`);
  }
}
console.log(`\n${tests.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
