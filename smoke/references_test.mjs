#!/usr/bin/env node
// Exercise the shipped model and validator in memory, never boot the desk or open storage.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../assets/paper-os.html', import.meta.url), 'utf8');
function between(start, stop) {
  const begin = page.indexOf(start);
  const end = page.indexOf(stop, begin + start.length);
  assert.ok(begin >= 0 && end > begin, `${start} ... ${stop}`);
  return page.slice(begin, end);
}
const scope = {};
const model = between('/* ===== src/js/core.js', '/* ---------------- IndexedDB plumbing');
new Function('window', model + '\nP.ingestWorkspace = ingestWorkspace; })();')(scope);
const P = scope.PaperOS;
const db = P.data;

/* Native Glow stores coordinates again: legacy all-default cards are spread once,
   while any real coordinate (including an intentional overlap) is left untouched. */
const legacyModern = {
  format: 'paper-os/workspace', version: P.schemaVersion,
  prefs: { skin: 'modern' }, meta: {}, nodes: [], tasks: [], prompts: [],
  stickies: [
    { id: 'glow-a', text: 'a', x: 26, y: 26, z: 1, createdAt: 1, updatedAt: 1 },
    { id: 'glow-b', text: 'b', x: 26, y: 26, z: 2, createdAt: 2, updatedAt: 2 },
  ],
};
const spread = P.ingestWorkspace(legacyModern);
assert.ok(spread.ok, spread.error);
const coords = (snap) => snap.stickies.map((one) => [one.x, one.y]);
assert.notDeepEqual(...coords(spread.snapshot));
assert.deepEqual(coords(legacyModern), [[26, 26], [26, 26]]);
assert.equal(spread.snapshot.meta.freeStickyLayout, true);
assert.deepEqual(coords(P.ingestWorkspace({...legacyModern, meta: spread.snapshot.meta}).snapshot), coords(legacyModern));
assert.deepEqual(coords(P.ingestWorkspace({...legacyModern, prefs: {skin: 'classic'}}).snapshot), coords(legacyModern));
const placed = {
  ...legacyModern,
  stickies: legacyModern.stickies.map((one, index) => ({ ...one, x: 26 + index * 77, y: 26 + index * 33 })),
};
const preserved = P.ingestWorkspace(placed);
assert.deepEqual(coords(preserved.snapshot), [[26, 26], [103, 59]]);
console.log('PASS | Native Glow: spread only legacy defaults, keep overlap and Classic coordinates');
const ws = { type: 'workspace', workspaceId: 'w', label: 'Project' };
const session = { type: 'session', workspaceId: 'w', sessionId: 's', label: 'Planning' };
const day = '2026-10-16';
const sticky = db.createSticky({ text: '- [x] done', mode: 'list', references: [ws] });
const task = db.addTask(day, 'hello', { references: [session], repeat: 'daily' });
const note = db.createNote({ parentId: null, references: [ws], blocks: [
  { type: 'text', text: 'See ' }, { type: 'reference', ref: session }
] });
assert.equal(note.content, 'See @Planning');
assert.deepEqual(note.references, [session, ws]);
assert.equal(db.searchNotes('project')[0].id, note.id);
assert.equal(db.searchNotes('planning')[0].id, note.id);
db.updateSticky(sticky.id, { references: [session, session] });
assert.equal(db.listStickies()[0].text, '- [x] done');
assert.deepEqual(db.listStickies()[0].references, [session]);
assert.equal(db.projectTasks(day).length, 1);
db.setTaskDone(task.id, day, true);
db.updateTask(task.id, { references: [ws] });
assert.deepEqual(db.projectTasks(day)[0].references, [ws]);
assert.deepEqual(db.getTask(task.id).doneOn, [day]);
const snapshot = db.snapshotData();
snapshot.nodes[0].content = 'forged';
snapshot.stickies[0].references.push({ type: 'url', url: 'ignored' });
snapshot.tasks[0].references[0].url = 'ignored';
const ingested = P.ingestWorkspace(snapshot);
assert.ok(ingested.ok, ingested.error);
db.hydrate(ingested.snapshot);
assert.equal(db.getNode(note.id).content, 'See @Planning');
assert.deepEqual(db.getNode(note.id).references, [session, ws]);
assert.deepEqual(db.listStickies()[0].references, [session]);
assert.deepEqual(db.getTask(task.id).references, [ws]);
assert.deepEqual(db.updateNode(note.id, { blocks: [] }).references, [ws]);
assert.deepEqual(db.updateNode(note.id, { references: [] }).references, []);
assert.deepEqual(db.restoreTask(db.deleteTask(task.id)).references, [ws]);
db.updateSticky(sticky.id, { text: '' });
db.deleteSticky(sticky.id);
assert.deepEqual(db.restoreSticky(sticky.id).references, [session]);

