#!/usr/bin/env node
// Run the actual workspace pipeline without booting the desk or opening storage.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../assets/paper-os.html', import.meta.url), 'utf8');
const start = page.indexOf('/* ===== src/js/core.js');
const end = page.indexOf('/* ===== src/js/wm.js');
assert.ok(start !== -1 && end > start);
const scope = { addEventListener() {} };
new Function('window', 'document', page.slice(start, end))(scope, scope);
const P = scope.PaperOS;
const db = P.data;
const limits = db.boardLimits;
const exported = () => JSON.parse(P.storage.exportJSON());
function reload() {
  const snapshot = exported();
  const result = P.ingestWorkspace(snapshot);
  assert.ok(result.ok, result.error);
  db.hydrate(result.snapshot);
  assert.deepEqual(db.getBoard(), snapshot.board);
  assert.deepEqual(exported().board, snapshot.board);
}

const legacy = { ...exported(), version: 7 };
delete legacy.board;
const migrated = P.ingestWorkspace(legacy);
assert.ok(migrated.ok && migrated.migrated && migrated.migratedFrom === 7);
assert.deepEqual(migrated.snapshot.board, P.emptyBoard());
db.hydrate(migrated.snapshot);
const a = db.createSticky({ text: 'A', x: -1000000, y: -22 });
const b = db.createSticky({ text: 'B' });
db.updateSticky(b.id, { x: -35.5, y: 1000000 });
const ink = { id: P.util.uid('ink'), points: [{x: -1000000, y: 0.25}, {x: 7, y: 1000000}],
  color: '#b96f50', width: 64, eraser: false, highlight: true };
const link = { id: P.util.uid('link'), from: a.id, to: b.id, color: '#34362f', arrow: 'both' };
const today = { x: -5, y: -8, z: 7, pinned: true };
const view = { x: -4000000, y: 4000000, zoom: 0.25 };
const board = { strokes: [ink, {...ink, id: P.util.uid('ink'), eraser: true, highlight: false}],
  links: [link], today, view, color: '#9b5b62', width: 1 };
const events = [];
db.subscribe(event => events.push(event.type));
const input = structuredClone(board);
assert.deepEqual(db.updateBoard(input), board);
input.strokes[0].points[0].x++;
assert.deepEqual(db.getBoard(), board);
assert.deepEqual(events, ['board']);
const initial = db.getBoard();
assert.equal(db.snapshotData().board, initial);
assert.throws(() => { initial.strokes[0].points[0].x++; }, TypeError);
assert.equal(db.updateBoard({view: {...view, zoom: 3}}).strokes, initial.strokes);
assert.equal(db.getBoard().links, initial.links);
assert.equal(db.updateBoard({strokes: [...initial.strokes]}).strokes[0], initial.strokes[0]);
assert.equal(db.raiseSticky(a.id).z, today.z + 1);
reload();
assert.deepEqual(db.listActiveStickies().map(s => [s.x, s.y]), [[-1000000, -22], [-35.5, 1000000]]);
const task = db.addTask('2026-11-03', 'Task', { repeat: 'daily' });
const beforeTask = db.getBoard();
db.setTaskDone(task.id, '2026-11-03', true);
db.updateTask(task.id, { title: 'Edited' });
assert.equal(db.getBoard(), beforeTask);
reload();
assert.deepEqual(db.getBoard(), beforeTask);
console.log('PASS | v7 ingest → v8 export, immutable ink, negative coordinates, task updates, reload');

const before = db.getBoard();
const count = events.length;
const valid = exported();
const manyPoints = Array(limits.strokePoints).fill({ x: 0, y: 0 });
const long = Array.from({length: limits.points / limits.strokePoints}, (_, i) => ({...ink, id: `ink_${i}`, points: manyPoints}));
for (const patch of [
  {view: {...view, x: Infinity}}, {view: {...view, zoom: 3.1}}, {today: {...today, pinned: 'true'}},
  {today: {...today, x: -1000001}}, {color: 'red'}, {width: 65}, {width: 0},
  {links: [link, link]}, {links: [{...link, arrow: 'start'}]}, {links: [{...link, to: a.id}]},
  {links: [{...link, from: 'missing'}]}, {links: [{...link, color: '#ffffff'}]},
  {links: Array.from({length: limits.links + 1}, (_, i) => ({...link, id: `link_${i}`}))},
  {strokes: Array.from({length: limits.strokes + 1}, (_, i) => ({...ink, id: `ink_${i}`}))},
  {strokes: [ink, ink]}, {strokes: [{...ink, id: '<script>'}]}, {strokes: [{...ink, points: []}]},
  {strokes: [{...ink, points: [{x: NaN, y: 0}]}]}, {strokes: [{...ink, width: '4'}]},
  {strokes: [{...ink, points: [...manyPoints, ...ink.points]}]}, {strokes: [...long, ink]},
]) {
  assert.equal(db.updateBoard(patch), null);
  const bad = P.ingestWorkspace({...valid, board: {...valid.board, ...patch}});
  assert.ok(!bad.ok && bad.error && !bad.snapshot);
}
assert.equal(db.getBoard(), before);
assert.equal(db.updateBoard({unknown: 1}), null);
assert.equal(events.length, count);
assert.equal(db.updateBoard({strokes: long}).strokes.length, long.length);
assert.equal(db.updateBoard({today: null, strokes: []}).today, null);
console.log('PASS | invalid or oversized boards rejected atomically; exact point limit accepted');

db.deleteSticky(a.id);
db.deleteSticky(b.id);
reload();
assert.equal(db.listStickies().length, 0);
db.restoreSticky(b.id);
db.restoreSticky(a.id);
assert.deepEqual(db.getBoard().links, [link]);
db.purgeSticky(b.id);
assert.deepEqual(db.getBoard().links, []);
for (const item of [{}, {text: 'expired'}, {text: 'example', sample: true}]) {
  const other = db.createSticky(item);
  assert.ok(db.updateBoard({links: [{...link, to: other.id}]}));
  if (item.sample) db.clearExamples();
  else {
    db.deleteSticky(other.id);
    if (item.text) assert.equal(db.pruneTrash(Date.now() + (db.trashDays + 1) * 86400000), 1);
  }
  assert.deepEqual(db.getBoard().links, []);
  reload();
}
console.log('PASS | links survive trash/restore; purge, empty deletion, expiry and sample removal clean endpoints');
