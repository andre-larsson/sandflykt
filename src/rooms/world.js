// The common grid, and how a body moves through it. A body is a box
// { x, y } with its feet at y, x in the middle.

import { TILE } from './tuning.js';

const EPS = 1e-6;

export function createWorld(rooms) {
  const w = Math.max(...rooms.map((r) => r.at[0] + r.rows[0].length));
  const h = Math.max(...rooms.map((r) => r.at[1] + r.rows.length));
  const cells = new Array(w * h).fill('#');
  const marks = {};
  const places = rooms.map(({ id, at: [cx, cy], rows, hints, outside = false, props = [], lamps = [] }) => {
    rows.forEach((row, r) => {
      if (row.length !== rows[0].length) throw new Error(`room ${id}, row ${r}: ${row.length} signs, not ${rows[0].length}`);
      [...row].forEach((sign, c) => {
        if ('STVWRE'.includes(sign)) {
          marks[sign] = { x: (cx + c + 0.5) * TILE, y: (h - cy - r - 1) * TILE };
          sign = '.';
        } else if (!'#.BH=D!'.includes(sign)) throw new Error(`room ${id}: what is "${sign}"?`);
        cells[(cy + r) * w + cx + c] = sign;
      });
    });
    return { id, hints, outside, props, lamps, cx, cy, cw: rows[0].length, ch: rows.length };
  });

  const at = (cx, cy) => (cx < 0 || cy < 0 || cx >= w || cy >= h ? '#' : cells[cy * w + cx]);
  const col = (x) => Math.floor(x / TILE);
  const row = (y) => h - 1 - Math.floor(y / TILE);
  const solid = (cx, cy) => !'.H'.includes(at(cx, cy));
  const ladder = (cx, cy) => at(cx, cy) === 'H';
  // The top of a ladder carries whoever stands on it.
  const ladderTop = (cx, cy) => ladder(cx, cy) && !ladder(cx, cy - 1) && !solid(cx, cy - 1);
  const topOf = (cy) => (h - cy) * TILE;
  // How high the ladder goes that has a body's feet at x, y.
  function ladderEnd(x, y) {
    const c = col(x);
    let r = row(y + EPS);
    while (ladder(c, r - 1)) r -= 1;
    return ladder(c, r) ? topOf(r) : y;
  }

  function free(x, y, tall, half) {
    const c1 = col(x + half - EPS);
    const r1 = row(y + EPS);
    for (let r = row(y + tall - EPS); r <= r1; r++) for (let c = col(x - half + EPS); c <= c1; c++) if (solid(c, r)) return false;
    return true;
  }

  // Moves b sideways. Returns true if something was in the way.
  function moveX(b, dx, tall, half) {
    const x = b.x + dx;
    if (dx === 0 || free(x, b.y, tall, half)) {
      b.x = x;
      return false;
    }
    const edge = dx > 0 ? col(x + half - EPS) * TILE - half : (col(x - half + EPS) + 1) * TILE + half;
    // Never further than asked, and never backwards.
    if ((edge - b.x) * dx >= 0 && Math.abs(edge - b.x) <= Math.abs(dx) && free(edge, b.y, tall, half)) b.x = edge;
    return true;
  }

  // Moves b up or down. Returns 'floor', 'ceiling' or null.
  function moveY(b, dy, tall, half, through = false) {
    const y = b.y + dy;
    if (dy <= 0) {
      const r = row(y + EPS);
      const top = topOf(r);
      if (b.y >= top - EPS && y < top + EPS) {
        for (let c = col(b.x - half + EPS); c <= col(b.x + half - EPS); c++) {
          if (solid(c, r) || (!through && ladderTop(c, r))) {
            b.y = top;
            return 'floor';
          }
        }
      }
    } else if (!free(b.x, y, tall, half)) {
      b.y = Math.max(b.y, topOf(row(y + tall - EPS)) - TILE - tall);
      return 'ceiling';
    }
    b.y = y;
    return null;
  }

  // Is there something to stand on at this height?
  function floorAt(x, y, half = 0) {
    const r = row(y - EPS * 10);
    if (Math.abs(topOf(r) - y) > 1e-3) return false;
    // A single point is on one tile, also when it is just between two.
    const [from, to] = half ? [col(x - half + EPS), col(x + half - EPS)] : [col(x), col(x)];
    for (let c = from; c <= to; c++) if (solid(c, r) || ladderTop(c, r)) return true;
    return false;
  }

  // Nothing solid between two points at the same height.
  function clear(x0, x1, y) {
    const r = row(y);
    for (let c = col(Math.min(x0, x1)); c <= col(Math.max(x0, x1)); c++) if (solid(c, r)) return false;
    return true;
  }

  // The free end of a beam over a body at x, y: where the rope would hang, the
  // height of the beam's top, and which way the end points. Nearest first.
  function beamOver(x, y, reach, aside, tall, half) {
    let best = null;
    for (let r = row(y + tall); r >= 0 && topOf(r) - y <= reach; r--) {
      for (let c = col(x - aside - 1); c <= col(x + aside + 1); c++) {
        if (at(c, r) !== '=') continue;
        for (const dir of [-1, 1]) {
          if (solid(c + dir, r)) continue;
          const hangs = (dir > 0 ? c + 1 : c) * TILE + dir * (half + 0.02);
          const off = Math.abs(hangs - x);
          if (off > aside || (best && best.off <= off)) continue;
          // Nothing between the player and the rope, or along it.
          if (!free(hangs, y + 0.02, topOf(r) - y + 0.8, half * 0.7) || !clear(x, hangs, y + 0.5)) continue;
          best = { x: hangs, top: topOf(r), dir, off };
        }
      }
    }
    return best;
  }

  const roomAt = (x, y) => {
    const c = col(x);
    const r = row(y);
    return places.find((p) => c >= p.cx && c < p.cx + p.cw && r >= p.cy && r < p.cy + p.ch) || null;
  };

  return { w, h, marks, rooms: places, at, set: (cx, cy, sign) => (cells[cy * w + cx] = sign), col, row, topOf, solid, ladder, ladderTop, ladderEnd, free, moveX, moveY, floorAt, clear, beamOver, roomAt };
}
