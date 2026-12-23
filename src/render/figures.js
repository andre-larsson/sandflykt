// The two people, drawn in code as small pixel puppets: heads and boots are
// hand-set pixels, bodies and limbs are drawn from joints. Both face right here
// and are turned over when they walk west. y grows upwards from the soles.

import { BREATH, TIME } from '../sim/tuning.js';
import { LAYER, clamp, createBitmap } from './frame.js';

const SIZE = 112;
const OX = 56;
const OY = 96;
const RAD = Math.PI / 180;

const PLAYER = {
  leg: [6.6, 6.4],
  arm: [5.4, 5],
  torso: 11.5,
  legW: 4.3,
  armW: 3.6,
  hipW: 9,
  chestW: 8.2,
  ink: { coat: ['5e342c', '7b3b31', '9c413e', 'c44b42', 'e2664f'], leg: ['171d2e', '242f4a', '37496c', '566b91'], skin: ['a8694d', 'd99a74', 'f3c7a2'], boot: ['3a2620', '5e342c', '7f5537'] },
  boot: ['bb..', 'bcb.', 'accb', 'aaaa'],
  bootInk: { a: '2a2723', b: '5e342c', c: '7f5537' },
  // Knit cap with a folded edge, hair at the neck, a plain face.
  head: [
    '...mmnn...',
    '.nmlmmnnn.',
    '.nmmmmmnnn',
    'dmlmlmlmnn',
    'dnmnmnmnnd',
    '.hhsfffff.',
    '.hhhsffef.',
    '..hsfffFFf',
    '..hssffff.',
    '...sssff..',
  ],
  headInk: { d: '171d2e', n: '242f4a', m: '37496c', l: '566b91', h: '423129', s: 'a8694d', f: 'd99a74', F: 'f3c7a2', e: '2a2723' },
  neck: 3,
};

const SAILOR = {
  leg: [6.6, 6.6],
  arm: [6.2, 6],
  torso: 12.5,
  legW: 4.4,
  armW: 3.8,
  hipW: 9,
  chestW: 8.6,
  skirt: 5,
  ink: { coat: ['14110f', '2a2723', '4b4227', '5e5128', '80706e'], leg: ['14110f', '1b1817', '2a2723', '47434c'], skin: ['73837a', 'a0a89a', 'c7d5ce'], boot: ['14110f', '1b1817', '2e3737'] },
  boot: ['bc..', 'bcb.', 'accb', 'aaaa'],
  bootInk: { a: '14110f', b: '2a2723', c: '47434c' },
  // Sou'wester with the long brim down the neck, grey beard.
  head: [
    '...kkkk...',
    '..kllkkk..',
    '..klkkkkk.',
    '.kkkkkkkk.',
    'kkoooooookk',
    'ko.ppqQo...',
    'o..pqqeQ...',
    '...pqqqQQ..',
    '...bbqgg...',
    '...bgbgb...',
    '....bbb....',
  ],
  headInk: { k: '4b4227', l: '856a3e', o: '1b1817', p: '73837a', q: '839990', Q: 'a0a89a', e: '1b1817', b: '70605e', g: '928184' },
  neck: 4,
};

// Eight drawings per double step: thigh and knee in degrees, forward and bent.
const WALK = [
  [30, 6],
  [20, 16],
  [5, 8],
  [-12, 5],
  [-27, 16],
  [-14, 50],
  [12, 58],
  [30, 28],
];
const HEAVY = [
  [24, 14],
  [15, 24],
  [3, 18],
  [-9, 14],
  [-20, 22],
  [-8, 44],
  [10, 50],
  [24, 34],
];

// Running: a longer reach, the heel high behind, and both feet off the ground
// between the steps.
const RUN = [
  [44, 12],
  [26, 26],
  [4, 16],
  [-20, 8],
  [-38, 24],
  [-22, 82],
  [14, 96],
  [40, 54],
];
const RUN_LIFT = [2, 0, 0, 1];
// Pixels of ground covered by one double step.
const STRIDE = { walk: 35, run: 58, heavy: 26 };

