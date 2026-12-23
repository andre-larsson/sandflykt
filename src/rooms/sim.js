// The rules of the rooms, without a screen. No DOM in here. Text is never
// stored, only ids; src/strings.js has the words.

import { BOARDS, BODY, BREATH, GRAB, HEARTS, HEAVE, HIM, MOVE, ROPE, SPEAR, TILE, TIME } from './tuning.js';
import { ROOMS } from './maps.js';
import { createWorld } from './world.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const EDGE = 0.05; // how close a wall has to be to count as touched

// seed: decides where he wanders.
export function createRooms(rooms = ROOMS, seed = 1) {
  const world = createWorld(rooms);
  const { marks } = world;
  const home = marks.V;

  const s = {
    time: 0,
    phase: 'play', // play | dead | wake | done
    phaseT: 0,
    freeze: 0,
    room: null, // id
    player: {
      x: marks.S.x,
      y: marks.S.y,
      vx: 0,
      vy: 0,
      facing: -1,
      mode: 'free', // free | ladder | rope | heave
      grounded: true,
      crawl: false,
      heave: null, // { t, time, x0, y0, x1, y1 }
      spear: false, // in the hand
      rope: false,
      cast: null, // { t, thrown }: throwing the spear upwards
      thrust: null, // { t, done }
      grab: null, // { t, grip, last, side }
      safe: 0,
      breath: BREATH.max,
      hearts: HEARTS,
    },
    // still | wake | walk | raise | lunge | stumble | hurt | on | lying | down,
    // and search | look while he has lost the player
    him: { x: home.x, y: home.y, facing: 1, state: 'still', t: 0, hits: HIM.hits, aim: 'high', seenX: home.x, lost: 0, goal: home.x, wait: 0, stoops: false },
    spear: { ...marks.T },
    rope: { ...marks.R },
    // The spear on its rope: up | stuck | back. x is where the rope hangs, y the
    // point of the spear, top the beam's, dir the way the beam's end points.
    line: null,
    boards: {}, // hits taken, by cell
    message: null, // { id, t }
    hint: null,
    events: [], // { id, x, y, dir }: what happened and where, for sound and effects; emptied by the reader
    // roped: when the rope was found. trail and throws show where a player went
    // from there, for whoever watches them play.
    stats: { time: 0, grabs: 0, lost: 0, deaths: 0, roped: null, trail: [], throws: [] },
  };
  const p = s.player;
  const h = s.him;

  let jumpWait = 0;
  let thrustWait = 0;
  let jumpHeld = false;
  let thrustHeld = false;

  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const event = (id, at) => s.events.length < 32 && s.events.push({ id, x: p.x, y: p.y, dir: p.facing, ...at });
  const say = (id) => (s.message = { id, t: 0 });
  const setPhase = (phase) => {
    s.phase = phase;
    s.phaseT = 0;
  };
  const setHim = (state) => {
    h.state = state;
    h.t = 0;
  };
  const tall = () => (p.crawl ? BODY.crawl : BODY.stand);
  const canStand = (x = p.x, y = p.y) => world.free(x, y, BODY.stand, BODY.half);

  // ---- the player ----

  // The edge the player could heave up on in direction dir, or null.
  function edgeAhead(dir) {
    const c = world.col(p.x + dir * (BODY.half + EDGE));
    // The lowest edge with room over it, from the feet up.
    for (let r = world.row(p.y + HEAVE.least - 0.01); world.topOf(r) - p.y <= HEAVE.most; r--) {
      if (!world.solid(c, r) || world.solid(c, r - 1)) continue;
      const y = world.topOf(r);
      if (y - p.y < HEAVE.least) continue;
      const x = dir > 0 ? c * TILE + BODY.half + 0.02 : (c + 1) * TILE - BODY.half - 0.02;
      if (!world.free(x, y, BODY.crawl, BODY.half)) return null;
      // Room to rise in front of the edge.
      if (!world.free(p.x, y, BODY.crawl, BODY.half)) return null;
      return { x, y };
    }
    return null;
  }

  function startHeave(dir) {
    const to = edgeAhead(dir);
    if (!to) return false;
    p.mode = 'heave';
    p.heave = { t: 0, time: HEAVE.time + HEAVE.perMetre * (to.y - p.y), x0: p.x, y0: p.y, x1: to.x, y1: to.y };
    p.facing = dir;
    p.vx = p.vy = 0;
    p.crawl = false;
    event('heave');
    return true;
  }

  function stepHeave(dt) {
    const v = p.heave;
    v.t += dt;
    const k = clamp(v.t / v.time, 0, 1);
    // Up first, then over.
    p.y = v.y0 + (v.y1 - v.y0) * clamp(k / 0.7, 0, 1);
    p.x = v.x0 + (v.x1 - v.x0) * clamp((k - 0.7) / 0.3, 0, 1);
    if (k < 1) return;
    p.mode = 'free';
    p.heave = null;
    pullBack(); // up on the beam, with the spear
    p.grounded = true;
    p.crawl = !canStand();
  }

  // Takes hold of a ladder at the feet, or just under them.
  function takeLadder(input) {
    const c = world.col(p.x);
    const up = input.up && world.ladder(c, world.row(p.y + 0.3));
    const down = input.down && p.grounded && world.ladderTop(c, world.row(p.y - 0.1));
    if (!up && !down) return false;
    p.mode = 'ladder';
    p.crawl = false;
    p.vx = p.vy = 0;
    if (down) p.y -= 0.12;
    return true;
  }

  function stepLadder(input, dt) {
    const c = world.col(p.x);
    const middle = (c + 0.5) * TILE;
    p.x += clamp(middle - p.x, -2 * dt, 2 * dt);
    const dir = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    p.vy = dir * MOVE.climb;
    const before = p.y;
    const hit = world.moveY(p, p.vy * dt, BODY.crawl, BODY.ladderHalf, true);
    // A hatch over the ladder is unbolted from here, and stays open.
    const over = world.row(p.y + BODY.crawl + 0.05);
    if (hit === 'ceiling' && world.at(c, over) === 'D') {
      world.set(c, over, 'H');
      event('hatch', { x: middle, y: world.topOf(over) });
      say('hatch');
    }
    const top = dir > 0 && !world.ladder(c, world.row(p.y));
    if (top) p.y = world.topOf(world.row(before));
    const side = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    // Stepping off to the side, where there is a floor to step onto.
    const off = side !== 0 && dir === 0 && world.free(p.x + side * 0.15, p.y, BODY.crawl, BODY.half);
    if (top || hit === 'floor' || off) {
      p.mode = 'free';
      p.vy = 0;
      p.grounded = top || hit === 'floor';
      p.crawl = !canStand();
      // Out of the narrow hole and into the middle of the way.
      if (!world.free(p.x, p.y, tall(), BODY.half)) p.mode = 'ladder';
    }
  }

  // ---- the rope ----

  function startCast() {
    p.cast = { t: 0, thrown: false };
    p.thrust = null;
    thrustWait = 0;
  }

  function stepCast(dt) {
    const v = p.cast;
    v.t += dt;
    if (!v.thrown && v.t >= ROPE.ready) {
      v.thrown = true;
      p.spear = false;
      const beam = world.beamOver(p.x, p.y, ROPE.reach, ROPE.aside, BODY.stand, BODY.half);
      const y = p.y + BODY.stand;
      // Without a beam it goes up to the first thing in the way.
      let to = p.y + ROPE.reach;
      const c = world.col(p.x);
      for (let r = world.row(y); world.topOf(r) - TILE < to; r--) {
        if (world.solid(c, r)) {
          to = world.topOf(r) - TILE;
          break;
        }
      }
      s.line = beam ? { state: 'up', x: beam.x, y, to: beam.top - TILE / 2, top: beam.top, dir: beam.dir, foot: p.y } : { state: 'up', x: p.x, y, to: Math.max(y, to), top: null, dir: p.facing, foot: p.y };
      s.stats.throws.push({ room: s.room, x: +p.x.toFixed(1), stuck: !!beam, t: +s.stats.time.toFixed(1) });
      event('throw', { y });
    }
    if (v.t >= ROPE.ready + ROPE.after) p.cast = null;
  }

  function pullBack() {
    if (!s.line || s.line.state === 'back') return;
    s.line.state = 'back';
    if (p.mode === 'rope') p.mode = 'free';
    event('pull', { x: s.line.x, y: s.line.y });
  }

  function stepLine(dt) {
    const l = s.line;
    if (l.state === 'up') {
      l.y = Math.min(l.to, l.y + ROPE.speed * dt);
      if (l.y < l.to) return;
      if (l.top !== null) {
        l.state = 'stuck';
        s.freeze = TIME.freeze * 0.6;
        event('stick', { x: l.x - l.dir * BODY.half, y: l.y, dir: -l.dir });
      } else {
        if (l.to < l.foot + ROPE.reach - 0.01) event('clank', { x: l.x, y: l.y });
        l.state = 'back';
      }
    } else if (l.state === 'stuck') {
      if (Math.abs(p.x - l.x) > ROPE.leave || world.roomAt(p.x, p.y + 0.4)?.id !== world.roomAt(l.x, l.foot + 0.4)?.id) pullBack();
    } else {
      // To the hand, wherever it is by now.
      const [dx, dy] = [p.x - l.x, p.y + 1 - l.y];
      const way = Math.hypot(dx, dy);
      const step = ROPE.speed * 1.3 * dt;
      if (way <= step) {
        [l.x, l.y] = [p.x, p.y + 1];
        // Under a low ceiling it is back before the arms are down.
        if (p.cast) return;
        s.line = null;
        p.spear = true;
        event('catch');
      } else {
        l.x += (dx / way) * step;
        l.y += (dy / way) * step;
      }
    }
  }

  function takeRope(input) {
    const l = s.line;
    if (!input.up || l?.state !== 'stuck' || Math.abs(p.x - l.x) > ROPE.take || p.y < l.foot - 0.2 || p.y > l.top - ROPE.heaveAt) return false;
    if (!world.clear(p.x, l.x, p.y + 0.5)) return false;
    p.mode = 'rope';
    p.crawl = false;
    p.vx = p.vy = 0;
    p.facing = -l.dir;
    return true;
  }

  function stepRope(input, dt) {
    const l = s.line;
    if (!l || l.state !== 'stuck') {
      p.mode = 'free';
      return;
    }
    p.x += clamp(l.x - p.x, -3 * dt, 3 * dt);
    const dir = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    p.vy = dir * ROPE.climb;
    const hit = world.moveY(p, p.vy * dt, BODY.stand, BODY.ladderHalf);
    if (dir > 0 && p.y >= l.top - ROPE.heaveAt && p.x === l.x) {
      if (startHeave(-l.dir)) return;
      p.y = l.top - ROPE.heaveAt;
    }
    const side = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if ((dir < 0 && hit === 'floor') || jumpWait > 0 || (side !== 0 && dir === 0)) {
      jumpWait = 0;
      p.mode = 'free';
      p.vy = 0;
      p.grounded = hit === 'floor';
    }
  }

  // He is in the way, also while he lies there. Only a miss takes him past.
  function blockedByHim(x) {
    if (['on', 'down', 'lunge'].includes(h.state) || Math.abs(h.y - p.y) > HIM.level) return false;
    const now = Math.abs(h.x - p.x);
    const then = Math.abs(h.x - x);
    return then < HIM.blocks && then < now;
  }

  function stepFree(input, dt) {
    let dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (p.grab) stepGrab(dir, dt);
    if (s.phase !== 'play') return;

    // Up and thrust throws, whichever is pressed first.
    if (p.rope && p.spear && !p.grab && !p.cast && p.grounded && !p.crawl && input.up && (thrustWait > 0 || (p.thrust && p.thrust.t < SPEAR.ready && !p.thrust.done))) startCast();
    else if (thrustWait > 0 && s.line?.state === 'stuck') {
      thrustWait = 0;
      pullBack();
    }

    if (!p.thrust && !p.grab && !p.cast) {
      if (dir !== 0) p.facing = dir;
      if (takeRope(input) || takeLadder(input)) return;
      if (input.down && p.grounded && world.at(world.col(p.x), world.row(p.y - 0.1)) === 'D' && s.message?.id !== 'bolted') {
        say('bolted');
        event('bolted');
      }
      const low = p.grounded && input.down;
      if (low) p.crawl = true;
      else if (p.crawl && canStand()) p.crawl = false;
      if (thrustWait > 0 && p.spear) {
        thrustWait = 0;
        p.thrust = { t: 0, done: false };
        event('thrust');
      }
    }
    if (p.thrust) {
      stepThrust(dt);
      dir = 0; // the feet stay put
    }
    if (p.cast) {
      stepCast(dt);
      dir = 0;
    }

    const free = !p.thrust && !p.grab && !p.cast && !p.crawl;
    if (free && (jumpWait > 0 || input.jump || input.up) && dir !== 0 && !world.free(p.x + dir * EDGE, p.y, BODY.stand, BODY.half) && startHeave(dir)) {
      jumpWait = 0;
      return;
    }
    if (free && jumpWait > 0 && p.grounded) {
      jumpWait = 0;
      p.vy = MOVE.jump;
      p.grounded = false;
      event('jump');
    }

    const top = p.grab ? MOVE.held : p.crawl ? MOVE.crawl : MOVE.walk;
    // On the back he holds the player from going the way he came.
    const want = p.grab && dir === p.grab.side ? 0 : dir * top;
    const slowing = want === 0 || want * p.vx < 0 || Math.abs(want) < Math.abs(p.vx);
    // In the air the speed stays unless the player steers.
    const dv = (p.grounded ? (slowing ? MOVE.brake : MOVE.accel) : dir === 0 ? 0 : MOVE.accel * 0.6) * dt;
    p.vx += clamp(want - p.vx, -dv, dv);

    if (blockedByHim(p.x + p.vx * dt)) p.vx = 0;
    if (world.moveX(p, p.vx * dt, tall(), BODY.half)) p.vx = 0;

    if (!input.jump && p.vy > MOVE.cut) p.vy = MOVE.cut;
    p.vy -= MOVE.gravity * dt;
    const falling = p.vy;
    const hit = world.moveY(p, p.vy * dt, tall(), BODY.half);
    if (hit) p.vy = 0;
    if (hit === 'floor' && !p.grounded && falling < -3) event('land');
    p.grounded = hit === 'floor';

    if (!p.grab) p.breath = clamp(p.breath + (Math.abs(p.vx) > 0.1 ? BREATH.recoverMove : BREATH.recover) * dt, 0, BREATH.max);
  }

  function stepThrust(dt) {
    const v = p.thrust;
    v.t += dt;
    if (v.t >= SPEAR.ready + SPEAR.out + SPEAR.back) {
      p.thrust = null;
      return;
    }
    if (v.done || v.t < SPEAR.ready || v.t > SPEAR.ready + SPEAR.out) return;

    // The point goes as far as the first thing in the way.
    const y = p.y + (p.crawl ? SPEAR.low : SPEAR.high);
    const r = world.row(y);
    let c = world.col(p.x);
    const last = world.col(p.x + p.facing * SPEAR.reach);
    while (c !== last && !world.solid(c, r)) c += p.facing;
    const wall = world.solid(c, r) ? (p.facing > 0 ? c : c + 1) * TILE : null;
    const reach = wall === null ? SPEAR.reach : Math.min(SPEAR.reach, (wall - p.x) * p.facing);

    const ahead = (h.x - p.x) * p.facing;
    // Only where he can answer: not from a ledge over his head.
    if (h.state !== 'on' && h.state !== 'down' && level() && ahead > -0.1 && ahead - HIM.half <= reach) {
      v.done = true;
      hitHim({ x: p.x + p.facing * Math.min(reach, Math.max(0.3, ahead - 0.15)), y: h.state === 'lying' ? h.y + 0.3 : y });
    } else if (wall !== null && reach < SPEAR.reach) {
      v.done = true;
      const at = { x: wall, y };
      if (world.at(c, r) === 'B') hitBoards(c, r, at);
      else event('clank', at);
    }
  }

  function hitBoards(c, r, at) {
    // One plank wall is one thing, however many signs high it is.
    while (world.at(c, r - 1) === 'B') r -= 1;
    const key = `${c},${r}`;
    s.boards[key] = (s.boards[key] || 0) + 1;
    s.freeze = TIME.freeze;
    if (s.boards[key] < BOARDS) {
      event('wood', { ...at, key });
      return;
    }
    const top = world.topOf(r);
    for (; world.at(c, r) === 'B'; r++) world.set(c, r, '.');
    event('break', { ...at, top, bottom: world.topOf(r) });
  }

  // ---- him ----

  const sameRoom = () => world.roomAt(p.x, p.y + 0.4)?.id === world.roomAt(home.x, home.y)?.id;
  const level = () => Math.abs(h.y - p.y) < HIM.level;
  // Nothing between them. Under the floor the player is out of view.
  const inView = () => sameRoom() && Math.abs(h.y - p.y) < HIM.over && world.clear(h.x, p.x, Math.max(h.y, p.y) + 0.6);
  // Would he become aware of the player? He looks ahead, and hears a little behind.
  function notices() {
    const ahead = (p.x - h.x) * h.facing;
    return inView() && (ahead >= 0 ? ahead < HIM.sees : -ahead < HIM.hears);
  }

  // Moves him along the floor. He never steps over an edge or leaves the room.
  const canStandAt = (x, dir) => world.floorAt(x + dir * HIM.half, h.y) && world.roomAt(x + dir * HIM.half, h.y + 0.4)?.id === world.roomAt(home.x, home.y).id;
  function slide(dx) {
    if (dx !== 0 && canStandAt(h.x + dx, Math.sign(dx))) world.moveX(h, dx, HIM.tall, HIM.half);
  }
  // How far he could walk in a direction, at most `most` metres.
  function reachable(dir, most) {
    let x = h.x;
    while (Math.abs(x + dir * 0.1 - h.x) <= most && canStandAt(x + dir * 0.1, dir) && world.free(x + dir * 0.1, h.y, HIM.tall, HIM.half)) x += dir * 0.1;
    return x;
  }

  function search(goal) {
    h.goal = goal;
    setHim('search');
  }
  function look(wait, stoops) {
    h.wait = wait;
    h.stoops = stoops;
    setHim('look');
  }
  // Somewhere near the place where he lost the player. It has nothing to do with
  // where the player is now.
  function wander() {
    const west = reachable(-1, 30);
    const east = reachable(1, 30);
    const from = clamp(h.seenX - HIM.strays, west, east);
    const to = clamp(h.seenX + HIM.strays, west, east);
    let goal = from + (to - from) * random();
    // A step or two is no walk: go to the end that is further off.
    if (Math.abs(goal - h.x) < 1) goal = h.x - from > to - h.x ? from : to;
    search(goal);
  }
  function wakeHim() {
    h.facing = Math.sign(p.x - h.x) || 1;
    setHim('wake');
    event('wake');
  }

  function hitHim(at) {
    s.freeze = TIME.freeze;
    if (h.state === 'raise' || h.state === 'lunge') {
      event('glance', at);
      return;
    }
    if (h.state === 'hurt') return;
    h.hits -= 1;
    h.facing = Math.sign(p.x - h.x) || -p.facing;
    event(h.hits > 0 ? 'hit' : 'fall', at);
    setHim(h.hits > 0 ? 'hurt' : 'down');
  }

  function raise() {
    h.facing = Math.sign(p.x - h.x) || h.facing;
    h.aim = p.crawl ? 'low' : 'high';
    setHim('raise');
    event('raise');
  }

  // He takes hold where the player was when his arms went up: high or low.
  function tryGrab() {
    if (p.mode !== 'free' || p.grab || p.safe > 0 || !level()) return;
    if (Math.abs(h.x - p.x) >= HIM.half + BODY.half) return;
    if (p.crawl !== (h.aim === 'low') || !canStand()) return;
    p.grab = { t: 0, grip: 1, last: 0, side: -h.facing };
    p.thrust = null;
    p.cast = null;
    p.crawl = false;
    p.vx = 0;
    s.stats.grabs += 1;
    s.freeze = TIME.freeze;
    setHim('on');
    event('grab');
  }

  function stepGrab(dir, dt) {
    const g = p.grab;
    g.t += dt;
    if (dir !== 0) {
      p.facing = dir;
      if (dir !== g.last) {
        g.last = dir;
        g.grip -= GRAB.loosen;
        event('shake');
      }
    }
    g.grip = Math.min(1, g.grip + GRAB.tighten * dt);
    p.breath = Math.max(0, p.breath - BREATH.held * dt);
    if (g.grip <= 0) throwOff();
    else if (g.t >= GRAB.least && p.breath === 0) {
      p.hearts -= 1;
      s.stats.lost += 1;
      event('heart');
      throwOff();
      if (p.hearts === 0) {
        s.stats.deaths += 1;
        setPhase('dead');
      }
    }
  }

  // He falls back the way he came, so being held is no way past him.
  function throwOff() {
    const { side } = p.grab;
    p.grab = null;
    p.safe = GRAB.safe;
    h.x = p.x;
    h.y = p.y;
    for (let i = 0; i < 6; i++) slide((side * GRAB.throwTo) / 6);
    h.facing = Math.sign(p.x - h.x) || p.facing;
    setHim('lying');
    event('off');
  }

  function stepHim(dt) {
    h.t += dt;
    const d = p.x - h.x;
    // He remembers where he last saw the player, and only that.
    if (!['still', 'search', 'look', 'down'].includes(h.state)) {
      if (inView()) {
        h.seenX = p.x;
        h.lost = 0;
      } else h.lost += dt;
    }
    switch (h.state) {
      case 'still':
        if (notices()) wakeHim();
        break;
      case 'wake':
        if (h.t >= HIM.wake) setHim('walk');
        break;
      case 'walk': {
        if (h.lost >= HIM.forgets) {
          search(h.seenX);
          break;
        }
        const way = h.seenX - h.x;
        if (Math.abs(way) > 0.15) h.facing = Math.sign(way);
        if (h.lost === 0 && level() && Math.abs(d) <= HIM.reachAt && p.mode === 'free' && p.safe <= 0) {
          raise();
          break;
        }
        if (Math.abs(way) > (level() ? HIM.blocks : 0.15)) slide(Math.sign(way) * HIM.walk * dt);
        break;
      }
      case 'search': {
        if (notices()) {
          wakeHim();
          break;
        }
        // With nobody in the room he goes home.
        const here = sameRoom();
        const way = (here ? h.goal : home.x) - h.x;
        const before = h.x;
        if (Math.abs(way) > 0.05) {
          h.facing = Math.sign(way);
          slide(Math.sign(way) * Math.min(Math.abs(way), HIM.wander * dt));
        }
        if (Math.abs(way) > 0.05 && h.x !== before) break;
        // There, or something is in the way.
        if (here) {
          const first = h.goal === h.seenX;
          look(first ? HIM.peers : HIM.waits[0] + (HIM.waits[1] - HIM.waits[0]) * random(), first);
        } else {
          h.facing = 1;
          setHim('still');
        }
        break;
      }
      case 'look':
        if (notices()) wakeHim();
        else if (!sameRoom()) search(home.x);
        else if (h.t >= h.wait) wander();
        // Half way through he turns and looks the other way.
        else if (!h.stoops && h.t >= h.wait / 2 && h.t - dt < h.wait / 2) h.facing = -h.facing;
        break;
      case 'raise':
        if (h.t >= HIM.raise) {
          setHim('lunge');
          event('lunge');
        }
        break;
      case 'lunge':
        slide(h.facing * HIM.lungeSpeed * dt);
        tryGrab();
        if (h.state === 'lunge' && h.t >= HIM.lunge) setHim('stumble');
        break;
      case 'stumble':
        if (h.t >= HIM.stumble) setHim('walk');
        break;
      case 'hurt':
        if (h.t < HIM.hurt * 0.5) slide((-h.facing * HIM.pushed * dt) / (HIM.hurt * 0.5));
        if (h.t < HIM.hurt) break;
        if (inView() && level() && Math.abs(d) <= HIM.answerAt) raise();
        else setHim('walk');
        break;
      case 'on':
        h.x = p.x;
        h.y = p.y;
        h.facing = p.facing;
        break;
      case 'lying':
        if (h.t >= HIM.lying) setHim('walk');
        break;
    }
  }

  // ---- all of it ----

  function wakeUp() {
    if (s.line) p.spear = true;
    s.line = null;
    Object.assign(p, { ...marks.W, cast: null, vx: 0, vy: 0, facing: -1, mode: 'free', grounded: true, crawl: false, heave: null, thrust: null, grab: null, safe: 0, breath: BREATH.max, hearts: HEARTS });
    Object.assign(h, { ...home, facing: 1, hits: HIM.hits, seenX: home.x, lost: 0, goal: home.x });
    setHim('still');
    s.message = null;
    setPhase('wake');
  }

  function findHint() {
    if (p.grab) return 'shake';
    if (s.line?.state === 'stuck' && !s.stats.climbed && p.mode === 'free') return 'climb';
    const room = world.roomAt(p.x, p.y + 0.4);
    if (!room || p.crawl || p.mode !== 'free') return null;
    const c = world.col(p.x) - room.cx;
    const r = world.row(p.y + 0.1) - room.cy;
    const found = room.hints.find((k) => c >= k.from && c <= k.to && (k.above === undefined || r < k.above) && (k.below === undefined || r > k.below));
    if (found?.id === 'throw' && (!p.rope || s.line || p.cast)) return null;
    if (found?.first && s.stats.trail.length > 1) return null;
    if (!found || (found.id === 'boards' && !world.solid(room.cx + 5, room.cy + 8))) return null;
    return found.id;
  }

  // input: { left, right, up, down, jump, thrust } as held keys. A held jump or
  // thrust acts once.
  function step(input, dt) {
    if (input.jump && !jumpHeld) jumpWait = MOVE.early;
    if (input.thrust && !thrustHeld) thrustWait = MOVE.early;
    jumpHeld = !!input.jump;
    thrustHeld = !!input.thrust;
    s.time += dt;
    if (s.freeze > 0) {
      s.freeze = Math.max(0, s.freeze - dt);
      return;
    }
    s.phaseT += dt;
    if (s.message && (s.message.t += dt) > TIME.message) s.message = null;

    if (s.phase === 'play') {
      s.stats.time += dt;
      p.safe = Math.max(0, p.safe - dt);
      if (p.mode === 'heave') stepHeave(dt);
      else if (p.mode === 'ladder') stepLadder(input, dt);
      else if (p.mode === 'rope') {
        s.stats.climbed = true;
        stepRope(input, dt);
      }
      else stepFree(input, dt);
      if (s.phase === 'play') stepHim(dt);
      if (s.line) stepLine(dt);
      if (s.spear && !p.spear && Math.abs(p.x - s.spear.x) < 0.5 && Math.abs(p.y - s.spear.y) < 0.6) {
        p.spear = true;
        s.spear = null;
        say('spear');
        event('take');
      }
      if (s.rope && Math.abs(p.x - s.rope.x) < 0.5 && Math.abs(p.y - s.rope.y) < 0.6) {
        p.rope = true;
        s.rope = null;
        s.stats.roped = s.stats.time;
        say('rope');
        event('take');
      }
      if (Math.abs(p.x - marks.E.x) < 0.5 && Math.abs(p.y - marks.E.y) < 0.6) {
        setPhase('done');
        event('done');
      }
    } else if (s.phase === 'dead' && s.phaseT >= TIME.dead) wakeUp();
    else if (s.phase === 'wake' && s.phaseT >= TIME.wake) setPhase('play');

    jumpWait = Math.max(0, jumpWait - dt);
    thrustWait = Math.max(0, thrustWait - dt);
    s.room = world.roomAt(p.x, p.y + 0.4)?.id ?? s.room;
    if (s.stats.trail.at(-1)?.room !== s.room) s.stats.trail.push({ room: s.room, t: +s.stats.time.toFixed(1) });
    s.hint = s.phase === 'play' ? findHint() : null;
  }

  // For tests and pictures only.
  const debug = {
    teleport(x, y) {
      Object.assign(p, { x, y, vx: 0, vy: 0, mode: 'free', heave: null, thrust: null, grab: null, cast: null });
      p.crawl = !canStand();
      s.room = world.roomAt(p.x, p.y + 0.4)?.id ?? s.room;
    },
    giveSpear() {
      p.spear = true;
      s.spear = null;
    },
    giveRope() {
      p.rope = true;
      s.rope = null;
    },
  };

  s.room = world.roomAt(p.x, p.y).id;
  return { state: s, step, world, debug };
}
