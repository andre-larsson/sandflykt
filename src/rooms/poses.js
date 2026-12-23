// The poses the old game does not have.

import { PPM } from '../render/land.js';
import { clamp } from '../render/frame.js';
import { sailorPose } from '../render/motion.js';
import { BODY, HIM, ROPE, SPEAR } from './tuning.js';

const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => 1 - (1 - clamp(k, 0, 1)) ** 2;

// ---- the player ----
//
// The player is given by points, not angles: hip and neck, and where hands,
// feet and spear are. What touches something is placed first (hands on the
// shaft, the edge, the rungs; knees on the floor) and the rest follows.
// Pixels from the soles, facing right, y upwards. Pairs are [near, far].

const RAD = Math.PI / 180;
export const SHAFT = { ahead: 26, behind: 6, front: 9 }; // from the rear hand: point, butt, the other hand
const REACH = SPEAR.reach * PPM;
const CRAWL = 16; // pixels to a full turn of hands and knees
const CLIMB = 20;

const lerp = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
const soft = (k) => {
  const c = clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};
const turn = (v) => v - Math.floor(v);

// The spear by its rear hand and angle. It always keeps its length.
const spearAt = (hand, angle, held, slide = 0) => ({ hand, angle, held, slide });
export function ends({ hand, angle, slide }) {
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const at = (k) => [hand[0] + ux * k, hand[1] + uy * k];
  return { tip: at(SHAFT.ahead - slide), butt: at(-SHAFT.behind - slide), front: at(Math.min(SHAFT.front, SHAFT.ahead - slide - 7)) };
}
// On the back, along the trunk.
function slung(hip, neck) {
  const angle = Math.atan2(neck[1] - hip[1], neck[0] - hip[0]);
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  return spearAt([(hip[0] + neck[0]) / 2 - uy * 5.5 - ux * 9, (hip[1] + neck[1]) / 2 + ux * 5.5 - uy * 9], angle, 0);
}

// Standing, walking and in the air: legs from the old game's motion, and both
// hands on the shaft. guard: how steeply it is held, in radians.
function carry(p, walking, guard) {
  const { hipY, lean, sag = 0 } = walking;
  const hip = [0, hipY];
  const neck = [Math.sin(lean) * 11.5, hipY + Math.cos(lean) * 11.5 - sag];
  const pose = { hip, neck, feet: walking.feet, blink: walking.blink };
  if (!p.spear) {
    pose.hands = walking.arms.map(([upper, fore]) => {
      const swing = Math.sin(upper);
      const x = neck[0] - 0.6 + swing * (swing < 0 ? 3 : 1);
      return [x + Math.sin(upper) * 6 + Math.sin(fore) * 5, neck[1] - 1.5 - Math.cos(upper) * 6 - Math.cos(fore) * 5];
    });
    return pose;
  }
  const steep = clamp((guard / RAD - 20) / 42, 0, 1);
  pose.spear = spearAt([neck[0] * 0.5 - 2 - 3 * steep, hipY + 2.2], guard, 2);
  return pose;
}

// 0 to 1: drawn back, then out. The rule can hit from the moment the point is
// out, and the picture stops when it does, so it has to be all the way there.
export function thrustAt(t) {
  const back = SPEAR.ready * 0.45;
  if (t < back) return { drawn: soft(t / back), out: 0 };
  if (t < SPEAR.ready) return { drawn: 1, out: soft((t - back) / (SPEAR.ready - back - 0.001)) };
  const home = soft((t - SPEAR.ready - SPEAR.out) / (SPEAR.back * 0.85));
  return { drawn: 1 - home, out: 1 - home };
}

// How steeply the spear is held so that the point stays clear of a wall this
// many pixels ahead. At the least it is one up for two along, which draws evenly.
export const guardFor = (wall) => Math.acos(clamp((wall + 1) / 26, 0.447, 0.8944));

