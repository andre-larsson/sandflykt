// Plays the slice through the simulation with the same input a keyboard gives.
// No browser. Exits non-zero if anything fails.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createPlayerMotion } from '../src/render/motion.js';
import { PPM } from '../src/render/land.js';
import { createSim, weightAt } from '../src/sim/sim.js';
import { groundHeight, waterDepth } from '../src/sim/terrain.js';
import { BREATH, BUNKER, DEPTH, JUMP, MOVE, PLACE, RADIO } from '../src/sim/tuning.js';
import { strings } from '../src/strings.js';

const DT = 1 / 60;
const NONE = {};

// A scripted player. It only sends input and reads the state.
class Player {
  constructor() {
    this.sim = createSim();
    this.s = this.sim.state;
  }
  get p() {
    return this.s.player;
  }
  step(input = NONE) {
    this.sim.step(input, DT);
  }
  wait(seconds) {
    for (let t = 0; t < seconds; t += DT) this.step();
  }
  waitUntil(done, limit, what) {
    for (let t = 0; t < limit; t += DT) {
      if (done()) return;
      this.step();
    }
    assert.fail(`waited ${limit} s for ${what}`);
  }
  // Walks towards x. Returns true on arrival, false if stopped on the way.
  walk(x, limit = 120, run = false) {
    let still = 0;
    for (let t = 0; t < limit; t += DT) {
      const d = x - this.p.x;
      if (Math.abs(d) < 0.12) {
        this.waitUntil(() => this.p.vx === 0, 2, 'the player to stand still');
        return true;
      }
      const before = this.p.x;
      this.step({ left: d < 0, right: d > 0, run });
      if (this.s.phase !== 'play') return false;
      still = this.p.x === before ? still + DT : 0;
      if (still > 0.5) return false;
    }
    return false;
  }
  // The same with the run key held.
  run(x, limit = 120) {
    return this.walk(x, limit, true);
  }
  // Holds a direction for some seconds. Returns the highest speed reached.
  hold(input, seconds) {
    let top = 0;
    for (let t = 0; t < seconds; t += DT) {
      this.step(input);
      top = Math.max(top, Math.abs(this.p.vx));
    }
    return top;
  }
  // One jump with the key held, to the landing. Returns how high and how far it went.
  jump(input = NONE, held = true) {
    const from = this.p.x;
    let high = 0;
    this.step({ ...input, jump: true });
    for (let t = 0; this.p.air > 0; t += DT) {
      high = Math.max(high, this.p.air);
      this.step({ ...input, jump: held });
      assert.ok(t < 5, 'the jump comes down');
    }
    this.step(input); // the key has to come up before the next jump
    return { high, far: Math.abs(this.p.x - from) };
  }
  // Holds a direction and presses jump again and again.
  hop(input, seconds) {
    for (let i = 0; i * DT < seconds; i++) this.step({ ...input, jump: i % 9 < 3 });
  }
  // Walks under his weight and stops for breath.
  carry(x, pauseAt = 15, goOnAt = 95) {
    let pauses = 0;
    let seconds = 0;
    while (this.p.x > x) {
      this.step({ left: true });
      seconds += DT;
      if (this.s.phase !== 'play') return { ok: false, pauses, seconds };
      if (this.p.breath < pauseAt && this.p.x > x) {
        pauses += 1;
        while (this.p.breath < goOnAt) {
          this.step();
          seconds += DT;
          if (seconds > 400) assert.fail('breath does not come back');
        }
      }
      if (seconds > 400) assert.fail(`carrying got stuck at x=${this.p.x.toFixed(1)}`);
    }
    return { ok: true, pauses, seconds };
  }
  press(expected) {
    assert.equal(this.s.prompt?.id, expected, `prompt at x=${this.p.x.toFixed(1)}`);
    this.step({ interact: true });
    this.step();
  }
  rest() {
    const night = this.s.night;
    assert.ok(this.walk(PLACE.restX), 'reaches the ålabod door');
    this.press('rest');
    this.waitUntil(() => this.s.phase === 'play', 10, 'the next night');
    assert.equal(this.s.night, night + 1);
  }
  fetchLight() {
    assert.equal(this.s.sand, 2);
    assert.ok(this.walk(BUNKER.doorX), 'reaches the bunker door');
    this.press('enterBunker');
    assert.equal(this.p.inside, true);
    assert.ok(this.walk(BUNKER.stoneX));
    this.press('takeStone');
    assert.ok(this.walk(BUNKER.insideDoorX));
    this.press('leaveBunker');
    assert.equal(this.p.inside, false);
  }
  takeHim() {
    this.waitUntil(() => this.s.vaskare.standing, 90, 'him to stand in the surf');
    assert.ok(this.walk(PLACE.surfX));
    this.press('carry');
    assert.equal(this.p.carrying, true);
  }
  drown() {
    const night = this.s.night;
    this.walk(198);
    assert.equal(this.s.phase, 'drown');
    const at = this.p.x;
    this.waitUntil(() => this.s.phase === 'play', 10, 'the sea to give the player back');
    assert.equal(this.s.night, night + 1, 'it is the next night');
    assert.ok(Math.abs(this.p.x - PLACE.restX) < 0.01, 'the player is at the ålabod');
    return at;
  }
  pickAmber() {
    const x = this.s.amber.map((a) => a.x).sort((a, b) => Math.abs(a - this.p.x) - Math.abs(b - this.p.x))[0];
    const had = this.p.amber;
    assert.ok(this.walk(x));
    this.press('takeAmber');
    assert.equal(this.p.amber, had + 1);
  }
  knows(id) {
    return this.s.notes.some((n) => n.id === id);
  }
}

