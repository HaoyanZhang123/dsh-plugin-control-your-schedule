#!/usr/bin/env node
/**
 * Regression gate for paint leaking out of cached app views. In each skin, compare
 * the real sticky board on a cold boot to the same board after visiting five apps.
 * Check the rendered pixels along its edge as well as DOM, isolation and shadows.
 * --self-test also injects a dark halo and requires both signals to detect it.
 * Both modes require a browser; exit 3 means skipped, not passed.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
/* 两种布局：开发树 <项目>/plugin/assets/…；发布仓把包根当仓库根。 */
const PAGE = [join(ROOT, 'plugin', 'assets', 'paper-os.html'), join(ROOT, 'assets', 'paper-os.html')]
  .find((candidate) => existsSync(candidate)) || join(ROOT, 'plugin', 'assets', 'paper-os.html');
const SELF_TEST = process.argv.includes('--self-test');

const CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];
const BROWSER = CANDIDATES.find((one) => existsSync(one));
if (!BROWSER) {
  console.log('SKIP | window shadow | 原因：没有可用的无头浏览器（Edge/Chrome）');
  process.exit(3);
}
if (!existsSync(PAGE)) {
  console.log('FAIL | window shadow | 原因：plugin/assets/paper-os.html 不存在');
  process.exit(1);
}

const DARK_DELTA_MAX = 6;
const VIEWPORT = { width: 1440, height: 900, scale: 2 };
const SKINS = ['classic', 'modern'];
// Use a deliberately strong shadow so the result is independent of skin tokens.
const LEAK_CSS = '#stage .desk-view[data-app-id="stickies"]{box-shadow:0 0 0 6px rgba(0,0,0,.6)!important}';

const checks = [];
const ok = (name, detail = '') => { checks.push([true, name]); console.log('PASS | ' + name + (detail ? ' | ' + detail : '')); };
const bad = (name, detail = '') => { checks.push([false, name]); console.log('FAIL | ' + name + ' | ' + detail); };

/* ---------- PNG decode (8-bit RGB/RGBA), same minimal decoder the pixel gates use ---------- */
function decodePng(buffer) {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let offset = 8;
  let width = 0;
  let height = 0;
  let colourType = 0;
  let bitDepth = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colourType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    offset += length + 12;
  }
  if (bitDepth !== 8 || (colourType !== 6 && colourType !== 2)) {
    throw new Error('unsupported PNG (depth ' + bitDepth + ', colour type ' + colourType + ')');
  }
  const channels = colourType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * 4);
  let previous = Buffer.alloc(stride);
  let cursor = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[cursor];
    cursor += 1;
    const line = raw.subarray(cursor, cursor + stride);
    cursor += stride;
    const current = Buffer.alloc(stride);
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? current[x - channels] : 0;
      const up = previous[x];
      const upLeft = x >= channels ? previous[x - channels] : 0;
      let value = line[x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += pa <= pb && pa <= pc ? left : (pb <= pc ? up : upLeft);
      }
      current[x] = value & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      const from = x * channels;
      const to = (y * width + x) * 4;
      out[to] = current[from];
      out[to + 1] = current[from + 1];
      out[to + 2] = current[from + 2];
      out[to + 3] = channels === 4 ? current[from + 3] : 255;
    }
    previous = current;
  }
  return { width, height, pixels: out };
}

function luminance(image, cssX, cssY) {
  const x = Math.min(image.width - 1, Math.max(0, Math.round(cssX * VIEWPORT.scale)));
  const y = Math.min(image.height - 1, Math.max(0, Math.round(cssY * VIEWPORT.scale)));
  const at = (y * image.width + x) * 4;
  return 0.2126 * image.pixels[at] + 0.7152 * image.pixels[at + 1] + 0.0722 * image.pixels[at + 2];
}

