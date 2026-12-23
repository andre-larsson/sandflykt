// Everything that stands still: wood, cottage, kyrkogård, bunker, ålabod, sea.

import * as THREE from 'three';
import { BUNKER, PLACE } from '../sim/tuning.js';
import { CUT, FRONT, ROOM, surfaceHeight } from './ground.js';

const seeded = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

function box(parent, material, w, h, d, x, y, z, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// A gable roof with its ridge along x.
function roof(parent, material, w, h, d, x, y, z) {
  const shape = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
}

function pines(parent, mats) {
  const rnd = seeded(7);
  const spots = [];
  const { pinesWest: w, pinesEast: e, cottageX } = PLACE;
  const free = (x, z) =>
    !(Math.abs(x - cottageX) < 4.5 && z < 0 && z > -10) && spots.every((s) => Math.hypot(s.x - x, s.z - z) > 1.7);
  const plant = (n, z0, z1) => {
    for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) {
      const x = w + rnd() * (e - w);
      const z = z0 + rnd() * (z1 - z0);
      if (!free(x, z)) continue;
      spots.push({ x, z, h: 9 + rnd() * 5, r: 0.8 + rnd() * 0.5, spin: rnd() * 6 });
      i++;
    }
  };
  plant(40, -2.4, -8);
  plant(90, -8, -45);
  plant(7, 4, 7.5);

  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.22, 1, 6), mats.bark, spots.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mats.needles, spots.length * 2);
  const m = new THREE.Object3D();
  spots.forEach((s, i) => {
    const y = surfaceHeight(s.x, s.z, 1) - 0.3;
    m.rotation.set(0, s.spin, 0);
    m.position.set(s.x, y + s.h / 2, s.z);
    m.scale.set(s.r, s.h, s.r);
    m.updateMatrix();
    trunks.setMatrixAt(i, m.matrix);
    for (let k = 0; k < 2; k++) {
      m.position.set(s.x + (k ? 0.6 : -0.3), y + s.h - k * 1.7, s.z);
      m.scale.set(1.9 + k * 0.5, 1.0, 1.9 + k * 0.4);
      m.updateMatrix();
      crowns.setMatrixAt(i * 2 + k, m.matrix);
    }
  });
  trunks.castShadow = trunks.receiveShadow = true;
  parent.add(trunks, crowns);
}

function cottage(parent, mats) {
  const x = PLACE.cottageX;
  const y = surfaceHeight(x, -5, 1) - 0.2;
  box(parent, mats.falu, 6, 2.7, 4.4, x, y + 1.35, -6);
  roof(parent, mats.tar, 6.6, 1.7, 5.2, x, y + 2.7, -6);
  for (const dx of [-1.9, 1.7]) box(parent, mats.trim, 1.1, 1.1, 0.1, x + dx, y + 1.5, -3.76);
  box(parent, mats.trim, 0.9, 2, 0.1, x, y + 1.05, -3.76);
}

function kyrkogard(parent, mats) {
  const x = PLACE.wallX;
  const h = (px, pz) => surfaceHeight(px, pz, 1);
  // The wall runs north from the gate, a short piece comes towards the camera.
  for (let z = -2; z > -30; z -= 2) box(parent, mats.stone, 0.7, 1.5, 2, x, h(x, z) + 0.35, z - 0.6);
  box(parent, mats.stone, 0.7, 1.3, 3, x, h(x, 3.4) + 0.2, 3.4);
  for (let gx = x - 1; gx > -30; gx -= 2) box(parent, mats.stone, 2, 1.5, 0.7, gx, h(gx, -13) + 0.35, -13);
  for (const z of [-1.5, 1.5]) box(parent, mats.stone, 0.5, 1.9, 0.5, x, h(x, 0) + 0.95, z);
  // Gate leaf, standing open.
  box(parent, mats.iron, 1.5, 0.08, 0.06, x - 0.85, h(x, 0) + 1.15, -1.5);
  box(parent, mats.iron, 1.5, 0.08, 0.06, x - 0.85, h(x, 0) + 0.35, -1.5);
  for (let i = 0; i < 5; i++) box(parent, mats.iron, 0.05, 1, 0.05, x - 0.3 - i * 0.3, h(x, 0) + 0.75, -1.5);

  const rnd = seeded(3);
  for (let gx = 11.5; gx > -16; gx -= 2.3) {
    for (const z of [-4, -7, -10]) {
      // One place in the first row is empty.
      if (z === -4 && Math.abs(gx - PLACE.graveX) < 1.3) continue;
      if (rnd() < 0.25) continue;
      const hgt = 0.6 + rnd() * 0.6;
      box(parent, mats.stone, 0.6, hgt, 0.2, gx + rnd() * 0.5, h(gx, z) + hgt / 2 - 0.05, z);
    }
  }
}