const tests = [];
const test = (name, run) => tests.push({ name, run });

test('1. the intended path reaches the ending', () => {
  const g = new Player();
  assert.equal(g.s.sand, 1);

  assert.ok(g.walk(PLACE.radioX));
  g.press('radio');
  assert.equal(g.knows('radio'), false, 'the rule is not known before it is read out');
  g.waitUntil(() => !g.s.radio.on, 60, 'the report to end');
  assert.equal(g.knows('radio'), true);

  g.rest();
  assert.equal(g.s.sand, 2);
  g.fetchLight();
  assert.ok(g.knows('sandOut') && g.knows('stone'));

  g.rest();
  assert.equal(g.s.sand, 1);
  g.takeHim();
  const way = g.carry(PLACE.setDownX - 0.5);
  assert.ok(way.ok, `carried all the way (stopped at x=${g.p.x.toFixed(1)}, ${g.s.phase})`);
  assert.ok(way.pauses >= 3 && way.pauses <= 4, `three or four pauses, got ${way.pauses}`);
  g.press('setDown');
  assert.equal(g.s.phase, 'ended');
  assert.equal(g.s.vaskare.state, 'grave');

  const x = g.p.x;
  for (let i = 0; i < 120; i++) g.step({ right: true, interact: i % 2 === 0 });
  assert.equal(g.p.x, x, 'the slice has stopped');
  assert.equal(g.s.phase, 'ended');
  return `${way.pauses} pauses, ${way.seconds.toFixed(0)} s from surf to kyrkogård, ${g.s.time.toFixed(0)} s in all`;
});

test('1b. the same path works without the radio', () => {
  const g = new Player();
  g.rest();
  g.fetchLight();
  g.rest();
  g.takeHim();
  assert.ok(g.carry(PLACE.setDownX - 0.5).ok);
  g.press('setDown');
  assert.equal(g.s.phase, 'ended');
  assert.equal(g.knows('radio'), false);
});

test('1c. he cannot be carried there without a pause', () => {
  const g = new Player();
  g.sim.debug.giveLight();
  g.takeHim();
  const way = g.carry(PLACE.setDownX - 0.5, -1);
  assert.equal(way.ok, false);
  assert.equal(g.s.phase, 'fallen');
  return `falls at x=${g.p.x.toFixed(0)}`;
});

test('2a. sand state 1: the bunker cannot be entered, the ridge can be crossed', () => {
  const g = new Player();
  assert.ok(g.walk(BUNKER.doorX), 'walks over the buried door');
  assert.equal(g.s.prompt, null);
  g.step({ interact: true });
  assert.equal(g.p.inside, false);
  assert.ok(groundHeight(BUNKER.doorX, 1) > BUNKER.floorY + 2.6, 'the door is under the sand');
  assert.ok(g.walk(PLACE.duneWest), 'crosses the ridge going west');
  assert.ok(g.walk(PLACE.duneEast), 'crosses the ridge going east');
});

