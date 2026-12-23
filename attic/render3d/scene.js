// Reads the simulation state and draws it. Never changes it.

import * as THREE from 'three';
import { BREATH, BUNKER, PLACE } from '../sim/tuning.js';
import { buildGround } from './ground.js';
import { buildWorld } from './world.js';
import { createPlayer, createVaskare } from './figures.js';

const VIEW = {
  dist: 23,
  distInside: 13,
  halfHeight: 6.3, // metres seen above and below the centre, on a wide screen
  halfWidth: 7.6, // never less than this to each side, on a narrow one
};

// Sky and fog share a colour, so far things sink into the air.
const LOOK = {
  dusk: { sky: 0x3a4650, ambient: 1.5, moon: 0.7, fog: 0.012 },
  night: { sky: 0x10161c, ambient: 0.42, moon: 0.34, fog: 0.017 },
  pines: { sky: 0x06090b, ambient: 0.1, moon: 0.0, fog: 0.03 },
  bunker: { sky: 0x000000, ambient: 0.12, moon: 0.0, fog: 0.0 },
};

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function materials() {
  const flat = (color, extra) =>
    new THREE.MeshLambertMaterial({ color, flatShading: true, dithering: true, ...extra });
  return {
    ground: flat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }),
    earth: flat(0x857a5f, { side: THREE.DoubleSide }),
    bark: flat(0x6a5140),
    needles: flat(0x24301f),
    falu: flat(0x6e2c22),
    trim: flat(0x8d8a7e),
    tar: flat(0x201d1a),
    thatch: flat(0x4b4636),
    stone: flat(0x7c7b75),
    concrete: flat(0x86847b),
    iron: flat(0x23262a),
    rust: flat(0x6b3f2a),
    radio: flat(0x7a5a38),
    belemnite: flat(0x9a7c50, { emissive: 0x8a7a58 }),
    amber: flat(0xc8801e, { emissive: 0x2a1500 }),
    playerCoat: flat(0x8c7f5c),
    cloth: flat(0x2e3138),
    skin: flat(0xb08e78),
    oilskin: flat(0x343f3a),
    pale: flat(0x9ba59b),
    window: new THREE.MeshBasicMaterial({ color: 0xf0a95c }),
    sea: flat(0x1d2b33, { transparent: true, opacity: 0.86, depthWrite: false }),
    seaSide: flat(0x16242b, { transparent: true, opacity: 0.55, depthWrite: false }),
    foam: flat(0x8f999b),
    lighthouse: new THREE.MeshBasicMaterial({ fog: false }),
  };
}

