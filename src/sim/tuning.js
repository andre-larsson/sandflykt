// Every number that decides how the game plays. Units: metres, seconds.
// West is x = 0, the sea is to the east (x grows to the right).

export const WORLD = {
  minX: 3,
  maxX: 199,
  seaLevel: 0,
};

export const PLACE = {
  wallX: 14, // kyrkogård wall, with the gate in it
  setDownX: 12, // he can be set down when the player is west of this
  graveX: 9.5,
  pinesWest: 18,
  pinesEast: 78,
  darkStopX: 70, // without the light the player gets no further west than this
  cottageX: 48,
  duneWest: 82,
  duneEast: 128,
  ridgeX: 101,
  hutX: 141,
  restX: 143.5, // the ålabod door: rest and respawn
  radioX: 138.5,
  shoreX: 160,
  surfX: 165.5, // where he stands
  surfFarX: 188, // where he walks up from on the first evening
};

export const BUNKER = {
  doorX: 113, // outside
  floorY: 2.6,
  roomWest: 99,
  roomEast: 111.4,
  insideDoorX: 110.6,
  stoneX: 101,
};

export const MOVE = {
  walk: 4.2,
  run: 6.8,
  winded: 2.4, // after a run to the last breath
  carry: 2.5, // at weight 1, on the flat
  carryWeightExp: 0.5, // speed is divided by weight ^ this
  maxSlope: 0.75, // rise over run, uphill
  slopeLook: 0.4,
  uphillSlow: 0.42, // share of speed lost on the steepest slope that can be climbed
  downhillGain: 0.25, // share gained on a slope as steep the other way
  wadeSlow: 0.5, // share of speed lost at drowning depth
  runDepth: 0.35, // no running or jumping in deeper water than this
  accel: 24, // setting off
  brake: 36, // stopping and turning round
  carryAccel: 14, // both, under his weight
};

// A hop of about half a metre. It keeps the speed the player had.
export const JUMP = {
  speed: 4.6, // upwards at the start
  gravity: 22,
  cut: 2, // letting go early leaves no more upward speed than this
  early: 0.12, // a press this long before landing still counts
  steer: 8, // change of speed in the air
  breath: 5,
};

export const DEPTH = {
  warn: 0.85,
  drown: 1.25,
};

export const CARRY = {
  weightSurf: 1,
  weightGate: 2.3,
  weightExp: 1.2,
};

export const BREATH = {
  max: 100,
  drain: 2.7, // per second walking, times weight
  uphill: 2.2, // extra share per unit of uphill slope
  recover: 17, // per second standing still
  recoverWalk: 7, // per second walking with nothing on the back
  run: 9, // per second running
  runFrom: 20, // a run cannot start with less than this
  windedUntil: 40, // the player walks slowly until there is this much again
};

export const RANGE = {
  interact: 1.7,
  amber: 1.3,
  drop: 2.2, // reaches out of the deep water, just
  radioEar: 9,
  duneSeen: 131, // west of this the player has seen what the sand did
  bunkerSeen: 119,
};

export const TIME = {
  dusk0: 0.3, // darkness at the start of the first evening
  duskLen: 70, // seconds until full night
  vaskareFrom: 0.5, // darkness at which he starts walking in
  vaskareTo: 0.8, // darkness at which he stands in the surf
  sleep: 1.6,
  drown: 2.6,
  wake: 1.4,
  fallen: 2.2,
  message: 4.5,
};

// Seconds each line of the sea weather report stays up.
export const RADIO = [
  { id: 'head', dur: 3.2 },
  { id: 'wind', dur: 4.2 },
  { id: 'visibility', dur: 3.6 },
  { id: 'yngsjo', dur: 5 },
  { id: 'hano', dur: 4.2 },
  { id: 'water', dur: 3.6 },
];

// Laid out again every night. Positions depend on the sand state.
export const AMBER = {
  1: [131.5, 149, 156.5],
  2: [118.5, 134, 152.5, 161],
};
