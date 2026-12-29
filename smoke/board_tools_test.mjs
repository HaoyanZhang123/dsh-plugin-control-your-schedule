#!/usr/bin/env node
// Use the production router's math, history and v8 model, including trash expiry.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const page = readFileSync(new URL('../assets/paper-os.html', import.meta.url), 'utf8');
function extract(start, end) {
  const from = page.indexOf(start), to = page.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, start);
  return page.slice(from + start.length, to);
}
const { wirePath, boardHistory, existingWire } = new Function(extract('/* @board-geometry-begin */', '/* @board-geometry-end */') + '\nreturn {wirePath,boardHistory,existingWire}')();
const scope = { addEventListener() {} };
new Function('window', 'document', extract('/* ===== src/js/core.js ===== */','/* ===== src/js/wm.js ===== */'))(scope, scope);
const db = scope.PaperOS.data;
const a = db.createSticky({x: -50, y: -60, text: 'one'});
const b = db.createSticky({x: 400, y: -60, text: 'two'});
const box = s => ({x:s.x, y:s.y, w:210, h:190});
const first = wirePath(box(a),box(b));
assert.match(first, /^M162,35 C.*398,35$/);
const moved = db.updateSticky(b.id,{x:-50, y:-470});
assert.match(wirePath(box(a),box(moved)), /^M55,-62 C.*55,-278$/);
assert.doesNotMatch(wirePath(box(a),box(a)), /NaN|Infinity/);
const history = boardHistory(db.getBoard, db.updateBoard);
const edge = {id:'link_first',from:a.id,to:b.id,color:'#456275',arrow:'end'};
assert.equal(existingWire([edge],a.id,b.id),edge);
assert.equal(existingWire([edge],b.id,a.id),edge);
assert.equal(existingWire([edge],a.id,b.id,edge.id),undefined);
const ink = {id:'ink_first',points:[{x:0,y:0}],color:'#34362f',width:4,eraser:false,highlight:false};
assert.ok(history.commit({strokes:[ink]}));
assert.ok(history.commit({links:[edge]}));
assert.equal(history.commit({links:[edge,edge]}),false);
const view = {x:-42,y:15,zoom:.75};
db.updateBoard({view});
assert.ok(history.undo());
assert.deepEqual(db.getBoard().view, view);
assert.deepEqual(db.getBoard().strokes,[ink]);
assert.deepEqual(db.getBoard().links,[]);
assert.ok(history.redo());
assert.deepEqual(db.getBoard().links,[edge]);
assert.ok(history.commit({links:[]}));
db.purgeSticky(a.id);
history.prune(new Set([b.id]));
assert.ok(history.undo());
assert.deepEqual(db.getBoard().links,[]);
assert.ok(history.commit({strokes:[]}));
assert.equal(history.canRedo(),false);
assert.equal(history.redo(),false);
assert.equal(db.getBoard().strokes.length,0);
assert.ok(history.undo());
assert.deepEqual(db.getBoard().strokes,[ink]);
assert.equal(db.getBoard().links.length,0);
const camera = new Function('board','P','camera', extract('function view() { return Object.assign({}, camera); }', 'function tool() { return tools ? tools.tool()') + '\nreturn world;');
for (const zoom of [.25,.5,.9,1,1.25,1.5,2,3]) {
  for (const x of [-1300,0,230]) {
    const point = camera({getBoundingClientRect:()=>({left:11,top:42})},scope.PaperOS,{x,y:44,zoom});
    const world = point(x+11+zoom*24,86-zoom*68);
    assert.ok(Math.abs(world.x-24)<1e-8 && Math.abs(world.y+68)<1e-8);
  }
}
console.log('PASS | wire endpoints, immutable undo/redo, deletion pruning and 24 inverse camera transforms');