// ahead: how far the point can go before it meets something, in pixels.
function thrust(p, from, ahead) {
  const { drawn, out } = thrustAt(p.thrust.t);
  const tip = Math.min(REACH, Math.max(p.crawl ? 15 : 8, ahead));
  if (p.crawl) {
    const y = SPEAR.low * PPM;
    const x = mix(mix(from.spear.hand[0], 0, drawn), tip - 15, out);
    const near = [x, mix(from.spear.hand[1], y, drawn)];
    return { ...from, hip: [from.hip[0] + 1.5 * out, from.hip[1]], neck: [from.neck[0] + 2.5 * out, from.neck[1] - 0.5 * out], hands: [near, from.hands[1]], spear: spearAt(near, 0, 1, mix(from.spear.slide, SHAFT.ahead - 15, drawn)) };
  }
  const y = SPEAR.high * PPM;
  // Near a wall the hands slide up the shaft instead of going behind the back.
  const rear = Math.max(tip - SHAFT.ahead, -7);
  const hand = lerp(lerp(from.spear.hand, [-7, y - 1], drawn), [rear, y], out);
  const angle = mix(from.spear.angle, 0, drawn);
  // On its way down and back the point keeps clear of the wall as well.
  const slide = Math.max(0, SHAFT.ahead - (Math.max(8, ahead) - hand[0]) / Math.cos(angle));
  const step = p.grounded ? out : 0;
  const deep = clamp((rear + 7) / 13, 0, 1);
  return {
    ...from,
    hip: [mix(-1.5 * drawn, 3 * deep, out), mix(from.hip[1], mix(13.4, 12, out), drawn)],
    neck: lerp(from.neck, lerp([-2.5, 24.4], [mix(1, 7.5, deep), mix(23.6, 22.6, deep)], out), drawn),
    feet: p.grounded ? [lerp(from.feet[0], [mix(3, 9, step * deep), 0], drawn), lerp(from.feet[1], [-6, 0], drawn)] : from.feet,
    spear: spearAt(hand, angle, 2, slide),
  };
}

// On hands and knees. A hand and the opposite knee are planted while the others
// move; what is planted goes back exactly as fast as the floor.
export function crawl(p, ahead) {
  const phase = (p.x * p.facing * PPM) / CRAWL;
  const lift = clamp(Math.abs(p.vx) / 1, 0, 1) * 2;
  const limb = (base, y, shift) => {
    const k = turn(phase + shift);
    return k < 0.5 ? [base + 4 - 16 * k, y] : [base - 4 + 16 * (k - 0.5), y + lift * Math.sin((k - 0.5) * 2 * Math.PI)];
  };
  const hands = [limb(10, 2, 0), limb(9, 2, 0.5)];
  const knees = [limb(-5, 2.5, 0.5), limb(-4, 2.5, 0)];
  const bob = Math.cos(phase * 4 * Math.PI) * 0.4;
  const pose = { hip: [-6, 8.3 + bob], neck: [7, 10 - bob], hands, knees, feet: knees.map(([x, y]) => [x - 6.2, y - 2.5]) };
  // The spear lies on the floor under the near hand and moves when it moves.
  if (p.spear) pose.spear = spearAt(hands[0], 0, 1, SHAFT.ahead - clamp(ahead - hands[0][0], 7, 15));
  return pose;
}

// Seen from behind, like the ladder. top: where the ladder ends over the soles.
export function climb(p, top) {
  const up = (p.y * PPM) / CLIMB;
  const limb = (base, shift) => {
    const k = turn(up + shift);
    return base + (k < 0.5 ? 5 - 20 * k : -5 + 20 * (k - 0.5));
  };
  const sway = Math.sin(up * 2 * Math.PI) * 0.7;
  // Near the top the hands are on the floor around the hatch, and the body stoops.
  const stoop = clamp((20 - top) / 20, 0, 1);
  const hand = (side, shift) => [side - 0.5 + Math.sign(side) * 2.5 * stoop, Math.min(top + 1, limb(28, shift))];
  const pose = {
    behind: true,
    hip: [sway, 14.5 - 5 * stoop],
    neck: [sway * 0.5, 25.5 - 8 * stoop],
    hands: [hand(-5.5, 0), hand(5.5, 0.5)],
    feet: [[-3, limb(4, 0.5)], [3, limb(4, 0)]],
  };
  if (p.spear) pose.spear = spearAt([-1 + sway, pose.hip[1] + 0.5], 62 * RAD, 0, 3);
  return pose;
}

