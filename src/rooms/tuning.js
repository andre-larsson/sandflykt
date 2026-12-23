// Every number that decides how the rooms play. Units: metres, seconds.
// x grows to the east, y grows upwards.

export const TILE = 0.5;

export const BODY = {
  half: 0.3, // half the width, standing or crawling
  stand: 1.7,
  crawl: 0.8,
  ladderHalf: 0.2, // drawn in, to fit through a hatch one tile wide
};

export const MOVE = {
  walk: 3.4,
  crawl: 1.3,
  climb: 2,
  held: 0.8, // with him on the back
  accel: 24,
  brake: 36,
  jump: 5.4, // upwards at the start: a hop of 0.66 m
  gravity: 22,
  cut: 2, // letting go early leaves no more upward speed than this
  early: 0.12, // a key pressed this long too soon still counts
};

// Heaving oneself up on an edge.
export const HEAVE = {
  least: 0.3, // edges between these heights over the feet
  most: 1.6,
  time: 0.24,
  perMetre: 0.2,
};

export const SPEAR = {
  ready: 0.12, // before the point goes out
  out: 0.12, // while it can hit
  back: 0.3, // before anything else can be done
  reach: 1.6, // from the middle of the body to the point
  high: 0.9, // height of the shaft over the feet, standing
  low: 0.35, // and crawling
};

// The rope on the spear. Up and thrust throws it into the free end of a beam.
export const ROPE = {
  ready: 0.18, // before it leaves the hand
  after: 0.16, // before the feet can move again
  reach: 7, // metres over the feet
  aside: 0.9, // the beam may be this far to the side
  speed: 17, // of the spear, up and back
  climb: 1.7,
  take: 0.5, // how near the rope has to be to take hold of it
  heaveAt: 1.5, // under the top of the beam: from here the player heaves up on to it
  leave: 4, // further away than this, sideways, the spear comes back by itself
};

export const BOARDS = 2; // thrusts to break them

export const HEARTS = 3;

export const BREATH = {
  max: 100,
  recover: 17, // per second standing still
  recoverMove: 7,
  held: 18, // lost per second with him on the back
  low: 20, // the bar turns red
};

// The strandvaskare. He always reaches for you after you hit him, and the spear
// does not stop him once his arms are up.
export const HIM = {
  half: 0.3,
  tall: 1.9,
  hits: 3,
  sees: 5, // metres ahead of him, in a clear line
  hears: 1.2, // and behind his back
  over: 1.2, // no further up or down than this: he does not see through the floor
  forgets: 0.4, // seconds out of sight before he has lost the player
  wake: 0.8,
  walk: 1.25,
  wander: 0.8, // while he does not know where the player is
  strays: 5, // metres from where he last saw the player
  peers: 1.3, // seconds he stoops over that place
  waits: [0.6, 1.8], // seconds he stands before he wanders on
  reachAt: 1.45, // begins to reach this near
  answerAt: 2.6, // the same after a hit, from as far as the spear can push him
  raise: 0.55, // arms up, before he throws himself forward
  lunge: 0.26,
  lungeSpeed: 7.3,
  stumble: 1.1, // after a miss
  hurt: 0.5, // he staggers this long after a hit
  pushed: 0.5, // metres back from a hit
  lying: 1.5, // after he is thrown off
  level: 0.6, // feet no further apart in height than this
  blocks: 0.55, // nobody walks through him
};

// Going left and right by turns loosens him. It works the same without breath.
export const GRAB = {
  loosen: 0.18, // per change of direction
  tighten: 0.2, // per second
  least: 3.4, // he never takes a heart sooner than this
  safe: 1.2, // seconds after he is off when he cannot get on again
  throwTo: 0.9,
};

export const TIME = {
  dead: 2.6,
  wake: 1.2,
  message: 5,
  freeze: 0.09, // the picture stands still for a moment when something hits
};
