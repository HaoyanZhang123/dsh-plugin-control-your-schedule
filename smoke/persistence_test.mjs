import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext, Script } from 'node:vm';
import test from 'node:test';

const page = readFileSync(new URL('../assets/paper-os.html', import.meta.url), 'utf8');
const client = readFileSync(new URL('../src/client.src.js', import.meta.url), 'utf8');
test('page scripts including the Host bridge parse together', () => {
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.some(m => m[1].includes('__SCHEDULE_CAPTURE__')));
  for (const [, script] of scripts) new Script(script);
});
function part(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'section: ' + start);
  return source.slice(a, b);
}
const assetId = 'ast_0123456789ab';
const picture = { type: 'image', assetId, dataUrl: 'data:image/png;base64,AA==' };
function imageFixture() {
  const calls = [];
  const original = { nodes: [{ kind: 'note', blocks: [picture] }] };
  const P = {
    NOTE_IMAGE_MAX_BYTES: 4194304, noteAssetId: id => id,
    noteAssets: { url: id => id, put: async () => { throw new Error('disk full'); } },
    storage: { buildExport: () => structuredClone(original) },
  };
  const fetch = async (url, options) => {
    calls.push([url, options]);
    if (url === assetId) return new Response(null, { status: 404 });
    return Response.json({ ok: true, ids: ['ast_ffffffffffff', assetId] });
  };
  runInNewContext(part(page, 'var EXPORT_WARN_BYTES', 'P.downloadFile = function'), {
    P, window: { __SCHEDULE_HOST_MODE__: true }, F: s => s, fetch, atob, Blob, structuredClone,
  });
  return { P, calls, original };
}
test('a missing photo cannot produce an incomplete export', async () => {
  const { P } = imageFixture();
  await assert.rejects(P.exportWorkspaceBundle());
});
test('a failed upload cannot silently remove blocks or replace the workspace', async () => {
  const { P, original } = imageFixture();
  await assert.rejects(P.splitWorkspaceAssets(original));
  assert.deepEqual(original.nodes[0].blocks, [picture]);
});
test('no asset access in read-only mode; even writable pages never blindly delete', async () => {
  const { P, calls } = imageFixture();
  P.storage.blocked = true;
  await P.reclaimNoteAssets();
  assert.equal(calls.length, 0);
  P.storage.blocked = false;
  const result = await P.reclaimNoteAssets();
  assert.equal(result.deleted, 0);
  assert.equal(calls.some(([, opts]) => opts?.method === 'DELETE'), false);
});

