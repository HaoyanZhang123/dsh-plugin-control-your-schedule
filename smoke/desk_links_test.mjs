#!/usr/bin/env node
/** Exercise real Client link helpers without a browser, a DSH profile or user data. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../src/client.src.js', import.meta.url), 'utf8');
const between = (a, b) => {
  const start = src.indexOf(a);
  const end = src.indexOf(b, start + a.length);
  assert.ok(start >= 0 && end > start);
  return src.slice(start, end);
};
const actions = [];
const frame = { contentWindow: {
  postMessage(message, origin) { actions.push({ message, origin }); },
} };
const state = vm.createContext({
  PREFIX: 'test:', PANEL_ID: 'paper-os', uiLang: 'zh',
  window: { location: { origin: 'https://example.invalid' }, confirm: () => false },
  flushDeskBeforeNavigation: async () => { actions.push('flush'); return true; },
  acceptDeskPatch: data => actions.push(data),
  panelSelector: id => actions.push(id),
});
vm.runInContext(between('/* @dictionary-begin */', '/* @dictionary-end */') +
  between('function openDesk(', '/* @desk-links-end */'), state);
const plain = obj => JSON.parse(JSON.stringify(obj));
const workspaces = { items: [
  { workspaceId: 'a', title: 'A', path: 'private', sessionIds: ['s1', 's2', 'missing', 'arch', 'child', 'side', 'blank'] },
  { workspaceId: 'b', title: 'B', sessionIds: [] },
], archivedSessionIds: ['arch'] };
const byId = {
  s1: { title: 'One', updatedAt: 1 }, s2: { title: 'Two', updatedAt: 2, cwd: 'private' },
  arch: { title: 'Archived', updatedAt: 9 }, child: { origin: 'subagent' }, side: { origin: 'side' }, blank: { blank: true },
};
const catalog = state.deskCatalogFromProps(workspaces, byId);
assert.deepEqual(plain(catalog[0]), { workspaceId: 'a', title: 'A', sessions: [
  { sessionId: 's2', title: 'Two', archived: false },
  { sessionId: 's1', title: 'One', archived: false },
  { sessionId: 'arch', title: 'Archived', archived: true },
] });
assert.equal(state.workspaceIdForSession(workspaces, 's1'), 'a');
assert.equal(state.workspaceIdForSession(workspaces, 'orphan'), '');
assert.equal(state.deskCatalogFromProps({ ...workspaces, phase: 'pending' }, byId), null);
assert.equal(state.deskCatalogFromProps({ ...workspaces, state: 'error' }, byId), null);
assert.deepEqual(plain(state.deskCatalogFromProps({ items: [] }, byId)), []);
assert.equal(state.localDay(new Date(2025, 0, 2, 0, 1)), '2025-01-02');
const workspace = { type: 'workspace', workspaceId: 'a', label: 'A' };
const session = { type: 'session', workspaceId: 'a', sessionId: 's1', label: 'One' };
const today = '2025-01-02';
const task = { id: 'task', title: 'Buy ink', date: '2025-01-01', references: [workspace, session] };
const snapshot = {
  tasks: [task, { ...task, id: 'done', doneOn: [task.date] },
    { ...task, id: 'daily', repeat: 'daily', doneOn: [today] },
    { ...task, id: 'future', repeat: 'daily', date: '2025-02-03' }, { ...task, resolvedAt: 1 }],
  stickies: [{ id: 'st', text: 'Read', references: [workspace] }, { id: 'trash', references: [session], trashedAt: 1 }],
  nodes: [{ id: 'note', kind: 'note', name: 'Draft', references: [session] },
    { id: 'drawing', kind: 'drawing', references: [session] }],
};
const rows = state.contentReferenceRows(snapshot, 's1', 'a', today);
assert.deepEqual(plain(rows.map(row => [row.id, row.type, row.label])), [
  ['task', 'session', 'Buy ink'], ['daily', 'session', 'Buy ink'], ['st', 'workspace', 'Read'], ['note', 'session', 'Draft'],
]);
assert.equal(rows[1].day, today);
assert.equal(rows[1].done, true);
assert.equal(state.contentReferenceRows(snapshot, 's1', 'b', today).length, 0);
assert.ok(state.contentReferenceRows(snapshot, 's1', 'a', today, 'done').some(row => row.id === 'done'));
assert.equal(state.locationFor({ appId: 'settings', id: 'x' }), null);
state.deskApi = { frame: () => frame };
state.uiWorkspaceService = { openSession: id => actions.push(id), openWorkspace: id => actions.push(id) };
const navigate = ref => state.navigateReference(ref, rows[0], { current: catalog }, frame);
await navigate(workspace);
assert.deepEqual(actions.splice(0), ['flush', 's2']);
state.deskReady(frame, catalog);
state.sendCatalog(catalog);
state.deskReady(frame, catalog);
assert.deepEqual(actions.map(a => a.message.type), ['test:catalog', 'test:locate', 'test:catalog']);
assert.equal(actions[0].origin, state.window.location.origin);
assert.deepEqual(plain(actions[1].message.target), { appId: 'calendar', id: 'task', day: task.date });
actions.length = 0;
await navigate(session);
assert.deepEqual(actions.splice(0), ['flush', 's1']);
await assert.rejects(navigate({ ...session, sessionId: 'arch' }), /归档/);
await assert.rejects(navigate({ ...session, workspaceId: 'b' }), /不可用/);
await navigate({ ...workspace, workspaceId: 'b' });
assert.deepEqual(actions.splice(0), ['flush', 'flush', 'flush']);
state.window.confirm = () => true;
await navigate({ ...workspace, workspaceId: 'b' });
assert.deepEqual(actions.splice(0), ['flush', 'b']);
state.flushDeskBeforeNavigation = async () => false;
await assert.rejects(navigate(session), /保存/);
assert.equal(actions.length, 0);
state.deskApi = null;
state.openDesk('notes', rows[3]);
assert.equal(actions.pop(), 'paper-os');
assert.deepEqual(plain(state.pendingLocateTarget), { appId: 'notes', id: 'note' });
state.flushDeskBeforeNavigation = async () => true;
const result = { ok: true, snapshot, revision: 8, savedAt: 1 };
state.hostFetch = async (verb, body) => {
  assert.equal(verb, 'PATCH');
  actions.push(plain(body));
  return { ok: true, json: () => result };
};
await state.patchTaskDone(rows[0], 7);
assert.deepEqual(actions.splice(0), [{ taskId: 'task', done: true, day: task.date, baseRevision: 7 }, result]);
await state.patchTaskDone(rows[1], 8);
assert.equal(actions[0].done, false);
actions.length = 0;
state.hostFetch = async () => ({ status: 409 });
await assert.rejects(state.patchTaskDone(rows[0], 7), /conflict/);
assert.equal(actions.length, 0);
let notifications = 0;
const stop = state.subscribeDeskRevision(() => ++notifications);
state.notifyDeskRevision(result);
assert.equal(state.readDeskRecord().snapshot, snapshot);
stop();
state.notifyDeskRevision({ snapshot: null, revision: 9 });
assert.equal(state.readDeskRecord().snapshot, null);
assert.equal(notifications, 1);
console.log('PASS | DSH catalog, grouping, local-day projection, safe navigation, return, PATCH/undo, conflicts and subscription cleanup');