test('2b. sand state 2: the ridge cannot be crossed, the bunker can be entered', () => {
  const g = new Player();
  g.rest();
  assert.equal(g.s.sand, 2);
  assert.equal(g.walk(PLACE.duneWest), false);
  assert.ok(g.p.x > PLACE.ridgeX + 5, `stopped east of the ridge, at x=${g.p.x.toFixed(1)}`);
  assert.equal(g.s.message?.id, 'steep');
  g.press('enterBunker');
  assert.equal(g.p.inside, true);

  const w = new Player();
  w.sim.debug.setSand(2);
  w.sim.debug.teleport(PLACE.duneWest);
  assert.equal(w.walk(PLACE.duneEast), false, 'not from the west either');
  assert.ok(w.p.x < PLACE.ridgeX);
});

test('2c. resting toggles the sand and moves the amber', () => {
  const g = new Player();
  const first = g.s.amber.map((a) => a.x).join();
  g.rest();
  assert.equal(g.s.sand, 2);
  assert.notEqual(g.s.amber.map((a) => a.x).join(), first);
  g.rest();
  assert.equal(g.s.sand, 1);
  assert.equal(g.s.amber.map((a) => a.x).join(), first);
});

test('3a. without the light the player is stopped a short way into the pines', () => {
  const g = new Player();
  assert.equal(g.walk(PLACE.wallX), false);
  assert.equal(g.p.x, PLACE.darkStopX);
  assert.ok(g.p.x < PLACE.pinesEast, 'inside the wood');
  assert.equal(g.s.message?.id, 'tooDark');
  assert.ok(g.walk(PLACE.duneWest), 'can turn back');
});

test('3b. the same without the light while carrying him', () => {
  const g = new Player();
  g.takeHim();
  assert.throws(() => g.carry(PLACE.setDownX), /got stuck at x=70/);
  assert.equal(g.p.carrying, true);
});

test('3c. with the light the pines can be walked through', () => {
  const g = new Player();
  g.rest();
  g.fetchLight();
  g.rest();
  assert.ok(g.walk(PLACE.setDownX));
});

test('4. breath reaching zero while carrying puts him back in the surf', () => {
  const g = new Player();
  g.takeHim();
  let last = g.p.breath;
  while (g.s.phase === 'play') {
    g.step({ left: true });
    assert.ok(g.p.breath <= last, 'breath only falls while walking under his weight');
    last = g.p.breath;
  }
  assert.equal(g.s.phase, 'fallen');
  assert.equal(g.p.breath, 0);
  assert.equal(g.p.carrying, false);
  assert.equal(g.s.vaskare.state, 'surf');
  assert.equal(g.s.vaskare.x, PLACE.surfX);
  assert.equal(g.s.night, 1, 'a fall is not a death');
  const fellAt = g.p.x;
  g.step({ left: true });
  assert.equal(g.p.x, fellAt, 'the player lies where they fell');
  g.waitUntil(() => g.s.phase === 'play', 10, 'the player to get up');
  assert.ok(g.knows('fell'));
  g.takeHim();
});

test('4b. he slows the player down, and more so near the kyrkogård', () => {
  assert.ok(weightAt(20) > weightAt(90) && weightAt(90) > weightAt(150));
  const g = new Player();
  g.sim.debug.giveLight();
  const speedAt = (x) => {
    g.sim.debug.teleport(x);
    for (let i = 0; i < 40; i++) g.step({ left: true });
    return -g.p.vx;
  };
  const free = speedAt(140);
  g.sim.debug.carry();
  const beach = speedAt(140);
  g.p.breath = 100;
  const pines = speedAt(30);
  assert.ok(free > beach && beach > pines, `${free} > ${beach} > ${pines}`);
  g.p.breath = 40;
  g.wait(1);
  assert.ok(g.p.breath > 40, 'breath comes back while standing still');
  return `${free.toFixed(2)} m/s free, ${beach.toFixed(2)} on the beach, ${pines.toFixed(2)} in the pines`;
});