function bridgeFixture(post) {
  const calls = [], timers = new Map(), notified = [];
  const bridge = { hostMode: true, revision: 2, lastBody: '', attempts: 0, iframe: null };
  const context = {
    bridge, workspaceCache: {}, notifyRevision: d => notified.push(d), publishSnapshot() {}, showHostError() {},
    invalidateWorkspace() {}, loadWorkspace: async () => ({revision: 99}),
    hostFetch(method, payload) { calls.push(payload); return post(payload, calls.length); },
    setTimeout(fn) { timers.set(fn, fn); return fn; }, clearTimeout(id) { timers.delete(id); },
    PREFIX: 'test:', TextEncoder,
  };
  runInNewContext(part(client, 'function flush(keepalive)', 'function createFrame(snapshot)'), context);
  return { ...context, calls, notified, async tick() {
    const pending = [...timers.values()]; timers.clear(); for (const fn of pending) fn();
    await new Promise(resolve => setImmediate(resolve));
  } };
}
const ok = payload => Response.json({ ok: true, savedAt: 10, revision: payload.baseRevision + 1 });
test('transient POST failure retries identical body with the same revision', async () => {
  const f = bridgeFixture((payload, n) => Promise.resolve(n === 1 ? new Response(null, {status: 503}) : ok(payload)));
  f.queueSave({ text: 'a' }); await f.tick(); await f.tick();
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[0], f.calls[1]);
  assert.equal(f.bridge.revision, 3);
});
test('one in-flight write; the latest queued edit wins', async () => {
  let done;
  const f = bridgeFixture((payload, n) => n > 1 ? Promise.resolve(ok(payload)) : new Promise(resolve => { done = () => resolve(ok(payload)); }));
  f.queueSave({ text: 'a' }); await f.tick();
  f.queueSave({ text: 'b' }); f.queueSave({ text: 'c' }); await f.tick();
  assert.equal(f.calls.length, 1);
  done(); await f.tick(); await f.tick();
  assert.deepEqual(f.calls.map(p => [p.snapshot.text, p.baseRevision]), [['a', 2], ['c', 3]]);
});
test('409 never rebases a stale full snapshot on the winning revision', async () => {
  const f = bridgeFixture(async () => new Response(null, { status: 409 }));
  f.queueSave({ text: 'a' }); await f.tick(); f.queueSave({ text: 'b' }); await f.tick();
  assert.equal(f.calls.length, 1);
  assert.equal(f.bridge.revision, 2);
});
test('unmount asks for the final snapshot before releasing the listener', () => {
  const cleanup = part(client, 'bridge.disposed = true;', '}, []);');
  assert.match(cleanup, /requestFinalSnapshot\([\s\S]*removeEventListener\('message'/);
});

const SCHEMA = 8;
function storageFixture({ host, local, journal, revision = 3 }) {
  const entries = new Map([['local', JSON.stringify(local)], ['recovery', JSON.stringify(journal)]]);
  const window = { __SCHEDULE_HOST_MODE__: true, __SCHEDULE_HOST_SNAPSHOT__: host, __SCHEDULE_HOST_REVISION__: revision,
    localStorage: { getItem: k => entries.get(k), setItem: (k,v) => entries.set(k,v), removeItem: k => entries.delete(k) } };
  const context = { window, LS_KEY: 'local', JOURNAL_KEY: 'recovery', setTimeout, clearTimeout,
    P: { schemaVersion: SCHEMA, ingestWorkspace: snapshot => ({ ok: snapshot.version === SCHEMA, snapshot }) } };
  runInNewContext(part(page, 'var db = null;', 'P.validateWorkspace = validateWorkspace;'), context);
  return { storage: context.Storage, entries };
}
test('host revision beats stale journal and cache clocks; only newer edits with matching base recover', async () => {
  const snap = t => ({ version: SCHEMA, meta: { updatedAt: t } });
  for (const [baseRevision, at, expected] of [[2, 400, 5], [3, 2, 5], [3, 5, 5], [3, 6, 6], [undefined, 900, 5]]) {
    const { storage } = storageFixture({host: snap(5), local: snap(800), journal: {at: 2000, snapshot: snap(at), baseRevision}});
    assert.equal((await storage.init()).meta.updatedAt, expected);
    assert.equal(storage.loadedFromJournal, expected === 6);
  }
  const { storage } = storageFixture({host: null, local: snap(800), journal: {snapshot: snap(900), baseRevision: 2}});
  assert.equal(await storage.init(), null, 'a clear tombstone must not resurrect browser data');
  const future = storageFixture({host: {version: SCHEMA + 1}, local: snap(800), journal: {snapshot:snap(900), baseRevision: 3}});
  assert.equal((await future.storage.init()).version, SCHEMA + 1);
});
test('only the matching Host ACK clears the journal and marks data as saved', async () => {
  const host = {version: SCHEMA, meta: {updatedAt: 1}};
  const { storage, entries } = storageFixture({host});
  await storage.init(); storage.begin(1);
  storage.capture = () => ({...host, meta: {updatedAt: 3}});
  storage.sendHost = () => {};
  storage.touch(); await storage.flush();
  assert.equal(storage.getDataStatus().phase, 'saving');
  storage.hostStatus({phase: 'error', generation: 1});
  assert.equal(storage.getDataStatus().phase, 'error');
  assert.ok(entries.get('recovery'));
  storage.touch(); await storage.flush();
  storage.hostStatus({phase:'saved', generation: 1, revision: 4});
  assert.equal(JSON.parse(entries.get('recovery')).baseRevision, 4);
  storage.hostStatus({phase:'saved', generation: 2, revision: 5});
  assert.equal(storage.getDataStatus().phase, 'saved');
  assert.equal(entries.has('recovery'), false);
});
