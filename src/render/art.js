// The packed art, unpacked: sprites and tiles as palette numbers.

import { readPng } from './png.js';

export function unpackArt(data, uris) {
  const pages = uris.map(readPng);
  const palette = pages[0].palette;
  const cut = ([page, x, y, w, h]) => {
    const { w: pw, data: src } = pages[page];
    const out = new Uint8Array(w * h);
    for (let r = 0; r < h; r++) out.set(src.subarray((y + r) * pw + x, (y + r) * pw + x + w), r * w);
    return out;
  };
  const sprites = {};
  for (const [name, at] of Object.entries(data.sprites)) sprites[name] = { name, w: at[3], h: at[4], data: cut(at), ax: at[5], sway: at[6] };
  const tiles = {};
  for (const [name, at] of Object.entries(data.tiles)) tiles[name] = { w: at[3], h: at[4], data: cut(at) };

  const ink = (hex) => {
    const i = data.palette.indexOf(hex);
    if (i < 0) throw new Error(`no colour ${hex} in the palette`);
    return i + 1;
  };
  // Turns single colours into other single colours: sand in shade, wet sand.
  const table = (pairs) => {
    const t = Uint8Array.from({ length: 256 }, (_, i) => i);
    for (const [from, to] of Object.entries(pairs)) t[ink(from)] = ink(to);
    return t;
  };
  const shades = {
    shade: table({
      fff3d6: 'c9aa7e', f7e3b4: 'b59874', f8db8f: 'b59874', ebcc91: 'b59874', dfb97f: 'a38b7a', c9aa7e: '928184', b59874: '80706e',
      c3b4ae: 'a99aa0', a99aa0: '80706e', a38b7a: '70605e', '977b5d': '70605e', '928184': '70605e', '80706e': '525460', '70605e': '47434c',
    }),
    wet: table({
      f8db8f: 'a38b7a', ebcc91: 'a38b7a', dfb97f: '977b5d', c9aa7e: '80706e', b59874: '70605e', a38b7a: '70605e', a99aa0: '70605e',
      '977b5d': '634d43', '928184': '525460', '80706e': '525460', '70605e': '47434c',
    }),
    deep: table({
      c7d5ce: '839990', c2c1a8: '839990', a0a89a: '73837a', '839990': '536b6b', '73837a': '485949', d0505c: '97324a', '97324a': '5c2036',
      a05934: '634d43', '7f5537': '423129', '634d43': '423129', '7b3b31': '5e342c', '737941': '5e5128', '686334': '4b4227', b66938: '7f5537',
      '80706e': '525460', '928184': '70605e', '856a3e': '5e5128', '423129': '2a2723', '5e342c': '3a2620', eee7c6: 'a0a89a',
    }),
  };

  return {
    palette,
    ink,
    sprite: (name) => {
      if (!sprites[name]) throw new Error(`no sprite called ${name}`);
      return sprites[name];
    },
    set: (name) => data.sets[name].map((n) => sprites[n]),
    tile: (name) => tiles[name],
    shade: (name) => shades[name],
    gloom: ['24372b', '36483f', '485949'].map(ink),
    rimSand: ink('f7e3b4'),
    rimSand2: ink('ebcc91'),
    rimGrass: ink('737941'),
    rimFloor: ['686334', '856a3e', '737941', '634d43', '7f5537', '686334'].map(ink),
  };
}