/* ---------- the page under test: one copy per skin so prefs are baked in ---------- */
const WORK = join(tmpdir(), 'cys-window-shadow-' + process.pid + '-' + Date.now());
mkdirSync(WORK, { recursive: true });
const PROFILE = join(WORK, 'profile');


function pageFor(skin) {
  const snapshot = {
    format: 'paper-os/workspace',
    version: 7,
    nodes: [], stickies: [], tasks: [], prompts: [],
    prefs: { skin, theme: 'light', lang: 'zh', skinPromptSuppressed: true },
    meta: { updatedAt: Date.now(), skinPromptVersion: '0.6.1' },
  };
  const boot = '<' + 'script>try{localStorage.clear();sessionStorage.clear();}catch(e){}window.__SCHEDULE_HOST_MODE__=true;window.__SCHEDULE_HOST_SNAPSHOT__='
    + JSON.stringify(snapshot).replace(/</g, '\\u003c') + ';window.__PAPER_LANG__="zh";<' + '/script>';
  const file = join(WORK, 'page-' + skin + '.html');
  writeFileSync(file, readFileSync(PAGE, 'utf8').replace('<script>', boot + '<script>'));
  return pathToFileURL(file).href;
}

const PORT = 10400 + process.pid % 400;
const proc = spawn(BROWSER, [
  '--headless=new', '--no-first-run', '--hide-scrollbars',
  '--remote-debugging-port=' + String(PORT), '--user-data-dir=' + PROFILE, 'about:blank',
], { stdio: 'ignore' });

let wsUrl = null;
for (let i = 0; i < 100; i += 1) {
  try {
    const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
    const page = list.find((one) => one.type === 'page');
    if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch (error) { /* not up yet */ }
  await sleep(200);
}
if (!wsUrl) {
  rmSync(WORK, { recursive: true, force: true });
  console.log('FAIL | window shadow | 原因：无法连接到无头浏览器');
  proc.kill();
  process.exit(1);
}

const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let messageId = 0;
const pending = new Map();
const pageErrors = [];
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') {
    const details = message.params.exceptionDetails;
    pageErrors.push((details.exception && details.exception.description) || details.text);
  }
  if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
};
const send = (method, params) => new Promise((resolve) => {
  const current = ++messageId;
  pending.set(current, resolve);
  ws.send(JSON.stringify({ id: current, method, params: params || {} }));
});
const ev = async (expression) => {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.result && response.result.exceptionDetails) {
    const details = response.result.exceptionDetails;
    return { __err: (details.exception && details.exception.description) || details.text };
  }
  return response.result && response.result.result ? response.result.result.value : undefined;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: VIEWPORT.scale, mobile: false,
});

