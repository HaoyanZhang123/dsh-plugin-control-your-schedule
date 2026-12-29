#!/usr/bin/env node
/**
 * Migration gate for dsh-plugin-control-your-schedule.
 *
 * The page's migration ladder sits between the migrate-begin / migrate-end marker comments and
 * deliberately touches no DOM, no P.util and no P.ui, so it can run here in
 * plain Node. That keeps "upgrading never loses data" a machine-checked fact
 * instead of a promise.
 *
 * Exit 0 only when every assertion passes.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
/* Two layouts must both work:
   - factory: <root>/plugin/assets/paper-os.html
   - release repo: <root>/assets/paper-os.html (the package is the repo root) */
const PAGE = [
  join(ROOT, 'plugin', 'assets', 'paper-os.html'),
  join(ROOT, 'assets', 'paper-os.html'),
].find((candidate) => existsSync(candidate));
const FIXTURE_V1 = join(HERE, 'fixtures', 'workspace-v1.json');

const checks = [];
const ok = (name, detail = '') => { checks.push([true, name, detail]); console.log('PASS | ' + name + (detail ? ' | ' + detail : '')); };
const bad = (name, detail = '') => { checks.push([false, name, detail]); console.log('FAIL | ' + name + ' | ' + detail); };

function extractLadder(page) {
  const begin = page.indexOf('/* @migrate-begin */');
  const end = page.indexOf('/* @migrate-end */');
  if (begin === -1 || end === -1) throw new Error('migration markers not found in paper-os.html');
  return page.slice(begin, end);
}

function loadMigrator(page) {
  const code = extractLadder(page);
  // The block only defines MIGRATIONS and P.migrateWorkspace; give it a P.
  const factory = new Function('P', code + '\nreturn P;');
  const builtinFile = join(dirname(PAGE), 'builtin-prompts.json');
  if (!existsSync(builtinFile)) throw new Error('builtin-prompts.json not found next to paper-os.html');
  const builtinData = JSON.parse(readFileSync(builtinFile, 'utf8'));
  const builtinZh = builtinData.prompts.map((item) => ({
    id: item.id,
    title: item.title.zh,
    body: item.body.zh,
  }));
  const builtinKeys = [];
  for (const item of builtinData.prompts) {
    for (const lang of ['zh', 'en']) {
      builtinKeys.push(item.title[lang] + '\u0000' + item.body[lang]);
    }
  }
  const P = {
    schemaVersion: Number(/P\.schemaVersion = (\d+);/.exec(page)[1]),
    TASK_PRIORITIES: [],
    /* v5 -> v6 的「与内置同标题同正文的用户副本」去重需要真实的内置清单（zh 页数据）。 */
    BUILTIN_PROMPTS: builtinZh,
    BUILTIN_PROMPT_KEYS: builtinKeys,
  };
  factory(P);
  return P;
}

if (!PAGE) {
  console.log('FAIL | page not found | looked for plugin/assets and assets/paper-os.html');
  console.log('checks: PASS 0 / FAIL 1');
  process.exit(1);
}
const page = readFileSync(PAGE, 'utf8');
let P;
try {
  P = loadMigrator(page);
  ok('migration block loads in Node', 'schemaVersion=' + P.schemaVersion);
} catch (error) {
  bad('migration block loads in Node', String(error.message));
  console.log('checks: PASS 0 / FAIL 1');
  process.exit(1);
}

if (typeof P.migrateWorkspace !== 'function') {
  bad('P.migrateWorkspace exists', 'missing');
  console.log('checks: PASS 0 / FAIL 1');
  process.exit(1);
}
ok('P.migrateWorkspace exists');

const v1 = JSON.parse(readFileSync(FIXTURE_V1, 'utf8'));
// Keep a handle on the exact object we hand over, so "not mutated" is testable.
const callerInput = JSON.parse(JSON.stringify(v1));
const result = P.migrateWorkspace(callerInput);