test('5a. drowning: back at the ålabod on the next night, amber left and recovered', () => {
  const g = new Player();
  g.pickAmber();
  g.pickAmber();
  const at = g.drown();
  assert.equal(g.p.amber, 0);
  assert.deepEqual(g.s.drop, { x: at, amount: 2, night: 1 });
  assert.ok(g.knows('drowned'));

  // It lies at the edge of the deep, and can be reached without drowning.
  const reach = () => g.s.prompt?.id === 'takeDrop';
  g.waitUntil(() => g.s.phase === 'play', 5, 'play');
  while (!reach()) {
    g.step({ right: true });
    assert.equal(g.s.phase, 'play', 'the amber can be reached alive');
  }
  g.press('takeDrop');
  assert.equal(g.p.amber, 2);
  assert.equal(g.s.drop, null);
  return `drowned at x=${at.toFixed(1)}, depth ${DEPTH.drown} m`;
});

test('5b. a second death before collecting it: the amber is gone', () => {
  const g = new Player();
  g.pickAmber();
  g.drown();
  assert.equal(g.s.drop.amount, 1);
  g.drown();
  assert.equal(g.s.drop, null, 'nothing was carried, so nothing is left');
  assert.equal(g.s.notes.at(-1).lost, 1, 'the notebook says what was lost');
  assert.equal(g.p.amber, 0);

  const h = new Player();
  h.pickAmber();
  h.pickAmber();
  h.drown();
  h.pickAmber();
  h.drown();
  assert.equal(h.s.drop.amount, 1, 'only what was carried the second time');
});

test('5c. drowning with him on the back puts him back in the surf', () => {
  const g = new Player();
  g.takeHim();
  g.drown();
  assert.equal(g.p.carrying, false);
  assert.equal(g.s.vaskare.state, 'surf');
  assert.equal(g.s.vaskare.standing, true);
});

test('6. he can only be laid to rest in the kyrkogård', () => {
  const g = new Player();
  g.sim.debug.giveLight();
  g.takeHim();
  for (const x of [150, 120, 101, 70, 40, 16, 13]) {
    g.sim.debug.teleport(x);
    g.p.breath = 100;
    g.step({ interact: true });
    g.step();
    assert.equal(g.p.carrying, true, `still carried at x=${x}`);
  }
});

test('7a. running is faster than walking and costs breath', () => {
  const g = new Player();
  g.sim.debug.teleport(150);
  const walked = g.hold({ left: true }, 1.5);
  assert.equal(g.p.breath, BREATH.max, 'walking costs nothing');
  g.sim.debug.teleport(150);
  const ran = g.hold({ left: true, run: true }, 1.5);
  assert.ok(ran > walked * 1.4, `${ran} against ${walked}`);
  assert.equal(g.p.running, true);
  const spent = g.p.breath;
  assert.ok(spent < BREATH.max);

  g.hold({ left: true }, 1);
  const walking = g.p.breath - spent;
  assert.ok(walking > 0, 'breath comes back at a walk');
  g.wait(1);
  assert.ok(g.p.breath - spent - walking > walking, 'and faster standing still');
  return `${walked.toFixed(1)} m/s walking, ${ran.toFixed(1)} running, ${(BREATH.max / BREATH.run).toFixed(0)} s of breath on the flat`;
});

test('7b. a run to the last breath ends in a slow walk, not a fall', () => {
  const g = new Player();
  g.sim.debug.giveLight();
  g.sim.debug.teleport(140);
  let far = 0;
  while (g.p.breath > 0) {
    g.step({ left: true, run: true });
    far = 140 - g.p.x;
    assert.ok(far < 120, 'the breath runs out');
  }
  assert.equal(g.s.phase, 'play');
  assert.equal(g.p.winded, true);
  assert.equal(g.p.running, false);
  assert.equal(g.s.message?.id, 'winded');
  g.hold({ left: true, run: true }, 1.5);
  assert.ok(g.p.winded && g.p.vx < 0 && -g.p.vx < MOVE.walk * 0.8, `walks slowly, ${-g.p.vx} m/s`);
  g.waitUntil(() => !g.p.winded, 10, 'the breath to come back');
  assert.ok(g.p.breath >= BREATH.windedUntil);
  assert.ok(g.hold({ left: true, run: true }, 1.5) > MOVE.walk * 1.3, 'then the player can run again');
  return `${far.toFixed(0)} m on one breath`;
});

