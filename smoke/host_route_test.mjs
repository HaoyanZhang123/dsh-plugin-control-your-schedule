import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, mkdir, writeFile, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = await mkdtemp(join(tmpdir(), 'cys-host-route-'));
process.env.DSH_HOME = temp;
let route = null;
let disposed = false;
const routes = [];
const ctx = {
  connection: { fetch: { register(candidate) {
    routes.push(candidate);
    if (!route) route = candidate;
    return async () => { disposed = true; };
  } } },
  effect(fn) { return fn(); },
};
ctx.__routes = routes;
const entry = existsSync(new URL('../plugin/index.js', import.meta.url)) ? '../plugin/index.js' : '../index.js';
const mod = await import(new URL(entry + '?test=' + Date.now(), import.meta.url).href);
mod.apply(ctx);
assert.ok(route, 'host route was not registered');
// Two routes register: the bundled font first, then the workspace store.
route = routes.find((r) => r.path === '/api/control-your-schedule/workspace');
assert.ok(route, 'workspace route was not registered');
assert.equal(route.path, '/api/control-your-schedule/workspace');
assert.deepEqual([...route.methods].sort(), ['DELETE', 'GET', 'PATCH', 'POST']);

const endpoint = 'http://host/api/control-your-schedule/workspace';
const snapshot = { format: 'paper-os/workspace', version: 1, meta: { updatedAt: 1 }, nodes: [], stickies: [], tasks: [] };

let response = await route.fetch(new Request(endpoint, { method: 'GET' }));
let body = await response.json();
assert.equal(response.status, 200);
assert.equal(body.ok, true);
assert.equal(body.snapshot, null);
assert.equal(body.revision, 0);

response = await route.fetch(new Request(endpoint, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ snapshot, baseRevision: 0 }),
}));
assert.equal(response.status, 200);
let saved = await response.json();
assert.equal(saved.ok, true);
assert.equal(saved.revision, 1);

response = await route.fetch(new Request(endpoint, { method: 'GET' }));
body = await response.json();
assert.equal(body.ok, true);
assert.equal(body.snapshot.format, 'paper-os/workspace');
assert.equal(body.snapshot.nodes.length, 0);
assert.equal(body.revision, 1);
const stored = JSON.parse(await readFile(join(temp, 'control-your-schedule', 'workspace.json'), 'utf8'));
assert.equal(stored.snapshot.format, 'paper-os/workspace');

// Compare-and-swap rejects stale writers and PATCH changes only one task/day.
response = await route.fetch(new Request(endpoint, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ snapshot: { ...snapshot, tasks: [{ id: 'daily-1', date: '2026-12-26', repeat: 'daily', doneOn: [] }] }, baseRevision: 0 }),
}));
assert.equal(response.status, 409, 'a stale writer must not overwrite the newer revision');

response = await route.fetch(new Request(endpoint, {
  method: 'PATCH', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ taskId: 'missing', day: '2026-12-26', done: true, baseRevision: 1 }),
}));
assert.equal(response.status, 400, 'unknown task patch must be rejected');

response = await route.fetch(new Request(endpoint, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ snapshot: { hello: 'world' }, baseRevision: 1 }),
}));
assert.equal(response.status, 400);

// --- schema upgrade must leave a recoverable copy behind ---
// Store a v1 snapshot, then write a v2 one. The host knows nothing about the
// workspace schema; it only has to notice the version moved and keep the old file.
response = await route.fetch(new Request(endpoint, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ snapshot: { format: 'paper-os/workspace', version: 1, meta: { updatedAt: 2 }, nodes: [], stickies: [], tasks: [{ id: 'a', date: '2026-12-26', repeat: 'once', doneOn: [] }] }, baseRevision: 1 }),
}));
assert.equal(response.status, 200);

response = await route.fetch(new Request(endpoint, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ snapshot: { format: 'paper-os/workspace', version: 2, meta: { updatedAt: 3 }, nodes: [], stickies: [], tasks: [] }, baseRevision: 2 }),
}));
assert.equal(response.status, 200);

const backupPath = join(temp, 'control-your-schedule', 'workspace.v1.backup.json');
assert.ok(existsSync(backupPath), 'v1 backup was not written when the schema version moved');
const backup = JSON.parse(await readFile(backupPath, 'utf8'));
assert.equal(backup.snapshot.version, 1, 'backup must keep the pre-upgrade snapshot');
assert.equal(backup.snapshot.tasks.length, 1, 'backup must keep the pre-upgrade tasks');

// A second v2 write must not clobber the existing backup.
response = await route.fetch(new Request(endpoint, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ snapshot: { format: 'paper-os/workspace', version: 2, meta: { updatedAt: 4 }, nodes: [], stickies: [], tasks: [] }, baseRevision: 3 }),
}));
assert.equal(response.status, 200);
const backupAgain = JSON.parse(await readFile(backupPath, 'utf8'));
assert.equal(backupAgain.snapshot.meta.updatedAt, 2, 'the first backup must stay authoritative');

