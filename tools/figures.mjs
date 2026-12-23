// Draws every pose of the two figures on one sheet, to look at while changing them.
//   node tools/figures.mjs out.png [zoom]
import { readFileSync, writeFileSync } from 'node:fs';
import { createSim } from '../src/sim/sim.js';
import { PPM } from '../src/render/land.js';
import { unpackArt } from '../src/render/art.js';
import { createFrame, LAYER } from '../src/render/frame.js';
import { createPuppets } from '../src/render/figures.js';
import { png } from './shoot.mjs';

const dir = new URL('../src/art/', import.meta.url);
const art = unpackArt(JSON.parse(readFileSync(new URL('atlas.json', dir))), ['data:,' + readFileSync(new URL('atlas-1.png', dir)).toString('base64')]);
const [out, zoom = '5'] = process.argv.slice(2);
const w = 504;
const h = 424;
const frame = createFrame(w, h);
const puppets = createPuppets(art);
const state = (p, more) => ({
  time: 1,
  sand: 1,
  phase: 'play',
  phaseT: 0,
  player: { x: 0, vx: 0, vy: 0, air: 0, facing: 1, carrying: false, light: false, breath: 100, inside: false, ...p },
  vaskare: { state: 'surf', standing: true },
  ...more,
});
const settle = (s, x, y) => {
  for (let i = 0; i < 40; i++) puppets.drawPlayer({ dot() {} }, s, x, y, 0.1);
  puppets.drawPlayer(frame, s, x, y, 0);
};
// Sample actual motion at 60 Hz. Each new row starts with a fresh player.
function sequence(y, input, start, every, light = false) {
  const sim = createSim();
  sim.debug.teleport(134);
  if (light) sim.debug.giveLight();
  const actor = createPuppets(art);
  const hidden = { dot() {} };
  for (let i = 0; i <= start + 11 * every; i++) {
    sim.step(input(i - start), 1 / 60);
    const column = (i - start) / every;
    const visible = column >= 0 && Number.isInteger(column);
    actor.drawPlayer(visible ? frame : hidden, sim.state, 21 + column * 42, y - Math.round(sim.state.player.air * PPM), 1 / 60);
  }
}
sequence(44, () => ({ right: true }), 30, 2);
sequence(90, () => ({ right: true, run: true }), 45, 2);
sequence(136, () => ({ right: true, run: true }), 45, 2, true);
sequence(196, (i) => ({ jump: i > 0 }), 20, 3);
sequence(256, (i) => ({ right: true, run: true, jump: i > 0 }), 45, 3);
sequence(316, (i) => ({ right: true, run: true, jump: i > 0 }), 45, 3, true);

const c = state({ carrying: true, vx: -2, facing: 1, light: true });
for (let i = 0; i < 6; i++) {
  c.player.x += 24 / PPM / 6;
  c.player.breath = 100 - i * 18;
  for (let k = 0; k < 20; k++) puppets.drawPlayer({ dot() {} }, c, 0, 0, 0.1);
  puppets.drawPlayer(frame, c, 30 + i * 44, 368, 0);
}
[100, 60, 25, 5].forEach((breath, i) => settle(state({ carrying: true, breath }), 300 + i * 32, 368));
[100, 60, 25, 5].forEach((breath, i) => settle(state({ carrying: true, breath, light: true, facing: -1 }), 40 + i * 44, 418));

puppets.drawSailor(frame, state({}), 445, 368);
puppets.drawSailor(frame, state({}, { vaskare: { state: 'grave' } }), 464, 411);
settle(state({}, { phase: 'fallen', phaseT: 0.5 }), 476, 360);
const tired = state({ vx: 2.4, winded: true, breath: 10 });
for (let i = 0; i < 4; i++) {
  tired.player.x += 24 / PPM / 4;
  for (let n = 0; n < 20; n++) puppets.drawPlayer({ dot() {} }, tired, 0, 0, 0.1);
  puppets.drawPlayer(frame, tired, 230 + i * 44, 418, 0);
}

const z = Number(zoom);
const pic = new Uint32Array(w * z * h * z);
for (let y = 0; y < h * z; y++) {
  for (let x = 0; x < w * z; x++) {
    const i = Math.floor(y / z) * w + Math.floor(x / z);
    const v = frame.lay[i] === LAYER.figure ? frame.pix[i] : 0;
    pic[y * w * z + x] = v ? (0xff000000 | (art.palette[v * 3 + 2] << 16) | (art.palette[v * 3 + 1] << 8) | art.palette[v * 3]) >>> 0 : 0xff8c8478;
  }
}
writeFileSync(out, png(w * z, h * z, new Uint8Array(pic.buffer)));