function bunker(parent, mats) {
  const g = new THREE.Group();
  const { west, east, floor, ceil, roof: top, back } = ROOM;
  const depth = CUT - back;
  const midZ = (CUT + back) / 2;
  const c = mats.concrete;
  const long = east - west + 0.9;
  const midX = (west - 0.5 + east + 0.4) / 2;
  box(g, c, long, 0.4, depth, midX, floor - 0.2, midZ);
  box(g, c, long, top - ceil, depth, midX, (top + ceil) / 2, midZ);
  box(g, c, 0.5, ceil - floor, depth, west - 0.25, (ceil + floor) / 2, midZ);
  box(g, c, long, ceil - floor, 0.4, midX, (ceil + floor) / 2, back - 0.2);
  // East wall with the doorway in it.
  box(g, c, 0.4, ceil - floor, 2, east + 0.2, (ceil + floor) / 2, back + 1);
  box(g, c, 0.4, 0.45, 2, east + 0.2, ceil - 0.22, CUT - 1);
  // Porch: roof slab, sill, and the steel door standing open.
  box(g, c, 1.4, 0.35, depth, east + 1, top - 0.18, midZ);
  box(g, c, 1.2, 0.3, depth, east + 0.8, floor - 0.13, midZ);
  box(g, mats.rust, 1, 1.95, 0.08, east + 0.95, floor + 1, -0.95);
  // Shelf where the stone lies, and a bunk frame.
  box(g, c, 1, 0.8, 0.7, BUNKER.stoneX, floor + 0.4, -1.3);
  box(g, mats.rust, 2.2, 0.08, 0.9, 105.5, floor + 0.6, -2.3);
  for (const dx of [-1, 1]) box(g, mats.rust, 0.08, 1.7, 0.9, 105.5 + dx, floor + 0.85, -2.3);
  parent.add(g);

  const stone = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), mats.belemnite);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 6), mats.belemnite);
  tip.position.y = 0.16;
  stone.add(shaft, tip);
  stone.rotation.z = -Math.PI / 2;
  stone.position.set(BUNKER.stoneX, floor + 0.86, -1.1);
  parent.add(stone);
  return { group: g, stone };
}