// Throwing the spear straight up: down in the knees, then up on the toes with
// the arms after it.
export function cast(p, from) {
  const { t, thrown } = p.cast;
  const up = { hip: [0.5, 15.5], neck: [1.5, 27], near: [4, 34], far: [6, 32] };
  if (!thrown) {
    const down = soft(t / (ROPE.ready * 0.55));
    const out = soft((t - ROPE.ready * 0.55) / (ROPE.ready * 0.45));
    const hand = lerp(lerp(from.spear.hand, [4, 13], down), [4, 31], out);
    return {
      ...from,
      hip: lerp(lerp(from.hip, [-1, 11.5], down), up.hip, out),
      neck: lerp(lerp(from.neck, [0.5, 22.5], down), up.neck, out),
      hands: [hand, lerp([6, 18], up.far, out)],
      spear: spearAt(hand, mix(from.spear.angle, 90 * RAD, down), 1, mix(from.spear.slide, 6, down)),
    };
  }
  const k = soft((t - ROPE.ready) / ROPE.after - 0.25);
  return { ...from, hip: lerp(up.hip, from.hip, k), neck: lerp(up.neck, from.neck, k), hands: [lerp(up.near, from.hands[0], k), lerp(up.far, from.hands[1], k)] };
}

// Up the rope, seen from the side with the rope ahead. A hand and a foot hold
// while the others move. top: the top of the beam over the soles.
export const ROPE_AT = 3.4; // pixels from the middle of the body to the rope
export function shin(p, top) {
  const up = (p.y * PPM) / CLIMB;
  const limb = (base, shift) => {
    const k = turn(up + shift);
    return base + (k < 0.5 ? 5 - 20 * k : -5 + 20 * (k - 0.5));
  };
  const pull = Math.cos(up * 4 * Math.PI) * 0.7;
  return {
    hip: [-2.5, 13.5 + pull],
    neck: [-1.5, 24.5 + pull * 0.5],
    hands: [[ROPE_AT, Math.min(top, limb(28, 0))], [ROPE_AT, Math.min(top, limb(28, 0.5))]],
    feet: [[ROPE_AT - 1.5, limb(4, 0.5)], [ROPE_AT - 2, limb(4, 0)]],
  };
}

// Up on an edge, placed from its corner: 0, 0 with the top to the right.
// low: there is only room to crawl up there.
export function heave(p, low) {
  const h = p.heave;
  const k = clamp(h.t / h.time, 0, 1);
  const tall = (h.y1 - h.y0) * PPM;
  const start = { hip: [-7, 14.5 - tall], neck: [-6, 26 - tall], feet: [[-6, -tall], [-10, -tall]] };
  const end = low
    ? { hip: [1, 8.3], neck: [14, 10], feet: [[-4, 0], [-3, 0]], hands: [[16, 2], [15, 2]] }
    : { hip: [4, 8.5], neck: [9, 18.5], feet: [[4, 0], [9, 0]], hands: [[12, 8], [13, 9]] };
  let keys;
  if (tall < 16) {
    // A step: one boot up and over the corner, then the other.
    keys = [
      [0, { ...start, hands: [[-3, 17 - tall], [-2, 18 - tall]] }],
      [0.25, { hip: [-6, 15 - tall], neck: [-1, 26 - tall], feet: [[-3, 1.5], [-9.5, -tall]], hands: [[0, 8], [1, 8]] }],
      [0.45, { hip: [-4, 16 - tall], neck: [2, 26 - tall], feet: [[3, 0], [-9, -tall]], hands: [[4, 6], [5, 6]] }],
      [0.75, { hip: [1, 9.5], neck: [7, 19.5], feet: [[4, 0], [-2, 2]], hands: [[9, 9], [10, 9]] }],
      [1, end],
    ];
  } else {
    // Hang, press up on straight arms, a knee over, and up. The hands stay
    // where they took hold until the knee is over.
    const hold = [[1, 1], [3, 1]];
    keys = [
      [0, { ...start, neck: [-5, Math.min(9, 26 - tall)], hands: hold }],
      [0.4, { hip: [-6.5, -3.5], neck: [-2, 7.5], feet: [[-7, Math.max(-16, -tall)], [-10, Math.max(-14, -tall)]], hands: hold }],
      [0.57, { hip: [-5, 3], neck: [2, 10.5], feet: [[-0.5, 0.5], [-9, -11]], hands: hold }],
      [0.7, { hip: [-1.5, 6.5], neck: [6, 12], feet: [[3, 0], [-8, -6]], hands: hold }],
      [0.86, { hip: [2, 7.5], neck: [8, 15.5], feet: [[3.5, 0], [-2, 2]], hands: [[9, 4], [10, 4]] }],
      [1, end],
    ];
  }
  let i = 0;
  while (i < keys.length - 2 && k > keys[i + 1][0]) i++;
  const [[k0, a], [k1, b]] = [keys[i], keys[i + 1]];
  const f = soft((k - k0) / (k1 - k0));
  // From the corner to the soles, wherever the rules have them by now.
  const dir = p.facing;
  const corner = h.x1 - dir * (BODY.half + 0.02);
  const [ox, oy] = [(corner - p.x) * dir * PPM, (h.y1 - p.y) * PPM];
  const go = (m, n) => {
    const [x, y] = lerp(m, n, f);
    return [x + ox, y + oy];
  };
  const pose = { hip: go(a.hip, b.hip), neck: go(a.neck, b.neck), feet: [0, 1].map((n) => go(a.feet[n], b.feet[n])), hands: [0, 1].map((n) => go(a.hands[n], b.hands[n])) };
  if (p.spear) pose.spear = slung(pose.hip, pose.neck);
  return pose;
}

