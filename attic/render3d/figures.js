// People as boxes. Both face +x when their rotation is 0.

import * as THREE from 'three';

// The light is held against the body. Its holder would black out half the
// screen, so the holder's boxes are left out of that one shadow (point light
// shadows use the distance material). The hut window still gives a shadow.
const NO_SHADOW = new THREE.ShaderMaterial({
  vertexShader: 'void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
  fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
});
const holdsLight = (root, on) =>
  root.traverse((o) => o.isMesh && (o.customDistanceMaterial = on ? NO_SHADOW : undefined));

function box(w, h, d, material, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// A limb that swings from its top end.
function limb(w, h, d, material, x, y, z, parent) {
  const joint = new THREE.Group();
  joint.position.set(x, y, z);
  parent.add(joint);
  box(w, h, d, material, 0, -h / 2, 0, joint);
  return joint;
}

function person({ coat, skin, dark, hat }, scale) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans from the hips
  root.add(body);
  body.position.y = 0.82;
  const legs = [limb(0.2, 0.84, 0.2, dark, 0, 0.84, 0.13, root), limb(0.2, 0.84, 0.2, dark, 0, 0.84, -0.13, root)];
  box(0.32, 0.68, 0.5, coat, 0, 0.32, 0, body);
  box(0.25, 0.27, 0.24, skin, 0.03, 0.83, 0, body);
  if (hat) {
    box(0.46, 0.05, 0.4, coat, -0.02, 0.95, 0, body);
    box(0.28, 0.13, 0.28, coat, 0.01, 1.02, 0, body);
  } else {
    box(0.28, 0.13, 0.27, dark, 0.01, 0.98, 0, body);
  }
  const arms = [limb(0.15, 0.62, 0.15, coat, 0, 0.62, 0.32, body), limb(0.15, 0.62, 0.15, coat, 0, 0.62, -0.32, body)];
  root.scale.setScalar(scale);
  return { root, body, legs, arms };
}

export function createPlayer(mats) {
  const p = person({ coat: mats.playerCoat, skin: mats.skin, dark: mats.cloth }, 1);
  // The stone, in the hand.
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.24, 6), mats.belemnite);
  stone.position.set(0.05, -0.68, 0);
  stone.rotation.z = Math.PI / 2;
  p.arms[0].add(stone);
  holdsLight(p.root, true);
  let stride = 0;
  let turn = 0;
  let lastX = null;
  let lie = 0;
  return {
    root: p.root,
    update(s, dt) {
      const pl = s.player;
      const moved = lastX === null ? 0 : Math.abs(pl.x - lastX);
      lastX = pl.x;
      if (moved < 1) stride += moved * 2.4;
      const walking = Math.abs(pl.vx) > 0.2;
      const swing = walking ? Math.sin(stride) * (pl.carrying ? 0.4 : 0.6) : 0;
      p.legs[0].rotation.z = swing;
      p.legs[1].rotation.z = -swing;
      const spent = 1 - pl.breath / 100;
      const lean = pl.carrying ? 0.3 + 0.55 * spent : 0;
      stone.visible = pl.light;
      if (pl.carrying) {
        // One arm back to hold him, the other forward with the stone.
        p.arms[0].rotation.z = lean + (pl.light ? 0.9 : -0.6);
        p.arms[1].rotation.z = lean - 0.6;
      } else {
        p.arms[0].rotation.z = -swing * 0.8 + (pl.light ? 0.9 : 0);
        p.arms[1].rotation.z = swing * 0.8;
      }
      // The back says how much breath is left.
      const breathing = pl.carrying && !walking ? Math.sin(s.time * 5) * 0.05 * spent : 0;
      p.body.rotation.z += (-lean - breathing - p.body.rotation.z) * Math.min(1, dt * 8);

      const goal = pl.facing > 0 ? 0 : Math.PI;
      turn += (goal - turn) * Math.min(1, dt * 12);
      const down = s.phase === 'fallen' && s.phaseT < 1.5 ? 1 : 0;
      lie += (down - lie) * Math.min(1, dt * (down ? 9 : 4));
      const sink = s.phase === 'drown' ? Math.min(1.7, s.phaseT * 1.1) : 0;
      p.root.position.set(pl.x, pl.y - sink + lie * 0.15, 0);
      p.root.rotation.set(0, turn, -lie * 1.45);
    },
  };
}

export function createVaskare(mats) {
  const v = person({ coat: mats.oilskin, skin: mats.pale, dark: mats.oilskin, hat: true }, 1.06);
  let held = false;
  return {
    root: v.root,
    update(s, playerRoot) {
      if (held !== (s.vaskare.state === 'carried')) {
        held = !held;
        holdsLight(v.root, held);
      }
      const { state, x, y } = s.vaskare;
      const [a, b] = v.arms;
      v.legs.forEach((l) => (l.rotation.z = 0));
      v.body.rotation.z = 0;
      a.rotation.z = b.rotation.z = 0;
      if (state === 'carried') {
        // On the back: arms over the shoulders, legs along the hips.
        const dir = Math.cos(playerRoot.rotation.y);
        const lean = 0.3 + 0.55 * (1 - s.player.breath / 100);
        v.root.position.set(s.player.x - dir * (0.4 + 0.1 * lean), s.player.y + 0.55 - 0.12 * lean, 0);
        v.root.rotation.set(0, playerRoot.rotation.y, -lean * 0.85);
        a.rotation.z = b.rotation.z = 0.9 + lean * 0.5;
        v.legs.forEach((l) => (l.rotation.z = 0.7 + lean * 0.5));
      } else if (state === 'grave') {
        // On his back beside the wall, feet to the east.
        v.root.position.set(x - 0.9, y + 0.2, -1.6);
        v.root.rotation.set(0, Math.PI, Math.PI / 2);
      } else {
        // In the surf, facing land.
        v.root.position.set(x, y, -0.8);
        v.root.rotation.set(0, Math.PI, 0);
      }
    },
  };
}
