// Takes the pictures in shots/ from the built page: npm run build && npm run shots
// Give part of a name to take only that one: node tools/shots.mjs surf

import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openPage, wait } from './browser.mjs';

const OUT = fileURLToPath(new URL('../shots/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const PHONE = { width: 390, height: 844, dpr: 3, touch: true };
const PHONE_WIDE = { width: 844, height: 390, dpr: 3, touch: true };

// Each: file name, code to run in the page, screen, code to run once it stands still.
const g = 'const g = __game, s = g.state, p = s.player;';
const SHOTS = [
  ['01-alabod-dusk', `g.teleport(141.5); s.time = 5; p.facing = -1;`],
  ['02-beach-dusk', `g.teleport(153); s.time = 7.2; g.setDark(0.42);`],
  ['03-surf-night-strandvaskare', `g.setDark(1); s.night = 3; g.teleport(162.6); s.time = 9;`],
  ['04-dune-state1-ridge', `g.setDark(1); s.night = 3; g.teleport(99); p.facing = 1; s.time = 4;`],
  ['05-dune-state2-bunker-door', `g.setDark(1); s.night = 2; g.setSand(2); g.teleport(114.6); p.facing = -1; s.time = 4;`],
  ['06-bunker-interior', `g.setDark(1); s.night = 2; g.setSand(2); g.teleport(103.4, true); p.facing = -1;`],
  ['07-pines-without-light', `g.setDark(1); s.night = 3; g.teleport(70.2); p.facing = -1;`],
  ['08-pines-with-light', `g.setDark(1); s.night = 3; g.giveLight(); g.teleport(57); p.facing = -1;`],
  ['09-carrying-low-breath', `g.setDark(1); s.night = 3; g.giveLight(); g.teleport(36.5); g.carry(); p.facing = -1; p.breath = 34; s.time = 3;`],
  ['10-kyrkogard', `g.setDark(1); s.night = 3; g.giveLight(); g.teleport(12.6); g.carry(); p.facing = -1; p.breath = 70;`],
  ['11-dune-dusk', `g.setDark(0.5); g.teleport(104); p.facing = -1; s.time = 4;`],
  ['12-notebook', `g.setDark(1); s.night = 3; g.teleport(120); s.notes.push({id:'radio',night:1},{id:'sandOut',night:2},{id:'stone',night:2},{id:'drowned',night:2,amount:2},{id:'sandBack',night:3}); p.amber = 3;`, {}, 'g.notebook()'],
  ['13-phone', `g.setDark(1); s.night = 2; g.giveLight(); g.teleport(139.6); p.facing = -1; s.radio = { on: true, line: 3, t: 0 };`, PHONE],
  ['14-phone-sideways', `g.setDark(0.45); g.teleport(143.5); s.time = 5;`, PHONE_WIDE],
];

const want = process.argv[2] || '';
let bad = 0;
for (const [name, code, screen, after] of SHOTS) {
  if (!name.includes(want)) continue;
  const page = await openPage(screen);
  // Stands still while the picture settles: one step for the prompt, then paused.
  await page.run(`(() => { ${g} ${code} g.view.snap(); g.paused = false; })()`);
  await wait(60);
  await page.run('__game.paused = true');
  if (after) await page.run(`(() => { ${g} ${after} })()`);
  await wait(700);
  await page.shot(`${OUT}${name}.png`);
  const { problems } = page;
  await page.close();
  bad += problems.length;
  console.log(name, problems.length ? problems.join('\n') : 'ok');
}
process.exitCode = bad ? 1 : 0;
