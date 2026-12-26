import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-plugin-control-your-schedule';
export const inject = ['connection'];

const ROUTE = '/api/control-your-schedule/workspace';
const FONT_ROUTE = '/api/control-your-schedule/font';
const ASSET_ROUTE = '/api/control-your-schedule/assets';
const MAX_BYTES = 32 * 1024 * 1024;

/* Note images live next to the workspace file, not inside it. A 4 MB photo is
   5.3 MB once base64-encoded, and the snapshot is rewritten in full every
   420 ms while typing — inlining images would make every keystroke move
   megabytes and would blow the ~5 MB localStorage recovery journal. The
   snapshot therefore stores only an id; the bytes live here. */
const ASSET_ID = /^ast_[a-z0-9]{8,32}$/;
const ASSET_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_ASSET_BYTES = 4 * 1024 * 1024;
const ASSET_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function assetsDir() {
  return join(dshHome(), 'control-your-schedule', 'assets');
}

/* The id is the only caller-controlled part of the path, and it reaches the
   filesystem: validate it before any join, never after. */
function assetPaths(id) {
  if (typeof id !== 'string' || !ASSET_ID.test(id)) return null;
  const dir = assetsDir();
  return { bin: join(dir, id + '.bin'), meta: join(dir, id + '.json') };
}

/* The desk lives in a same-origin srcdoc iframe, so the bundled handwriting
   font is served from here instead of being inlined into the page bundle. */
const FONT_FILE = join(dirname(fileURLToPath(import.meta.url)), 'assets', 'fonts', 'lxgw-wenkai-hand.woff2');

function dshHome() {
  const override = process.env.DSH_HOME;
  if (typeof override === 'string' && override.trim() !== '') return override.trim();
  return join(homedir(), '.dsh');
}

function workspaceFile() {
  return join(dshHome(), 'control-your-schedule', 'workspace.json');
}

function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'cache-control': 'no-store' },
  });
}

async function readWorkspace() {
  try {
    const text = await readFile(workspaceFile(), 'utf8');
    const parsed = JSON.parse(text);
    if (!parsed || (parsed.snapshot !== null && typeof parsed.snapshot !== 'object') ||
        (parsed.revision !== undefined && !validBaseRevision(parsed.revision))) {
      throw new Error('invalid workspace record');
    }
    return { ...parsed, revision: parsed.revision ?? 0, savedAt: parsed.savedAt ?? null };
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function renameWithRetry(from, to) {
  const delays = [0, 20, 60, 140, 300];
  let last;
  for (const delay of delays) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      await rename(from, to);
      return;
    } catch (error) {
      last = error;
      if (!error || !['EACCES', 'EBUSY', 'EPERM'].includes(error.code)) break;
    }
  }
  throw last;
}

