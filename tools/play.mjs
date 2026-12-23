// Plays the intended path once in the built page, with real key events, and
// reports whether it reaches the ending: npm run build && npm run play

import { openPage, wait } from './browser.mjs';

const SPEED = 3; // the clock runs faster, the steps stay the same size
const page = await openPage({ width: 1280, height: 720 });
const { run, key } = page;
const state = () => run('(() => { const s = __game.state, p = s.player; return { x: p.x, vx: p.vx, breath: p.breath, light: p.light, inside: p.inside, carrying: p.carrying, phase: s.phase, night: s.night, sand: s.sand, prompt: s.prompt && s.prompt.id, radio: s.radio.on, standing: s.vaskare.standing, notes: s.notes.map((n) => n.id) }; })()');
await run(`(() => { __game.timeScale = ${SPEED}; window.__ms = []; const v = __game.view, r = v.render; v.render = (...a) => { const t = performance.now(); r(...a); __ms.push(performance.now() - t); }; })()`);

const started = Date.now();
const log = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
async function until(what, done, limit = 60) {
  for (const t0 = Date.now(); Date.now() - t0 < limit * 1000; await wait(8)) {
    const s = await state();
    if (done(s)) return s;
  }
  throw new Error(`waited ${limit} s for ${what}: ${JSON.stringify(await state())}`);
}
async function walk(x) {
  const s = await state();
  const left = x < s.x;
  const code = left ? 'ArrowLeft' : 'ArrowRight';
  await key('down', code);
  await until(`x=${x}`, (n) => (left ? n.x <= x + 0.3 : n.x >= x - 0.3));
  await key('up', code);
  await until('standing still', (n) => n.vx === 0);
}
async function press(expected) {
  const s = await until(`prompt ${expected}`, (n) => n.prompt === expected, 5);
  await key('down', 'KeyE');
  await wait(60);
  await key('up', 'KeyE');
  log(`${expected} at x=${s.x.toFixed(1)}, night ${s.night}`);
}

let ok = false;
try {
  await walk(138.6);
  await press('radio');
  await until('the report', (s) => !s.radio, 30);
  await walk(143.5);
  await press('rest');
  await until('night 2', (s) => s.night === 2 && s.phase === 'play');
  await walk(113);
  await press('enterBunker');
  await walk(101);
  await press('takeStone');
  await walk(110.6);
  await press('leaveBunker');
  await walk(143.5);
  await press('rest');
  await until('night 3', (s) => s.night === 3 && s.phase === 'play');
  await walk(165.4);
  await press('carry');
  let pauses = 0;
  await key('down', 'ArrowLeft');
  for (let s = await state(); s.x > 11.5; s = await state()) {
    if (s.phase === 'fallen') throw new Error(`fell at x=${s.x}`);
    if (s.breath < 20) {
      pauses++;
      await key('up', 'ArrowLeft');
      await until('breath', (n) => n.breath > 94);
      await key('down', 'ArrowLeft');
    }
    await wait(8);
  }
  await key('up', 'ArrowLeft');
  log(`carried to the kyrkogård with ${pauses} pauses`);
  await press('setDown');
  await until('the ending', (s) => s.phase === 'ended', 5);
  await wait(9000 / SPEED);
  const text = await run('({ text: document.getElementById("ending").textContent, seen: getComputedStyle(document.getElementById("ending")).opacity })');
  log(`ending on screen: "${text.text}" (opacity ${text.seen})`);
  ok = text.text.length > 0 && Number(text.seen) > 0.9;
  if (process.argv[2]) await page.shot(process.argv[2]);
} catch (err) {
  console.error(err.message);
}
const ms = await run('(() => { const a = __ms.slice().sort((x, y) => x - y); return { frames: a.length, median: a[a.length >> 1], p95: a[Math.floor(a.length * 0.95)], worst: a[a.length - 1] }; })()');
log(`${ms.frames} pictures drawn, ${ms.median.toFixed(1)} ms each (95% under ${ms.p95.toFixed(1)}, worst ${ms.worst.toFixed(1)})`);
console.log(page.problems.length ? `console: ${page.problems.join('\n')}` : 'no console errors or warnings');
const clean = ok && page.problems.length === 0;
await page.close();
console.log(clean ? 'the ending was reached' : 'FAILED');
process.exitCode = clean ? 0 : 1;
