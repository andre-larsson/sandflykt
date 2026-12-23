// Everything that stands still, at the places the simulation gives.

import { BUNKER, PLACE } from '../sim/tuning.js';
import { LAYER, createBitmap, seeded } from './frame.js';
import { INK } from './light.js';
import { PPM, RIM } from './land.js';

const HUT_WINDOW = 51; // pixel column of the middle of the window in the hut sprite
const BUNKER_DOOR = 0.66; // where the door is across the bunker sprite
export const ROOM = { west: 98.2, east: 112, ceil: 5.0, roof: 5.6 };

export function createProps(art) {
  const alabod = withLight(art.sprite('alabod'), art);
  const cottage = art.sprite('cottage');
  const rack = art.sprite('rack');
  const boat = art.sprite('boat');
  const gate = art.sprite('gate');
  const walls = art.set('wall');
  const graves = art.set('grave');
  const bunker = art.sprite('bunker');
  const radio = art.sprite('radio');
  const amber = art.set('amber');
  const stone = art.sprite('stone');
  const room = buildRoom(art);
  const shelf = art.set('furniture')[1];

  // Sets a sprite on the ground, left edge at screen x.
  const set = (frame, lens, ground, sprite, x, atX, sink, flip = false) =>
    frame.blit(sprite, x, lens.y(ground.at(Math.round(atX * PPM)) / PPM) - RIM - sprite.h + sink, LAYER.play, flip);

  return {
    // Behind the edge of the ground, so that the sand closes over their feet.
    back(frame, lens, s, ground) {
      const outside = !s.player.inside;
      if (outside) {
        set(frame, lens, ground, alabod, lens.x(PLACE.radioX) - HUT_WINDOW, PLACE.hutX, 5);
        const sill = lens.x(PLACE.radioX) - 13;
        frame.blit(radio, sill, lens.y(ground.at(Math.round(PLACE.hutX * PPM)) / PPM) - RIM + 5 - alabod.h + 79 - radio.h, LAYER.play);
        set(frame, lens, ground, rack, lens.x(PLACE.hutX + 5.7), PLACE.hutX + 8.4, 5);
        set(frame, lens, ground, boat, lens.x(130.4) - (boat.w >> 1), 130.4, 4);
        set(frame, lens, ground, cottage, lens.x(PLACE.cottageX) - (cottage.w >> 1), PLACE.cottageX, 5);
      }
      // Kyrkogård: the wall runs west from the gate, the stones stand before it.
      const post = lens.x(PLACE.wallX) - (gate.w >> 1);
      for (let x = post + 3, i = 0; x > 0; i++) {
        const wall = walls[i % walls.length];
        x -= wall.w - 2;
        if (x < frame.w) set(frame, lens, ground, wall, x, lens.worldX(x + (wall.w >> 1)), 7, i % 2 === 1);
      }
      set(frame, lens, ground, gate, post, PLACE.wallX, 5);
      const rnd = seeded(3);
      for (let gx = 12.2, i = 0; gx > -16; gx -= 1.35, i++) {
        const sprite = graves[Math.floor(rnd() * graves.length)];
        const flip = rnd() < 0.5;
        // One place is empty.
        if (Math.abs(gx - PLACE.graveX) < 1.35) continue;
        set(frame, lens, ground, sprite, lens.x(gx) - (sprite.w >> 1), gx, 5, flip);
      }
      // The bunker front stands clear of the sand every other night.
      if (s.sand === 2 && outside) {
        const x = lens.x(BUNKER.doorX) - Math.round(bunker.w * BUNKER_DOOR);
        frame.blit(bunker, x, lens.y(BUNKER.floorY) - bunker.h + 2, LAYER.play);
      }
    },

    // Over the ground: the opened bunker.
    front(frame, lens, s) {
      if (!s.player.inside) return;
      frame.blit(room, lens.x(ROOM.west), lens.y(ROOM.roof), LAYER.play);
      if (!s.player.light) {
        const x = lens.x(BUNKER.stoneX) - 4;
        const y = lens.y(BUNKER.floorY) - shelf.h - stone.h + 2;
        frame.blit(stone, x, y, LAYER.figure);
        frame.dot(x + 6, y + 1, INK.glass, LAYER.lit);
        frame.dot(x + 7, y + 1, INK.glass, LAYER.lit);
      }
    },

    finds(frame, lens, s, ground) {
      s.amber.forEach((a, i) => {
        const sprite = amber[(i + s.night) % amber.length];
        const x = lens.x(a.x) - 2;
        const y = lens.y(ground.at(Math.round(a.x * PPM)) / PPM) - sprite.h + 2;
        frame.blit(sprite, x, y, LAYER.figure);
        // Now and then it catches some light.
        if (Math.sin(s.time * 1.7 + a.x) > 0.55) frame.dot(x + 2, y + 1, INK.glass, LAYER.lit);
      });
    },

    // Amber floats in salt water, near enough. It stays where the player went under.
    afloat(frame, lens, s) {
      if (!s.drop) return;
      for (let i = 0; i < Math.min(3, s.drop.amount); i++) {
        const sprite = amber[i];
        const x = lens.x(s.drop.x + (i - (Math.min(3, s.drop.amount) - 1) / 2) * 0.42) - 2;
        const y = lens.y(0) - 1 + Math.round(Math.sin(s.time * 1.4 + i * 2));
        frame.blit(sprite, x, y, LAYER.figure);
        if (Math.sin(s.time * 2.1 + i * 1.9) > 0) frame.dot(x + 2, y + 1, INK.glass, LAYER.lit);
      }
    },
  };
}

