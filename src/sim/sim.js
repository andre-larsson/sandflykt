// The whole game, without a screen. No three.js and no DOM in here.
// Text is never stored, only ids; src/strings.js has the words.

import { AMBER, BREATH, BUNKER, CARRY, DEPTH, JUMP, MOVE, PLACE, RADIO, RANGE, TIME, WORLD } from './tuning.js';
import { groundHeight, slopeAhead, waterDepth } from './terrain.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// He grows heavier the closer he is to the kyrkogård.
export function weightAt(x) {
  const way = clamp((PLACE.surfX - x) / (PLACE.surfX - PLACE.wallX), 0, 1);
  return CARRY.weightSurf + (CARRY.weightGate - CARRY.weightSurf) * Math.pow(way, CARRY.weightExp);
}

export function createSim() {
  const s = {
    time: 0,
    night: 1,
    dark: TIME.dusk0, // 0 is dusk, 1 is full night
    sand: 1,
    phase: 'play', // play | sleep | drown | wake | fallen | ended
    phaseT: 0,
    wokeFrom: null, // sleep | drown
    player: {
      x: PLACE.restX,
      y: 0,
      vx: 0,
      vy: 0,
      air: 0, // height of the feet over the ground, in a jump
      facing: 1,
      inside: false,
      light: false,
      carrying: false,
      running: false,
      winded: false, // ran to the last breath, and walks slowly until some is back
      breath: BREATH.max,
      amber: 0,
      deaths: 0,
    },
    vaskare: { state: 'surf', x: PLACE.surfFarX, y: 0, standing: false }, // surf | carried | grave
    amber: [],
    drop: null, // { x, amount, night }: amber left where the player drowned
    radio: { on: false, line: 0, t: 0 },
    message: null, // { id, t }
    notes: [], // { id, night, amount, lost }
    prompt: null,
  };

  let sandSeen = 1;
  let interactHeld = false;
  let jumpHeld = false;
  let jumpWait = 0; // seconds a press of the jump key is still good for

  const knows = (id) => s.notes.some((n) => n.id === id);
  const note = (id, extra) => s.notes.push({ id, night: s.night, ...extra });
  const noteOnce = (id) => knows(id) || note(id);
  const say = (id) => (s.message = { id, t: 0 });
  const setPhase = (phase) => {
    s.phase = phase;
    s.phaseT = 0;
  };

  function layAmber() {
    s.amber = AMBER[s.sand].map((x) => ({ x }));
  }

  function settle() {
    const p = s.player;
    p.y = (p.inside ? BUNKER.floorY : groundHeight(p.x, s.sand)) + p.air;
    const v = s.vaskare;
    if (v.state === 'surf') {
      const k = smooth(TIME.vaskareFrom, TIME.vaskareTo, s.dark);
      v.x = PLACE.surfFarX + (PLACE.surfX - PLACE.surfFarX) * k;
      v.standing = k === 1;
    } else if (v.state === 'carried') {
      v.x = p.x;
      v.standing = false;
    }
    v.y = groundHeight(v.x, s.sand);
  }

  function nextNight(from) {
    const p = s.player;
    s.night += 1;
    s.sand = s.sand === 1 ? 2 : 1;
    s.dark = 1;
    p.x = PLACE.restX;
    p.vx = 0;
    p.vy = 0;
    p.air = 0;
    p.facing = -1;
    p.inside = false;
    p.running = false;
    p.winded = false;
    p.breath = BREATH.max;
    s.radio.on = false;
    s.wokeFrom = from;
    layAmber();
    settle();
    setPhase('wake');
    say(from === 'drown' ? 'wokeDrowned' : 'wokeRested');
  }

  function dropHim() {
    s.player.carrying = false;
    s.vaskare.state = 'surf';
  }

  function drown() {
    const p = s.player;
    // An older drop is gone the moment the player drowns again.
    const lost = s.drop ? s.drop.amount : 0;
    s.drop = p.amber > 0 ? { x: p.x, amount: p.amber, night: s.night } : null;
    note(p.deaths === 0 ? 'drowned' : 'drownedAgain', { amount: p.amber, lost });
    p.amber = 0;
    p.deaths += 1;
    p.vx = 0;
    if (p.carrying) dropHim();
    s.message = null;
    s.radio.on = false;
    setPhase('drown');
  }

  // What the interact key would do here, or null.
  function findPrompt() {
    if (s.phase !== 'play') return null;
    const p = s.player;
    if (p.air > 0) return null;
    const near = (x, r = RANGE.interact) => Math.abs(p.x - x) <= r;

    if (p.carrying) {
      if (p.x <= PLACE.setDownX) return { id: 'setDown' };
      if (near(PLACE.surfX, 2)) return { id: 'letDown' };
      return null;
    }
    if (p.inside) {
      if (!p.light && near(BUNKER.stoneX)) return { id: 'takeStone' };
      if (near(BUNKER.insideDoorX)) return { id: 'leaveBunker' };
      return null;
    }

    const options = [];
    const add = (id, x, r, extra) => near(x, r) && options.push({ id, d: Math.abs(p.x - x), ...extra });
    add('rest', PLACE.restX);
    add(s.radio.on ? 'radioNext' : 'radio', PLACE.radioX);
    if (s.sand === 2) add('enterBunker', BUNKER.doorX);
    if (s.vaskare.state === 'surf' && s.vaskare.standing) add('carry', s.vaskare.x);
    if (s.drop) add('takeDrop', s.drop.x, RANGE.drop, { amount: s.drop.amount });
    s.amber.forEach((a, index) => add('takeAmber', a.x, RANGE.amber, { index }));
    options.sort((a, b) => a.d - b.d);
    return options[0] || null;
  }

  function interact(prompt) {
    const p = s.player;
    switch (prompt.id) {
      case 'rest':
        p.vx = 0;
        s.radio.on = false;
        setPhase('sleep');
        break;
      case 'radio':
        s.radio = { on: true, line: 0, t: 0 };
        break;
      case 'radioNext':
        nextRadioLine();
        break;
      case 'enterBunker':
        p.inside = true;
        p.x = BUNKER.insideDoorX;
        p.vx = 0;
        break;
      case 'leaveBunker':
        p.inside = false;
        p.x = BUNKER.doorX;
        p.vx = 0;
        break;
      case 'takeStone':
        p.light = true;
        say('stone');
        noteOnce('stone');
        break;
      case 'takeAmber':
        s.amber.splice(prompt.index, 1);
        p.amber += 1;
        break;
      case 'takeDrop':
        p.amber += s.drop.amount;
        s.drop = null;
        say('dropTaken');
        break;
      case 'carry':
        p.carrying = true;
        s.vaskare.state = 'carried';
        say('carry');
        break;
      case 'letDown':
        dropHim();
        break;
      case 'setDown':
        p.carrying = false;
        p.vx = 0;
        s.vaskare.state = 'grave';
        s.vaskare.x = PLACE.graveX;
        s.message = null;
        setPhase('ended');
        break;
    }
  }

  function nextRadioLine() {
    // The rule counts as heard once its line has been read out.
    if (RADIO[s.radio.line].id === 'yngsjo') noteOnce('radio');
    s.radio.line += 1;
    s.radio.t = 0;
    if (s.radio.line >= RADIO.length) s.radio = { on: false, line: 0, t: 0 };
  }

  function stepRadio(dt) {
    if (!s.radio.on) return;
    if (Math.abs(s.player.x - PLACE.radioX) > RANGE.radioEar) {
      s.radio.on = false;
      return;
    }
    s.radio.t += dt;
    if (s.radio.t >= RADIO[s.radio.line].dur) nextRadioLine();
  }

  function walk(input, dt) {
    const p = s.player;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) p.facing = dir;

    const weight = p.carrying ? weightAt(p.x) : 1;
    const depth = p.inside ? 0 : waterDepth(p.x, s.sand, WORLD.seaLevel);
    // Running: not under his weight, not in the bunker, not through water and
    // not among the pines without a light. It needs some breath to start.
    const canRun = !p.carrying && !p.inside && !p.winded && depth <= MOVE.runDepth && (p.light || p.x >= PLACE.pinesEast);
    p.running = !!input.run && dir !== 0 && canRun && (p.running || p.breath >= BREATH.runFrom);

    // Jumping: the same places as running, but the dark pines too.
    let inAir = p.air > 0;
    if (!inAir && jumpWait > 0 && !p.carrying && !p.inside && !p.winded && depth <= MOVE.runDepth && p.breath >= JUMP.breath) {
      p.vy = JUMP.speed;
      p.breath -= JUMP.breath;
      jumpWait = 0;
      inAir = true;
    }

    let top = MOVE.walk;
    if (p.carrying) top = MOVE.carry / Math.pow(weight, MOVE.carryWeightExp);
    else if (p.running) top = MOVE.run;
    else if (p.winded) top = MOVE.winded;
    if (!p.carrying && !p.inside && !inAir && dir !== 0) {
      // Sand gives way uphill and carries the player downhill.
      const k = clamp(slopeAhead(p.x, dir, s.sand, MOVE.slopeLook) / MOVE.maxSlope, -1, 1);
      top *= k > 0 ? 1 - MOVE.uphillSlow * k : 1 - MOVE.downhillGain * k;
    }
    if (!inAir) top *= 1 - MOVE.wadeSlow * clamp(depth / DEPTH.drown, 0, 1);

    const want = dir * top;
    const slowing = want === 0 || want * p.vx < 0 || Math.abs(want) < Math.abs(p.vx);
    if (!inAir) {
      const dv = (p.carrying ? MOVE.carryAccel : slowing ? MOVE.brake : MOVE.accel) * dt;
      p.vx += clamp(want - p.vx, -dv, dv);
    } else if (dir !== 0 && (want * p.vx < 0 || !slowing)) {
      // In the air the speed stays, and can only be steered a little.
      const dv = JUMP.steer * dt;
      p.vx += clamp(want - p.vx, -dv, dv);
    }

    const going = Math.sign(p.vx);
    let uphill = 0;
    let x = p.x + p.vx * dt;

    if (going !== 0) {
      if (p.inside) {
        x = clamp(x, BUNKER.roomWest, BUNKER.roomEast);
      } else {
        uphill = slopeAhead(p.x, going, s.sand, MOVE.slopeLook);
        if (uphill > MOVE.maxSlope) {
          x = p.x;
          if (dir === going) say('steep');
        }
        // The pines: without a light there is no way on, only back.
        if (going < 0 && !p.light && x < PLACE.darkStopX) {
          x = Math.min(p.x, PLACE.darkStopX);
          if (dir === going) {
            say('tooDark');
            noteOnce('tooDark');
          }
        }
        x = clamp(x, WORLD.minX, WORLD.maxX);
      }
      if (x === p.x) p.vx = 0;
    }

    const moved = x !== p.x;
    if (inAir) {
      // The ground may fall away under a jump, or come up to meet it.
      if (!input.jump && p.vy > JUMP.cut) p.vy = JUMP.cut;
      const height = groundHeight(p.x, s.sand) + p.air + p.vy * dt;
      p.vy -= JUMP.gravity * dt;
      p.air = height - groundHeight(x, s.sand);
      if (p.air <= 0) {
        p.air = 0;
        p.vy = 0;
      }
      uphill = 0;
    }
    p.x = x;

    const steep = 1 + BREATH.uphill * Math.max(0, uphill);
    if (p.carrying && moved) p.breath -= BREATH.drain * weight * steep * dt;
    else if (p.running && moved) p.breath -= BREATH.run * steep * dt;
    else if (!inAir) p.breath += (moved ? BREATH.recoverWalk : BREATH.recover) * dt;
    p.breath = clamp(p.breath, 0, BREATH.max);

    if (p.running && p.breath === 0) {
      p.running = false;
      p.winded = true;
      say('winded');
    } else if (p.winded && p.breath >= BREATH.windedUntil) {
      p.winded = false;
    }

    if (p.carrying && p.breath === 0) {
      dropHim();
      p.vx = 0;
      setPhase('fallen');
      say('fell');
      noteOnce('fell');
      return;
    }

    if (!p.inside && p.air === 0) {
      const here = waterDepth(p.x, s.sand, WORLD.seaLevel);
      if (here >= DEPTH.drown) drown();
      else if (here >= DEPTH.warn && p.vx > 0) say('deep');
    }
  }

  // The player learns what the sand did by seeing the dune, not by waking up.
  function lookAtDune() {
    const p = s.player;
    if (s.sand === sandSeen || p.x > RANGE.duneSeen) return;
    sandSeen = s.sand;
    if (s.sand === 2) noteOnce('sandOut');
    else noteOnce('sandBack');
  }

  // input: { left, right, run, jump, interact } as held keys. A held interact
  // acts once, and so does a held jump.
  function step(input, dt) {
    s.time += dt;
    s.phaseT += dt;
    if (s.message) {
      s.message.t += dt;
      if (s.message.t > TIME.message) s.message = null;
    }
    const pressed = !!input.interact && !interactHeld;
    interactHeld = !!input.interact;
    jumpWait = input.jump && !jumpHeld ? JUMP.early : Math.max(0, jumpWait - dt);
    jumpHeld = !!input.jump;

    if (s.phase !== 'ended') s.dark = Math.min(1, s.dark + ((1 - TIME.dusk0) * dt) / TIME.duskLen);

    if (s.phase !== 'play') s.player.running = false;
    if (s.phase === 'play') {
      const prompt = pressed ? findPrompt() : null;
      if (prompt) interact(prompt);
      if (s.phase === 'play') {
        walk(input, dt);
        stepRadio(dt);
        lookAtDune();
      }
    } else if (s.phase === 'sleep' && s.phaseT >= TIME.sleep) {
      nextNight('sleep');
    } else if (s.phase === 'drown' && s.phaseT >= TIME.drown) {
      nextNight('drown');
    } else if (s.phase === 'wake' && s.phaseT >= TIME.wake) {
      setPhase('play');
    } else if (s.phase === 'fallen' && s.phaseT >= TIME.fallen) {
      setPhase('play');
    }

    settle();
    s.prompt = findPrompt();
  }

  // For inspection and screenshots only. The tests do not use these on the
  // intended path.
  const debug = {
    teleport(x, inside = false) {
      s.player.x = x;
      s.player.vx = 0;
      s.player.vy = 0;
      s.player.air = 0;
      s.player.inside = inside;
      settle();
    },
    setSand(state) {
      s.sand = state === 2 ? 2 : 1;
      layAmber();
      settle();
    },
    setDark(v) {
      s.dark = clamp(v, 0, 1);
      settle();
    },
    giveLight(on = true) {
      s.player.light = on;
    },
    carry() {
      s.player.carrying = true;
      s.vaskare.state = 'carried';
      settle();
    },
  };

  layAmber();
  settle();
  s.prompt = findPrompt();

  return { state: s, step, debug };
}