if (!result.ok) {
  bad('v1 migrates', JSON.stringify(result));
} else {
  ok('v1 migrates', 'from v' + result.from);
  const snap = result.snapshot;

  if (snap.version === P.schemaVersion) ok('version is current', 'v' + snap.version);
  else bad('version is current', 'v' + snap.version);

  // Strip only the expected defaults. Nonempty or malformed references and
  // references accidentally added to folders or drawings must fail comparison.
  const stripReferences = (items) => items.map((item) => {
    const copy = { ...item };
    if ((!copy.type || copy.kind === 'note') && Array.isArray(copy.references) && !copy.references.length) delete copy.references;
    return copy;
  });
  const stripBlocks = (nodes) => stripReferences(nodes).map((node) => {
    const copy = Object.assign({}, node);
    delete copy.blocks;
    return copy;
  });
  const same = (label, a, b) => {
    if (JSON.stringify(a) === JSON.stringify(b)) ok(label + ' preserved');
    else bad(label + ' preserved', 'differs');
  };
  same('nodes (pages + drawings)', stripBlocks(snap.nodes), stripBlocks(v1.nodes));
  const v1BlocksOk = snap.nodes
    .filter((node) => node.kind === 'note')
    .every((node) => {
      const blocks = Array.isArray(node.blocks) ? node.blocks : [];
      const first = blocks[0];
      return node.content ? (blocks.length === 1 && first.type === 'text' && first.text === node.content) : blocks.length === 0;
    });
  if (v1BlocksOk) ok('v1 -> v5 wraps every note body verbatim');
  else bad('v1 -> v5 wraps every note body verbatim', 'a note did not keep its body');
  same('prefs', snap.prefs, v1.prefs);
  same('desktop (window layout)', snap.desktop, v1.desktop);

  if (snap.tasks.length === v1.tasks.length) ok('task count preserved', String(snap.tasks.length));
  else bad('task count preserved', v1.tasks.length + ' -> ' + snap.tasks.length);

  // Every preserved key must keep its exact value; only "done" may disappear.
  let removedKeys = new Set();
  let valueMismatch = [];
  v1.tasks.forEach((before, i) => {
    const after = snap.tasks[i] || {};
    Object.keys(before).forEach((key) => {
      if (key === 'done') { if (!('done' in after)) removedKeys.add(key); return; }
      if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) valueMismatch.push(after.id + '.' + key);
    });
  });
  // Must FAIL when the legacy flag survives: that is the whole point of the migration.
  if (removedKeys.size === 1 && removedKeys.has('done')) ok('legacy "done" is dropped', [...removedKeys].join(','));
  else bad('legacy "done" is dropped', 'removed=' + ([...removedKeys].join(',') || 'none'));
  if (valueMismatch.length === 0) ok('no preserved task value changed');
  else bad('no preserved task value changed', valueMismatch.join(', '));

  const doneTask = snap.tasks.find((t) => t.id === 'task_done');
  const openTask = snap.tasks.find((t) => t.id === 'task_open');
  if (doneTask && JSON.stringify(doneTask.doneOn) === JSON.stringify(['2026-10-18'])) ok('done:true becomes doneOn:[date]');
  else bad('done:true becomes doneOn:[date]', JSON.stringify(doneTask && doneTask.doneOn));
  if (openTask && Array.isArray(openTask.doneOn) && openTask.doneOn.length === 0) ok('done:false becomes doneOn:[]');
  else bad('done:false becomes doneOn:[]', JSON.stringify(openTask && openTask.doneOn));

  const defaultsOk = snap.tasks.every((t) => t.priority === 'none' && t.repeat === 'once' && t.resolvedAt === 0);
  if (defaultsOk) ok('old tasks default to none / once / unresolved');
  else bad('old tasks default to none / once / unresolved', 'not all tasks defaulted');

  const zOk = snap.stickies.every((s, i) => typeof s.z === 'number' && s.z === i + 1);
  if (zOk) ok('stickies get a stable z', '1..' + snap.stickies.length);
  else bad('stickies get a stable z', JSON.stringify(snap.stickies.map((s) => s.z)));
  same('sticky text/color/position preserved', snap.stickies.map((s) => [s.id, s.text, s.color, s.x, s.y]), v1.stickies.map((s) => [s.id, s.text, s.color, s.x, s.y]));

  if (snap.meta.migratedFrom === 1) ok('meta records migratedFrom=1');
  else bad('meta records migratedFrom=1', JSON.stringify(snap.meta.migratedFrom));

  // v3 只做加法：提示词库出现；v6 起旧示例退役、内置提示词由代码提供，不落盘。
  const seeded = Array.isArray(snap.prompts) ? snap.prompts : [];
  if (seeded.length === 0) ok('v1 -> v6 carries no stored example prompts');
  else bad('v1 -> v6 carries no stored example prompts', JSON.stringify(seeded.map((p) => p.id)));

  // --- v2 -> v3 carries every v2 value through untouched ---
  const v2 = JSON.parse(JSON.stringify(v1));
  v2.version = 2;
  v2.tasks = [{ id: 'task_v2', date: '2026-10-18', title: '旧待办', priority: 'urgent', repeat: 'daily', doneOn: ['2026-10-18'], resolvedAt: 0, createdAt: 1, updatedAt: 2 }];
  v2.prompts = undefined;
  const fromV2 = P.migrateWorkspace(JSON.parse(JSON.stringify(v2)));
  if (!fromV2.ok) {
    bad('v2 migrates', JSON.stringify(fromV2));
  } else {
    const s2 = fromV2.snapshot;
    if (s2.version === P.schemaVersion) ok('v2 migration reaches the current version', 'v' + s2.version);
    else bad('v2 migration reaches the current version', 'v' + s2.version);
    /* v5 会给每张纸页补一个 blocks 文字块；除此之外 nodes 的每个既有字段逐值不变。
       这里把「预期的唯一新增」剥掉再比，比"整段不等就红"更严格：多改一个字段也会红。 */
    same('v2 nodes preserved (minus the v5 blocks wrapper)', stripBlocks(s2.nodes), stripBlocks(v2.nodes));
    const s2BlocksOk = s2.nodes
      .filter((node) => node.kind === 'note')
      .every((node) => {
        const blocks = Array.isArray(node.blocks) ? node.blocks : [];
        return node.content ? (blocks.length === 1 && blocks[0].type === 'text' && blocks[0].text === node.content) : blocks.length === 0;
      });
    if (s2BlocksOk) ok('v2 -> v5 wraps every note body verbatim');
    else bad('v2 -> v5 wraps every note body verbatim', 'a note did not keep its body');
    same('v2 stickies', stripReferences(s2.stickies), v2.stickies);
    same('v2 tasks', stripReferences(s2.tasks), v2.tasks);
    same('v2 desktop preserved', s2.desktop, v2.desktop);
    if (Array.isArray(s2.prompts) && s2.prompts.length === 0) ok('v2 -> v6 carries no stored example prompts');
    else bad('v2 -> v6 carries no stored example prompts', JSON.stringify(s2.prompts && s2.prompts.length));

    // 一个含有提示词的 v3 快照原样保留
    const withPrompt = JSON.parse(JSON.stringify(s2));
    withPrompt.prompts = [{ id: 'prompt_a', title: '标题', body: '正文\n第二行', pinned: true, createdAt: 3, updatedAt: 4 }];
    const kept = P.migrateWorkspace(JSON.parse(JSON.stringify(withPrompt)));
    if (kept.ok && JSON.stringify(kept.snapshot.prompts) === JSON.stringify(withPrompt.prompts)) ok('v3 prompt entries pass through unchanged');
    else bad('v3 prompt entries pass through unchanged', JSON.stringify(kept.ok && kept.snapshot.prompts));
  }

  // --- v3 -> v4 只加一个数据版本：nodes/stickies/tasks/prompts/prefs 逐值不动 ---
  // 迁移本身不发明 note.pinned；缺省 false 由 validateWorkspace 补（page_e2e 的
  // ingest 往返断言覆盖那一层），所以这里对「没有该字段的旧纸页」按 !!pinned 读 false。
  const v3 = JSON.parse(JSON.stringify(v1));
  v3.version = 3;
  v3.prompts = [{ id: 'prompt_v3', title: '旧提示词', body: '正文', pinned: false, createdAt: 5, updatedAt: 6 }];
  v3.nodes = v3.nodes.map((node) => (
    node.kind === 'note' ? Object.assign({}, node, { pinned: true }) : node
  ));
  v3.nodes.push({
    id: 'doc_nopin',
    type: 'doc',
    kind: 'note',
    name: '没有置顶字段',
    parentId: 'folder_notes',
    content: 'v3 写的纸页',
    sample: false,
    createdAt: 1792600000000,
    updatedAt: 1792600000000,
  });
  const v3Input = JSON.parse(JSON.stringify(v3));
  const fromV3 = P.migrateWorkspace(v3Input);
  if (!fromV3.ok) {
    bad('v3 migrates', JSON.stringify(fromV3));
  } else {
    const s3 = fromV3.snapshot;
    if (s3.version === P.schemaVersion) ok('v3 migration reaches current schema', 'v' + s3.version);
    else bad('v3 migration reaches current schema', 'v' + s3.version + ' / schema ' + P.schemaVersion);

    const pinnedNote = s3.nodes.filter((node) => node.id === 'doc_welcome')[0];
    const plainNote = s3.nodes.filter((node) => node.id === 'doc_nopin')[0];
    if (pinnedNote && pinnedNote.pinned === true) ok('v3 note with pinned:true keeps it', 'doc_welcome');
    else bad('v3 note with pinned:true keeps it', JSON.stringify(pinnedNote && pinnedNote.pinned));
    if (plainNote && !plainNote.pinned) ok('v3 note without pinned reads as false', 'doc_nopin.pinned=' + ('pinned' in (plainNote || {}) ? String(plainNote.pinned) : 'absent -> false'));
    else bad('v3 note without pinned reads as false', JSON.stringify(plainNote && plainNote.pinned));

    /* v5 会给每张纸页补一个 blocks 文字块；除此之外 nodes 的每个既有字段逐值不变。
       这里把「预期的唯一新增」剥掉再比，比"整段不等就红"更严格：多改一个字段也会红。 */
    same('v3 nodes preserved (minus the v5 blocks wrapper)', stripBlocks(s3.nodes), stripBlocks(v3.nodes));
    const blockNote = s3.nodes.filter((node) => node.id === 'doc_welcome')[0];
    const blockText = blockNote && Array.isArray(blockNote.blocks) && blockNote.blocks.length === 1 ? blockNote.blocks[0] : null;
    if (blockText && blockText.type === 'text' && blockText.text === blockNote.content) ok('v5 wraps the note body in one text block that matches content verbatim');
    else bad('v5 wraps the note body in one text block that matches content verbatim', JSON.stringify(blockText && { type: blockText.type, same: blockText.text === (blockNote && blockNote.content) }));
    same('v3 stickies', stripReferences(s3.stickies), v3.stickies);
    same('v3 tasks', stripReferences(s3.tasks), v3.tasks);
    same('v3 prompts preserved', s3.prompts, v3.prompts);
    same('v3 prefs preserved', s3.prefs, v3.prefs);
    if (s3.meta.migratedFrom === 3) ok('v3 migration records migratedFrom=3');
    else bad('v3 migration records migratedFrom=3', JSON.stringify(s3.meta.migratedFrom));
    if (JSON.stringify(v3Input) === JSON.stringify(v3)) ok('v3 input snapshot not mutated');
    else bad('v3 input snapshot not mutated', 'caller object was modified');
  }

  // --- v5 -> v6：旧示例退役；与内置同标题同正文的副本去重；其余用户提示词逐值保留 ---
  const builtin = P.BUILTIN_PROMPTS[0];
  const [builtinEnTitle, builtinEnBody] = P.BUILTIN_PROMPT_KEYS[1].split('\u0000');
  const v5 = JSON.parse(JSON.stringify(snap));
  v5.version = 5;
  v5.prompts = [
    { id: 'prompt_keep', title: '我的提示词', body: '只属于我的正文', pinned: true, createdAt: 11, updatedAt: 12 },
    { id: 'prompt_dup_builtin', title: builtin.title, body: builtin.body, pinned: false, createdAt: 13, updatedAt: 14 },
    { id: 'prompt_dup_builtin_en', title: builtinEnTitle, body: builtinEnBody, pinned: false, createdAt: 13, updatedAt: 14 },
    { id: 'prompt_sample_agents', title: '多开子代理争最好效果', body: '你可以开很多的子代理，我要最好的效果。', pinned: false, sample: true, createdAt: 15, updatedAt: 16 },
    { id: 'prompt_edited_sample', title: '改过的示例', body: '我改过它', pinned: false, sample: true, createdAt: 17, updatedAt: 18 },
  ];
  v5.meta = Object.assign({}, v5.meta, { promptsSeededAt: 1793600000000, sampleClearedAt: 1793600000000 });
  const fromV5 = P.migrateWorkspace(JSON.parse(JSON.stringify(v5)));
  if (!fromV5.ok) {
    bad('v5 migrates to current schema', JSON.stringify(fromV5));
  } else {
    const s5 = fromV5.snapshot;
    if (s5.version === P.schemaVersion) ok('v5 migrates to current schema', 'v' + s5.version);
    else bad('v5 migrates to current schema', 'v' + s5.version);
    if (s5.prompts.length === 1 && s5.prompts[0].id === 'prompt_keep'
        && s5.prompts[0].title === '我的提示词' && s5.prompts[0].body === '只属于我的正文'
        && s5.prompts[0].pinned === true) ok('v5 -> v6 keeps unrelated user prompts verbatim');
    else bad('v5 -> v6 keeps unrelated user prompts verbatim', JSON.stringify(s5.prompts));
    if (!s5.prompts.some((p) => p.id === 'prompt_dup_builtin' || p.id === 'prompt_dup_builtin_en')) ok('v5 -> v6 drops a user copy identical to a builtin in either language');
    else bad('v5 -> v6 drops a user copy identical to a builtin in either language', JSON.stringify(s5.prompts.map((p) => p.id)));
    if (!s5.prompts.some((p) => p.sample === true)) ok('v5 -> v6 retires sample prompts (flag removed with them)');
    else bad('v5 -> v6 retires sample prompts (flag removed with them)', JSON.stringify(s5.prompts));
    if (!('promptsSeededAt' in s5.meta) && !('sampleClearedAt' in s5.meta)) ok('v5 -> v6 clears retired prompt-seeding meta');
    else bad('v5 -> v6 clears retired prompt-seeding meta', JSON.stringify(s5.meta));
  }

  const v6 = structuredClone(snap);
  v6.version = 6;
  delete v6.board;
  delete v6.meta.migratedFrom;
  v6.stickies[0].mode = 'list';
  v6.stickies[0].text = '- [ ] @not-a-link\n- [x] user@example.com';
  for (const item of [...v6.nodes, ...v6.stickies, ...v6.tasks]) delete item.references;
  const original = structuredClone(v6);
  const migrated = P.migrateWorkspace(v6);
  if (!migrated.ok || migrated.snapshot.version !== P.schemaVersion || migrated.snapshot.meta.migratedFrom !== 6) bad('v6 migrates to current schema');
  else {
    const s7 = migrated.snapshot;
    const items = [...s7.nodes.filter(n => n.kind === 'note'), ...s7.stickies, ...s7.tasks];
    if (items.every(item => Array.isArray(item.references) && !item.references.length)) ok('v7 defaults to no links, including literal @ text');
    else bad('v7 defaults to no links');
    for (const field of ['nodes', 'stickies', 'tasks']) same('v6 ' + field, stripReferences(s7[field]), original[field]);
    same('v6 source', v6, original);
  }

  const v7 = structuredClone(snap);
  v7.version = 7;
  delete v7.board;
  delete v7.meta.migratedFrom;
  v7.stickies[0].references = [{ type: 'workspace', workspaceId: 'workspace', label: 'A' }];
  v7.stickies[0].x = -200;
  const before = structuredClone(v7);
  const current = P.migrateWorkspace(v7);
  if (current.ok && current.snapshot.version === 8 && current.snapshot.meta.migratedFrom === 7) {
    ok('v7 migrates to v8');
    same('empty board defaults', current.snapshot.board, {
      view: { x: 0, y: 0, zoom: 1 }, today: null, strokes: [], links: [], color: '#456275', width: 4,
    });
    for (const field of ['nodes', 'stickies', 'tasks', 'prefs', 'prompts', 'desktop']) same('v7 ' + field, current.snapshot[field], before[field]);
    same('v7 input', v7, before);
  } else bad('v7 migrates to v8');

  // Idempotent: migrating an already-current snapshot changes nothing.
  const again = P.migrateWorkspace(JSON.parse(JSON.stringify(snap)));
  if (again.ok && JSON.stringify(again.snapshot) === JSON.stringify(snap)) ok('migration is idempotent');
  else bad('migration is idempotent', 'second pass changed the snapshot');

  // The caller's object must come back untouched. Compare the object that was
  // actually passed in (a clone), otherwise this assertion can never fail.
  if (JSON.stringify(callerInput) === JSON.stringify(v1)) ok('input snapshot not mutated');
  else bad('input snapshot not mutated', 'caller object was modified');
}

