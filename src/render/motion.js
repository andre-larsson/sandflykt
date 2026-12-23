// The feet set the pace. Each track starts at heel strike, with the other
// foot half a turn ahead. Entries are [forward, clearance] in native pixels.
// Through stance the boot travels back exactly as fast as the ground.
import { groundHeight } from '../sim/terrain.js';
import { BREATH, JUMP, MOVE } from '../sim/tuning.js';
import { clamp, smooth } from './frame.js';
import { PPM } from './land.js';

const RAD = Math.PI / 180;
const WALK = {
  stride: 32,
  feet: [[8, 0], [4, 0], [0, 0], [-4, 0], [-8, 0], [-6, 4], [0, 3], [6, 2]],
  hips: [12.25, 13.5, 14.5, 13.6],
};
const RUN = {
  stride: 54,
  feet: [
    [7, 0], [2.5, 0], [-2, 0], [-6.5, 0], // plant, compress, push
    [-10, 4.7], [-11, 7], [-9, 8], [-6, 8], // heel kicks up
    [-2, 7], [3, 7], [8, 6], [9, 4], // knee drives through, reach
  ],
  hips: [13, 12, 12.6, 13.3, 15, 15.3],
};
const HEAVY = {
  stride: 24,
  feet: [[6, 0], [3, 0], [0, 0], [-3, 0], [-6, 0], [-5, 2], [0, 2], [4, 1]],
  hips: [13, 13.3, 14, 13.6],
};

const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
function sample(track, phase, interpolate) {
  const pos = (phase - Math.floor(phase)) * track.length;
  const i = Math.floor(pos);
  return interpolate(track[i], track[(i + 1) % track.length], pos - i);
}

function gait(track, phase) {
  return {
    hipY: sample(track.hips, phase * 2, mix),
    feet: [sample(track.feet, phase, blend), sample(track.feet, phase + 0.5, blend)],
  };
}

export function sailorPose(s) {
  const grave = s.vaskare.state === 'grave';
  const walking = !grave && !s.vaskare.standing;
  const phase = walking ? -s.vaskare.x * PPM / HEAVY.stride : 0;
  const swing = walking ? Math.cos(phase * 2 * Math.PI) * 0.24 : 0;
  return {
    ...(walking ? gait(HEAVY, phase) : { hipY: 15, feet: [[1, 0], [-2, 0]] }),
    lean: grave ? 0 : 0.09,
    sag: !grave && Math.sin(s.time * 0.9) > 0.55 ? 1 : 0,
    arms: [[0.02 - swing, 0.1 - swing], [0.16 + swing, 0.24 + swing]],
  };
}

// A jump starts from the actual step. Keep the leading knee on the same
// side until it plants, even if the player lets go of the run key mid-air.
function jumpPose(p, launch, lead, elapsed, contact, slope) {
  const speed = smooth(0, MOVE.run, Math.abs(p.vx));
  const tuck = smooth(JUMP.speed, 0.5, p.vy);
  const reach = smooth(0.3, -JUMP.speed, p.vy);
  const push = smooth(0, 0.085, elapsed);
  // A short tap or an uphill jump meets the ground earlier.
  const closing = slope * p.facing * p.vx - p.vy;
  const land = closing > 0 ? smooth(0.09, 0, p.air / closing) : 0;
  const pose = {
    hipY: mix(launch.hipY, mix(14.8, contact.hipY, land), push),
    lean: mix(launch.lean, mix(0.07 + speed * 0.22, contact.lean, land), push),
    feet: [],
    arms: [],
  };
  for (let i = 0; i < 2; i++) {
    const front = i === lead;
    const foot = front
      ? blend([3, 2], [4 + speed * 2, 6 + 2 * speed], tuck)
      : blend([-3 - speed * 4, 2], [-5 - speed * 6, 6], tuck);
    const arm = front
      ? blend([-1.46, -1.02], [-0.9, -0.65], reach)
      : blend([1.42, 2.21], [0.68, 0.96], reach);
    const extend = front ? [3 + 4 * speed, 0] : [-4 - 4 * speed, 2];
    const landingFoot = blend(blend(foot, extend, reach), contact.feet[i], land);
    pose.feet[i] = blend(launch.feet[i], landingFoot, push);
    pose.arms[i] = blend(launch.arms[i], blend(arm, contact.arms[i], land), push);
  }
  return pose;
}

