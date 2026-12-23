// The two people, drawn in code as small pixel puppets: heads and boots are
// hand-set pixels, bodies and limbs are drawn from joints. Both face right here
// and are turned over when they walk west. y grows upwards from the soles.

import { TIME } from '../sim/tuning.js';
import { createPlayerMotion, sailorPose } from './motion.js';
import { PPM } from './land.js';
import { LAYER, clamp, createBitmap } from './frame.js';

const SIZE = 112;
const OX = 56;
const OY = 96;
const RAD = Math.PI / 180;

const PLAYER = {
  leg: [6.6, 6.4],
  arm: [6, 5],
  torso: 11.5,
  legW: 4.3,
  armW: 2.8,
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
  armW: 3.1,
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

// The same cap from behind, for climbing.
const BACK_OF_HEAD = [
  '...mmnn...',
  '..mlmmnn..',
  '.mmlmmmnn.',
  '.mlmmmmnn.',
  '.nmnmnmnd.',
  '.dndndndd.',
  '..hhhhhh..',
  '..hhhhhh..',
  '...hhhh...',
  '...ssss...',
];
// A boot on its toes, sole turned back, for a leg that kneels.
const KNEELING_BOOT = ['.bb', 'acb', 'abb'];

export function createPuppets(art) {
  const spec = (p) => ({
    ...p,
    ink: Object.fromEntries(Object.entries(p.ink).map(([k, list]) => [k, list.map(art.ink)])),
    headInk: Object.fromEntries(Object.entries(p.headInk).map(([k, v]) => [k, art.ink(v)])),
    bootInk: Object.fromEntries(Object.entries(p.bootInk).map(([k, v]) => [k, art.ink(v)])),
  });
  const player = spec(PLAYER);
  const sailor = spec(SAILOR);
  const sleeveShadow = art.ink('3a2620');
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
  function limb(ax, ay, bx, by, w0, w1, ink, mask) {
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
        if (mask && !mask.includes(pix[(OY - y) * SIZE + OX + x])) continue;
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

  // Place the ankle first so a planted boot stays put. The knee is the
  // forward intersection of circles around the hip and ankle.
  function legPoints(p, hipY, [fx, lift]) {
    const [thigh, shin] = p.leg;
    const fy = lift + 2 - hipY;
    const d = Math.hypot(fx, fy);
    const along = (d * d + thigh * thigh - shin * shin) / (2 * d);
    const bend = Math.sqrt(Math.max(0, thigh * thigh - along * along));
    const kx = (fx * along - fy * bend) / d;
    const ky = (fy * along + fx * bend) / d;
    return { kx, ky, fx, fy, lift };
  }

  function drawLeg(p, hipY, l, far) {
    const i = p.ink.leg;
    const ink = far ? [i[0], i[0], i[1]] : [i[0], i[1], i[2]];
    limb(0, hipY, l.kx, hipY + l.ky, p.legW + 0.6, p.legW, ink);
    limb(l.kx, hipY + l.ky, l.fx, hipY + l.fy, p.legW, p.legW - 0.7, ink);
    const boot = far ? { ...p.bootInk, c: p.bootInk.b } : p.bootInk;
    // Roll onto the toe, then point it down as the heel comes up.
    const toe = l.fx < -3 && l.lift >= 1;
    const rows = toe ? ['abbb.', 'acccb', '.aacc', '...aa'] : p.boot;
    stamp(rows, boot, Math.round(l.fx) - 1, Math.round(l.lift) + 3);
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
    const ink = far ? [c[0], c[1], c[2]] : [c[1], c[2], c[4]];
    // Swing the shoulder around the ribcage so the elbow clears the coat.
    const swing = Math.sin(upper);
    sx += swing * (swing < 0 ? 3 : 1);
    const [ex, ey] = tip(sx, sy, upper, p.arm[0]);
    const [hx, hy] = tip(ex, ey, fore, p.arm[1]);
    const sleeve = (colors, extra, mask) => {
      const width = p.armW + extra;
      limb(sx, sy, ex, ey, width, width - 0.2, colors, mask);
      limb(ex, ey, hx, hy, width - 0.2, width - 0.7, colors, mask);
    };
    if (!far) {
      // A one-pixel seam only where the sleeve crosses the coat. It must
      // never fill in the gap between elbow and waist.
      const shade = p === player ? sleeveShadow : outline;
      sleeve([shade, shade, shade], 1.9, c);
    }
    sleeve(ink, 0);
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
    const hipY = pose.hipY;
    const legs = pose.feet.map((foot) => legPoints(p, hipY, foot));
    const sx = Math.sin(pose.lean) * p.torso;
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
    const face = pose.blink ? { ...p.headInk, e: p.headInk.s } : p.headInk;
    stamp(p.head, face, ...headAt(p, b, pose.lean));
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

  // ---- the player given by points instead of angles, for the rooms ----

  const wood = [art.ink('a05934'), art.ink('7f5537')];
  const iron = art.ink('c7d5ce');

  // The joint between two bones, for a limb from a to b. bend: 1 or -1, the
  // side it folds to. A point out of reach is moved to where the limb ends.
  function solve([ax, ay], [bx, by], l0, l1, bend) {
    let dx = bx - ax;
    let dy = by - ay;
    let d = Math.hypot(dx, dy) || 0.001;
    const far = (l0 + l1) * 0.999;
    if (d > far) {
      dx *= far / d;
      dy *= far / d;
      d = far;
    }
    const along = clamp((d * d + l0 * l0 - l1 * l1) / (2 * d), -l0, l0);
    const out = Math.sqrt(Math.max(0, l0 * l0 - along * along)) * bend;
    return { mid: [ax + (dx * along - dy * out) / d, ay + (dy * along + dx * out) / d], end: [ax + dx, ay + dy] };
  }

  function drawSpear(tip, butt) {
    const dx = tip[0] - butt[0];
    const dy = tip[1] - butt[1];
    const n = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / n, dy / n];
    // One pixel for each step along the longer way, so that the line is even.
    const line = (x0, y0, x1, y1, ink) => {
      const steps = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= steps; i++) dot(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, typeof ink === 'number' ? ink : ink[(i >> 2) % 5 === 4 ? 1 : 0]);
    };
    const neck = [Math.round(tip[0] - ux * 5), Math.round(tip[1] - uy * 5)];
    line(butt[0], butt[1], neck[0], neck[1], wood);
    // The three points are the same pixels set side by side, so that the fork
    // stays a fork at every angle.
    const [ax, ay] = [Math.round(-uy * 2), Math.round(ux * 2)];
    const [px, py] = [Math.round(ux * 5), Math.round(uy * 5)];
    for (const k of [-1, 0, 1]) line(neck[0] + ax * k, neck[1] + ay * k, neck[0] + ax * k + px, neck[1] + ay * k + py, iron);
    line(neck[0] - ax, neck[1] - ay, neck[0] + ax, neck[1] + ay, iron);
  }

  // A trunk that may point anywhere, lit from above.
  function drawTrunk(p, [hx, hy], [nx, ny]) {
    const c = p.ink.coat;
    const len = Math.hypot(nx - hx, ny - hy) || 1;
    const [ux, uy] = [(nx - hx) / len, (ny - hy) / len];
    for (let y = Math.floor(Math.min(hy, ny) - 7); y <= Math.max(hy, ny) + 7; y++) {
      for (let x = Math.floor(Math.min(hx, nx) - 7); x <= Math.max(hx, nx) + 7; x++) {
        const t = (x - hx) * ux + (y - hy) * uy;
        const e = (y - hy) * ux - (x - hx) * uy; // over the back is positive when it lies forward
        const end = Math.min(t + 2, len + 1.5 - t);
        const half = (p.hipW / 2) * (end < 1 ? 0.72 : 1);
        if (end < 0 || Math.abs(e) > half) continue;
        const k = e / half;
        dot(x, y, t < -1 ? c[0] : k > 0.45 ? c[3] : k > -0.35 ? c[2] : c[1]);
      }
    }
  }

  function drawHand([x, y], far) {
    const s = player.ink.skin;
    dot(x, y, s[far ? 0 : 1]);
    dot(x + 1, y, s[far ? 0 : 1]);
    dot(x, y - 1, s[0]);
    dot(x + 1, y - 1, s[far ? 0 : 1]);
  }

  function drawReach(shoulder, hand, far, bend, low = 0) {
    const p = player;
    const c = p.ink.coat;
    const { mid, end } = solve(shoulder, hand, p.arm[0], p.arm[1], bend);
    // Seen from behind, a bent arm hangs from the hand instead of sticking out.
    if (low > 0) [mid[0], mid[1]] = [mid[0] + (shoulder[0] + bend * 3 - mid[0]) * low, mid[1] + (shoulder[1] - 4.5 - mid[1]) * low];
    const sleeve = (ink, extra, mask) => {
      const w = p.armW + extra;
      limb(...shoulder, ...mid, w, w - 0.2, ink, mask);
      limb(...mid, ...end, w - 0.2, w - 0.7, ink, mask);
    };
    if (!far) sleeve([sleeveShadow, sleeveShadow, sleeveShadow], 1.9, c);
    sleeve(far ? [c[0], c[1], c[2]] : [c[1], c[2], c[4]], 0);
    drawHand(end, far);
  }

  function drawStep(hip, foot, knee, far) {
    const p = player;
    const i = p.ink.leg;
    const ink = far ? [i[0], i[0], i[1]] : [i[0], i[1], i[2]];
    const boot = far ? { ...p.bootInk, c: p.bootInk.b } : p.bootInk;
    const ankle = [foot[0], foot[1] + 2];
    const { mid, end } = knee ? { mid: knee, end: ankle } : solve(hip, ankle, p.leg[0], p.leg[1], 1);
    limb(...hip, ...mid, p.legW + 0.6, p.legW, ink);
    limb(...mid, ...end, p.legW, p.legW - 0.7, ink);
    if (knee) stamp(KNEELING_BOOT, boot, Math.round(end[0]) - 2, Math.round(end[1]) + 1);
    else stamp(p.boot, boot, Math.round(end[0]) - 1, Math.round(end[1]) + 1);
  }

  // j: hip and neck; feet, hands and (kneeling) knees as [near, far]; spear
  // { tip, butt, held }. Everything in pixels from the soles, facing right.
  function figure(j) {
    pix.fill(0);
    const { hip, neck, feet, hands, knees = [], spear } = j;
    const shoulder = [neck[0] - 0.6, neck[1] - 1.5];
    const lean = Math.atan2(neck[0] - hip[0], neck[1] - hip[1]);
    if (j.behind) {
      // From behind, on a ladder: the limbs are on the far side of the body.
      for (const k of [0, 1]) {
        const side = k ? 1 : -1;
        const i = player.ink.leg;
        const root = [hip[0] + side * 2, hip[1]];
        const ankle = [feet[k][0], feet[k][1] + 2];
        const { mid, end } = solve(root, ankle, player.leg[0], player.leg[1], -side);
        // The knee mostly points away from the eye.
        const knee = [(root[0] + end[0]) / 2 + clamp(mid[0] - (root[0] + end[0]) / 2, -2.5, 2.5), Math.max(mid[1], (root[1] + end[1]) / 2)];
        limb(...root, ...knee, player.legW + 0.4, player.legW, [i[0], i[1], i[2]]);
        limb(...knee, ...end, player.legW, player.legW - 0.7, [i[0], i[1], i[1]]);
        stamp(['bbb', 'bcb', 'aaa'], player.bootInk, Math.round(end[0]) - 1, Math.round(end[1]) + 1);
        const from = [neck[0] + side * 3.6, neck[1] - 1.5];
        drawReach(from, hands[k], false, side, clamp((9 - (hands[k][1] - from[1])) / 6, 0, 1));
      }
      drawTorsoBehind(hip, neck);
      if (spear) drawSpear(spear.tip, spear.butt);
      stamp(BACK_OF_HEAD, player.headInk, Math.round(neck[0]) - 5, Math.round(neck[1]) + 10);
      edge();
      return;
    }
    drawReach(shoulder, hands[1], true, -1);
    drawStep(hip, feet[1], knees[1], true);
    if (spear && !spear.held) drawSpear(spear.tip, spear.butt);
    if (Math.abs(lean) < 0.75) drawTorso(player, ...hip, ...neck);
    else drawTrunk(player, hip, neck);
    drawStep(hip, feet[0], knees[0], false);
    const face = j.blink ? { ...player.headInk, e: player.headInk.s } : player.headInk;
    // Held steeply it goes up behind the head, not across the face.
    const steep = spear?.held && Math.abs(spear.tip[1] - spear.butt[1]) > 0.62 * Math.hypot(spear.tip[0] - spear.butt[0], spear.tip[1] - spear.butt[1]);
    if (steep) drawSpear(spear.tip, spear.butt);
    stamp(player.head, face, Math.round(neck[0] + Math.sin(lean) * 3 - 4.4), Math.round(neck[1] + 9.5 - Math.sin(lean) * 3.2));
    if (spear?.held) {
      if (!steep) drawSpear(spear.tip, spear.butt);
      if (spear.held === 2) drawHand(solve(shoulder, hands[1], player.arm[0], player.arm[1], -1).end, true);
    }
    drawReach(shoulder, hands[0], false, -1);
    edge();
  }

  function drawTorsoBehind([hx, hy], [nx, ny]) {
    const c = player.ink.coat;
    const y0 = Math.round(hy - 1);
    const y1 = Math.round(ny + 1);
    for (let y = y0; y <= y1; y++) {
      const cx = hx + ((nx - hx) * (y - hy)) / Math.max(1, ny - hy);
      const half = y > y1 - 2 ? 3 : 4.3;
      const a = Math.round(cx - half);
      const b = Math.round(cx + half) - 1;
      for (let x = a; x <= b; x++) {
        const k = (x - a) / Math.max(1, b - a);
        dot(x, y, y === y0 ? c[0] : k < 0.35 ? c[3] : k < 0.8 ? c[2] : c[1]);
      }
      if (y > y0 && y < y1 - 3) dot(cx, y, c[1]); // the seam down the back
    }
  }

  // The spear alone, on the floor or in a hand that cannot be seen.
  function loose(tip, butt) {
    pix.fill(0);
    drawSpear(tip, butt);
    edge();
  }

  const animate = createPlayerMotion();

  return {
    bmp,
    figure,
    loose,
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
      const pose = animate(s, dt);
      const flip = p.facing < 0;
      const down = s.phase === 'fallen' && s.phaseT > 0.12 && s.phaseT < TIME.fallen - 0.6;
      const hand = p.carrying ? this.pair(pose) : person(player, pose);
      const sink = s.phase === 'drown' ? Math.min(42, Math.round(s.phaseT * 22)) : 0;
      show(frame, sx, sy - (down ? 3 : 0), flip, down, LAYER.figure, sink);
      this.hand = { x: (flip ? -hand[0] : hand[0]) / PPM, y: down ? 0.3 : hand[1] / PPM };
    },

    drawSailor(frame, s, sx, sy) {
      const grave = s.vaskare.state === 'grave';
      person(sailor, sailorPose(s));
      show(frame, sx, sy, !grave, grave, LAYER.figure);
    },
  };
}