test('7c. no running under his weight, in the bunker, in the water or in the dark pines', () => {
  const g = new Player();
  const tries = (x, inside = false) => {
    g.sim.debug.teleport(x, inside);
    g.p.breath = BREATH.max;
    const top = g.hold({ left: true, run: true }, 1.2);
    assert.equal(g.p.running, false, `not running at x=${x}`);
    return top;
  };
  assert.ok(tries(PLACE.pinesEast - 3) <= MOVE.walk * 1.05, 'the pines without a light');
  assert.ok(waterDepth(170, 1, 0) > MOVE.runDepth);
  assert.ok(tries(170) < MOVE.walk, 'the water');
  g.sim.debug.setSand(2);
  assert.ok(tries(BUNKER.insideDoorX, true) <= MOVE.walk, 'the bunker');
  g.sim.debug.setSand(1);

  g.sim.debug.giveLight();
  g.sim.debug.teleport(PLACE.pinesEast - 3);
  g.hold({ left: true, run: true }, 1.2);
  assert.equal(g.p.running, true, 'with the light the pines can be run through');

  const [loaded, plain] = [new Player(), new Player()];
  loaded.takeHim();
  plain.takeHim();
  const top = loaded.hold({ left: true, run: true }, 2);
  assert.equal(loaded.p.running, false);
  assert.equal(top, plain.hold({ left: true }, 2), 'the run key changes nothing under his weight');
  assert.equal(loaded.p.breath, plain.p.breath);
});

test('7d. running opens nothing that walking does not', () => {
  const g = new Player();
  assert.equal(g.run(PLACE.wallX), false);
  assert.equal(g.p.x, PLACE.darkStopX, 'the dark pines stop a runner at the same place');

  g.sim.debug.setSand(2);
  g.sim.debug.teleport(PLACE.duneEast);
  g.p.breath = BREATH.max;
  assert.equal(g.run(PLACE.duneWest), false);
  assert.ok(g.p.x > PLACE.ridgeX + 5, `the steep sand stops a runner from the east, at x=${g.p.x.toFixed(1)}`);
  g.sim.debug.teleport(PLACE.duneWest);
  g.p.breath = BREATH.max;
  assert.equal(g.run(PLACE.duneEast), false);
  assert.ok(g.p.x < PLACE.ridgeX, 'and from the west');

  const d = new Player();
  d.run(198);
  assert.equal(d.s.phase, 'drown', 'the deep water still drowns');
});

test('7e. sand slows the player uphill and carries them downhill', () => {
  const g = new Player();
  const speedAt = (x, input) => {
    g.sim.debug.teleport(x);
    g.p.breath = BREATH.max;
    for (let i = 0; i < 30; i++) g.step(input);
    return Math.abs(g.p.vx);
  };
  // The east side of the ridge in sand state 1 rises to the west.
  const up = speedAt(114, { left: true });
  const down = speedAt(108, { right: true });
  const flat = speedAt(140, { right: true });
  assert.ok(up < flat * 0.9 && down > flat * 1.05, `${up} < ${flat} < ${down}`);
  const leap = speedAt(108, { right: true, run: true });
  assert.ok(leap > MOVE.run, 'fastest of all running down the dune');
  return `${up.toFixed(1)} m/s up, ${flat.toFixed(1)} flat, ${down.toFixed(1)} down, ${leap.toFixed(1)} running down`;
});

test('7f. the player turns round quickly', () => {
  const g = new Player();
  g.sim.debug.teleport(140);
  g.hold({ right: true }, 1);
  let t = 0;
  while (g.p.vx > -MOVE.walk * 0.9) {
    g.step({ left: true });
    t += DT;
    assert.ok(t < 2);
  }
  assert.ok(t < 0.4, `${t.toFixed(2)} s`);
  g.sim.debug.teleport(140);
  g.hold({ right: true }, 1);
  const from = g.p.x;
  g.waitUntil(() => g.p.vx === 0, 2, 'a stop');
  assert.ok(g.p.x - from < 0.4, 'and stops within half a step');
  return `${t.toFixed(2)} s from a walk east to a walk west`;
});