export function createScene({ lowPower }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2));
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.FogExp2(0x000000, 0.02);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 1400);

  const mats = materials();
  const world = buildWorld(scene, mats);
  const player = createPlayer(mats);
  const vaskare = createVaskare(mats);
  scene.add(player.root, vaskare.root);

  const ambient = new THREE.HemisphereLight(0xa9bccb, 0x4a4438, 1);
  const moon = new THREE.DirectionalLight(0x9fb4c8, 1);
  moon.position.set(0.7, 1, 0.55);
  scene.add(ambient, moon);

  // The vätteljus: weak, close to the hand. On the shelf until it is taken.
  const lamp = new THREE.PointLight(0xe9e2c4, 0, 11, 1.25);
  lamp.castShadow = !lowPower;
  lamp.shadow.mapSize.set(512, 512);
  lamp.shadow.camera.near = 0.15;
  lamp.shadow.bias = -0.01;
  lamp.shadow.normalBias = 0.04;
  scene.add(lamp);

  let ground = null;
  let groundSand = 0;
  let aspect = 1;
  const cam = { x: null, y: 0, dist: VIEW.dist, inside: false };
  const lampAt = new THREE.Vector3();
  const look = { sky: new THREE.Color(), ambient: 0, moon: 0, fog: 0 };
  const other = new THREE.Color();

  const mix = (to, k) => {
    look.sky.lerp(other.set(to.sky), k);
    look.ambient += (to.ambient - look.ambient) * k;
    look.moon += (to.moon - look.moon) * k;
    look.fog += (to.fog - look.fog) * k;
  };

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    aspect = w / Math.max(1, h);
    renderer.setSize(w, h);
    const half = Math.max(VIEW.halfHeight, VIEW.halfWidth / aspect);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half / VIEW.dist));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function light(s, x) {
    const d = LOOK.dusk;
    look.sky.set(d.sky);
    look.ambient = d.ambient;
    look.moon = d.moon;
    look.fog = d.fog;
    mix(LOOK.night, smooth(0, 1, s.dark));
    // Darkness closes in from the edge of the wood to the place where the
    // player is stopped without a light, and lets go at the kyrkogård.
    const wood = smooth(PLACE.pinesEast + 5, PLACE.darkStopX + 1, x) * smooth(PLACE.wallX - 5, PLACE.pinesWest + 5, x);
    mix(LOOK.pines, wood * (0.55 + 0.45 * s.dark));
    if (s.player.inside) mix(LOOK.bunker, 1);

    scene.background.copy(look.sky);
    scene.fog.color.copy(look.sky);
    scene.fog.density = look.fog;
    ambient.intensity = look.ambient;
    moon.intensity = look.moon;
  }

  return {
    renderer,
    scene,
    camera,
    // Skips the easing, for a jump to another place.
    snap() {
      cam.x = null;
    },
    render(s, dt) {
      if (groundSand !== s.sand) {
        if (ground) {
          scene.remove(ground.group);
          ground.dispose();
        }
        ground = buildGround(s.sand, mats);
        groundSand = s.sand;
        scene.add(ground.group);
      }
      const p = s.player;
      ground.setInside(p.inside);
      world.update(s);
      player.update(s, dt);
      vaskare.update(s, player.root);

      // Camera: side-on, follows along x, a little ahead of the walk.
      const jumped = cam.x === null || Math.abs(cam.x - p.x) > 14 || cam.inside !== p.inside;
      const goalX = p.inside ? (p.x + (BUNKER.roomWest + BUNKER.roomEast) / 2) / 2 : p.x + p.facing * 1.6;
      const goalY = p.y;
      const goalDist = p.inside ? VIEW.distInside : VIEW.dist;
      const k = jumped ? 1 : 1 - Math.exp(-dt * 2.2);
      cam.x = jumped ? goalX : cam.x + (goalX - cam.x) * k;
      cam.y += (goalY - cam.y) * (jumped ? 1 : 1 - Math.exp(-dt * 3.5));
      cam.dist += (goalDist - cam.dist) * k;
      cam.inside = p.inside;
      const rise = p.inside ? 1.6 : 4.6;
      const aim = p.inside ? 1.2 : 2.6;
      camera.position.set(cam.x, cam.y + rise, cam.dist);
      camera.lookAt(cam.x, cam.y + aim, 0);

      light(s, p.x);

      // The stone, on its shelf or in the hand. It fails with the breath.
      if (p.light) {
        const left = p.breath / BREATH.max;
        lampAt.set(p.x + p.facing * 0.75, p.y + (p.carrying ? 1.0 : 1.3), 0.8);
        lamp.position.lerp(lampAt, jumped ? 1 : 1 - Math.exp(-dt * 9));
        lamp.intensity = 8 * (0.35 + 0.65 * left);
        lamp.distance = 7 + 5 * left;
      } else {
        lamp.position.set(BUNKER.stoneX, BUNKER.floorY + 1.25, -0.7);
        lamp.intensity = p.inside ? 3 : 0;
        lamp.distance = 9;
      }
      if (s.phase === 'drown') lamp.intensity *= Math.max(0, 1 - s.phaseT);

      renderer.render(scene, camera);
    },
  };
}
