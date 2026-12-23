// The ground mesh, built from the same height profile the simulation walks on.
//
//   z < CUT        the land behind the player, running north along the coast
//   CUT .. FRONT   the strip between the player and the camera; over the dune
//                  this strip is hidden while the player is in the bunker
//   at z = CUT     the cut face through the dune, with the bunker left open

import * as THREE from 'three';
import { groundHeight } from '../sim/terrain.js';
import { BUNKER, PLACE } from '../sim/tuning.js';

export const CUT = 1;
export const FRONT = 9;
export const ROOM = { west: 98.4, east: 112, floor: BUNKER.floorY, ceil: 5.0, roof: 5.5, back: -3 };

const X0 = -40;
const X1 = 216;
const BACK_ROWS = [CUT, -1.2, ROOM.back, -5, -8, -13, -20, -31, -47, -75, -130];
const FRONT_ROWS = [FRONT, 6.5, 4, 2.2, CUT];
const DUNE_STRIP = [84, 126];
const BASE = -9;

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (x, z) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n) - 0.5;
};

// Flat in z where the player walks, uneven further off.
export function surfaceHeight(x, z, sand) {
  const off = Math.max(0, Math.abs(z) - 2.2);
  const away = Math.min(1, off / 6);
  const drift = z < -6 ? Math.sin(z * 0.09) * 5 * smooth(6, 30, -z) : 0;
  const h = groundHeight(x + drift, sand);
  const rough = x > PLACE.duneWest && x < PLACE.duneEast ? 0.9 : 0.35;
  return h + hash(Math.round(x), z) * rough * away - (z > 0 ? off * 0.1 : 0);
}

const PINE = new THREE.Color(0x4a4232);
const SAND = new THREE.Color(0xa99a78);
const WET = new THREE.Color(0x5d5644);
const GRASS = new THREE.Color(0x4e5238);
function colourAt(x, h, out) {
  if (x < 17) return out.copy(GRASS);
  out.copy(PINE).lerp(SAND, smooth(76, 88, x));
  if (x > 130) out.lerp(WET, 1 - smooth(0.1, 0.9, h));
  return out;
}

function strip(xs, rows, sand, material, skip) {
  const pos = [];
  const col = [];
  const index = [];
  const c = new THREE.Color();
  for (const z of rows) {
    for (const x of xs) {
      const h = surfaceHeight(x, z, sand);
      pos.push(x, h, z);
      colourAt(x, h, c);
      col.push(c.r, c.g, c.b);
    }
  }
  const n = xs.length;
  for (let r = 0; r < rows.length - 1; r++) {
    for (let i = 0; i < n - 1; i++) {
      if (skip && skip(xs[i], xs[i + 1], rows[r], rows[r + 1])) continue;
      const a = r * n + i;
      index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

// A vertical face under the surface, in the plane z. `open` says which part of
// a column is left out, as [from, to] in height.
function face(xs, z, sand, material, open) {
  const pos = [];
  const quad = (xa, xb, ya0, yb0, ya1, yb1) =>
    pos.push(xa, ya0, z, xb, yb0, z, xb, yb1, z, xa, ya0, z, xb, yb1, z, xa, ya1, z);
  for (let i = 0; i < xs.length - 1; i++) {
    const [a, b] = [xs[i], xs[i + 1]];
    const [ha, hb] = [surfaceHeight(a, z, sand), surfaceHeight(b, z, sand)];
    const gap = open && open((a + b) / 2);
    if (!gap) quad(a, b, BASE, BASE, ha, hb);
    else {
      quad(a, b, BASE, BASE, Math.min(gap[0], ha), Math.min(gap[0], hb));
      if (ha > gap[1] || hb > gap[1]) quad(a, b, Math.min(gap[1], ha), Math.min(gap[1], hb), ha, hb);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

const range = (a, b, step) => {
  const out = [];
  for (let x = a; x <= b + 1e-6; x += step) out.push(x);
  return out;
};

export function buildGround(sand, mats) {
  const group = new THREE.Group();
  const all = range(X0, X1, 1);

  // Where the bunker front stands clear of the sand, no sand lies in the room.
  const inRoom = (xa, xb, za, zb) => sand === 2 && xa >= 110 && xb <= 113 && za <= CUT && zb >= ROOM.back;
  group.add(strip(all, BACK_ROWS, sand, mats.ground, inRoom));

  const dune = new THREE.Group();
  const [d0, d1] = DUNE_STRIP;
  const parts = [
    [range(X0, d0, 1), group],
    [range(d0, d1, 1), dune],
    [range(d1, X1, 1), group],
  ];
  for (const [xs, parent] of parts) {
    parent.add(strip(xs, FRONT_ROWS, sand, mats.ground));
    parent.add(face(xs, FRONT, sand, mats.earth));
  }
  group.add(dune);

  const cut = face(range(d0, d1, 0.5), CUT, sand, mats.earth, (x) =>
    x > ROOM.west - 0.5 && x < ROOM.east + 1 ? [ROOM.floor - 0.4, ROOM.roof] : null,
  );
  group.add(cut);

  return {
    group,
    setInside(inside) {
      dune.visible = !inside;
      cut.visible = inside;
    },
    dispose() {
      group.traverse((o) => o.geometry && o.geometry.dispose());
    },
  };
}