// --- the bundled handwriting font is served, not inlined ---
const fontRoute = ctx.__routes && ctx.__routes.find((r) => r.path === '/api/control-your-schedule/font');
assert.ok(fontRoute, 'font route was not registered');
const fontResponse = await fontRoute.fetch(new Request('http://host/api/control-your-schedule/font'));
assert.equal(fontResponse.status, 200);
assert.equal(fontResponse.headers.get('content-type'), 'font/woff2');
const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());
assert.ok(fontBytes.byteLength > 200000, 'served font looks empty');
assert.equal(String.fromCharCode(fontBytes[0], fontBytes[1], fontBytes[2], fontBytes[3]), 'wOF2');

// --- note image assets: bytes on disk, ids in the snapshot ---
const assetRoute = ctx.__routes && ctx.__routes.find((r) => r.path === '/api/control-your-schedule/assets');
assert.ok(assetRoute, 'asset route was not registered');
assert.deepEqual([...assetRoute.methods].sort(), ['DELETE', 'GET', 'PUT']);
const assetEndpoint = 'http://host/api/control-your-schedule/assets';

// A 1x1 PNG: real bytes, so "served the same thing back" is testable.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const assetId = 'ast_0123456789ab';

response = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + assetId, { method: 'GET' }));
assert.equal(response.status, 404, 'an unknown asset must be a 404, not an empty 200');

response = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + assetId, {
  method: 'PUT',
  headers: { 'content-type': 'image/png', 'x-asset-width': '1', 'x-asset-height': '1' },
  body: PNG,
}));
assert.equal(response.status, 200);
assert.equal((await response.json()).bytes, PNG.byteLength);

response = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + assetId, { method: 'GET' }));
assert.equal(response.status, 200);
assert.equal(response.headers.get('content-type'), 'image/png');
const served = Buffer.from(await response.arrayBuffer());
assert.equal(served.equals(PNG), true, 'served bytes must equal the uploaded bytes');

const assetDir = join(temp, 'control-your-schedule', 'assets');
assert.ok(existsSync(join(assetDir, assetId + '.bin')), 'asset bytes were not written next to the workspace');
assert.equal(JSON.parse(await readFile(join(assetDir, assetId + '.json'), 'utf8')).mime, 'image/png');
// The snapshot must stay free of image bytes: the whole point of the split.
assert.ok(JSON.stringify(JSON.parse(await readFile(join(temp, 'control-your-schedule', 'workspace.json'), 'utf8'))).length < 4000);

response = await assetRoute.fetch(new Request(assetEndpoint, { method: 'GET' }));
assert.deepEqual((await response.json()).ids, [assetId], 'the id listing must report exactly the stored asset');

// --- reverse side: every rejection must name its reason ---
for (const bad of ['../escape', 'ast_short', 'ast_0123456789ab/../../x', '']) {
  const escaped = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + encodeURIComponent(bad), { method: 'GET' }));
  assert.equal(escaped.status, 400, 'bad id must be refused: ' + JSON.stringify(bad));
}
assert.equal(existsSync(join(temp, 'control-your-schedule', 'escape.bin')), false);

response = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + assetId, {
  method: 'PUT', headers: { 'content-type': 'text/html' }, body: '<script>',
}));
assert.equal(response.status, 415, 'a non-image content type must be refused');

response = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + assetId, {
  method: 'PUT', headers: { 'content-type': 'image/png' }, body: Buffer.alloc(4 * 1024 * 1024 + 1),
}));
assert.equal(response.status, 413, 'an oversized asset must be refused');

response = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + assetId, { method: 'DELETE' }));
assert.equal(response.status, 200);
assert.equal(existsSync(join(assetDir, assetId + '.bin')), false);
assert.equal(existsSync(join(assetDir, assetId + '.json')), false);
response = await assetRoute.fetch(new Request(assetEndpoint + '?id=' + assetId, { method: 'DELETE' }));
assert.equal(response.status, 200, 'deleting a missing asset stays idempotent');