// What the player does: the kind says when to blend, see blendPose.
// near: { ahead, guard, top, low } is what view.js has measured around the player.
export function playerPose(p, walking, near) {
  if (p.mode === 'ladder') return { kind: 'climb', ...climb(p, near.top) };
  if (p.mode === 'rope') return { kind: 'rope', ...shin(p, near.top) };
  if (p.mode === 'heave') return { kind: 'heave', ...heave(p, near.low) };
  const low = p.crawl;
  const from = low ? crawl(p, near.ahead) : carry(p, walking, near.guard);
  return { kind: low ? 'crawl' : 'stand', ...(p.thrust ? thrust(p, from, near.ahead) : p.cast ? cast(p, from) : from) };
}

// The climber from the side, stooping with the spear on the back: what is seen
// for a moment on the way on to a ladder and off it.
export function sideOf(pose) {
  const [hip, neck] = [[-2, pose.hip[1] - 1.5], [3, pose.neck[1] - 3]];
  const side = { kind: 'climb', hip, neck, feet: [[1, pose.feet[0][1]], [-2, pose.feet[1][1]]], hands: pose.hands.map(([, y], i) => [8 - i, Math.min(y, neck[1] + 4)]) };
  if (pose.spear) side.spear = slung(hip, neck);
  return side;
}

// From one kind of movement to the next. The body and the angle of the spear
// move over; hands that hold something are placed again from what they hold.
export function blendPose(from, to, k) {
  if (!from || k >= 1) return to;
  if (from.behind) from = sideOf(from);
  if (to.behind) to = sideOf(to);
  const pose = { ...to, hip: lerp(from.hip, to.hip, k), neck: lerp(from.neck, to.neck, k), feet: to.feet.map((v, i) => lerp(from.feet[i], v, k)) };
  if (to.kind !== 'heave' && to.hands) pose.hands = to.hands.map((v, i) => (from.hands ? lerp(from.hands[i], v, k) : v));
  // Kneeling and standing legs do not fold the same way: change over half way.
  if (k < 0.5) pose.knees = undefined;
  if (from.spear && to.spear) pose.spear = { ...to.spear, hand: lerp(from.spear.hand, to.spear.hand, k), angle: mix(from.spear.angle, to.spear.angle, k), slide: mix(from.spear.slide, to.spear.slide, k) };
  return pose;
}

// The points the drawing needs, with both hands on the shaft where they belong.
export function settle(pose) {
  if (!pose.spear) return pose;
  const { tip, butt, front } = ends(pose.spear);
  const { hand, held } = pose.spear;
  return { ...pose, spear: { tip, butt, held }, hands: held === 2 ? [hand, front] : held === 1 ? [hand, pose.hands[1]] : pose.hands };
}

// ---- him ----
//
// His poses are like those of src/render/motion.js: hip height and boots in
// pixels, lean and arms in radians. An arm angle of 0 hangs down, 1.57 points
// ahead, 3.14 straight up. Arms up means he reaches high, a deep stoop low.
// He goes down on his knees before he lies, and gets up the same way.
const KNEELS = { down: 0.34, lying: 0.14 };
const RISES = 0.35;
export const isFlat = (h) => (h.state === 'down' || h.state === 'lying') && h.t >= KNEELS[h.state] && !(h.state === 'lying' && h.t > HIM.lying - RISES);