export function createPuppets(art) {
  const spec = (p) => ({
    ...p,
    ink: Object.fromEntries(Object.entries(p.ink).map(([k, list]) => [k, list.map(art.ink)])),
    headInk: Object.fromEntries(Object.entries(p.headInk).map(([k, v]) => [k, art.ink(v)])),
    bootInk: Object.fromEntries(Object.entries(p.bootInk).map(([k, v]) => [k, art.ink(v)])),
  });
  const player = spec(PLAYER);
  const sailor = spec(SAILOR);
  const outline = art.ink('14110f');
  const stoneInk = [art.ink('fff3d6'), art.ink('f8db8f')];
  const bmp = createBitmap(SIZE, SIZE);
  const { pix } = bmp.frame;

  const dot = (x, y, c) => {
    const px = Math.round(x) + OX;
    const py = OY - Math.round(y);
    if (px >= 0 && py >= 0 && px < SIZE && py < SIZE) pix[py * SIZE + px] = c;
  };

  // A limb from a to b, light on its upper left side.
  function limb(ax, ay, bx, by, w0, w1, ink) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    const r = Math.max(w0, w1) / 2 + 1;
    for (let y = Math.floor(Math.min(ay, by) - r); y <= Math.max(ay, by) + r; y++) {
      for (let x = Math.floor(Math.min(ax, bx) - r); x <= Math.max(ax, bx) + r; x++) {
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / len2, 0, 1);
        const ex = x - ax - t * dx;
        const ey = y - ay - t * dy;
        const half = (w0 + (w1 - w0) * t) / 2;
        const d = Math.hypot(ex, ey);
        if (d > half) continue;
        const side = (ex * 0.75 - ey * 0.6) / half; // -1 lit, 1 in shade
        dot(x, y, side > 0.45 ? ink[0] : side < -0.4 ? ink[2] : ink[1]);
      }
    }
  }

  function stamp(rows, ink, x, y) {
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) if (row[c] !== '.') dot(x + c, y - r, ink[row[c]]);
    });
  }

  const tip = (x, y, angle, len) => [x + Math.sin(angle) * len, y - Math.cos(angle) * len];

  function legPoints(p, hipX, [thigh, knee]) {
    const [kx, ky] = tip(hipX, 0, thigh * RAD, p.leg[0]);
    const [fx, fy] = tip(kx, ky, (thigh - knee) * RAD, p.leg[1]);
    return { kx, ky, fx, fy, hipX };
  }

  function drawLeg(p, hipY, l, far) {
    const i = p.ink.leg;
    const ink = far ? [i[0], i[0], i[1]] : [i[0], i[1], i[2]];
    limb(l.hipX, hipY, l.kx, hipY + l.ky, p.legW + 0.6, p.legW, ink);
    limb(l.kx, hipY + l.ky, l.fx, hipY + l.fy, p.legW, p.legW - 0.7, ink);
    const boot = far ? { ...p.bootInk, c: p.bootInk.b } : p.bootInk;
    stamp(p.boot, boot, Math.round(l.fx) - 2, Math.round(hipY + l.fy) + 1);
  }

  // Trunk from hip to shoulder, row by row, so that it leans in whole pixels.
  function drawTorso(p, hx, hy, sx, sy) {
    const c = p.ink.coat;
    const y0 = Math.round(hy - (p.skirt || 1));
    const y1 = Math.round(sy + 1);
    const wide = 1 + 0.25 * Math.min(1, Math.abs(sx - hx) / 9);
    for (let y = y0; y <= y1; y++) {
      const t = clamp((y - hy) / Math.max(1, sy - hy), -0.6, 1);
      const cx = hx + (sx - hx) * t;
      const round = y > y1 - 2 ? (y1 - y ? 0.86 : 0.6) : 1;
      const half = ((p.hipW + (p.chestW - p.hipW) * Math.max(0, t)) / 2) * wide * round;
      const a = Math.round(cx - half);
      const b = Math.round(cx + half) - 1;
      for (let x = a; x <= b; x++) {
        const k = (x - a) / Math.max(1, b - a);
        let ink = k < 0.2 ? c[1] : k < 0.72 ? c[2] : c[1];
        if (k > 0.22 && k < 0.5 && y > hy + 4) ink = c[3];
        if (y === y1 && k < 0.7) ink = c[3];
        if (y === y0) ink = c[0];
        dot(x, y, ink);
      }
      // The front edge of the jacket, with a button or two.
      if (y > y0 && y < y1 - 1) dot(b - 1, y, (y - y0) % 4 === 1 ? c[4] : c[0]);
    }
    // Pocket.
    if (!p.skirt) {
      const x = Math.round(hx + (sx - hx) * 0.25);
      dot(x, Math.round(hy) + 3, c[0]);
      dot(x + 1, Math.round(hy) + 3, c[0]);
      dot(x - 1, Math.round(hy) + 3, c[0]);
    }
  }

  function drawArm(p, sx, sy, upper, fore, far, hold) {
    const c = p.ink.coat;
    const ink = far ? [c[0], c[0], c[1]] : [c[0], c[1], c[3]];
    const [ex, ey] = tip(sx, sy, upper, p.arm[0]);
    const [hx, hy] = tip(ex, ey, fore, p.arm[1]);
    if (!far) {
      // A dark seam, so that the arm stands out from the jacket.
      const seam = [c[0], c[0], c[0]];
      limb(sx + 0.6, sy - 1, ex + 0.6, ey, p.armW + 0.9, p.armW + 0.9, seam);
      limb(ex + 0.6, ey, hx + 0.4, hy + 1, p.armW + 0.6, p.armW, seam);
    }
    limb(sx, sy, ex, ey, p.armW, p.armW - 0.2, ink);
    limb(ex, ey, hx, hy, p.armW - 0.2, p.armW - 0.6, ink);
    const s = p.ink.skin;
    const x = Math.round(hx);
    const y = Math.round(hy);
    dot(x, y, s[far ? 0 : 1]);
    dot(x + 1, y, s[far ? 0 : 1]);
    dot(x, y - 1, s[0]);
    dot(x + 1, y - 1, s[far ? 0 : 1]);
    if (hold) {
      // The belemnite: a finger of pale stone.
      dot(x + 1, y + 1, stoneInk[1]);
      dot(x + 2, y + 1, stoneInk[0]);
      dot(x + 2, y + 2, stoneInk[0]);
      dot(x + 3, y + 2, stoneInk[1]);
    }
    return [x + 2, y + 2];
  }

  function body(p, pose) {
    const legs = [legPoints(p, 0.8, pose.legs[0]), legPoints(p, -0.8, pose.legs[1])];
    const low = Math.min(legs[0].fy, legs[1].fy);
    const hipY = 2 - low + (pose.lift || 0);
    const sx = Math.sin(pose.lean) * p.torso + (pose.x || 0);
    const sy = hipY + Math.cos(pose.lean) * p.torso - (pose.sag || 0);
    return { legs, hipY, sx, sy };
  }

  const headAt = (p, b, lean) => [Math.round(b.sx + Math.sin(lean) * 3 - p.head[0].length / 2 + 0.6), Math.round(b.sy + p.head.length - 0.5 - Math.sin(lean) * 3.2 + (p.neck - 3))];

  // A dark edge round the whole figure, so that it holds together at 36 pixels.
  function edge() {
    const src = pix.slice();
    for (let y = 1; y < SIZE - 1; y++) {
      for (let x = 1; x < SIZE - 1; x++) {
        const i = y * SIZE + x;
        if (src[i]) continue;
        if (src[i - 1] || src[i + 1] || src[i - SIZE] || src[i + SIZE]) pix[i] = outline;
      }
    }
  }

  function person(p, pose) {
    pix.fill(0);
    const b = body(p, pose);
    drawArm(p, b.sx - 0.5, b.sy - 1.5, pose.arms[1][0], pose.arms[1][1], true);
    drawLeg(p, b.hipY, b.legs[1], true);
    drawLeg(p, b.hipY, b.legs[0], false);
    drawTorso(p, 0, b.hipY, b.sx, b.sy);
    stamp(p.head, p.headInk, ...headAt(p, b, pose.lean));
    const hand = drawArm(p, b.sx - 0.6, b.sy - 1.5, pose.arms[0][0], pose.arms[0][1], false, pose.hold);
    edge();
    return hand;
  }

  // The player with him on the back: his arms over the shoulders, his legs along the hips.
  function pair(pose) {
    pix.fill(0);
    const b = body(player, pose);
    const lean = pose.lean;
    const ux = Math.sin(lean);
    const uy = Math.cos(lean);
    // His hips and shoulders, behind the player's back.
    const hx = -7.2 * uy + 1.5 * ux;
    const hy = b.hipY + 3 + 7 * ux;
    const sx = hx + ux * 11.5 + 1.4;
    const sy = hy + uy * 11.5;
    drawArm(player, b.sx, b.sy - 1.5, pose.arms[1][0], pose.arms[1][1], true);
    drawLeg(player, b.hipY, b.legs[1], true);
    drawLeg(player, b.hipY, b.legs[0], false);
    const swing = pose.swing || 0;
    const coat = sailor.ink.coat;
    limb(hx, hy - 1, sx, sy - 1, 9, 8.4, [coat[1], coat[2], coat[3]]);
    limb(hx + 2.5 * uy, hy - 2.5 * ux, sx + 2.5 * uy, sy - 1 - 2.5 * ux, 3, 3, [coat[0], coat[1], coat[1]]);
    drawTorso(player, 0, b.hipY, b.sx, b.sy);
    stamp(sailor.head, sailor.headInk, Math.round(sx + ux * 2 - 6), Math.round(sy + 11.5 - ux * 4));
    stamp(player.head, player.headInk, ...headAt(player, b, lean));
    // His near leg: thigh along the player's hip, shin hanging.
    const thigh = (62 + 18 * ux) * RAD;
    const kx = hx + 1 + Math.sin(thigh) * 6.4;
    const ky = hy - 1 - Math.cos(thigh) * 6.4;
    const shin = (-8 + swing * 9) * RAD;
    const fx = kx + Math.sin(shin) * 6.4;
    const fy = ky - Math.cos(shin) * 6.4;
    const ink = [sailor.ink.leg[0], sailor.ink.leg[1], sailor.ink.leg[2]];
    limb(hx + 1, hy - 1, kx, ky, 5, 4.4, [sailor.ink.coat[0], sailor.ink.coat[1], sailor.ink.coat[2]]);
    limb(kx, ky, fx, fy, 4.2, 3.6, ink);
    stamp(sailor.boot, sailor.bootInk, Math.round(fx) - 2, Math.round(fy) + 1);
    // The player's hand holds the leg. His arm lies over the player's shoulder.
    const hand = pose.hold
      ? drawArm(player, b.sx - 0.6, b.sy - 1.5, pose.arms[0][0], pose.arms[0][1], false, true)
      : drawArm(player, b.sx - 0.6, b.sy - 1.5, -10 * RAD, 55 * RAD, false);
    drawArm(sailor, sx + 0.5, sy - 1, (74 - 30 * ux) * RAD, (28 + 20 * ux) * RAD, false);
    edge();
    return hand;
  }

  // Copies the drawing to the picture. turn: 0 upright, 1 lying with the head forward.
  function show(frame, x, y, flip, turn, layer, sink = 0) {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const v = pix[r * SIZE + c];
        if (!v) continue;
        let dx = c - OX;
        let dy = r - OY;
        if (turn) [dx, dy] = [-dy - 14, dx];
        frame.dot(x + (flip ? -dx : dx), y + dy + sink, v, layer);
      }
    }
  }

  let stride = 0;
  let lastX = null;
  let lean = 0;
  let still = 0;
  let wasUp = false;
  let landed = 9; // seconds since the feet came down from a jump

  return {
    bmp,
    person,
    pair,
    player,
    sailor,
    show,

    // Where the light is held, in metres from the player's feet.
    hand: { x: 0.6, y: 1.2 },

    // Draws the player, with the strandvaskare when he is carried.
    drawPlayer(frame, s, sx, sy, dt) {
      const p = s.player;
      const moved = lastX === null ? 0 : Math.abs(p.x - lastX);
      lastX = p.x;
      // Winded, the player walks like someone with a weight on the back.
      const heavy = p.carrying || p.winded;
      const running = p.running && !heavy;
      const up = p.air > 0;
      landed = up ? 0 : wasUp ? dt : landed + dt;
      wasUp = up;
      if (moved < 1 && !up) stride += (moved * 20) / (heavy ? STRIDE.heavy : running ? STRIDE.run : STRIDE.walk);
      const walking = Math.abs(p.vx) > 0.2;
      still = walking ? 0 : still + dt;
      if (!walking) stride = Math.round(stride * 2) / 2; // stop with the feet nearly together
      const cycle = heavy ? HEAVY : running ? RUN : WALK;
      const i = Math.floor((((stride % 1) + 1) % 1) * 8);
      const spent = 1 - p.breath / BREATH.max;

      // The back says how much breath is left.
      const goal = p.carrying ? 0.3 + 0.55 * spent : (p.winded ? 0.2 : 0) + 0.16 * spent;
      lean += (goal - lean) * Math.min(1, dt * 8);
      const puff = still > 0.15 && spent > 0.12 ? Math.sin(s.time * (3.4 + 2.4 * spent)) : 0;
      const forward = !walking || p.carrying ? 0 : running ? 0.24 : 0.07;
      const pose = { lean: lean + forward, sag: puff > 0.2 ? 1 : 0, hold: p.light };
      if (walking) pose.legs = [cycle[i], cycle[(i + 4) & 7]];
      else if (p.carrying) pose.legs = [[14 + 8 * spent, 22 + 12 * spent], [-10, 12 + 8 * spent]];
      else pose.legs = [[3, 2], [-4, 2]];
      if (walking && running) pose.lift = RUN_LIFT[i & 3];
      const swing = walking ? Math.cos(((i + 0.5) / 8) * Math.PI * 2) : 0;
      const a = swing * (running ? 40 : 24) * RAD;
      // A runner's elbows are bent.
      const bend = !walking ? 0.23 : running ? 1.35 : 0.48;
      pose.arms = [
        [-a + pose.lean * 0.3, -a + bend],
        [a + pose.lean * 0.3, a + bend],
      ];
      if (up) {
        // Knees up on the way up, legs reaching for the ground on the way down.
        const rising = p.vy > 0.8;
        pose.lean = lean + (walking ? 0.16 : 0.04);
        pose.lift = 0;
        pose.legs = rising ? [[46, 84], [-24, 34]] : [[26, 30], [-16, 22]];
        pose.arms = rising ? [[0.9, 1.9], [-0.7, -0.1]] : [[0.6, 1.1], [-0.9, -0.5]];
      } else if (landed < 0.1) {
        // The knees take the landing.
        pose.sag = 1;
        if (!walking) pose.legs = [[24, 44], [-6, 40]];
      }
      if (p.light) pose.arms[0] = [0.35 + lean * 0.5 - a * 0.15, 1.75 + lean * 0.35 - a * 0.1];
      pose.swing = swing;
      if (p.carrying) pose.arms[1] = [0.5 + lean, 1.5 + lean * 0.6];

      const flip = p.facing < 0;
      const down = s.phase === 'fallen' && s.phaseT > 0.12 && s.phaseT < TIME.fallen - 0.6;
      const hand = p.carrying ? this.pair(pose) : person(player, pose);
      const sink = s.phase === 'drown' ? Math.min(42, Math.round(s.phaseT * 22)) : 0;
      show(frame, sx, sy - (down ? 3 : 0), flip, down, LAYER.figure, sink);
      this.hand = { x: (flip ? -hand[0] : hand[0]) / 20, y: down ? 0.3 : hand[1] / 20 };
    },

    drawSailor(frame, s, sx, sy) {
      const v = s.vaskare;
      const grave = v.state === 'grave';
      const sway = Math.sin(s.time * 0.9) > 0.55 ? 1 : 0;
      const pose = grave
        ? { lean: 0, legs: [[2, 0], [-2, 0]], arms: [[0.12, 0.3], [0.1, 0.2]] }
        : { lean: 0.09, sag: sway, legs: [[4, 4], [-5, 3]], arms: [[0.02, 0.1], [0.16, 0.24]] };
      if (!v.standing && !grave) {
        const i = Math.floor(s.time * 4) & 7;
        pose.legs = [HEAVY[i], HEAVY[(i + 4) & 7]];
      }
      person(sailor, pose);
      show(frame, sx, sy, !grave, grave, LAYER.figure);
    },
  };
}