// --- reverse side: bad inputs must fail loudly and name the reason ---
const newer = P.migrateWorkspace({ format: 'paper-os/workspace', version: P.schemaVersion + 1, nodes: [], stickies: [], tasks: [] });
if (!newer.ok && newer.reason === 'newer') ok('v(N+1) snapshot is refused', newer.detail);
else bad('v(N+1) snapshot is refused', JSON.stringify(newer));
if (!newer.ok && !newer.snapshot) ok('refused snapshot yields no data');
else bad('refused snapshot yields no data', 'returned a snapshot anyway');

const noFormat = P.migrateWorkspace({ version: 1, nodes: [], stickies: [], tasks: [] });
if (!noFormat.ok && noFormat.reason === 'format') ok('missing format marker is refused');
else bad('missing format marker is refused', JSON.stringify(noFormat));

const notObject = P.migrateWorkspace('nope');
if (!notObject.ok && notObject.reason === 'format') ok('non-object is refused');
else bad('non-object is refused', JSON.stringify(notObject));

const badVersion = P.migrateWorkspace({ format: 'paper-os/workspace', version: 'x' });
if (!badVersion.ok) ok('non-numeric version is refused');
else bad('non-numeric version is refused', JSON.stringify(badVersion));

const failed = checks.filter((c) => !c[0]);
console.log('checks: PASS ' + (checks.length - failed.length) + ' / FAIL ' + failed.length);
process.exit(failed.length ? 1 : 0);