const { mentionAt, pickerAction, pickerState, pickerRows, PICKER_BATCH } = new Function(
  between('/* @mention-begin */', '/* @mention-end */') +
  '\nreturn {mentionAt, pickerAction, pickerState, pickerRows, PICKER_BATCH};')();
// Replay composition notifications through the real binding without rendering UI.
const bind = new Function('token', 'show', 'active', 'composingKey',
  'const composingFields = new WeakSet();\n' + between('  function bind(field, opts, host)', "  window.addEventListener('paper-catalog'") + '\nreturn bind;');
const input = new EventTarget();
let committed = '';
let current = '@';
const menu = {field: input, setTrigger(next) { committed = next.query; }, close() { assert.fail('IME closed the picker'); }};
const guard = new Function(between('/* @mention-begin */', '/* @mention-end */') + '\nreturn composingKey;')();
bind(() => mentionAt(current, current.length), () => assert.fail('picker recreated'), menu, guard)(input, {});
input.dispatchEvent(new Event('compositionstart'));
current = '@jin';
input.dispatchEvent(new Event('input'));
assert.equal(committed, '');
current = '@进';
input.dispatchEvent(new Event('compositionend'));
assert.equal(committed, '进');
current = '@进度';
input.dispatchEvent(new Event('input'));
assert.equal(committed, '进度');
for (const text of ['@', '正文@', '（@', 'one @', '\n@']) assert.equal(mentionAt(text, text.length).query, '');
for (const text of ['a@', 'user.name+foo@example', 'x@@', '@two words', 'no token']) assert.equal(mentionAt(text, text.length), null);
assert.deepEqual(mentionAt('one @ab tail', 7), {start: 4, end: 7, query: 'ab'});
const data = [{ workspaceId: 'one', title: 'Alpha', sessions: [
  { sessionId: 's0', title: '进度', archived: true }, { sessionId: 's1', title: '工作进度' }
] }, { workspaceId: 'two', title: 'Beta', sessions: [{ sessionId: 's2', title: '进度表' }] }];
const zero = pickerState('Al');
const expandable = { expandable: true };
assert.equal(pickerAction({ key: 'ArrowRight' }, false, null, expandable), 'run');
assert.equal(pickerAction({ key: 'ArrowRight' }, false, null, {}), 'close');
zero.enter('one');
assert.equal(zero.query, '');
assert.equal(pickerRows(data, data[0], zero.query).next().value.kind, 'workspace');
for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
  assert.equal(pickerAction({ key: 'Enter', ...ime }, false, zero.workspace, expandable), 'ignore');
}
assert.equal(pickerAction({ key: 'Enter' }, true, zero.workspace, expandable), 'ignore');
zero.update(mentionAt('@Al进度', 5).query);
assert.equal(zero.workspace, 'one');
assert.equal(zero.query, '进度');
const matches = Array.from(pickerRows(data, data[0], zero.query));
assert.equal(matches.length, 1);
assert.equal(matches[0].session.sessionId, 's1');
assert.equal(pickerAction({ key: 'Enter' }, false, zero.workspace, matches[0]), 'run');
assert.equal(pickerAction({ key: 'ArrowLeft' }, false, zero.workspace, matches[0]), 'back');
zero.enter(null);
assert.equal(zero.query, 'Al进度');
assert.equal(zero.workspace, null);
assert.equal(Array.from(pickerRows(data, data[0], 'no match')).length, 0);
const many = { ...data[0], sessions: Array.from({length: 5000}, (_, i) => ({sessionId: `s${i}`, title: `Task ${i}`})) };
const batches = pickerRows([many], many, 'Task');
assert.ok(PICKER_BATCH <= 50);
for (let i = 0; i <= PICKER_BATCH; ++i) assert.equal(batches.next().value.session.sessionId, `s${i}`);
assert.equal(pickerRows([many], many, 'Task 4999').next().value.session.sessionId, 's4999');
assert.ok(page.includes('P.mentions.chips(tags, next, null, options.change)'));
assert.ok(page.includes('P.mentions.chips(refs.draft, next, null, updateDraft)'));
assert.ok(page.includes('if (draft) link.setAttribute(\'role\', \'note\');'));
assert.ok(page.includes('if (confirmingInput || P.mentions.composing(refs.taskInput, event)) return;'));
console.log('PASS | references: CRUD, round trip, projection, undo, triggers, IME, keyboard, drill-down, paging and draft links');