const dir = join(temp, 'control-your-schedule');
const write = (method, payload) => route.fetch(new Request(endpoint, {method, body: JSON.stringify(payload)}));
const read = async () => (await route.fetch(new Request(endpoint))).json();
const v7 = { ...snapshot, version: 7, tasks: [
  {id: 'daily', date: '2026-11-01', doneOn: ['2026-11-02'], repeat: 'daily', references: [{id: 'ref'}]},
  {id: 'once', date: '2026-11-03', doneOn: [], repeat: 'once'},
] };
const patch = { taskId: 'daily', day: '2026-11-03', done: true, baseRevision: 5 };
assert.equal((await write('POST', { snapshot: v7 })).status, 400);
assert.equal((await write('POST', { snapshot: v7, baseRevision: 4 })).status, 200);
assert.equal(JSON.parse(await readFile(join(dir, 'workspace.prev.json'))).revision, 4);
for (const bad of [{day:'2026-02-30'}, {day:'2026-10-01'}, {done:1}, {taskId:'once',day:'2026-11-04'}, {snapshot:v7}]) {
  assert.equal((await write('PATCH', {...patch, ...bad})).status, 400);
}
const race = await Promise.all(Array.from({ length: 8 }, () => write('PATCH', patch)));
assert.equal(race.filter(r => r.status === 409).length, 7);
const winner = await race.find(r => r.ok).json();
assert.deepEqual(await read(), winner);
assert.deepEqual(winner.snapshot.tasks[0].doneOn, ['2026-11-02', patch.day]);
assert.deepEqual(winner.snapshot.tasks[0].references, v7.tasks[0].references);
assert.deepEqual(winner.snapshot.tasks[1], v7.tasks[1]);
assert.deepEqual(JSON.parse(await readFile(join(dir, 'workspace.prev.json'))).snapshot, v7);
assert.equal((await write('POST', { snapshot: v7, baseRevision: 5 })).status, 409);
assert.equal((await write('DELETE', { baseRevision: 5 })).status, 409);
const uncheck = await (await write('PATCH', {...patch, baseRevision: 6, done: false})).json();
assert.deepEqual(uncheck.snapshot.tasks[0].doneOn, ['2026-11-02']);
const sameBase = await Promise.all([
  write('POST', {snapshot:v7, baseRevision:7}), write('PATCH', {...patch, baseRevision:7})
]);
assert.deepEqual(sameBase.map(r => r.status).sort(), [200, 409]);
const before = await read();
const prevPath = join(dir, 'workspace.prev.json');
await rename(prevPath, prevPath + '.old');
await mkdir(prevPath);
assert.equal((await write('POST', {snapshot:v7, baseRevision:8})).status, 500, 'backup failure must block commit');
assert.deepEqual(await read(), before);
await rename(prevPath, prevPath + '.blocked');
response = await write('DELETE', {baseRevision:8});
assert.equal(response.status, 200);
response = await route.fetch(new Request(endpoint, { method: 'GET' }));
const cleared = await response.json();
assert.equal(cleared.snapshot, null);
assert.equal(cleared.revision, 9);
assert.equal((await write('POST', {snapshot:v7, baseRevision:0})).status, 409);
const legacy = { savedAt: 1, snapshot: {...v7, version: 6} };
await writeFile(join(dir, 'workspace.json'), JSON.stringify(legacy));
assert.equal((await read()).revision, 0);
assert.equal((await write('POST', {snapshot:v7, baseRevision:0})).status, 200);
assert.deepEqual(JSON.parse(await readFile(join(dir, 'workspace.v6.backup.json'))), legacy);
const board = {
  view: {x: -50, y: 12, zoom: 0.75}, today: {x: -100, y: -25, z: 3, pinned: true},
  strokes: [{id: 'ink_a', points: [{x: -25, y: 5}], color: '#456275', width: 4, eraser: false, highlight: true}],
  links: [{id: 'link_a', from: 'a', to: 'b', color: '#34362f', arrow: 'both'}], color: '#456275', width: 4,
};
const v8 = {...v7, version: 8, stickies: [{id: 'a', x: -10}, {id: 'b', y: -12}], board};
assert.equal((await write('POST', {snapshot: {...v8, version: 9}, baseRevision: 1})).status, 400);
assert.equal((await write('POST', {snapshot: v8, baseRevision: 1})).status, 200);
assert.deepEqual(JSON.parse(await readFile(join(dir, 'workspace.v7.backup.json'))).snapshot, v7);
for (const [baseRevision, done] of [[2, true], [3, false]]) {
  const patched = await write('PATCH', {...patch, baseRevision, done});
  assert.equal(patched.status, 200);
  const result = await patched.json();
  assert.deepEqual(await read(), result);
  assert.equal(result.snapshot.version, 8);
  assert.equal(result.snapshot.tasks[0].doneOn.includes(patch.day), done);
  assert.deepEqual(result.snapshot.board, board);
  assert.deepEqual(result.snapshot.stickies, v8.stickies);
}
const future = { ...legacy, snapshot: {...v7, version: 99} };
await writeFile(join(dir, 'workspace.json'), JSON.stringify(future));
assert.equal((await write('PATCH', {...patch, baseRevision:0})).status, 422);
assert.equal((await write('DELETE', {baseRevision:0})).status, 422);
assert.equal((await read()).snapshot.version, 99);

await rm(temp, { recursive: true, force: true });
console.log('PASS | host route stores, reads, clears, backs up on schema change, serves the font and stores note images');