test('8a. a jump is a hop of half a metre that keeps the speed', () => {
  const g = new Player();
  g.sim.debug.teleport(140);
  const still = g.jump();
  assert.ok(still.high > 0.4 && still.high < 0.7, `${still.high} m high`);
  assert.equal(still.far, 0, 'straight up from standing');
  assert.equal(g.p.y, groundHeight(g.p.x, 1), 'and back on the ground');
  assert.ok(g.p.breath < BREATH.max, 'it costs breath');

  const short = g.jump(NONE, false);
  assert.ok(short.high < still.high * 0.6, `a short press is a lower jump, ${short.high} m`);

  g.sim.debug.teleport(140);
  g.hold({ right: true }, 1);
  const speed = g.p.vx;
  const walked = g.jump({ right: true });
  assert.ok(Math.abs(g.p.vx - speed) < 0.3, 'the speed is the same after the landing');
  g.sim.debug.teleport(140);
  g.p.breath = BREATH.max;
  g.hold({ right: true, run: true }, 1);
  const ran = g.jump({ right: true, run: true });
  assert.ok(ran.far > walked.far * 1.4 && ran.far < 3.6, `${ran.far} m at a run`);
  return `${still.high.toFixed(2)} m high, ${walked.far.toFixed(1)} m far at a walk, ${ran.far.toFixed(1)} m at a run`;
});

test('8b. a held key jumps once, and a press just before the landing counts', () => {
  const g = new Player();
  g.sim.debug.teleport(140);
  let jumps = 0;
  let was = 0;
  for (let i = 0; i < 180; i++) {
    g.step({ jump: true });
    if (g.p.air > 0 && was === 0) jumps += 1;
    was = g.p.air;
  }
  assert.equal(jumps, 1);

  g.step();
  g.step({ jump: true });
  g.waitUntil(() => g.p.vy < 0 && g.p.air < 0.05, 2, 'the way down');
  assert.ok(g.p.air > 0);
  g.step({ jump: true });
  g.step();
  g.step();
  g.step();
  assert.ok(g.p.vy > 0, 'up again at once');

  const r = new Player();
  assert.equal(r.s.prompt?.id, 'rest');
  r.step({ jump: true });
  assert.ok(r.p.air > 0);
  assert.equal(r.s.prompt, null, 'nothing can be done in the air');
});

test('8c. no jumping under his weight, in the bunker, in the water or winded', () => {
  const g = new Player();
  const tries = (what) => {
    g.step();
    g.step({ jump: true });
    g.step({ jump: true });
    assert.equal(g.p.air, 0, what);
  };
  g.sim.debug.teleport(170);
  tries('in the water');
  g.sim.debug.setSand(2);
  g.sim.debug.teleport(BUNKER.insideDoorX, true);
  tries('in the bunker');
  g.sim.debug.setSand(1);
  g.sim.debug.teleport(140);
  g.p.winded = true;
  g.p.breath = 10;
  tries('winded');
  g.p.winded = false;
  g.p.breath = JUMP.breath / 2;
  tries('with no breath for it');

  const c = new Player();
  c.takeHim();
  c.step({ jump: true });
  c.step({ left: true, jump: true });
  assert.equal(c.p.air, 0, 'under his weight');
  assert.equal(c.p.carrying, true);
});

test('8d. jumping opens nothing that walking does not', () => {
  const stops = (sand, from, to, hop) => {
    const g = new Player();
    g.sim.debug.setSand(sand);
    g.sim.debug.teleport(from);
    const input = { left: to < from, right: to > from, run: hop };
    for (let t = 0; t < 40; t += 2) {
      g.p.breath = BREATH.max;
      if (hop) g.hop(input, 2);
      else g.hold(input, 2);
    }
    assert.equal(g.s.phase, 'play');
    return g.p.x;
  };
  const east = [stops(2, PLACE.duneEast, PLACE.duneWest, false), stops(2, PLACE.duneEast, PLACE.duneWest, true)];
  assert.ok(east[1] > PLACE.ridgeX + 5 && east[1] > east[0] - 0.3, `from the east: walking stops at ${east[0]}, hopping at ${east[1]}`);
  const west = [stops(2, PLACE.duneWest, PLACE.duneEast, false), stops(2, PLACE.duneWest, PLACE.duneEast, true)];
  assert.ok(west[1] < PLACE.ridgeX && west[1] < west[0] + 0.3, `from the west: walking stops at ${west[0]}, hopping at ${west[1]}`);
  assert.equal(stops(1, PLACE.pinesEast + 4, PLACE.wallX, true), PLACE.darkStopX, 'the dark pines');

  const d = new Player();
  d.hop({ right: true, run: true }, 30);
  assert.equal(d.s.phase, 'drown', 'the deep water still drowns');
  return `the steep sand stops a walker at x=${east[0].toFixed(1)} and a jumper at x=${east[1].toFixed(1)}`;
});

