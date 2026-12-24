#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Project gates for dsh-plugin-control-your-schedule.

No third-party dependencies. Run from anywhere:
    python smoke/run_all_checks.py
    python smoke/run_all_checks.py --self-test   (judge the judge, no subprocesses)
    python smoke/run_all_checks.py --cdp         (adds the real-browser suites)
Exit code 0 only when every check passes.
"""
from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path

# Windows CI runners default stdout to cp1252, while every message here is Chinese:
# printing must never be the thing that turns a gate red. Pin UTF-8 explicitly.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001 - older streams may not support it
        pass

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "plugin" if (ROOT / "plugin" / "package.json").is_file() else ROOT
PAGE = PLUGIN / "assets" / "paper-os.html"
CLIENT = PLUGIN / "client.js"


def build_sha16() -> str:
    """The build this gate judges. Browser suites get it via --expect-build so a
    mid-run rebuild turns into an explicit FAIL instead of a misleading verdict."""
    try:
        return hashlib.sha256(CLIENT.read_bytes()).hexdigest()[:16]
    except OSError:
        return ""


GATE_BUILD = build_sha16()
PKG = PLUGIN / "package.json"
NODE = shutil.which("node") or shutil.which("node.exe") or ""

checks = []
skipped = []

# --- Static needles, kept at module scope so --self-test can audit the very
# --- same judgement function the real gate runs (judge and the judged).

BASE_REMOVED = {
    "desktop icon container": 'id="desktop"',
    "desktop icon class": "desk-icon",
    "file cabinet string": "文件柜",
    "file cabinet app id": "id: 'files'",
    "old double-click copy": "双击纸页开始",
    "old left-entry copy": "打开左边一张纸",
    # 这里原本还有一项 "window control buttons": "data-win-action"：历史上经典桌面
    # 不该有窗口控制按钮，所以用全文子串否定。K2 按 04 §1 把标题栏「收好/关闭」补回来
    # （DOM 契约在 task-6 第 2 步落成 K7_EXPECTED 的三条正向 needle），01 §5 的裁决是
    # "不改名躲避，改门禁适用范围"：从此按**皮肤作用域**验证——经典侧由
    # html:not([data-skin="modern"]) .window__controls { display: none; } 隐藏，
    # 由 page_e2e 的 computed-display 与真机行为断言守，不再用全文子串否定。
    "dock caption": "点击图标打开应用",
    "desk focus placeholder": "选择底部应用开始",
    "desk intro caption": "从底部应用坞打开应用",
    "day card kicker": "TODAY'S PAPER",
    "notes foot auto-save copy": "自动保存 · 无需手动提交",
    "notes foot delete button": "删除这张纸页",
    "notes rail saved label": "已保存到纸屿",
    "day card overflow copy": "件 · 翻开日历",
    "sticky delete undo toast": "便签已经揭下来了",
    "shortcut table": "P.shortcuts = [",
    "shortcut grid css": ".shortcut-grid",
    "shortcut keys css": ".shortcut-keys",
    "legacy settings tab id": 'data-section="shortcuts"',
    "hardcoded page version": "P.version = '1.",
    "standalone command palette overlay": "palette-layer",
    "palette top-bar button": 'id="palette-btn"',
    "palette item class": "palette-item",
    "palette open function": "function openPalette()",
    "paper tone picker": "data-tones",
    "paper tone token": 'html[data-paper=',
}

BASE_EXPECTED = {
    "bottom dock home": 'data-testid="dock-home"',
    "sticky drag handle": 'class="sticky__drag"',
    "guided tour api": "P.tour =",
    "host bootstrap": "__SCHEDULE_HOST_SNAPSHOT__",
    "host save bridge": "__SCHEDULE_RESTART__",
    "dynamic day summary": "daySummaryText",
    "fixed right calendar rail": "right: 18px;",
    "uniform surface radius": "--radius-win: 18px;",
    "dialog radius": ".paper-dialog,",
    "window paper layers removed": ".window::before,",
    "delete palette action": "关闭当前窗口",
    "command section panel": "data-section-panel=\"commands\"",
    "command section nav button": "data-section=\"commands\"",
    "command list is the shell's single source": "P.commands = {",
    "ctrl+k lands on the command section": "openSettings('commands')",
    "dock order preference": "dockOrder: []",
    "dock reordering entry": "function commitDockOrder(ids)",
    "settings icon is a gear": "M19.1 12a7 7 0 0 0-.1-1.2l2-1.5",
    "desktop click dismiss": "bindDesktopDismiss",
    "page version placeholder": "__PAGE_VERSION__",
    "schema is v6": "P.schemaVersion = 6;",
    "note block model": "/* @blocks-begin */",
    "note blocks are validated": "function normalizeNoteBlocks(raw)",
    "note blocks project to content": "function noteBlocksText(blocks)",
    "note editor app segment": "/* ===== src/js/apps/note-editor.js ===== */",
    "note image assets go through the host route": "P.noteAssets = {",
    "note body is a block editor": 'data-testid="note-body" contenteditable="true"',
    "note lightbox": "P.noteLightbox = function (block, sourceEl)",
    "prompt app registered": "id: 'prompts',",
    "prompt sanitizer": "function sanitizePrompts(raw, now)",
    "prompt migration step": "2: function v2ToV3(raw)",
    "migration markers": "/* @migrate-begin */",
    "single ingest gate": "function ingestWorkspace(raw)",
    "priority table": "P.TASK_PRIORITIES = [",
    "task completion is day-based": "function setTaskDone(id, day, done)",
    "recurring resolution": "function resolveTask(id)",
    "sticky trash retention": "var TRASH_DAYS = 7;",
    "sticky raise on touch": "P.data.raiseSticky(",
    "whole-card sticky drag": "if (event.target.closest('.sticky__body, .sticky__swatches, .sticky__del, .sticky__mode')) return;",
    "sticky checklist model": "/* @sticky-list-begin */",
    "sticky mode button": 'class="sticky__mode"',
    "sticky mode survives validation": "mode: P.stickyMode(rawSticky.mode),",
    "theme resolution": "function resolveTheme(mode)",
    "host dark signal": "data-ds-dark-theme",
    "builtin hand font face": "font-family: \"LXGW WenKai\";",
    "corner toast placement": "placement: 'corner'",
    "almanac table": "var ALMANAC = [",
    "first open fills work area": "function defaultBounds(app)",
    "drawing paging": "function stepGallery(direction)",
    "drawing delete": "function confirmDeleteDrawing()",
    "tutorial tab": 'data-section="tutorial"',
    "tutorial panel": 'data-section-panel="tutorial"',
    "prompt width sync": "function syncPromptBox()",
    "prompt snug class": ".prompts-app.is-snug",
    "prompt stacked class": ".prompts-app.is-stacked",
    "builtin prompt source": "P.BUILTIN_PROMPTS = /*__BUILTIN_PROMPTS__*/[];",
    "builtin prompt list order": "pinnedUser.concat(builtins, plainUser)",
    "builtin prompt read-only guard": "if (isBuiltinPromptId(id)) return null;",
    "v6 migration step": "5: function v5ToV6(raw)",
}

# --- K7 (0.5.0) 新增：--self-test 必须逐条把它们在内存里翻面，判定变红并点名 ---
K7_REMOVED = {
    "selected day kicker": "SELECTED DAY · 这一天",
    "prompts title row": "prompts-main__title",
    "prompts rail foot": "prompts-rail__foot",
    "notes breadcrumb": "data-breadcrumb",
    "notes breadcrumb css": "editor-breadcrumb",
    "settings intro": "settings-section__intro",
    "settings row desc": "setting-row__desc",
    "settings note": "settings-note",
    "settings action desc": "setting-action__desc",
    # 用原句而不是类名：删了文案却把句子搬到别的元素里，这条仍会红。
    "about body": "便签、长纸页、日历待办和画纸都在同一个桌面里",
    "clock markup": 'id="clock-time"',
    "clock css": ".clock {",
    "save pill time": "save-pill__time",
    # 卡面写裸串「期一」：它会命中 weekdayName 里的「星期一」字面表，是 needle 写作
    # 错误。改成定位旧实现那一行——正是它把「星期一」切出「期一」。
    "weekday initials bug": "U.weekdayName(new Date(2024, 0, 1 + i)).slice(1)",
    "priority hint urgent-important": "今天就得动手，拖下去会出事。",
    # 卡面写的是裸句「只在这一天出现。」：该句作为「切成今日」的成功 toast 在
    # 0.4.4 里就已存在并保留至今，裸 needle 会永久红。收紧到 02 §C06 唯一被删的
    # 位置（旧 hint 字段），语义仍是「紧急程度/状态的解释性 hint 不许回来」。
    "priority hint once": "hint: '只在这一天出现。'",
    "tour save-status clause": "右上角显示保存状态",
    "composer draft-only hint on the page": "只填进草稿，不会发送",
}

K7_EXPECTED = {
    "note pin button": 'data-testid="note-pin"',
    # 卡面写 pinned: !!rawNode.pinned；源码实际是赋值语句（K5 回执 §2.1 同款）。
    "note pin in validator": "node.pinned = !!rawNode.pinned;",
    "note pinned badge": "note-item__pin",
    "note sort": "function noteSort(a, b)",
    "migration v3->v4": "3: function v3ToV4(raw)",
    "urgent is sage": '[data-priority="urgent"] { background: var(--sage); }',
    "none is neutral": '[data-priority="none"] { background: #bebebe; }',
    "weekday short table reused": "U.weekdaysShort()",
    "dock settle entry": "function settleDockOrder(",
    "dock frame entry": "function applyDockFrame(",
    # AC-29 的另一半：旧句已删，新句必须真的在（英文值由 page_e2e / i18n 覆盖）。
    "tour save sentence": "内容会自动保存。设置 → 数据与备份可以导出备份，也能重新播放这份导览。",
    # D-05：无选中态整条 bar 隐藏，探针造不出空库；用源码级断言固化这个分支。
    "prompt bar hides when nothing is selected": "if (refs.bar) refs.bar.hidden = true;",
    # K2（task-6 第 2 步）：窗口标题栏的收起/关闭入口。DOM 两套皮肤共用，经典由
    # html:not([data-skin="modern"]) 作用域隐藏（AC-05 不回归）；真机可见性/行为由
    # page_e2e 的 classic/modern computed-display 与 minimize/close 等价性断言守。
    # 这里只认 Lead 冻结的字面量，rows 不再用"全文不许出现 data-win-action"的否定判定。
    "window controls container": 'class="window__controls"',
    "window minimize control": 'data-win-action="minimize"',
    "window close control": 'data-win-action="close"',
    "window controls hidden in classic": 'html:not([data-skin="modern"]) .window__controls {',
}

REMOVED = dict(BASE_REMOVED)
REMOVED.update(K7_REMOVED)
EXPECTED = dict(BASE_EXPECTED)
EXPECTED.update(K7_EXPECTED)


# --- Structural regression guard: these blocks must live inside #stage. ------
# A stray closing tag once moved the window layer to page top, hiding every
# titlebar. K1 (交接 02 §3) removed the old first-run prompt card, so #first-run
# is not a node any more: it is deliberately dropped from this list instead of
# being renamed to another selector to keep a check alive.
STAGE_CONTAINER = "stage"
STAGE_BLOCKS = ["windows-layer", "day-card", "dock-wrap"]


class _StageNest(HTMLParser):
    """Records the ancestor id chain of the guarded blocks."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.parents = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        ident = attrs.get("id")
        if ident == STAGE_CONTAINER or ident in STAGE_BLOCKS:
            self.parents[ident] = list(self.stack)
        self.stack.append((tag, ident))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break