export function createPlayerMotion() {
  let phase = 0;
  let lastX = null;
  let previous;
  let breathPhase = 0;
  let lean = 0;
  let sprint = 0;
  let launch;
  let lead = 0;
  let elapsed = 0;
  let landed = 1;
  let impact = 0;

  return (s, dt) => {
    const p = s.player;
    const heavy = p.carrying || p.winded;
    const speed = Math.abs(p.vx);
    const moving = smooth(0, heavy ? 1.1 : 2.6, speed);
    const up = p.air > 0;
    const moved = lastX === null ? 0 : (p.x - lastX) * p.facing;
    lastX = p.x;
    const spent = 1 - p.breath / BREATH.max;
    breathPhase += dt * (2.6 + 3.4 * spent);
    const goal = p.carrying ? 0.3 + 0.55 * spent : (p.winded ? 0.2 : 0) + 0.16 * spent;
    lean = !previous || Math.abs(moved) >= 1 ? goal : mix(lean, goal, 1 - Math.exp(-dt * 8));
    const running = p.running ? smooth(1, MOVE.run, speed) : 0;
    sprint = heavy ? 0 : mix(sprint, running, Math.min(1, dt * 16));

    // Shorten the stride across a slope, keeping the soles on the sand.
    const slope = p.inside ? 0 : p.facing * (groundHeight(p.x + 0.5, s.sand) - groundHeight(p.x - 0.5, s.sand));
    const across = 1 / (1 + Math.abs(slope) * 0.55);
    if (up && !launch) {
      // With the stone held out, leave the free arm behind for balance.
      lead = p.light || (phase > 0.2 && phase < 0.7) ? 1 : 0;
      launch = previous;
      elapsed = 0;
    }
    if (up) {
      elapsed += dt;
      impact = clamp(-p.vy / JUMP.speed, 0.5, 1.25);
      phase = lead * 0.5;
    } else if (launch) {
      launch = null;
      landed = 0;
    } else if (speed === 0) {
      phase = 0.25; // pass through the standing pose on the first step
    } else if (Math.abs(moved) < 1) {
      const stride = heavy ? HEAVY.stride : mix(WALK.stride, RUN.stride, sprint);
      phase = (1 + phase + moved * PPM / (stride * across)) % 1;
    }

    const walk = gait(heavy ? HEAVY : WALK, phase);
    const run = gait(RUN, phase);
    const swing = Math.cos(phase * 2 * Math.PI) * moving;
    const arm = (a) => {
      // Open the elbow behind the back. When holding the stone, keep the
      // free hand below it on the forward swing.
      const back = a > 0;
      const pump = p.light && !back ? a * 0.35 : a;
      const upper = mix(-6, -17, sprint) - pump * mix(38, 67, sprint);
      const fore = mix(12, mix(21, 54, sprint), moving) - pump * mix(39, back ? 92 : 72, sprint);
      return [upper * RAD, fore * RAD];
    };
    const stance = [[2, 0], [p.carrying ? -4 : -3, 0]];
    const idleHip = p.carrying ? 14 - spent : 14.65;
    let pose = {
      hipY: mix(idleHip, mix(walk.hipY, run.hipY, sprint), moving),
      lean: lean + (p.carrying ? 0 : moving * mix(0.075, 0.31, sprint)),
      feet: stance.map((foot, i) => blend(foot, blend(walk.feet[i], run.feet[i], sprint), moving)),
      arms: [arm(swing), arm(-swing)],
    };

    pose.hipY -= 2.7 * Math.abs(slope);
    for (const foot of pose.feet) {
      foot[0] *= across;
      foot[1] += slope * foot[0];
    }
    if (up) {
      launch ??= pose;
      pose = jumpPose(p, launch, lead, elapsed, pose, slope);
    } else {
      landed += dt;
      const absorb = impact * smooth(0, 0.05, landed) * smooth(0.19, 0.05, landed);
      pose.hipY -= (2.8 - moving) * absorb;
      pose.lean += 0.17 * absorb;
      pose.arms[0][0] -= 0.48 * absorb;
      pose.arms[1][0] -= 0.48 * absorb;
      const breath = Math.sin(breathPhase);
      pose.sag = (1 - moving) * (0.5 + 0.65 * spent) * (1 + breath) + absorb;
    }
    pose.blink = !up && !moving && s.time % 4.7 > 4.58;
    pose.swing = swing;
    pose.hold = p.light;
    if (p.light) pose.arms[0] = [0.35 + lean * 0.5 - swing * 0.1, 1.75 + lean * 0.35 - swing * 0.07];
    if (p.carrying) pose.arms[1] = [0.5 + lean, 1.5 + lean * 0.6];
    previous = pose;
    return pose;
  };
}
