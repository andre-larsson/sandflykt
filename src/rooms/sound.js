// Synthesised, no files. A low hum that is him, and short noises for what
// happens. Starts on the first input.

// [seconds, filter Hz, gain, filter end Hz] of a burst of noise, by event.
const BURSTS = {
  thrust: [0.12, 1800, 0.12, 700],
  hit: [0.24, 620, 0.9, 90],
  glance: [0.09, 3200, 0.3, 2400],
  clank: [0.07, 2600, 0.22, 1800],
  wood: [0.14, 700, 0.6, 250],
  break: [0.4, 900, 0.8, 160],
  fall: [0.7, 300, 0.8, 70],
  wake: [0.9, 180, 0.6, 420],
  raise: [0.5, 260, 0.75, 1100],
  lunge: [0.22, 900, 0.5, 300],
  grab: [0.35, 500, 1, 90],
  shake: [0.09, 380, 0.4, 200],
  off: [0.3, 340, 0.8, 90],
  heart: [0.5, 200, 1, 60],
  land: [0.08, 260, 0.35, 120],
  heave: [0.2, 500, 0.15, 900],
  take: [0.1, 2200, 0.2, 3000],
  throw: [0.3, 700, 0.14, 2600],
  stick: [0.16, 900, 0.7, 180],
  pull: [0.12, 1500, 0.16, 700],
  catch: [0.06, 1200, 0.25, 600],
  bolted: [0.08, 500, 0.3, 300],
  hatch: [0.45, 700, 0.6, 140],
};

export function createSound() {
  let ctx = null;
  let noise;
  let hum;
  let pitch;
  let surf;

  function build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ctx = new Ctx();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 55;
    pitch = osc.frequency;
    hum = ctx.createGain();
    hum.gain.value = 0;
    osc.connect(hum).connect(ctx.destination);
    osc.start();
    const waves = ctx.createBufferSource();
    waves.buffer = noise;
    waves.loop = true;
    const deep = ctx.createBiquadFilter();
    deep.type = 'lowpass';
    deep.frequency.value = 420;
    surf = ctx.createGain();
    surf.gain.value = 0;
    waves.connect(deep).connect(surf).connect(ctx.destination);
    waves.start();
  }

  function burst([seconds, from, gain, to]) {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + seconds);
    const level = ctx.createGain();
    level.gain.setValueAtTime(gain, now);
    level.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(filter).connect(level).connect(ctx.destination);
    source.start(now, Math.random() * 0.4, seconds);
  }

  return {
    start() {
      try {
        if (!ctx) build();
        if (ctx && ctx.state === 'suspended') ctx.resume();
      } catch (err) {
        // The rooms are complete without sound.
        console.warn('Sound is off:', err);
        ctx = null;
      }
    },
    // outside: 1 in the open air, 0 under ground.
    update(s, events, outside) {
      if (!ctx || ctx.state !== 'running') return;
      for (const id of events) if (BURSTS[id]) burst(BURSTS[id]);
      const { him, player } = s;
      const awake = !['still', 'down'].includes(him.state) && s.phase === 'play';
      const near = awake ? Math.max(0, 1 - Math.abs(him.x - player.x) / 9) : 0;
      const up = him.state === 'raise' || him.state === 'on' ? 1 : 0;
      // Lower and weaker while he does not know where the player is.
      const lost = him.state === 'search' || him.state === 'look';
      surf.gain.setTargetAtTime(outside * (0.05 + 0.03 * Math.sin(s.time * 0.7) + 0.015 * Math.sin(s.time * 1.13)), ctx.currentTime, 0.4);
      hum.gain.setTargetAtTime(near * (lost ? 0.05 : 0.1 + 0.1 * up), ctx.currentTime, 0.08);
      pitch.setTargetAtTime(lost ? 46 : 55 + 27 * up, ctx.currentTime, up ? 0.12 : 0.3);
    },
  };
}
