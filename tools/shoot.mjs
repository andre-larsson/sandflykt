// Draws the scene in Node, without a browser, and saves it as a PNG. For looking
// at the art while working on it.
//
//   node tools/shoot.mjs out.png "x=140 dark=0.3" ["x=113 sand=2 light" ...]
//
// Words: x, sand, dark, breath, facing, w, h, zoom, t (seconds to run first), steps;
// flags: light, carry, inside, walk.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { createSim } from '../src/sim/sim.js';
import { unpackArt } from '../src/render/art.js';
import { createView } from '../src/render/view.js';
import { INLAND_TO_SEA } from '../src/render/strip.js';

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
export function png(w, h, rgba) {
  const chunk = (type, body) => {
    const t = Buffer.concat([Buffer.from(type), body]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(t));
    return Buffer.concat([len, t, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

function main() {
  const dir = new URL('../src/art/', import.meta.url);
  const uri = (f) => 'data:image/png;base64,' + readFileSync(new URL(f, dir)).toString('base64');
  const art = unpackArt(JSON.parse(readFileSync(new URL('atlas.json', dir))), [uri('atlas-1.png')]);
  const [out, ...shots] = process.argv.slice(2);
  shots.forEach((text, n) => {
    const o = { x: 143.5, w: 480, h: 270, zoom: 3 };
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const [k, v] = word.split('=');
      o[k] = v === undefined ? true : Number(v);
    }
    const sim = createSim();
    const s = sim.state;
    const view = createView(art, INLAND_TO_SEA);
    if (o.sand) sim.debug.setSand(o.sand);
    if (o.dark !== undefined) sim.debug.setDark(o.dark);
    if (o.light) sim.debug.giveLight();
    sim.debug.teleport(o.x, !!o.inside);
    if (o.carry) sim.debug.carry();
    s.player.facing = o.facing || 1;
    if (o.breath) s.player.breath = o.breath;
    s.time = o.t || 3;
    const pic = new Uint32Array(o.w * o.h);
    const steps = o.steps || (o.walk ? 40 : 2);
    let ms = 0;
    for (let i = 0; i < steps; i++) {
      if (o.walk) {
        sim.step({ left: s.player.facing < 0, right: s.player.facing > 0 }, 1 / 30);
        if (o.dark !== undefined) s.dark = o.dark;
        if (o.breath) s.player.breath = o.breath;
      }
      const t0 = performance.now();
      view.render(s, 1 / 30, pic, o.w, o.h);
      ms = performance.now() - t0;
    }
    const z = o.zoom;
    const big = new Uint32Array(o.w * z * o.h * z);
    for (let y = 0; y < o.h * z; y++) for (let x = 0; x < o.w * z; x++) big[y * o.w * z + x] = pic[Math.floor(y / z) * o.w + Math.floor(x / z)];
    const file = shots.length > 1 ? out.replace(/\.png$/, `-${n + 1}.png`) : out;
    writeFileSync(file, png(o.w * z, o.h * z, new Uint8Array(big.buffer)));
    console.log(file, text, `last frame ${ms.toFixed(1)} ms`);
  });
}