async function atomicWrite(file, text) {
  const temp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
  try {
    await writeFile(temp, text, 'utf8');
    await renameWithRetry(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

// A failed backup aborts the mutation, including clear. A tombstone carries the
// next revision across a clear/restart so a stale tab cannot resurrect old data.
async function writeWorkspace(snapshot, previous) {
  const file = workspaceFile();
  const dir = dirname(file);
  await mkdir(dir, { recursive: true });
  if (previous?.snapshot) {
    const text = await readFile(file, 'utf8');
    const version = previous.snapshot.version;
    if (snapshot && version !== snapshot.version) {
      const backup = join(dir, `workspace.v${version}.backup.json`);
      try {
        const existing = JSON.parse(await readFile(backup, 'utf8'));
        if (existing?.snapshot?.version !== version) throw new Error('invalid schema backup');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await atomicWrite(backup, text);
      }
    }
    await atomicWrite(join(dir, 'workspace.prev.json'), text);
  }
  const saved = { revision: (previous?.revision ?? 0) + 1, savedAt: Date.now() };
  await atomicWrite(file, JSON.stringify({ ...saved, snapshot }));
  return saved;
}

/* Every compare-and-swap operation runs through this queue. The file rename is
   atomic, but a read/compare/write pair is not; serialising here prevents two
   concurrent Host requests from both accepting the same baseRevision. */
let workspaceQueue = Promise.resolve();
function withWorkspaceLock(operation) {
  const next = workspaceQueue.then(operation, operation);
  workspaceQueue = next.catch(() => {});
  return next;
}

function validBaseRevision(value) {
  return Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;
}

function dayKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function patchTaskDay(snapshot, taskId, day, done) {
  if (!snapshot || !Array.isArray(snapshot.tasks) || typeof taskId !== 'string' || !taskId.trim()) return null;
  const key = dayKey(day);
  if (!key || typeof done !== 'boolean') return null;
  const matches = snapshot.tasks.filter((candidate) => candidate?.id === taskId);
  const task = matches[0];
  if (matches.length !== 1 || !dayKey(task.date) || !Array.isArray(task.doneOn)) return null;
  if (task.repeat === 'daily') {
    if (key < task.date || (task.resolvedAt > 0 && !task.doneOn.includes(key))) return null;
  } else if (task.repeat !== 'once' || task.date !== key) return null;
  if (done && !task.doneOn.includes(key)) task.doneOn.push(key);
  if (!done) task.doneOn = task.doneOn.filter((item) => item !== key);
  task.doneOn.sort();
  task.updatedAt = Date.now();
  if (snapshot.meta) snapshot.meta.updatedAt = task.updatedAt;
  return snapshot;
}

function validSnapshot(snapshot) {
  return !!snapshot
    && typeof snapshot === 'object'
    && snapshot.format === 'paper-os/workspace'
    && Number.isSafeInteger(snapshot.version) && snapshot.version >= 1 && snapshot.version <= 7
    && Array.isArray(snapshot.nodes) && Array.isArray(snapshot.tasks) && Array.isArray(snapshot.stickies);
}

export function apply(ctx) {
  const register = ctx.connection && ctx.connection.fetch && ctx.connection.fetch.register;
  if (typeof register !== 'function') {
    console.warn('control-your-schedule: connection.fetch is unavailable; host persistence disabled');
    return;
  }

  ctx.effect(() => register({
    path: FONT_ROUTE,
    methods: ['GET'],
    fetch: async () => {
      try {
        const bytes = await readFile(FONT_FILE);
        return new Response(bytes, {
          status: 200,
          headers: {
            'content-type': 'font/woff2',
            'content-length': String(bytes.byteLength),
            // Immutable per version: the filename is stable, so revalidate cheaply.
            'cache-control': 'public, max-age=604800',
          },
        });
      } catch (error) {
        // Missing font is a cosmetic fallback (system Kai), never a hard failure.
        return new Response('font unavailable', { status: 404, headers: { 'cache-control': 'no-store' } });
      }
    },
  }), 'control-your-schedule: bundled handwriting font');

  ctx.effect(() => register({
    path: ASSET_ROUTE,
    methods: ['GET', 'PUT', 'DELETE'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const url = new URL(request.url);
        // `?id=` (present but empty) is a bad request, not a listing request:
        // collapsing the two would make a malformed caller look successful.
        const hasId = url.searchParams.has('id');
        const id = url.searchParams.get('id');
        if (request.method === 'GET' && !hasId) {
          // The page needs the stored id set to reclaim orphans after a crash;
          // it never needs the bytes for that.
          let names = [];
          try { names = await readdir(assetsDir()); } catch (error) { names = []; }
          const ids = names
            .filter((name) => name.endsWith('.bin'))
            .map((name) => name.slice(0, -4))
            .filter((candidate) => ASSET_ID.test(candidate));
          return json({ ok: true, ids });
        }
        const paths = assetPaths(id);
        if (!paths) return json({ ok: false, error: 'invalid asset id' }, 400);

        if (request.method === 'GET') {
          let sidecar = null;
          try { sidecar = JSON.parse(await readFile(paths.meta, 'utf8')); } catch (error) { sidecar = null; }
          let bytes;
          try { bytes = await readFile(paths.bin); } catch (error) {
            return json({ ok: false, error: 'asset not found' }, 404);
          }
          const mime = sidecar && ASSET_MIME.includes(sidecar.mime) ? sidecar.mime : 'application/octet-stream';
          return new Response(bytes, {
            status: 200,
            headers: {
              'content-type': mime,
              'content-length': String(bytes.byteLength),
              // Assets are immutable per id: a new upload gets a new id.
              'cache-control': 'private, max-age=31536000, immutable',
            },
          });
        }

        if (request.method === 'DELETE') {
          await rm(paths.bin, { force: true });
          await rm(paths.meta, { force: true });
          return json({ ok: true, deleted: true });
        }

        if (request.method === 'PUT') {
          const mime = String(request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          if (!ASSET_MIME.includes(mime)) return json({ ok: false, error: 'unsupported image type' }, 415);
          const buffer = Buffer.from(await request.arrayBuffer());
          if (!buffer.byteLength) return json({ ok: false, error: 'empty asset' }, 400);
          if (buffer.byteLength > MAX_ASSET_BYTES) return json({ ok: false, error: 'asset is too large' }, 413);
          await mkdir(assetsDir(), { recursive: true });
          const temp = paths.bin + '.' + process.pid + '.tmp';
          await writeFile(temp, buffer);
          await renameWithRetry(temp, paths.bin);
          const width = Number(request.headers.get('x-asset-width'));
          const height = Number(request.headers.get('x-asset-height'));
          await writeFile(paths.meta, JSON.stringify({
            mime,
            bytes: buffer.byteLength,
            w: Number.isFinite(width) ? Math.round(width) : 0,
            h: Number.isFinite(height) ? Math.round(height) : 0,
            createdAt: Date.now(),
          }), 'utf8');
          return json({ ok: true, id, bytes: buffer.byteLength, mime });
        }
        return json({ ok: false, error: 'method not allowed' }, 405);
      } catch (error) {
        const message = error && error.message ? error.message : 'asset storage failed';
        console.warn('control-your-schedule: asset route failed:', message);
        return json({ ok: false, error: message }, 500);
      }
    },
  }), 'control-your-schedule: note image assets');

  ctx.effect(() => register({
    path: ROUTE,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        if (request.method === 'GET') {
          const record = await withWorkspaceLock(readWorkspace);
          return json({
            ok: true,
            snapshot: record ? record.snapshot : null,
            savedAt: record ? record.savedAt : null,
            revision: record?.revision ?? 0,
          });
        }
        if (['DELETE', 'POST', 'PATCH'].includes(request.method)) {
          const text = await request.text();
          if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
            return json({ ok: false, error: 'workspace is too large' }, 413);
          }
          let body;
          try {
            body = JSON.parse(text);
          } catch (error) {
            return json({ ok: false, error: 'invalid json' }, 400);
          }
          if (!validBaseRevision(body?.baseRevision)) return json({ ok: false, error: 'invalid baseRevision' }, 400);
          return await withWorkspaceLock(async () => {
            const current = await readWorkspace();
            const currentRevision = current?.revision ?? 0;
            if (body.baseRevision !== currentRevision) {
              return json({ ok: false, error: 'workspace revision conflict', revision: currentRevision }, 409);
            }
            if (current?.snapshot && !validSnapshot(current.snapshot)) {
              return json({ ok: false, error: 'stored workspace is read-only' }, 422);
            }
            if (request.method === 'DELETE') {
              return json({ ok: true, cleared: true, ...await writeWorkspace(null, current) });
            }
            let snapshot = body.snapshot;
            if (request.method === 'PATCH') {
              if (body.snapshot !== undefined) return json({ ok: false, error: 'snapshot is not accepted for PATCH' }, 400);
              snapshot = current?.snapshot;
              snapshot = patchTaskDay(snapshot, body.taskId, body.day, body.done);
              if (!snapshot) return json({ ok: false, error: 'invalid task patch' }, 400);
            } else if (!validSnapshot(snapshot)) {
              return json({ ok: false, error: 'invalid workspace snapshot' }, 400);
            }
            const { revision, savedAt } = await writeWorkspace(snapshot, current);
            return request.method === 'PATCH'
              ? json({ ok: true, snapshot, revision, savedAt })
              : json({ ok: true, revision, savedAt });
          });
        }
        return json({ ok: false, error: 'method not allowed' }, 405);
      } catch (error) {
        const message = error && error.message ? error.message : 'workspace storage failed';
        console.warn('control-your-schedule: workspace route failed:', message);
        return json({ ok: false, error: message }, 500);
      }
    },
  }), 'control-your-schedule: workspace persistence route');
}