def stage_nesting_verdicts(page_text: str) -> tuple[bool, str, str]:
    """Single judgement path for the real gate and for --self-test.

    Returns (passed, name, detail); detail names the block that escaped #stage,
    which is exactly what the reverse side of --self-test asserts on.
    """
    nest = _StageNest()
    nest.feed(page_text)
    missing = []
    for name in STAGE_BLOCKS:
        chain = [ident for _, ident in nest.parents.get(name, [])]
        if STAGE_CONTAINER not in chain:
            missing.append(name)
    if missing:
        return False, "DOM nesting: window layer inside #stage", "outside stage: " + ", ".join(missing)
    return True, "DOM nesting: window layer inside #stage", "all %d key blocks inside stage" % len(STAGE_BLOCKS)


def needle_verdicts(page_text: str) -> list[tuple[bool, str, str]]:
    """Single judgement path for the real gate and for --self-test.

    Returns (passed, name, detail). Detail names the offending needle, which is
    exactly what --self-test asserts on the reverse side.
    """
    verdicts = []
    for label, needle in REMOVED.items():
        if needle in page_text:
            verdicts.append((False, "removed: " + label, "still present: " + needle))
        else:
            verdicts.append((True, "removed: " + label, ""))
    for label, needle in EXPECTED.items():
        if needle in page_text:
            verdicts.append((True, "present: " + label, ""))
        else:
            verdicts.append((False, "present: " + label, "missing: " + needle))
    return verdicts


