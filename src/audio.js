// Synthesised, no files. Surf that is louder near the sea, and one low hum when
// the strandvaskare is close. Starts on the first input.

import { PLACE } from './sim/tuning.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function createAudio() {
  let ctx = null;
  let surf;
  let wash;
  let tone;
  let hum;

  function build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ctx = new Ctx();

    // Four seconds of brown-ish noise, looped.
    const len = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3;
    }
    // Fade the ends into each other so the loop does not click.
    const seam = Math.floor(ctx.sampleRate * 0.25);
    for (let i = 0; i < seam; i++) {
      const k = i / seam;
      data[len - seam + i] = data[len - seam + i] * (1 - k) + data[0] * k;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 500;
    wash = ctx.createGain();
    surf = ctx.createGain();
    surf.gain.value = 0;
    noise.connect(tone).connect(wash).connect(surf).connect(ctx.destination);
    noise.start();

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 62;
    hum = ctx.createGain();
    hum.gain.value = 0;
    osc.connect(hum).connect(ctx.destination);
    osc.start();
  }

  return {
    start() {
      // A touch only counts as a gesture when the finger lifts; until then the
      // browser would refuse the sound.
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      try {
        if (!ctx) build();
        if (ctx && ctx.state === 'suspended') ctx.resume();
      } catch (err) {
        // The game is complete without sound.
        console.warn('Sound is off:', err);
        ctx = null;
      }
    },
    update(s) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const near = clamp01(1 - (PLACE.shoreX - s.player.x) / 130);
      const inside = s.player.inside;
      const quiet = s.phase === 'ended' ? clamp01(1 - s.phaseT / 8) : 1;
      surf.gain.setTargetAtTime((0.04 + 0.5 * near * near) * (inside ? 0.2 : 1) * quiet, now, 0.3);
      tone.frequency.setTargetAtTime(inside ? 160 : 260 + 900 * near * near, now, 0.3);
      // One slow wave after another.
      const t = s.time;
      wash.gain.setTargetAtTime(0.65 + 0.25 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.13), now, 0.2);

      const v = s.vaskare;
      const d = Math.abs(v.x - s.player.x);
      const close = v.state === 'surf' && v.standing && !inside ? clamp01(1 - d / 14) : 0;
      hum.gain.setTargetAtTime(0.09 * close, now, 0.4);
    },
  };
}
