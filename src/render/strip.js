// What a strip of coast looks like behind and in front of the ground the player
// walks on. The renderer knows nothing about Yngsjö; it draws what this says.
//
// All places are metres in the simulation's own x and height. A layer's `factor`
// is its size and speed next to the playfield: 1 is the playfield, 0.5 is twice
// as far away. Everything meets the horizon where it should, because the same
// number gives the place on the screen (see `Lens` in view.js).
//
// The strip here runs from inland out to the sea and is seen looking along the
// coast, so the sea lies at the right-hand end and the waves roll in from the right.
// A strip that runs parallel to the coast is described the same way, with
//   facing: 'sea', and sea.shore: () => -Infinity
// which puts water across the whole width behind the trunks, with its crests
// along the screen. Leave out the far land that would hide it.

import { PLACE } from '../sim/tuning.js';

export const INLAND_TO_SEA = {
  facing: 'along',

  // How much of the evening light and the sea air there is at x: 0 inland, 1 at the shore.
  nearSea: [70, 160],

  sky: { clouds: 7, stars: 70 },

  // Hanö: a low hump on the horizon with a lighthouse. Three flashes every 15 s.
  island: { x: 372, factor: 0.05, half: 34, lighthouse: { every: 15, flashes: [0, 2.5, 5], length: 0.7 } },

  sea: {
    // Where the water begins, at the depth of a layer. The bay bends out to the right far away.
    shore: (factor) => PLACE.shoreX + 0.0006 * (23 * (1 / Math.max(0.02, factor) - 1)) ** 2,
    beach: 24, // metres of open sand before the water, far off
    open: PLACE.duneEast - 3, // no wood floor nearer the water than this
  },

  // From far to near.
  land: [
    { layer: 'far', factor: 0.16, from: -105, to: 168, rise: 2.2, cover: 'wood', row: 'farpines' },
    {
      layer: 'far',
      factor: 0.36,
      from: -52,
      to: 163,
      cover: 'dune',
      drift: 6,
      pines: { art: 'midpine', from: -52, to: 126, gap: [0.9, 7.5], thinFrom: 84, seed: 14 },
      tufts: { from: 78, to: 150, gap: [1.2, 4], seed: 5 },
    },
    {
      layer: 'mid',
      factor: 0.62,
      from: -34,
      to: 163,
      cover: 'dune',
      drift: 2.5,
      pines: { art: 'pine', from: -34, to: 88, gap: [2.8, 6], thinFrom: 74, seed: 23 },
      tufts: { from: 76, to: 152, gap: [0.8, 2.6], seed: 6 },
      props: [
        { art: 'stair', x: 125.5, sink: 5, flip: true },
        { art: 'fence', x: 134, sink: 3 },
      ],
    },
  ],

  // Plants close to the eye. They never stand higher than the player's knees for
  // long; only the trunks cross the whole picture, and they pass in under a second.
  front: {
    factor: 1.5,
    trunks: { from: 22, to: 74, gap: [11, 17], seed: 31 },
    plants: [
      { art: 'heath', from: 16, to: 82, gap: [2.2, 5.5], seed: 41 },
      { art: 'bigmarram', from: 84, to: 134, gap: [3.5, 8], seed: 43 },
      { art: 'bigmarram', from: 146, to: 154, gap: [5, 9], seed: 47 },
    ],
  },

  // How dark a place is before any lamp: 1 is open sky, 0 is nothing. The wood
  // closes in from its edge to the place where the player is stopped without a
  // light, and lets go at the kyrkogård. With the light in the hand the wood is
  // still dark, but its shapes can be made out.
  shelter: { from: PLACE.wallX - 4, inFrom: PLACE.pinesWest + 5, inTo: PLACE.darkStopX + 1, to: PLACE.pinesEast + 6, least: 0.16, leastLit: 0.36 },
};