def ok(name: str, detail: str = "") -> None:
    checks.append((True, name, detail))
    print("PASS | %s%s" % (name, (" | " + detail) if detail else ""))


def bad(name: str, detail: str) -> None:
    checks.append((False, name, detail))
    print("FAIL | %s | %s" % (name, detail))


def run(name: str, cmd: list[str], cwd: Path | None = None, timeout: int = 180) -> int:
    try:
        proc = subprocess.run(cmd, cwd=str(cwd or ROOT), capture_output=True, text=True,
                              encoding="utf-8", errors="replace", timeout=timeout)
    except Exception as error:  # noqa: BLE001
        bad(name, "runner error: %r" % (error,))
        return -1
    out = (proc.stdout or "") + (proc.stderr or "")
    # 子套件自报的 RUN-FINGERPRINT（build sha16 / skin / counts）随门禁日志一起留档：
    # 只看最后一行无法证明"跑的是哪个构建"。
    fingerprint_line = ""
    for line in out.splitlines():
        if line.startswith("RUN-FINGERPRINT ") or line.startswith("FINGERPRINT "):
            fingerprint_line = line.strip()
    if proc.returncode == 0:
        detail = out.strip().splitlines()[-1][:160] if out.strip() else ""
        if fingerprint_line:
            detail = (detail + " | " + fingerprint_line)[:400]
        ok(name, detail)
    elif proc.returncode == 3:
        # Convention across the suites: exit 3 = explicitly skipped (missing
        # token/browser/input). A skip is never a pass; it is counted and named.
        skipped.append(name)
        print("SKIP | %s | 原因：%s" % (name, (out.strip().splitlines()[-1] if out.strip() else "exit=3")[:160]))
    else:
        text = out.strip()
        detail = text if len(text) <= 900 else (text[:400] + " … " + text[-500:])
        bad(name, "exit=%s %s" % (proc.returncode, detail))
    return proc.returncode


def self_test(page_text: str) -> int:
    """Judge the judge: positive on the real page, reverse for every K7 needle.

    Reverse flips happen only in memory (string append / replace). Nothing is
    written to disk, so no bad-paper artifact can be mistaken for evidence.
    """
    print("== --self-test 正向：真实 paper-os.html ==")
    positive = needle_verdicts(page_text)
    for passed, name, detail in positive:
        if passed:
            ok(name, detail)
        else:
            bad(name, detail)
    positive_failures = [item for item in positive if not item[0]]
    if positive_failures:
        print("self-test: 正向 FAIL %d（真实页面本应全绿）" % len(positive_failures))
    else:
        print("self-test: 正向全绿（removed %d + expected %d）" % (len(REMOVED), len(EXPECTED)))

    print("== --self-test 反向：K7 新增 needle 逐条翻面 ==")
    new_total = 0
    for label, needle in K7_REMOVED.items():
        new_total += 1
        target = "removed: " + label
        flipped = page_text + "\n<!-- " + needle + " -->\n"
        verdicts = needle_verdicts(flipped)
        failures = [item for item in verdicts if not item[0]]
        target_verdict = next((item for item in verdicts if item[1] == target), None)
        others = [item[1] for item in failures if item[1] != target]
        if (target_verdict is None or target_verdict[0] is not False
                or needle not in target_verdict[2] or others):
            bad(target, "翻面后没有单独变红或没有点名 needle（其它失败：%s）" % (", ".join(others) or "无"))
        else:
            ok(target, "翻面 -> FAIL 且点名 needle")

    for label, needle in K7_EXPECTED.items():
        new_total += 1
        target = "present: " + label
        flipped = page_text.replace(needle, "")
        verdicts = needle_verdicts(flipped)
        failures = [item for item in verdicts if not item[0]]
        target_verdict = next((item for item in verdicts if item[1] == target), None)
        others = [item[1] for item in failures if item[1] != target]
        if (target_verdict is None or target_verdict[0] is not False
                or needle not in target_verdict[2] or others):
            bad(target, "翻面后没有单独变红或没有点名 needle（其它失败：%s）" % (", ".join(others) or "无"))
        else:
            ok(target, "翻面 -> FAIL 且点名 needle")

    print("== --self-test 结构守门：#stage 包含关系（正向 + 反向） ==")
    nest_passed, nest_name, nest_detail = stage_nesting_verdicts(page_text)
    if nest_passed:
        ok(nest_name, nest_detail)
    else:
        bad(nest_name, nest_detail)

    # 反向：容器不再是 #stage，或受守门的节点被挪走/改名，必须真红并点名。
    # 只在内存里翻面，不写盘，不留可被误当证据的产物。
    structural_mutations = [
        ("#stage 被改名（容器不再是 #stage）",
         page_text.replace('id="stage"', 'id="stage-renamed"'), STAGE_BLOCKS),
        ("windows-layer 被改名（节点不在守门范围内）",
         page_text.replace('id="windows-layer"', 'id="windows-layer-moved"'), ["windows-layer"]),
    ]
    for label, mutated, expected_names in structural_mutations:
        if mutated == page_text:
            bad(nest_name, "反向变异没有生效：%s" % label)
            continue
        flipped_passed, flipped_name, flipped_detail = stage_nesting_verdicts(mutated)
        named = [item for item in expected_names if item in flipped_detail]
        if flipped_passed or not named:
            bad(flipped_name, "反向未变红或未点名：%s（%s）" % (label, flipped_detail))
        else:
            ok(flipped_name + " | 反向：" + label, "点名 " + ", ".join(named))

    failed = [item for item in checks if not item[0]]
    print("self-test: 反向 %d 条 K7 needle 逐条翻面完成" % new_total)
    print("checks: PASS %d / FAIL %d / SKIP 0" % (len(checks) - len(failed), len(failed)))
    return 0 if not failed else 1


