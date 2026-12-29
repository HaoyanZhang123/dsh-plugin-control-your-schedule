#!/usr/bin/env node
// Exercise the shipped ink engine without a browser, host API, or persisted data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../assets/paper-os.html', import.meta.url), 'utf8');
const source = html.split('/* ===== src/js/apps/board-ink.js ===== */')[1].split('/* ===== src/js/apps/draw.js ===== */')[0];
const ops = [], stack = [], listeners = {}, observers = [];
let frame, cleanup, capture, removed, tool = 'pen', strokes = [], selected = 0, warnings = 0, uid = 0;
const view = { x: 20, y: 30, zoom: 2 };
class Path {
  arc() {}
  moveTo(x,y) { this.a = {x,y}; }
  lineTo(x,y) { this.b = {x,y}; }
  quadraticCurveTo() {}
}
const g = Object.assign(new Path(), {
  globalCompositeOperation: 'source-over', globalAlpha: 1,
  save() { stack.push({ ...this }); }, restore() { Object.assign(this, stack.pop()); },
  beginPath() {}, clearRect() { ops.length = 0; }, setLineDash() {},
  translate(...args) { ops.push({ translate: args }); },
  setTransform(...args) { ops.push({ transform: args }); },
  strokeRect() { ops.push({ outline: true }); },
  stroke() { ops.push({ mode: this.globalCompositeOperation, alpha: this.globalAlpha, color: this.strokeStyle }); },
  fill() { this.stroke(); },
  // Selection cases below use horizontal lines and dots only.
  isPointInStroke({ a, b }, x, y) { return a.x <= x && x <= b.x && Math.abs(a.y - y) <= this.lineWidth / 2; },
});
const canvas = { style: {}, setAttribute() {}, getContext: () => g, remove() { removed = true; } };
const board = {
  clientWidth: 400, clientHeight: 240, prepend(node) { assert.equal(node, canvas); },
  setPointerCapture(id) { capture = id; }, hasPointerCapture(id) { return capture === id; },
  releasePointerCapture() { capture = null; },
};
const P = {
  util: { uid: prefix => prefix + ++uid },
  data: { getBoard: () => ({ strokes }), boardLimits: { strokePoints: 10, points: 100, strokes: 20 } },
};
const document = { documentElement: { dataset: {} }, createElement: () => canvas };
class Observer {
  constructor(fn) { observers.push(this); this.fire = fn; }
  observe() {} disconnect() { this.closed = true; }
}
vm.runInNewContext(source, {
  document, window: { PaperOS: P, devicePixelRatio: 2 }, Path2D: Path,
  ResizeObserver: Observer, MutationObserver: Observer,
  requestAnimationFrame(fn) { frame = fn; return 1; }, cancelAnimationFrame() { frame = null; },
});
const inner = {};
const boardHistory = vm.runInNewContext('(' + html.slice(html.indexOf('function boardHistory('), html.indexOf('/* @board-geometry-end */')) + ')');
const history = boardHistory(P.data.getBoard, patch => {
  assert.notEqual(patch.strokes, strokes);
  for (const s of patch.strokes) { s.points.forEach(Object.freeze); Object.freeze(s.points); Object.freeze(s); }
  strokes = Object.freeze(patch.strokes); return true;
});
const ink = P.createBoardInk({
  board, inner, ctx: { on(_, name, fn) { listeners[name] = fn; }, cleanup(fn) { cleanup = fn; } },
  view: () => view, world: (x, y) => ({ x: (x - view.x) / view.zoom, y: (y - view.y) / view.zoom }),
  tool: () => tool, color: () => P.boardColors[0].hex, width: () => P.boardSizes[1].value,
  commit: history.commit,
  select() { selected++; }, warn() { warnings++; },
});
function flush() { const fn = frame; frame = null; fn(); assert.equal(stack.length, 0); }
function fire(name, x = 20, y = 30, extra = {}) {
  const e = { clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'pen', target: board,
    preventDefault() { this.defaultPrevented = true; }, ...extra };
  listeners['pointer' + name](e); return !!e.defaultPrevented;
}
flush();
assert.match(canvas.style.cssText, /pointer-events:none/);
assert.deepEqual([canvas.width, canvas.height], [800, 480]);
assert.deepEqual(ops[0].transform, [4, 0, 0, 4, 40, 60]);
for (const extra of [{ target: {} }, { defaultPrevented: true }, { button: 1 }, { isPrimary: false }]) {
  fire('down', 10, 10, extra); assert.equal(capture, undefined);
}
fire('down', 20, 30, { target: inner, pointerType: 'touch' });
listeners.lostpointercapture({ target: inner, pointerId: 1 });
fire('move', 60, 100); fire('up', 220, 30, { shiftKey: true });
assert.deepEqual(structuredClone(strokes[0].points), [{x:0,y:0}, {x:100,y:0}]);
assert.deepEqual(structuredClone(ink.bounds()), [{x:-2,y:-2,w:104,h:4}]);
tool = 'highlight'; fire('down', 20, 80); fire('up', 20, 80);
const uncut = strokes;
tool = 'erase'; fire('down', 120, 30); flush();
assert.equal(ops[2].alpha, .38); assert.equal(ops[3].mode, 'destination-out');
fire('up', 120, 30); flush();
assert.equal(ink.bounds().length, 3);
const split = strokes;
assert.equal(split[2], uncut[1]); assert.notEqual(split[0].id,split[1].id);
assert.equal(split[0].points.at(-1).x,43); assert.ok(Math.abs(split[1].points[0].x-57)<1e-8);
assert.equal(ops.some(op => op.mode === 'destination-out'), false);
assert.ok(history.undo()); assert.equal(strokes,uncut); assert.ok(history.redo()); assert.equal(strokes,split);
tool = 'select'; assert.equal(fire('down',120,30), false); assert.equal(selected,0);
const original = strokes[0];
assert.equal(fire('down',60,30), true); fire('move',80,50); flush();
assert.ok(ops.some(op => op.outline)); assert.ok(ops.some(op => op.translate?.[0] === 10));
fire('up',80,50); assert.equal(strokes[0].points[0].x,10); assert.equal(original.points[0].x,0);
assert.equal(strokes[0].points.at(-1).x,53); assert.equal(strokes[1],split[1]);
assert.ok(history.undo()); assert.equal(strokes,split); assert.ok(history.redo());
assert.equal(ink.removeSelected(), true); assert.equal(ink.removeSelected(), false);
assert.equal(strokes.length,2);
tool = 'pen'; fire('down'); fire('cancel'); fire('up');
fire('down'); listeners.lostpointercapture({ target: board, pointerId: 1 }); fire('up');
fire('down'); tool = 'pan'; fire('move'); fire('up'); assert.equal(strokes.length,2);
tool = 'pen'; fire('down'); ink.cancel(); fire('up'); assert.equal(capture,null);
fire('down'); fire('move',140,30,{ getCoalescedEvents: () => Array.from({length:120}, (_,i) => ({clientX:20+i,clientY:30})) });
fire('up',150,30); assert.ok(strokes[2].points.length <= 10); assert.equal(strokes[2].points.at(-1).x,65);
P.data.boardLimits.strokes = 3; fire('down'); fire('up'); assert.equal(warnings,1); assert.equal(strokes.length,3);
document.documentElement.dataset.theme = 'dark'; observers[1].fire(); flush();
assert.notEqual(ops.at(-1).color, strokes[2].color);
for (const color of P.boardColors) {
  assert.equal(P.boardInkColor(color.hex,false),color.hex);
  assert.notEqual(P.boardInkColor(color.hex,true),color.hex);
}
P.data.boardLimits.strokes = 20;
// Old masks affect only preceding ink. A later dot at the same location is intact.
const mask = { ...uncut[0], id:'ink_old', eraser:true, width:10, points:[{x:50,y:-80},{x:50,y:80}] };
const dot = { ...uncut[1], id:'ink_dot', points:[{x:50,y:0}] };
const legacy = strokes = [uncut[0],mask,dot];
ink.refresh(); flush(); assert.equal(ink.bounds().length,3); assert.equal(strokes,legacy);
tool = 'select'; fire('down',60,30); fire('up',120,30); flush();
assert.equal(strokes[0].points[0].x,30); assert.equal(strokes[0].points.at(-1).x,73);
assert.equal(strokes[2],dot); assert.ok(strokes.every(s => !s.eraser));
assert.ok(history.undo()); assert.equal(strokes,legacy);
tool = 'erase'; fire('down',120,30); fire('up',120,30);
assert.equal(strokes.length,2); assert.ok(!strokes.includes(dot));
assert.ok(history.undo()); assert.equal(strokes,legacy);
strokes = uncut;
fire('down',120,-100); fire('up',120,150,{shiftKey:true});
assert.equal(strokes.length,3); assert.equal(strokes[2],uncut[1]);
assert.equal(strokes[0].points.at(-1).x,43);
const sparseCut = strokes;
fire('down',120,-100); fire('up',120,150,{shiftKey:true}); assert.equal(strokes,sparseCut);
fire('down',350,190); fire('up',350,190); assert.equal(strokes,sparseCut);
assert.ok(history.undo()); assert.equal(strokes,uncut);
assert.ok(history.redo()); assert.equal(strokes,sparseCut);
view.x = -2000; ink.refresh(); flush(); assert.equal(ops.length,1);
P.paintInk(g, [{x:0,y:0}], P.brushWidth(4,true), '#fff');
assert.equal(ops.at(-1).mode, 'source-over'); assert.equal(ops.at(-1).color, '#fff');
ink.refresh(); cleanup(); assert.ok(removed && observers.every(o => o.closed) && !frame);
console.log('PASS board ink: viewport, input, split erase, legacy masks, immutable moves, undo/redo, limits, theme, cleanup');