function alabod(parent, mats) {
  const x = PLACE.hutX;
  const y = surfaceHeight(x, -3, 1) - 0.15;
  const front = -2.2;
  box(parent, mats.tar, 9, 2.5, 4.4, x, y + 1.25, front - 2.2);
  roof(parent, mats.thatch, 9.8, 2.2, 5.4, x, y + 2.5, front - 2.2);
  // Door, at the place where the player rests.
  box(parent, mats.trim, 1.05, 2, 0.1, PLACE.restX, y + 1.05, front + 0.03);
  // Window with a cross, and the radio on a shelf under it.
  const wx = PLACE.radioX;
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1), mats.window);
  pane.position.set(wx, y + 1.65, front + 0.02);
  parent.add(pane);
  box(parent, mats.tar, 0.07, 1, 0.06, wx, y + 1.65, front + 0.05, false);
  box(parent, mats.tar, 1.5, 0.07, 0.06, wx, y + 1.65, front + 0.05, false);
  box(parent, mats.trim, 1.7, 0.08, 0.4, wx, y + 1.05, front + 0.2);
  box(parent, mats.radio, 0.46, 0.28, 0.2, wx - 0.35, y + 1.23, front + 0.22);
  box(parent, mats.iron, 0.02, 0.55, 0.02, wx - 0.16, y + 1.6, front + 0.2, false);
  // Net poles.
  for (const dx of [6.6, 8.1, 9.6]) box(parent, mats.bark, 0.1, 2.2, 0.1, x + dx, y + 1.1, -4);
  box(parent, mats.bark, 3.2, 0.06, 0.06, x + 8.1, y + 2.05, -4);

  const lamp = new THREE.SpotLight(0xffb066, 60, 17, 1.05, 0.55, 2);
  lamp.position.set(wx, y + 2.0, front + 0.35);
  lamp.target.position.set(wx + 0.3, y - 0.4, 3.2);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(512, 512);
  lamp.shadow.camera.near = 0.3;
  lamp.shadow.bias = -0.004;
  parent.add(lamp, lamp.target);
  return { lamp };
}

function sea(parent, mats) {
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), mats.sea);
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(150 + 450, 0, FRONT - 450);
  parent.add(surface);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(300, 12), mats.seaSide);
  side.position.set(150 + 150, -6, FRONT + 0.03);
  parent.add(side);

  const waves = [];
  for (let i = 0; i < 5; i++) waves.push(box(parent, mats.foam, 0.5, 0.05, 90, 165, 0.02, FRONT - 45, false));

  const lighthouse = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), mats.lighthouse);
  lighthouse.position.set(330, 5, -420);
  parent.add(lighthouse);

  return {
    update(time) {
      waves.forEach((w, i) => {
        const k = (time * 0.055 + i / waves.length) % 1;
        w.position.x = 181 - 21.5 * k;
        w.scale.x = 0.4 + 1.5 * k * (1 - k) * 2;
        w.position.y = 0.03 + 0.12 * Math.sin(Math.PI * k);
        w.visible = k < 0.985;
      });
      // Three flashes, then dark. Every fifteen seconds.
      const t = time % 15;
      const on = t < 0.7 || (t > 2.5 && t < 3.2) || (t > 5 && t < 5.7);
      mats.lighthouse.color.set(on ? 0xf4ecd0 : 0x000000);
      lighthouse.visible = on;
    },
  };
}

export function buildWorld(scene, mats) {
  const group = new THREE.Group();
  scene.add(group);
  pines(group, mats);
  cottage(group, mats);
  kyrkogard(group, mats);
  const { group: bunkerGroup, stone } = bunker(group, mats);
  const { lamp } = alabod(group, mats);
  const water = sea(group, mats);

  const amber = [];
  const amberGeometry = new THREE.IcosahedronGeometry(0.13, 0);
  const piece = () => {
    const m = new THREE.Mesh(amberGeometry, mats.amber);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  for (let i = 0; i < 6; i++) amber.push(piece());
  const drop = [piece(), piece(), piece()];

  return {
    lamp,
    stone,
    update(s) {
      water.update(s.time);
      bunkerGroup.visible = s.sand === 2 || s.player.inside;
      stone.visible = s.player.inside && !s.player.light;
      amber.forEach((m, i) => {
        const a = s.amber[i];
        m.visible = !!a;
        if (a) m.position.set(a.x, surfaceHeight(a.x, 0.7, s.sand) + 0.08, 0.7);
      });
      // Amber floats in salt water, near enough. It stays where the player went under.
      drop.forEach((m, i) => {
        m.visible = !!s.drop && i < s.drop.amount;
        if (m.visible) m.position.set(s.drop.x + (i - 1) * 0.35, 0.06 + 0.04 * Math.sin(s.time + i), 0.5 + (i % 2) * 0.4);
      });
    },
  };
}