const sampleViews = function () {
  const stage = document.getElementById('stage');
  const views = Array.from(stage.querySelectorAll('.desk-view[data-app-id]'));
  const home = views.find((v) => v.dataset.appId === 'stickies');
  const rect = home.getBoundingClientRect();
  return {
    skin: document.documentElement.dataset.skin, current: stage.dataset.view,
    legacy: !!document.querySelector('.window,.window__titlebar,#topbar,.window__load-error'),
    busy: !!document.querySelector('dialog[open],.tour.is-open') || document.getAnimations().some((a) => a.playState === 'running'),
    right: Math.round(rect.right), height: Math.round(rect.height), top: Math.round(rect.top),
    board: !!home.querySelector('[data-testid="sticky-board"]'),
    views: views.map((v) => ({ id: v.dataset.appId, hidden: v.hidden, inert: v.inert,
      painted: !!v.getClientRects().length, shadow: getComputedStyle(v).boxShadow })),
  };
};
function valid(state, count, skin) {
  return state && state.skin === skin && state.current === 'stickies' && state.board && !state.busy && !state.legacy
    && state.height > 450 && state.right > 700 && state.right + 5 < VIEWPORT.width && state.views.length === count
    && new Set(state.views.map((v) => v.id)).size === count
    && state.views.every((v) => v.shadow === 'none' && (v.id === 'stickies'
      ? !v.hidden && !v.inert && v.painted : v.hidden && v.inert && !v.painted));
}
async function measure() {
  let state;
  for (let n = 0; n < 40; n += 1) {
    await sleep(90);
    state = await ev('(' + sampleViews.toString() + ')()');
    if (state && !state.__err && !state.busy) break;
  }
  if (!state || state.__err || state.busy) throw new Error('unsettled board: ' + JSON.stringify(state));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const image = decodePng(Buffer.from(shot.result.data, 'base64'));
  const samples = [];
  for (let y = 0.15; y <= 0.85; y += 0.025) {
    samples.push(luminance(image, state.right + 2, state.top + y * state.height));
  }
  return { state, samples };
}
function difference(one, other) {
  if (one.state.right !== other.state.right || one.state.height !== other.state.height || one.state.top !== other.state.top) return Infinity;
  return Math.max(...one.samples.map((value, i) => Math.abs(value - other.samples[i])));
}
const results = {};
try {
  for (const skin of SKINS) {
    await ev('window.__leaving = true');
    await send('Page.navigate', { url: pageFor(skin) });
    let ready = false;
    for (let n = 0; n < 80; n += 1) {
      await sleep(150);
      if (await ev('!window.__leaving && !!window.__PAPER_OS_READY__')) { ready = true; break; }
    }
    if (!ready) throw new Error('page never became ready: ' + skin);
    const one = await measure();
    const route = await ev('(' + (function () {
      const ids = ['notes', 'calendar', 'prompts', 'draw', 'settings', 'stickies'];
      return ids.map((id) => {
        window.PaperOS.wm.open(id);
        return document.getElementById('stage').dataset.view;
      });
    }).toString() + ')()');
    const six = await measure();
    results[skin] = { one, six, route };
    const clean = valid(one.state, 1, skin) && valid(six.state, 6, skin)
      && String(route) === 'notes,calendar,prompts,draw,settings,stickies';
    (clean ? ok : bad)(skin + ': only the flat sticky board paints after rapid navigation', JSON.stringify({ before: one.state, after: six.state, route }));
    const delta = difference(one, six);
    (delta <= DARK_DELTA_MAX ? ok : bad)(skin + ': five cached views do not change the board edge', 'max delta=' + delta);
    if (SELF_TEST) {
      await ev('document.head.appendChild(document.createElement("style")).textContent=' + JSON.stringify(LEAK_CSS));
      const mutated = await measure();
      const drift = difference(six, mutated);
      const caught = !valid(mutated.state, 6, skin) && Number.isFinite(drift) && drift > DARK_DELTA_MAX;
      (caught ? ok : bad)(skin + ': shadow mutation is detected by pixels and computed style', 'max delta=' + drift);
    }
  }
  if (!pageErrors.length) ok('no page exceptions');
  else bad('no page exceptions', pageErrors.slice(0, 2).join(' | '));
} catch (error) {
  bad('window shadow measurement', String((error && error.message) || error));
} finally {
  ws.close();
  proc.kill();
  /* Windows keeps the profile directory locked until the browser process really
     exits; a cleanup failure must not turn a measured verdict into a crash. */
  await sleep(400);
  try {
    rmSync(WORK, { recursive: true, force: true, maxRetries: 10, retryDelay: 120 });
  } catch (error) {
    console.log('NOTE | window shadow | 临时目录未清理干净（浏览器可能未退出）：' + String((error && error.message) || error));
  }
}

const failed = checks.filter((one) => !one[0]);
const out = join(ROOT, '..', '..', 'output', '_probe');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'window-shadow-last.json'),
  JSON.stringify({ checks: checks, results: results, selfTest: SELF_TEST }, null, 1));
console.log('checks: PASS ' + (checks.length - failed.length) + ' / FAIL ' + failed.length);
process.exit(failed.length ? 1 : 0);