export function himPose(h, time) {
  const stand = { hipY: 15, feet: [[1, 0], [-2, 0]], sag: 0 };
  const walk = () => sailorPose({ time, vaskare: { state: 'walks', standing: false, x: -h.x * h.facing } });
  switch (h.state) {
    case 'still':
      return { ...stand, lean: 0.32, sag: Math.sin(time * 0.9) > 0.55 ? 1 : 0, arms: [[0.05, 0.1], [0.15, 0.2]] };
    case 'wake': {
      const k = ease(h.t / HIM.wake);
      return { ...stand, lean: mix(0.32, 0.02, k), arms: [[mix(0.05, 0.3, k), mix(0.1, 0.6, k)], [mix(0.15, 0.4, k), mix(0.2, 0.7, k)]] };
    }
    case 'raise': {
      const k = ease(h.t / 0.22); // the arms are up long before he comes
      const shake = h.t > 0.3 ? Math.sin(h.t * 60) * 0.06 : 0;
      if (h.aim === 'low') return { hipY: mix(15, 9, k), feet: [[4, 0], [-4, 0]], lean: mix(0.1, 1, k), arms: [[mix(0.3, 0.7, k) + shake, mix(0.6, 1.3, k)], [mix(0.4, 0.8, k) - shake, mix(0.7, 1.45, k)]] };
      return { ...stand, feet: [[3, 0], [-4, 0]], lean: mix(0.1, -0.16, k), arms: [[mix(0.3, 1.95, k) + shake, mix(0.6, 2.25, k)], [mix(0.4, 2.45, k) - shake, mix(0.7, 2.7, k)]] };
    }
    case 'lunge':
      if (h.aim === 'low') return { hipY: 8, feet: [[5, 0], [-9, 1]], lean: 1.2, arms: [[1.1, 1.3], [1.2, 1.4]] };
      return { hipY: 12.5, feet: [[7, 0], [-8, 1]], lean: 0.62, arms: [[1.55, 1.6], [1.4, 1.75]] };
    case 'stumble': {
      const k = clamp(h.t / HIM.stumble, 0, 1);
      const sway = Math.sin(h.t * 9) * 0.12 * (1 - k);
      return { hipY: mix(10.5, 14.5, k * k), feet: [[5, 0], [-5, 0]], lean: mix(1.05, 0.2, k * k) + sway, arms: [[0.4 + sway, 0.3], [0.1 - sway, 0.1]] };
    }
    case 'hurt': {
      // Thrown back by the blow, then swaying until he has his feet again.
      const k = clamp(h.t / HIM.hurt, 0, 1);
      const back = 1 - ease(k);
      const sway = Math.sin(h.t * 24) * 0.13 * (1 - k);
      return { hipY: 12 + 2.4 * k, feet: [[mix(6, 3, k), 0], [mix(-8, -4, k), 0]], lean: -0.62 * back + sway, arms: [[mix(1.7, 0.4, k) + sway, mix(2.2, 0.8, k)], [mix(-0.9, 0.3, k) - sway, mix(-0.3, 0.7, k)]] };
    }
    case 'lying':
    case 'down': {
      if (isFlat(h)) return { ...stand, lean: 0, arms: [[0.1, 0.1], [0.2, 0.2]] };
      const rising = h.state === 'lying' && h.t > KNEELS.lying;
      const k = rising ? 1 - (h.t - HIM.lying + RISES) / RISES : clamp(h.t / KNEELS[h.state], 0, 1);
      return { hipY: mix(13, 7, k), feet: [[mix(4, 5, k), 0], [mix(-4, -7, k), 0]], lean: rising ? mix(0.2, 0.95, k) : mix(-0.5, -0.95, k), arms: [[mix(1, 0.3, k), mix(1.3, 0.2, k)], [mix(0.4, -0.2, k), mix(0.7, 0.1, k)]] };
    }
    case 'look': {
      // Stooping over the place where the player went, or standing and listening.
      const k = ease(h.t / 0.3) * (1 - ease((h.t - h.wait + 0.25) / 0.25));
      const turn = Math.sin(h.t * 2.6) * 0.06;
      if (h.stoops) return { hipY: mix(15, 12, k), feet: [[4, 0], [-4, 0]], lean: mix(0.1, 0.95, k) + turn, arms: [[mix(0.3, 0.5, k), mix(0.5, 0.35, k)], [mix(0.2, 0.2, k), mix(0.4, 0.1, k)]] };
      return { ...stand, lean: 0.12 + turn, arms: [[0.2, 0.35], [0.1, 0.25]] };
    }
    case 'search': {
      const pose = walk();
      const swing = Math.sin(h.x * 6) * 0.12;
      return { ...pose, lean: 0.24, arms: [[0.2 + swing, 0.35 + swing], [0.15 - swing, 0.3 - swing]] };
    }
    default: {
      const pose = walk();
      const swing = Math.sin(h.x * 6) * 0.1;
      return { ...pose, arms: [[0.55 + swing, 0.95 + swing], [0.4 - swing, 0.8 - swing]] };
    }
  }
}
