// Draws every pose of the two figures on one sheet, to look at while changing them.
//   node tools/figures.mjs out.png [zoom]
import { readFileSync, writeFileSync } from 'node:fs';
import { unpackArt } from '../src/render/art.js';
import { createFrame, LAYER } from '../src/render/frame.js';
import { createPuppets } from '../src/render/figures.js';
import { png } from './shoot.mjs';

const dir = new URL('../src/art/', import.meta.url);
const art = unpackArt(JSON.parse(readFileSync(new URL('atlas.json', dir))), ['data:,' + readFileSync(new URL('atlas-1.png', dir)).toString('base64')]);
const [out, zoom = '5'] = process.argv.slice(2);
const w = 400;
const h = 215;
const frame = createFrame(w, h);
const puppets = createPuppets(art);
const state = (p, more) => ({
  time: 1,
  phase: 'play',
  phaseT: 0,
  player: { x: 0, vx: 0, facing: 1, carrying: false, light: false, breath: 100, inside: false, ...p },
  vaskare: { state: 'surf', standing: true },
  ...more,
});
const settle = (s, x, y) => {
  for (let i = 0; i < 40; i++) puppets.drawPlayer({ dot() {} }, s, x, y, 0.1);
  puppets.drawPlayer(frame, s, x, y, 0);
};
// Walk cycle, eight drawings.
const s = state({ vx: 4 });
settle(state({}), 20, 45);
settle(state({ light: true }), 50, 45);
puppets.drawPlayer({ dot() {} }, s, 0, 0, 0.1);
for (let i = 0; i < 8; i++) {
  s.player.x += 35 / 20 / 8;
  puppets.drawPlayer(frame, s, 85 + i * 32, 45, 0.02);
}
s.player.light = true;
for (let i = 0; i < 8; i++) {
  s.player.x += 35 / 20 / 8;
  puppets.drawPlayer(frame, s, 85 + i * 32, 95, 0.02);
}
puppets.drawSailor(frame, state({}), 375, 50);
puppets.drawSailor(frame, state({}, { vaskare: { state: 'grave' } }), 370, 90);
settle(state({}, { phase: 'fallen', phaseT: 0.5 }), 30, 95);
const c = state({ carrying: true, vx: -2, facing: 1, light: true });
for (let i = 0; i < 6; i++) {
  c.player.x += 26 / 20 / 6;
  c.player.breath = 100 - i * 18;
  for (let k = 0; k < 20; k++) puppets.drawPlayer({ dot() {} }, c, 0, 0, 0.1);
  puppets.drawPlayer(frame, c, 30 + i * 44, 150, 0);
}
[100, 60, 25, 5].forEach((breath, i) => settle(state({ carrying: true, breath }), 300 + i * 32, 150));
[100, 60, 25, 5].forEach((breath, i) => settle(state({ carrying: true, breath, light: true, facing: -1 }), 40 + i * 44, 205));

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