// The panes become lamp glass, which the dark does not reach.
function withLight(sprite, art) {
  const pane = art.ink('f0c35d');
  const near = [pane, art.ink('e1ac4c'), art.ink('ebcc91'), art.ink('f8db8f')];
  const data = sprite.data.slice();
  for (let y = 0; y < sprite.h; y++) {
    for (let x = 36; x < 66; x++) {
      const i = y * sprite.w + x;
      if (y > 48 && y < 74 && near.includes(data[i])) data[i] = INK.glass + (y < 58 ? 1 : 0) + ((x + y) % 7 === 0 ? 1 : 0);
    }
  }
  return { ...sprite, data };
}

// The room in the dune, cut open: 2.4 m high concrete, as wide as the simulation says.
function buildRoom(art) {
  const w = Math.round((ROOM.east + 0.8 - ROOM.west) * PPM);
  const top = Math.round((ROOM.roof - ROOM.ceil) * PPM);
  const inner = Math.round((ROOM.ceil - BUNKER.floorY) * PPM);
  const base = 9;
  const bmp = createBitmap(w, top + inner + base);
  const { frame } = bmp;
  const tile = art.tile('concrete');
  const dark = art.shade('deep');
  const line = art.ink('1b1817');
  const lip = art.ink('a0a89a');
  const wallW = 11;
  for (let y = 0; y < bmp.h; y++) {
    for (let x = 0; x < w; x++) {
      let c = tile.data[(y % tile.h) * tile.w + (x % tile.w)];
      const roomy = y >= top && y < top + inner && x >= wallW && x < w - 16;
      // Cut concrete is lighter than the wall behind.
      if (roomy) {
        c = dark[c];
        if (y < top + 3) c = dark[dark[c]];
      }
      frame.pix[y * w + x] = c;
    }
  }
  frame.rect(wallW, top - 1, w - wallW - 16, 1, line, 0);
  frame.rect(wallW - 1, top, 1, inner, line, 0);
  frame.rect(wallW, top + inner, w - wallW, 1, lip, 0);
  frame.rect(0, 0, w, 1, lip, 0);
  // The doorway to the right, open to the night.
  frame.rect(w - 16, top + 6, 16, inner - 6, line, 0);
  const at = (x) => Math.round((x - ROOM.west) * PPM);
  const put = (sprite, x) => frame.blit(sprite, at(x) - (sprite.w >> 1), top + inner - sprite.h + 1, 0);
  const [bunk, shelf, crate, pipe, stool, stove] = art.set('furniture');
  put(pipe, 99.3);
  put(shelf, BUNKER.stoneX);
  put(stool, 103);
  put(bunk, 105.6);
  put(stove, 107.7);
  put(crate, 109.2);
  return bmp;
}
