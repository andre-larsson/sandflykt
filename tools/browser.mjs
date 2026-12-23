// Opens the built page in headless Chrome over a local server and gives a few
// helpers. No packages: it speaks the browser's own debugging protocol.
// Used by tools/shots.mjs and tools/play.mjs.

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openPage({ width = 1440, height = 810, dpr = 1, touch = false } = {}) {
  const server = createServer((req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    try {
      const body = readFileSync(join(DIST, path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  const profile = mkdtempSync(join(tmpdir(), 'sandflykt-chrome-'));
  let chrome = null;
  let ws = null;
  const close = async () => {
    if (ws) ws.close();
    if (chrome && chrome.exitCode === null) {
      const gone = new Promise((r) => chrome.on('exit', r));
      chrome.kill();
      await gone;
    }
    server.close();
    server.closeAllConnections();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  try {
    return { ...(await start()), close };
  } catch (err) {
    await close();
    throw err;
  }

  async function start() {
    chrome = spawn(process.env.CHROME || '/usr/bin/google-chrome', [
      '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    const address = await new Promise((resolve, reject) => {
      let text = '';
      chrome.stderr.on('data', (d) => {
        text += d;
        const m = text.match(/ws:\/\/\S+/);
        if (m) resolve(m[0]);
      });
      chrome.on('exit', () => reject(new Error('Chrome did not start: ' + text)));
    });
    ws = new WebSocket(address);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const waiting = new Map();
    const problems = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) {
        const { resolve, reject } = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) reject(new Error(m.error.message));
        else resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) problems.push(`${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
      else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`log: ${m.params.entry.text} ${m.params.entry.url || ''}`);
    };
    let sessionId;
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        waiting.set(++id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params, sessionId }));
      });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: touch });
    if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 3 });

    const run = async (code) => {
      const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html` });
    for (let i = 0; ; i++) {
      if (await run('!!window.__game && !document.getElementById("fail")').catch(() => false)) break;
      if (i > 100) throw new Error('the game did not start: ' + problems.join('\n'));
      await wait(50);
    }
    await run('document.fonts.ready.then(() => 1)');
    const KEY = { ArrowLeft: 37, ArrowRight: 39, KeyE: 69, KeyN: 78, ShiftLeft: 16 };
    return {
      run,
      problems,
      key: (type, code) => send('Input.dispatchKeyEvent', { type: type === 'down' ? 'rawKeyDown' : 'keyUp', code, key: code, windowsVirtualKeyCode: KEY[code] }),
      // One finger down at x, y, or up again.
      touch: (type, x, y) => send('Input.dispatchTouchEvent', { type: type === 'down' ? 'touchStart' : 'touchEnd', touchPoints: type === 'down' ? [{ x, y }] : [] }),
      async shot(file) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(file, Buffer.from(data, 'base64'));
      },
    };
  }
}