test('8e. a jump down the dune goes further than one on the flat', () => {
  const g = new Player();
  const leap = (x) => {
    g.sim.debug.teleport(x);
    g.p.breath = BREATH.max;
    g.hold({ right: true, run: true }, 0.6);
    return g.jump({ right: true, run: true });
  };
  const flat = leap(136);
  const down = leap(106);
  assert.ok(down.far > flat.far * 1.25, `${down.far} against ${flat.far}`);
  assert.equal(g.p.y, groundHeight(g.p.x, 1));
  return `${flat.far.toFixed(1)} m on the flat, ${down.far.toFixed(1)} m down the east side of the ridge`;
});

test('8f. boots stay planted through stance and leave the ground during a sprint', () => {
  for (const run of [false, true]) {
    const g = new Player();
    g.sim.debug.teleport(45); // level ground between 44 and 54
    g.sim.debug.giveLight();
    const animate = createPlayerMotion();
    let last;
    let flight = 0;
    let planted = 0;
    for (let i = 0; i < 80; i++) {
      g.step({ right: true, run });
      const { feet } = animate(g.s, DT);
      if (i < 30) continue; // already at speed
      const soles = feet.map(([x, y]) => Math.abs(y) < 1e-6 ? g.p.x * PPM + x : null);
      if (soles.every((x) => x === null)) flight++;
      soles.forEach((x, side) => {
        if (x === null || last?.[side] == null) return;
        assert.ok(Math.abs(x - last[side]) < 0.1, 'a planted foot slides');
        planted++;
      });
      last = soles;
    }
    assert.ok(planted > 10);
    assert.equal(flight > 0, run);
  }
});

test('8g. jumps tuck, reach, absorb the landing and recover', () => {
  const g = new Player();
  const animate = createPlayerMotion();
  const idle = animate(g.s, DT);
  const step = () => {
    g.step({ jump: true });
    return animate(g.s, DT);
  };
  let pose = step();
  while (g.p.vy > 0) pose = step();
  assert.ok(pose.feet.every(([, y]) => y > 3), 'knees tucked at the top');
  assert.deepEqual(animate(g.s, 0), pose, 'pausing holds the pose');
  while (g.p.air > 0) {
    const next = step();
    if (g.p.air > 0) pose = next;
  }
  assert.ok(pose.feet.some(([, y]) => y < 1), 'foot reaches before contact');
  assert.ok(step().hipY < idle.hipY - 1, 'knees bend on impact');
  for (let i = 0; i < 15; i++) pose = step();
  assert.equal(pose.hipY, idle.hipY);
});

test('9. every id the simulation can produce has a string', () => {
  const src = readFileSync(new URL('../src/sim/sim.js', import.meta.url), 'utf8');
  const ids = (re) => [...src.matchAll(re)].map((m) => m[1]);
  for (const id of ids(/say\('(\w+)'\)/g)) assert.ok(id in strings.message, `message ${id}`);
  for (const id of ids(/note(?:Once)?\('(\w+)'/g)) assert.ok(id in strings.note, `note ${id}`);
  for (const id of ids(/case '(\w+)':/g)) assert.ok(id in strings.prompt, `prompt ${id}`);
  for (const id of ['wokeDrowned', 'wokeRested']) assert.ok(id in strings.message, `message ${id}`);
  for (const id of ['drowned', 'drownedAgain']) assert.ok(id in strings.note, `note ${id}`);
  for (const { id } of RADIO) assert.ok(id in strings.radio, `radio ${id}`);
});

test('10. the simulation has no three.js and no DOM in it', () => {
  const dir = new URL('../src/sim/', import.meta.url);
  for (const file of readdirSync(dir)) {
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /from 'three|\bdocument\b|\bwindow\b|\bnavigator\b/, file);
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
