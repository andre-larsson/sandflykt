// Plays the slice through the simulation with the same input a keyboard gives.
// No browser. Exits non-zero if anything fails.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createSim, weightAt } from '../src/sim/sim.js';
import { groundHeight } from '../src/sim/terrain.js';
import { BUNKER, DEPTH, PLACE, RADIO } from '../src/sim/tuning.js';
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
  walk(x, limit = 120) {
    let still = 0;
    for (let t = 0; t < limit; t += DT) {
      const d = x - this.p.x;
      if (Math.abs(d) < 0.12) {
        this.waitUntil(() => this.p.vx === 0, 2, 'the player to stand still');
        return true;
      }
      const before = this.p.x;
      this.step({ left: d < 0, right: d > 0 });
      if (this.s.phase !== 'play') return false;
      still = this.p.x === before ? still + DT : 0;
      if (still > 0.5) return false;
    }
    return false;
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

test('7. every id the simulation can produce has a string', () => {
  const src = readFileSync(new URL('../src/sim/sim.js', import.meta.url), 'utf8');
  const ids = (re) => [...src.matchAll(re)].map((m) => m[1]);
  for (const id of ids(/say\('(\w+)'\)/g)) assert.ok(id in strings.message, `message ${id}`);
  for (const id of ids(/note(?:Once)?\('(\w+)'/g)) assert.ok(id in strings.note, `note ${id}`);
  for (const id of ids(/case '(\w+)':/g)) assert.ok(id in strings.prompt, `prompt ${id}`);
  for (const id of ['wokeDrowned', 'wokeRested']) assert.ok(id in strings.message, `message ${id}`);
  for (const id of ['drowned', 'drownedAgain']) assert.ok(id in strings.note, `note ${id}`);
  for (const { id } of RADIO) assert.ok(id in strings.radio, `radio ${id}`);
});

test('8. the simulation has no three.js and no DOM in it', () => {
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