def main() -> int:
    if not PAGE.is_file():
        bad("page asset exists", str(PAGE))
        return 1
    page = PAGE.read_text(encoding="utf-8")

    if "--self-test" in sys.argv:
        return self_test(page)

    # 这次门禁判的是哪个构建：浏览器套件会拿 --expect-build 再核一次。
    print("GATE-BUILD sha16=%s bytes=%s" % (GATE_BUILD or "(missing)", CLIENT.stat().st_size if CLIENT.is_file() else 0))

    for passed, name, detail in needle_verdicts(page):
        if passed:
            ok(name, detail)
        else:
            bad(name, detail)

    app_ids = re.findall(r"id: '(stickies|prompts|notes|calendar|draw|files)'", page)
    if "files" not in app_ids and set(app_ids) == {"stickies", "prompts", "notes", "calendar", "draw"}:
        ok("app registry has exactly 5 dock apps")
    else:
        bad("app registry", "found: %r" % (app_ids,))

    # --- 整屏判据只有一个：能力查询；鼠标永不整屏 ---
    # 0.4.2 之前用 max-width 判断整屏，300% 缩放下的桌面面板会被当成手机。
    # 现在只看 pointer: coarse；尺寸只影响组件内部排版（容器查询 / is-short）。
    media_count = page.count("@media (pointer: coarse)")
    if ("var SHEET_QUERY = '(pointer: coarse)';" in page
            and media_count >= 2
            and "max-width: 600px" not in page):
        ok("sheet predicate is capability-only", "JS constant + %d CSS media" % media_count)
    else:
        bad("sheet predicate is capability-only",
            "constant/media mismatch (media=%d, size-rule=%s)"
            % (media_count, "max-width: 600px" in page))

    # --- 矮窗口的可滚动兜底（300% 下面板只有 ~340px 高） ---
    if ".window.is-short .window__body > *" in page and "is-short', bounds.h <= 420" in page:
        ok("short windows get a scroll fallback", "is-short class + CSS")
    else:
        bad("short windows get a scroll fallback", "class toggling or CSS missing")
    if "function isSheet()" in page and "function isMobile()" not in page:
        ok("the sheet predicate is named isSheet", "no isMobile left in the page")
    else:
        bad("the sheet predicate is named isSheet", "isMobile still present or isSheet missing")

    # --- 设置分区：五个 id 齐全且按序 ---
    nav_ids = re.findall(r'data-section="([a-z]+)"', page)
    if nav_ids == ["commands", "appearance", "workspace", "tutorial", "about"]:
        ok("settings sections are the five expected ids", ", ".join(nav_ids))
    else:
        bad("settings sections are the five expected ids", repr(nav_ids))

    # --- README structure ---
    # Owned by smoke/readme_lint.py since 0.4.1: a standalone <img> line without a
    # blank line after it starts a GFM HTML block that swallows every following
    # Markdown line until the next blank line (GitHub rendered literal "- **…**"
    # that way). The linter keeps the older banner / local-image contracts too and
    # has its own --self-test, so this file only calls it.
    readme_lint = ROOT / "smoke" / "readme_lint.py"
    if readme_lint.is_file():
        run("README structure", [sys.executable, str(readme_lint)])
    else:
        bad("README structure", "smoke/readme_lint.py missing")

    # --- every dock app must have its OWN icon ---
    # appIcon(id) silently falls back to the notes icon, so a missing or renamed key
    # ships the wrong icon with no error (this happened: key "prompt" vs id "prompts").
    registered = re.findall(r"P\.registerApp\(\{[^}]*?id: '([a-z-]+)'", page, re.S)
    icon_block = page.split("var appIcons = {", 1)[1].split("\n  };", 1)[0] if "var appIcons = {" in page else ""
    icon_keys = set(re.findall(r"^    ([A-Za-z]+): '<svg", icon_block, re.M))
    aliased = set(re.findall(r"^  appIcons\.([A-Za-z]+) = appIcons\.[A-Za-z]+;", page, re.M))
    missing_icons = [app for app in registered if app not in icon_keys and app not in aliased]
    if not missing_icons and registered:
        ok("every dock app has its own icon", "%d apps, %d icon keys" % (len(registered), len(icon_keys)))
    else:
        bad("every dock app has its own icon", "no icon key for: " + (", ".join(missing_icons) or "none registered"))

    sizes = [float(value) for value in re.findall(r"font-size:\s*([0-9.]+)px", page)]
    if sizes and min(sizes) >= 10:
        ok("minimum font size", "min=%gpx, declarations=%d" % (min(sizes), len(sizes)))
    else:
        bad("minimum font size", "min=%r" % (min(sizes) if sizes else None,))

    if "--dock-height: 96px" in page and "width: 56px;" in page:
        ok("dock geometry", "height var 96px, button 56px")
    else:
        bad("dock geometry", "expected --dock-height: 96px and 56px dock buttons")

    pkg = json.loads(PKG.read_text(encoding="utf-8"))
    name = pkg.get("name")
    if name == "dsh-plugin-control-your-schedule":
        ok("package name")
    else:
        bad("package name", repr(name))
    if pkg.get("dsh", {}).get("bundle", {}).get("patch"):
        ok("package declares dsh.bundle.patch")
    else:
        bad("package declares dsh.bundle.patch", "missing")
    if pkg.get("dsh", {}).get("client", {}).get("platform") == "web":
        ok("package declares web client")
    else:
        bad("package declares web client", "missing")
    if pkg.get("private") is True:
        bad("package is publishable", "private=true")
    else:
        ok("package is publishable")

    if CLIENT.is_file():
        client = CLIENT.read_text(encoding="utf-8")
        if ("id: '" + name + "'") in client and "__PAGE_B64__" not in client and "var PAGE_B64 = '" in client:
            ok("client bundle matches package id and has embedded page")
        else:
            bad("client bundle", "id/placeholder mismatch")
        if NODE:
            run("client.js syntax", [NODE, "--check", str(CLIENT)])
        else:
            bad("client.js syntax", "node not found")
    else:
        bad("client bundle exists", str(CLIENT))

    if NODE:
        run("host route persistence", [NODE, str(ROOT / "smoke" / "host_route_test.mjs")])
    else:
        bad("host route persistence", "node not found")

    # Toast policy guard: the desk must never stack toasts again. One node,
    # short dwell, newer message replaces the older one.
    toast_rules = {
        "single-slot variable": "var currentToast = null;",
        "replace instead of append": "region.removeChild(currentToast);",
        "duplicate detection": "if (signature === currentToastText) {",
        "dwell table": "var TOAST_DWELL = {",
        "dwell cap": "Math.min(dwell, TOAST_DWELL_MAX)",
    }
    missing_toast = [label for label, needle in toast_rules.items() if needle not in page]
    if missing_toast:
        bad("toast policy: single, short-lived", "missing: " + ", ".join(missing_toast))
    elif "existing.length > 3" in page:
        bad("toast policy: single, short-lived", "old stacking path still present: existing.length > 3")
    else:
        ok("toast policy: single, short-lived", "one slot, replace-in-place, capped dwell")

    # macOS top strip: the frame is inset:0 and DSH's --dsh-frame-top-clearance
    # travels into the page as --cys-top-clearance, which the page's own top bar
    # paints. The old "subtract it from the frame height" path must stay gone: it
    # pushed the frame down while still asking for height:100% and the clip ate
    # the bottom of the desk's dock.
    client_src = PLUGIN / "src" / "client.src.js"
    src_text = client_src.read_text(encoding="utf-8") if client_src.is_file() else ""
    if "calc(100% - var(--dsh-frame-top-clearance,48px))" in src_text:
        bad("macOS top strip is painted by the page", "old frame-offset path is back")
    elif "--cys-top-clearance" not in src_text:
        bad("macOS top strip is painted by the page", "client does not publish --cys-top-clearance")
    elif "--cys-top-clearance" not in page:
        bad("macOS top strip is painted by the page", "page does not consume --cys-top-clearance")
    else:
        ok("macOS top strip is painted by the page", "frame inset:0 + page top bar covers the clearance")

    # Structural regression guard: the window layer must live inside #stage.
    # A stray closing tag once moved it to page top, hiding every titlebar.
    # The judgement itself lives at module scope so --self-test audits the very
    # same function the real gate runs (see stage_nesting_verdicts).
    nest_passed, nest_name, nest_detail = stage_nesting_verdicts(page)
    if nest_passed:
        ok(nest_name, nest_detail)
    else:
        bad(nest_name, nest_detail)

    # --- migration / data-safety contracts ---
    # The page must offer exactly one ingest gate and no bare schema comparisons
    # outside it: a second load path is how "upgrade loses everyone's data" happens.
    # Four sources call it directly: recovery journal, import, replaceWith, start().
    # The Host snapshot deliberately funnels through start() instead of carrying a
    # second version comparison of its own.
    ingest_calls = page.count("P.ingestWorkspace(")
    if ingest_calls == 4:
        ok("all load paths go through ingestWorkspace", "%d call sites" % ingest_calls)
    else:
        bad("all load paths go through ingestWorkspace", "%d call sites (expected 4)" % ingest_calls)
    if "hostSnapshot.version === P.schemaVersion" in page:
        bad("host snapshot has no private version gate", "old equality check is back")
    else:
        ok("host snapshot has no private version gate")

    if page.count("raw.version !== P.schemaVersion") == 1:
        ok("schema equality checked once, inside validateWorkspace")
    else:
        bad("schema equality checked once, inside validateWorkspace",
            "%d occurrences" % page.count("raw.version !== P.schemaVersion"))

    client_src_path = PLUGIN / "src" / "client.src.js"
    if not any("done: !!" in line for line in page.splitlines() if "rawTask" in line):
        ok("task validator has no legacy done flag")
    else:
        bad("task validator has no legacy done flag", "rawTask.done still whitelisted")

    if "rawTask.doneOn" in page and "sanitizeDayKeys" in page:
        ok("validator keeps doneOn through strict whitelist")
    else:
        bad("validator keeps doneOn through strict whitelist", "doneOn would be dropped on load")

    # --- bundled font ---
    font = PLUGIN / "assets" / "fonts" / "lxgw-wenkai-hand.woff2"
    license_file = PLUGIN / "assets" / "fonts" / "LICENSE-lxgw-wenkai.txt"
    if font.is_file() and font.stat().st_size > 200000:
        ok("bundled handwriting font", "%d bytes" % font.stat().st_size)
    else:
        bad("bundled handwriting font", "missing or too small")
    if license_file.is_file() and "SIL OPEN FONT LICENSE" in license_file.read_text(encoding="utf-8").upper():
        ok("font license shipped")
    else:
        bad("font license shipped", "OFL text missing")
    # --- composer entry: slot + the public insertion face ---
    src_text = client_src.read_text(encoding="utf-8") if client_src.is_file() else ""
    client_needles = {
        "composer entry registers conversation.input.left": "conversation.input.left",
        "composer entry uses captureInsertion": "captureInsertion",
        "composer entry inserts through insertText": "insertText",
        "composer entry reads the shared workspace route": "loadPrompts",
        "composer embeds builtin prompt source": "/*__BUILTIN_PROMPTS_I18N__*/",
        "composer merges builtins by language": "builtinPromptsFor(uiLang)",
    }
    missing_client = [label for label, needle in client_needles.items() if needle not in src_text]
    if missing_client:
        bad("composer prompt entry contract", "missing: " + ", ".join(missing_client))
    else:
        ok("composer prompt entry contract", "slot + public insertion API")

    # --- built-in prompt library: one source, 21 entries, zh + en, no retired dev prompts ---
    builtins_path = PLUGIN / "assets" / "builtin-prompts.json"
    try:
        builtin_data = json.loads(builtins_path.read_text(encoding="utf-8"))
        builtin_prompts = builtin_data.get("prompts") if isinstance(builtin_data, dict) else None
    except (OSError, ValueError):
        builtin_prompts = None
    if isinstance(builtin_prompts, list):
        builtin_ids = [p.get("id") for p in builtin_prompts if isinstance(p, dict)]
        builtin_ok = len(builtin_prompts) == 21 and len(set(builtin_ids)) == 21
        forbidden_titles = {"schedule开发", "development开发", "skill开发"}
        for item in builtin_prompts:
            if not isinstance(item, dict):
                builtin_ok = False
                break
            title = item.get("title") if isinstance(item.get("title"), dict) else {}
            body = item.get("body") if isinstance(item.get("body"), dict) else {}
            for lang in ("zh", "en"):
                if not isinstance(title.get(lang), str) or not title.get(lang).strip():
                    builtin_ok = False
                if not isinstance(body.get(lang), str) or not body.get(lang).strip():
                    builtin_ok = False
            if title.get("zh") in forbidden_titles:
                builtin_ok = False
        if builtin_ok:
            ok("builtin prompt library data", "21 entries, unique ids, zh + en titles and bodies")
        else:
            bad("builtin prompt library data", "expected 21 valid zh/en entries without the three dev-only prompts")
    else:
        bad("builtin prompt library data", "assets/builtin-prompts.json missing or malformed")

    # --- 提示词弹层：不再截断 8 条，且高度策略未被改动（D9） ---
    if "items.slice(0, 8)" in src_text:
        bad("composer prompt list is not capped", "items.slice(0, 8) is back")
    elif "items.map(function (item, index)" not in src_text:
        bad("composer prompt list is not capped", "renderer no longer maps the whole list")
    elif "Math.min(panel.offsetHeight || 320, 340)" not in src_text:
        bad("composer prompt list is not capped", "the 340px placement cap was changed (D9)")
    else:
        ok("composer prompt list is not capped", "whole list rendered, 340px cap untouched")

    if "FONT_ROUTE" in (PLUGIN / "index.js").read_text(encoding="utf-8"):
        ok("host serves the bundled font")
    else:
        bad("host serves the bundled font", "no font route in index.js")

    # --- build injects the page version ---
    if "__PAGE_VERSION__" in (PLUGIN / "tools" / "build_page.py").read_text(encoding="utf-8"):
        ok("build injects page version from package.json")
    else:
        bad("build injects page version from package.json", "build_page.py does not know the placeholder")
    built = CLIENT.read_text(encoding="utf-8") if CLIENT.is_file() else ""
    if str(pkg.get("version", "")) and str(pkg.get("version", "")) not in page:
        ok("page keeps the version placeholder only", "single source = package.json")
    else:
        bad("page keeps the version placeholder only", "page hardcodes a version")
    if str(pkg.get("version", "")) in built:
        ok("built client carries the package version", str(pkg.get("version")))
    else:
        bad("built client carries the package version", "version %s not found in client.js" % pkg.get("version"))

    # --- build reproducibility, deliberately LAST ---
    # "You edited the page but did not rebuild" is a bookkeeping failure, not a
    # product failure. Parking it before the specific assertions made every
    # page-side injection report only "stale bundle" and hid the real finding
    # (reverse audit 2026-10-21: deleting the prompt body cap went unnoticed).
    run("build reproducibility", [sys.executable, str(PLUGIN / "tools" / "build_page.py"), "--check"])

    # --- shell theme + bilingual page contracts (each ships its own --self-test) ---
    # The shell may not paint plugin colours (it used to flash a warm paper band
    # before the iframe landed); the page owns the frame and the macOS strip.
    shell_test = ROOT / "smoke" / "shell_theme_test.mjs"
    if NODE and shell_test.is_file():
        run("shell theme contract", [NODE, str(shell_test)])
        run("shell theme mutation self-test", [NODE, str(shell_test), "--self-test"])
    elif not shell_test.is_file():
        bad("shell theme contract", "smoke/shell_theme_test.mjs missing")
    else:
        bad("shell theme contract", "node not found")

    # Host language resolution: prefs.lang wins, host locale is the fallback, the
    # shell chrome follows the resolved language (not the host-bound t()).
    host_lang_test = ROOT / "smoke" / "host_lang_test.mjs"
    if NODE and host_lang_test.is_file():
        run("host language selection", [NODE, str(host_lang_test)])
        run("host language mutation self-test", [NODE, str(host_lang_test), "--self-test"])
    elif not host_lang_test.is_file():
        bad("host language selection", "smoke/host_lang_test.mjs missing")
    else:
        bad("host language selection", "node not found")

    # Both page variants must be embedded, and the English one may not ship
    # untranslated Chinese outside the decorative seal glyph.
    if CLIENT.is_file():
        client_text = CLIENT.read_text(encoding="utf-8")
        if "__PAGE_B64_EN__" not in client_text and "var PAGE_B64_EN = '" in client_text:
            ok("client embeds zh + en page variants")
        else:
            bad("client embeds zh + en page variants", "PAGE_B64_EN placeholder/embedded page missing")
    i18n_check = ROOT / "smoke" / "i18n_check.py"
    if i18n_check.is_file():
        run("i18n page coverage", [sys.executable, str(i18n_check)])
        run("i18n checker mutation self-test", [sys.executable, str(i18n_check), "--self-test"])
    else:
        bad("i18n page coverage", "smoke/i18n_check.py missing")

    # --- migration gate ---
    if NODE:
        run("migration v1 -> v3 keeps every byte", [NODE, str(ROOT / "smoke" / "migrate_test.mjs")])
    else:
        bad("migration v1 -> v3 keeps every byte", "node not found")

    # --- note block model (pure, no browser needed) ---
    if NODE:
        run("note block model", [NODE, str(ROOT / "smoke" / "note_blocks_test.mjs")])
    else:
        bad("note block model", "node not found")

    # --- checklist model (pure, no browser needed) ---
    if NODE:
        run("sticky checklist model", [NODE, str(ROOT / "smoke" / "sticky_list_test.mjs")])
    else:
        bad("sticky checklist model", "node not found")

    # --- composer insertion model (pure, no browser needed) ---
    if NODE:
        run("prompt insertion model", [NODE, str(ROOT / "smoke" / "prompt_model_test.mjs")])
    else:
        bad("prompt insertion model", "node not found")

    # --- composer popup anchor (0.6.1): viewport math + the portal contract ---
    # DSH 0.2.2 turned the composer seat into a containing block for fixed
    # descendants (`will-change: transform` while a conversation is active), so a
    # popup rendered inside the chip lost its viewport anchor. The gate proves the
    # flip/clamp math on the production function and pins the portal.
    popover_test = ROOT / "smoke" / "popover_anchor_test.mjs"
    if NODE and popover_test.is_file():
        run("composer popup anchor", [NODE, str(popover_test)])
        run("composer popup anchor mutation self-test", [NODE, str(popover_test), "--self-test"])
    elif not popover_test.is_file():
        bad("composer popup anchor", "smoke/popover_anchor_test.mjs missing")
    else:
        bad("composer popup anchor", "node not found")

    # --- skin preference / upgrade prompt model + first-frame data-skin ---
    # Same paradigm as the composer gate: the page's @skin-model block and the
    # shell's first-frame functions are extracted from source and run in Node,
    # so the test exercises the production functions instead of a second copy.
    skin_test = ROOT / "smoke" / "skin_model_test.mjs"
    if NODE and skin_test.is_file():
        run("skin model + first frame skin", [NODE, str(skin_test)])
        run("skin model mutation self-test", [NODE, str(skin_test), "--self-test"])
    elif not skin_test.is_file():
        bad("skin model + first frame skin", "smoke/skin_model_test.mjs missing")
    else:
        bad("skin model + first frame skin", "node not found")

    # --- page_e2e fixtures (first run + double-skin switching): their judgement is
    # --- pure, so the reverse audit needs no browser and runs on every gate (not only
    # --- with --cdp). The real flows themselves are covered by the --cdp path below.
    page_e2e = ROOT / "smoke" / "page_e2e.mjs"
    if NODE and page_e2e.is_file():
        run("page_e2e fixture self-tests", [NODE, str(page_e2e), "--self-test"])
    elif not page_e2e.is_file():
        bad("page_e2e fixture self-tests", "smoke/page_e2e.mjs missing")
    else:
        bad("page_e2e fixture self-tests", "node not found")

    # --- K3 machine acceptance: sticky ordering data-compat, keyboard reorder,
    # --- 04 §8 boundary states. Browser only, so it lives in the --cdp group.
    k3_test = ROOT / "smoke" / "k3_stickies_test.mjs"
    if not k3_test.is_file():
        bad("K3 stickies/boundaries", "smoke/k3_stickies_test.mjs missing")
    elif "--cdp" not in sys.argv:
        skipped.append("K3 stickies/boundaries (k3_stickies_test.mjs)")
        print("SKIP | K3 stickies/boundaries | 原因：未加 --cdp（需要浏览器；不加不算通过）")
    elif NODE:
        run("K3 stickies/boundaries (classic)", [NODE, str(k3_test)], timeout=1200)
        run("K3 stickies/boundaries (modern)", [NODE, str(k3_test), "--skin=modern"], timeout=1200)
    else:
        bad("K3 stickies/boundaries", "node not found")

    # --- AC-05 classic visual regression vs the 0.5.2 baseline (opt-in: browser) ---
    # 判定阈值由实测噪声定（冻结锚上 1440x960 / 787x627 实测 0.0000%，
    # 阈值 0.01%），不是 TODO。需要浏览器，所以仍只在 --cdp 分组里跑；
    # 没有浏览器 / 没有 git 基线时脚本自己 exit 3 → 显式 SKIP，绝不当通过。
    visual_regression = ROOT / "smoke" / "classic_visual_regression.mjs"
    if not visual_regression.is_file():
        bad("classic visual regression vs 0.5.2", "smoke/classic_visual_regression.mjs missing")
    elif "--cdp" not in sys.argv:
        skipped.append("classic visual regression (classic_visual_regression.mjs)")
        print("SKIP | classic visual regression | 原因：未加 --cdp（需要浏览器；不加不算通过）")
    elif NODE:
        run("classic visual regression vs 0.5.2",
            [NODE, str(visual_regression), "--expect-build=" + GATE_BUILD], timeout=900)
    else:
        bad("classic visual regression vs 0.5.2", "node not found")

    # --- window shadow: the halo must not grow with the window count (0.6.2) ---
    # Every window used to paint its own large soft shadow, so N windows stacked N
    # shadows on the same desk pixels (measured +8/255 per window at the edge).
    # The shadow now belongs to the focused window only. Needs a browser.
    shadow_test = ROOT / "smoke" / "window_shadow_test.mjs"
    if not shadow_test.is_file():
        bad("window shadow does not stack", "smoke/window_shadow_test.mjs missing")
    elif "--cdp" not in sys.argv:
        skipped.append("window shadow does not stack (window_shadow_test.mjs)")
        print("SKIP | window shadow does not stack | 原因：未加 --cdp（需要浏览器；不加不算通过）")
    elif NODE:
        run("window shadow does not stack", [NODE, str(shadow_test)], timeout=600)
        run("window shadow mutation self-test", [NODE, str(shadow_test), "--self-test"], timeout=900)
    else:
        bad("window shadow does not stack", "node not found")

    # --- real browser (opt-in: needs a local browser binary) ---
    if "--cdp" not in sys.argv:
        skipped.append("real browser checks (page_e2e.mjs)")
        print("SKIP | real browser checks | 原因：未加 --cdp（需要本机浏览器；不加不算通过）")
    elif NODE:
        run("real browser checks", [NODE, str(page_e2e)], timeout=900)
    else:
        bad("real browser checks", "node not found")

    # --- composer entry on a real DSH (opt-in: needs DSH_BASE + DSH_WEB_TOKEN) ---
    composer_script = ROOT / "smoke" / "composer_e2e.mjs"
    if composer_script.is_file():
        if "--cdp" not in sys.argv:
            skipped.append("composer entry on a real DSH (composer_e2e.mjs)")
            print("SKIP | composer entry on a real DSH | 原因：未加 --cdp（需要真机 DSH 与 token；不加不算通过）")
        elif NODE:
            # run() maps exit 3 to an explicit SKIP (missing DSH_BASE / DSH_WEB_TOKEN).
            run("composer entry on a real DSH", [NODE, str(composer_script)])
        else:
            bad("composer entry on a real DSH", "node not found")

    # --- dark-mode contrast, computed from the token block itself ---
    # The complaint "labels are too faint" was measurable: ink-ghost on paper was 3.16:1.
    # Parse the real declared values so this cannot drift away from the CSS.
    def token(name: str, block: str) -> str:
        found = re.search(re.escape(name) + r"\s*:\s*(#[0-9a-fA-F]{6})", block)
        return found.group(1) if found else ""

    def lum(hex_color: str) -> float:
        r = int(hex_color[1:3], 16) / 255.0
        g = int(hex_color[3:5], 16) / 255.0
        b = int(hex_color[5:7], 16) / 255.0
        def ch(v: float) -> float:
            return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
        return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)

    def ratio(a: str, b: str) -> float:
        la, lb = lum(a), lum(b)
        hi, lo = max(la, lb), min(la, lb)
        return (hi + 0.05) / (lo + 0.05)

    dark_block = page.split('html[data-theme="dark"] {', 1)[1].split("}", 1)[0] if 'html[data-theme="dark"] {' in page else ""
    pairs = [
        ("--ink", "--paper", 12.0, "body text on the window"),
        ("--ink-soft", "--paper", 7.0, "secondary text on the window"),
        ("--ink-faint", "--paper-raised", 4.5, "hints on raised surfaces"),
        ("--ink-faint", "--paper", 5.0, "hints on the window"),
    ]
    contrast_failures = []
    contrast_values = []
    for fg_name, bg_name, floor, what in pairs:
        fg, bg = token(fg_name, dark_block), token(bg_name, dark_block)
        if not fg or not bg:
            contrast_failures.append("%s: token missing (%s/%s)" % (what, fg_name, bg_name))
            continue
        got = ratio(fg, bg)
        contrast_values.append("%s=%.2f" % (what, got))
        if got < floor:
            contrast_failures.append("%s: %.2f < %.1f (%s on %s)" % (what, got, floor, fg, bg))
    if contrast_failures:
        bad("dark text contrast floor", "; ".join(contrast_failures))
    else:
        ok("dark text contrast floor", ", ".join(contrast_values))

    # --- dark elevation ladder: desktop must be visibly darker than the paper ---
    desk = token("--desk-a", dark_block)
    paper = token("--paper", dark_block)
    if desk and paper:
        if lum(paper) - lum(desk) >= 0.004:
            ok("dark elevation ladder", "desk Y=%.4f < paper Y=%.4f" % (lum(desk), lum(paper)))
        else:
            bad("dark elevation ladder", "desk Y=%.4f vs paper Y=%.4f (too close)" % (lum(desk), lum(paper)))
    else:
        bad("dark elevation ladder", "tokens missing")

    # --- 深色里不能有「浅底 + ink 文字」却没落地的面 ---
    # 这类面在深色下是白底白字：hover 一下文字就消失了（坞提示条就是这么被发现的）。
    css = page.split("<style>", 1)[1].split("</style>", 1)[0] if "<style>" in page else ""
    rules = []
    pending_sel = []
    for line in css.splitlines():
        text = line.strip()
        if text.startswith("@") or not text:
            pending_sel = [] if text.startswith("@") else pending_sel
            continue
        if text.endswith("{"):
            sel = " ".join(pending_sel + [text[:-1]]).strip()
            pending_sel = []
            rules.append([sel, []])
            continue
        if text == "}":
            pending_sel = []
            continue
        if text.endswith(","):
            pending_sel.append(text.rstrip(","))
            continue
        if rules:
            rules[-1][1].append(text)
    def _luma(token):
        import re as _re
        rgba = _re.search(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)", token)
        if rgba:
            r, g, b = (int(rgba.group(i)) for i in (1, 2, 3))
            return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
        hexm = _re.search(r"#([0-9a-fA-F]{6})", token)
        if hexm:
            h = hexm.group(1)
            r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
            return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
        return None
    # 已知死代码：文件柜（app 已删）与窗口三件套（0.1.2 已删按钮），保留 CSS 待清理。
    pill_allowlist = {".win-control", ".win-control:hover", ".filecrumbs button:hover"}
    pill_offenders = []
    for sel, decls in rules:
        plain = [s for s in sel.split(",") if s and not s.startswith('html[data-theme="dark"]')]
        if not plain:
            continue
        bg = next((d for d in decls if d.startswith("background")), None)
        if bg is None:
            continue
        lum = _luma(bg)
        if lum is None or lum < 0.8:
            continue
        if not any(d.startswith("color:") and "var(--ink" in d for d in decls):
            continue
        for one in plain:
            one = one.strip()
            if one in pill_allowlist:
                continue
            has_override = 'html[data-theme="dark"] ' + one in css
            if not has_override:
                pill_offenders.append(one)
    if pill_offenders:
        bad("no light pills left uncovered in dark", ", ".join(sorted(set(pill_offenders))[:6]))
    else:
        ok("no light pills left uncovered in dark", "every light surface with ink text has a dark override")

    # --- 深色不能盖灰纱：噪点只在浅色铺一层 ---
    dark_block_src = page.split('html[data-theme="dark"] {', 1)[1].split("}", 1)[0] if 'html[data-theme="dark"] {' in page else ""
    veil_rules = {
        "dark has no noise overlay": "--paper-noise: none;" in dark_block_src,
        "dark has no grain overlay": "--grain: none;" in dark_block_src,
        "only one noise layer per window": "background-image: var(--paper-noise);" not in page.split(".app {", 1)[1].split("}", 1)[0],
        "inactive window does not dim its body": ".window:not(.is-focused) .window__body {" not in page,
        "long buttons never wrap": "white-space: nowrap;" in page.split(".paper-btn {", 1)[1].split("}", 1)[0],
        "sidebar icon follows host colour": 'stroke="currentColor"' in (PLUGIN / "sidebar-icon.svg").read_text(encoding="utf-8") if (PLUGIN / "sidebar-icon.svg").is_file() else False,
        "build reads the sidebar icon": "sidebar-icon.svg" in (PLUGIN / "tools" / "build_page.py").read_text(encoding="utf-8"),
    }
    missing_veil = [label for label, okk in veil_rules.items() if not okk]
    if missing_veil:
        bad("dark mode is not veiled", "missing: " + ", ".join(missing_veil))
    else:
        ok("dark mode is not veiled", "no noise in dark, single layer, no inactive dimming")

    # --- 拖拽的输入路径：触屏不能被浏览器抢手势，取消也不能落盘 ---
    drag_rules = {
        "dock disables browser gestures": ".dock {\n  position: relative;\n  display: flex;\n  height: 70px;\n  touch-action: none;",
        "dock button disables browser gestures": "  display: grid;\n  touch-action: none;",
        "cancel path does not commit": "function onDockPointerCancel()",
        "cancel is bound separately": "window.addEventListener('pointercancel', onDockPointerCancel);",
        "reorder announces position": "function announceDockMove(appId, ids)",
        "command input is a combobox": 'role="combobox"',
        "active option is announced": "setAttribute('aria-activedescendant'",
    }
    missing_drag = [label for label, needle in drag_rules.items() if needle not in page]
    if missing_drag:
        bad("drag + screen reader contract", "missing: " + ", ".join(missing_drag))
    elif "window.addEventListener('pointercancel', onDockPointerUp);" in page:
        bad("drag + screen reader contract", "pointercancel still commits the order")
    else:
        ok("drag + screen reader contract", "touch-action + cancel split + live announcement")

    # --- 端口：ghost 只做装饰，不许当正文 ---
    # 白名单而不是计数：计数只要有人重排 CSS 就会假红/假绿。
    # 允许 ghost 的地方只有三类：占位符、装饰性伪元素/箭头、关闭键。
    ghost_selectors = []
    current_selector = ""
    for line in page.splitlines():
        stripped = line.strip()
        if stripped.endswith("{") and not stripped.startswith(("@", "--")) and not re.search(r"@media|@keyframes|@supports|@font-face", stripped):
            current_selector = stripped[:-1].strip()
        if "color: var(--ink-ghost);" in line:
            ghost_selectors.append(current_selector)
    allowed = re.compile(r"(::placeholder|::before|::after|\bcrumb-sep\b|setting-action__arrow|desk-notice__close)")
    offenders = [sel for sel in ghost_selectors if not allowed.search(sel)]
    if offenders:
        bad("ghost stays a decoration token", "used as text by: " + ", ".join(offenders[:6]))
    else:
        ok("ghost stays a decoration token", "%d uses, all placeholders/decorations" % len(ghost_selectors))

    # --- 结构：命令分区必须排在设置导航第一位，且默认分区仍是外观 ---
    if '"commands"' in page and "setSection('commands')" not in page:
        ok("command section is not a second entry point", "no standalone open-command-section call")
    else:
        bad("command section is not a second entry point", "a separate command section opener is back")

    failed = [item for item in checks if not item[0]]
    if skipped:
        print("skip: %d (%s)" % (len(skipped), "; ".join(skipped)))
    print("checks: PASS %d / FAIL %d / SKIP %d" % (len(checks) - len(failed), len(failed), len(skipped)))
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
