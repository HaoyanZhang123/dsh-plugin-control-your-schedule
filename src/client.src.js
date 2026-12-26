/**
 * Client half of dsh-plugin-control-your-schedule.
 * The paper desk is mounted in an isolated same-origin iframe so its own CSS,
 * window manager and autosave keep working without React rewrites.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-control-your-schedule',
  factory(require) {
    'use strict';

    var React = require('react');
    /* react-dom is part of the shell's frozen platform module table, so the
       popup can be portaled out of the composer subtree (see PromptEntry). */
    var ReactDOM = require('react-dom');
    var NS = 'dsh-plugin-control-your-schedule';
    var PANEL_ID = 'paper-os';
    var ROUTE = '/api/control-your-schedule/workspace';
    var PREFIX = 'dsh-plugin-control-your-schedule:';
    var VERSION = '__VERSION__';
    var PAGE_B64 = '__PAGE_B64__';
    /* The English desk is a build-time variant of the same source page (see
       output/_probe/i18n/CONTRACT.md). build_page.py injects its base64; nothing
       here translates the page at runtime. */
    var PAGE_B64_EN = '__PAGE_B64_EN__';
    var ICON_SVG = __STICKY_ICON_JSON__;

    var pageHtml = { zh: null, en: null };
    function basePage(lang) {
      var key = lang === 'en' ? 'en' : 'zh';
      if (pageHtml[key]) return pageHtml[key];
      var code = key === 'en' ? PAGE_B64_EN : PAGE_B64;
      var bytes;
      try {
        bytes = Uint8Array.from(atob(code), function (ch) { return ch.charCodeAt(0); });
      } catch (err) {
        /* A missing variant has to break loudly: quietly serving the Chinese
           page to an English host would look like a half-finished translation. */
        throw new Error('paper page variant "' + key + '" is missing; rebuild with tools/build_page.py');
      }
      pageHtml[key] = new TextDecoder('utf-8').decode(bytes);
      return pageHtml[key];
    }

    /* @shell-theme-begin */
    /* Host language, shared with the panel and the composer entry. The desk page
       is built per language; this only decides which variant gets loaded. */
    var localeHost = 'zh';

    function normalizeLang(value) {
      var text = String(value == null ? '' : value).trim().toLowerCase();
      if (!text) return null;
      if (text === 'zh' || text.indexOf('zh-') === 0 || text.indexOf('zh_') === 0) return 'zh';
      if (text === 'en' || text.indexOf('en-') === 0 || text.indexOf('en_') === 0) return 'en';
      return null;
    }

    /* prefs.lang wins (the user picked a language inside the desk); otherwise the
       host decides. An unrecognised host language stays on Chinese. */
    function resolveLang(snapshot) {
      var prefs = snapshot && snapshot.prefs;
      return normalizeLang(prefs && prefs.lang) || localeHost;
    }

    /* First-frame theme. The page hides its own content until body.os-ready
       (.os stays at opacity 0), so the only thing that can flash is the page's
       own background before boot. If <html data-theme> is already right when the
       srcdoc lands, there is nothing to flash.
       Order: snapshot prefs light/dark -> host body[data-ds-dark-theme] -> light. */
    function hostPrefersDark() {
      try {
        return !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      } catch (err) {
        return false;
      }
    }

    function firstFrameTheme(snapshot) {
      var prefs = snapshot && snapshot.prefs;
      var wanted = prefs && prefs.theme;
      if (wanted === 'light' || wanted === 'dark') return wanted;
      return hostPrefersDark() ? 'dark' : 'light';
    }

    /* First-frame skin. The page draws the classic desk until boot finishes, so
       the skin has to be on <html> before the srcdoc lands: otherwise a modern
       workspace flashes the paper desk for a frame. Whitelist only, like
       prefs.lang and prefs.theme; a missing or unknown value means classic. */
    function firstFrameSkin(snapshot) {
      return resolveSkin(snapshot);
    }

    /* One whitelist for every shell surface: the first frame and the composer
       entry's own chrome read the same resolver, so they can never disagree. */
    function resolveSkin(snapshot) {
      var prefs = snapshot && snapshot.prefs;
      return prefs && prefs.skin === 'modern' ? 'modern' : 'classic';
    }

    /* macOS puts the window traffic lights above the panel: DSH publishes the
       reserved height as --dsh-frame-top-clearance on html[data-platform=darwin].
       The frame is inset:0 now, so the value travels into the page as
       --cys-top-clearance and the page's own top bar paints that strip. */
    function hostIsDarwin() {
      try {
        return document.documentElement.getAttribute('data-platform') === 'darwin';
      } catch (err) {
        return false;
      }
    }

    function hostTopClearance() {
      if (!hostIsDarwin()) return '';
      try {
        var raw = getComputedStyle(document.documentElement).getPropertyValue('--dsh-frame-top-clearance');
        var value = String(raw || '').trim();
        return /^\d+(?:\.\d+)?px$/.test(value) ? value : '';
      } catch (err) {
        return '';
      }
    }

    function escapeInline(value) {
      return JSON.stringify(value).replace(/</g, '\\u003c');
    }

    function firstFramePage(page, theme, clearance, skin) {
      return page.replace(/<html\b([^>]*)>/i, function (match, attrs) {
        var next = String(attrs).replace(/\sdata-theme="[^"]*"/i, '').replace(/\sdata-skin="[^"]*"/i, '').replace(/\sstyle="[^"]*"/i, '');
        var style = clearance ? ' style="--cys-top-clearance:' + clearance + '"' : '';
        return '<html' + next + ' data-theme="' + theme + '" data-skin="' + skin + '"' + style + '>';
      });
    }

    function embed(snapshot, hostMode, revision) {
      var lang = resolveLang(snapshot);
      /* The language goes last so the host mode/snapshot payload keeps its place
         at the front of the document (the page reads it on first script run). */
      var boot = '<script>window.__SCHEDULE_HOST_MODE__=' + (hostMode ? 'true' : 'false')
        + ';window.__SCHEDULE_HOST_SNAPSHOT__=' + (snapshot ? escapeInline(snapshot) : 'null')
        + ';window.__SCHEDULE_HOST_REVISION__=' + (Number(revision) || 0)
        + ';window.__SCHEDULE_LANG__=' + escapeInline(lang)
        + ';</' + 'script>';
      var page = firstFramePage(basePage(lang), firstFrameTheme(snapshot), hostTopClearance(), firstFrameSkin(snapshot));
      return page.replace('<script>', boot + '<script>');
    }
    /* @shell-theme-end */

    /* ---------- language: one dictionary, one resolved language ---------- */

    /* Every user-visible string of the shell lives here exactly once. The
       composer entry and the panel render through textFor(uiLang, ...), and the
       host locale service is handed this same object for its own lookups. */
    /* @dictionary-begin */
    var DICTIONARY = {
      zh: {
        panel: '便签',
        'panel.frameTitle': '便签',
        'panel.opening': '正在打开纸屿…',
        'panel.autosave': '内容会自动保存',
        'panel.hostNote': '本地缓存 · 同步失败',
        'prompt.title': '提示词',
        'prompt.buttonTitle': '把常用提示词填进输入框',
        'prompt.listLabel': '提示词列表',
        'prompt.count': '提示词 · {n} 条',
        'prompt.keys': '↑↓ 选择 · Enter 填入 · Esc 关闭',
        'prompt.loading': '正在读取提示词…',
        'prompt.error': '读取提示词失败，',
        'prompt.retry': '重试',
        'prompt.empty': '还没有提示词。先在便签的「提示词」里写几条。',
        'prompt.untitled': '未命名提示词',
        'prompt.pinnedLabel': '已置顶',
        'prompt.pin': '置顶',
        'prompt.builtin': '内置',
        'prompt.manage': '在便签里管理 ↗',
        'prompt.emptyBody': '这条提示词还没有正文。',
        'prompt.notReady': '输入框还没准备好，稍后再试。',
        'prompt.busy': '输入框正在发送，稍后再试。',
        'refs.title': '纸屿关联',
        'refs.session': '当前对话',
        'refs.workspace': '当前工作区',
        'refs.untitled': '未命名',
        'refs.stickies': '便签',
        'refs.notes': '纸页',
        'refs.calendar': '待办',
        'refs.complete': '完成：{title}',
        'refs.undo': '撤销完成：{title}',
        'refs.refresh': '刷新',
        'refs.keep': '保留当前',
        'refs.error': '无法更新待办，请刷新后重试。',
        'refs.conflict': '纸屿已有更新，本次操作未保存。',
        'refs.unavailable': '关联目标不可用，请检查工作区或对话是否仍存在。',
        'refs.archived': '对话已归档，请先在 DSH 中恢复。',
        'refs.unsaved': '未能确认纸屿已保存，已取消跳转。',
        'refs.confirm': '“{title}”暂无可用对话。打开工作区将新建或复用空白对话，是否继续？',
      },
      en: {
        panel: 'Sticky',
        'panel.frameTitle': 'Sticky notes',
        'panel.opening': 'Opening Paper Isle…',
        'panel.autosave': 'Your work saves automatically',
        'panel.hostNote': 'Local copy · sync failed',
        'prompt.title': 'Prompts',
        'prompt.buttonTitle': 'Insert a saved prompt into the composer',
        'prompt.listLabel': 'Prompt list',
        'prompt.count': 'Prompts · {n}',
        'prompt.keys': '↑↓ to choose · Enter to insert · Esc to close',
        'prompt.loading': 'Reading prompts…',
        'prompt.error': 'Could not read prompts. ',
        'prompt.retry': 'Retry',
        'prompt.empty': 'No prompts yet. Add a few in the desk under Prompts.',
        'prompt.untitled': 'Untitled prompt',
        'prompt.pinnedLabel': 'Pinned',
        'prompt.pin': 'Pinned',
        'prompt.builtin': 'Built-in',
        'prompt.manage': 'Manage in the desk ↗',
        'prompt.emptyBody': 'This prompt has no text yet.',
        'prompt.notReady': 'The composer is not ready yet. Try again in a moment.',
        'prompt.busy': 'The composer is sending. Try again in a moment.',
        'refs.title': 'Paper Isle links',
        'refs.session': 'This conversation',
        'refs.workspace': 'This workspace',
        'refs.untitled': 'Untitled',
        'refs.stickies': 'Sticky note',
        'refs.notes': 'Page',
        'refs.calendar': 'Task',
        'refs.complete': 'Complete: {title}',
        'refs.undo': 'Undo completion: {title}',
        'refs.refresh': 'Refresh',
        'refs.keep': 'Keep current view',
        'refs.error': 'Could not update the task. Refresh and try again.',
        'refs.conflict': 'Paper Isle has changed. This action was not saved.',
        'refs.unavailable': 'Link unavailable. Check the workspace or conversation.',
        'refs.archived': 'This conversation is archived. Restore it in DSH first.',
        'refs.unsaved': 'Could not confirm a save. Staying in Paper Isle.',
        'refs.confirm': 'No conversation is available in “{title}”. Open the workspace and create or reuse a blank conversation?',
      },
    };

    /* Same {name} interpolation the host t() uses, but keyed by an explicit
       language: the shell follows the plugin's resolved language, which can
       differ from the host locale (host English, desk pinned to Chinese). */
    function textFor(lang, key, params) {
      var table = DICTIONARY[lang === 'en' ? 'en' : 'zh'];
      var template = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : key;
      if (!params) return template;
      return String(template).replace(/\{(\w+)\}/g, function (match, name) {
        return Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match;
      });
    }
    /* @dictionary-end */

    /* uiLang is what the shell's own chrome renders in: prefs.lang once the user
       pinned one inside the desk, otherwise the host locale. latestSnapshot is
       the newest workspace state any surface has seen; before it arrives the
       host locale decides, which is the boundary the composer entry lives with. */
    var uiLang = 'zh';
    var latestSnapshot = null;
    var uiLangListeners = [];

    function onUiLang(listener) {
      uiLangListeners.push(listener);
      return function () {
        var index = uiLangListeners.indexOf(listener);
        if (index !== -1) uiLangListeners.splice(index, 1);
      };
    }

    function refreshUiLang() {
      var next = resolveLang(latestSnapshot);
      if (next === uiLang) return;
      uiLang = next;
      uiLangListeners.slice().forEach(function (listener) {
        try { listener(next); } catch (err) { /* one listener must not starve the rest */ }
      });
    }

    /* One entry point for "a newer workspace snapshot arrived". */
    function publishSnapshot(snapshot) {
      latestSnapshot = snapshot || null;
      refreshUiLang();
      refreshUiSkin();
    }

    function notifyRevision(data) {
      try {
        if (typeof notifyDeskRevision === 'function' && data) notifyDeskRevision(data);
      } catch (err) { /* optional links integration must not break persistence */ }
    }

    /* The desk's skin also drives the composer entry's chrome. Same pattern as
       uiLang: one resolver, one listener list, no second source of truth. */
    var uiSkin = 'classic';
    var uiSkinListeners = [];

    function onUiSkin(listener) {
      uiSkinListeners.push(listener);
      return function () {
        var index = uiSkinListeners.indexOf(listener);
        if (index !== -1) uiSkinListeners.splice(index, 1);
      };
    }

    function refreshUiSkin() {
      var next = resolveSkin(latestSnapshot);
      if (next === uiSkin) return;
      uiSkin = next;
      uiSkinListeners.slice().forEach(function (listener) {
        try { listener(next); } catch (err) { /* one listener must not starve the rest */ }
      });
    }

    function publishHostLang(next) {
      if (!next || next === localeHost) return;
      localeHost = next;
      refreshUiLang();
    }

    function readHostLang(ctx) {
      try {
        var api = ctx && ctx.locale;
        if (!api || typeof api.getLocale !== 'function') return null;
        return normalizeLang(api.getLocale().active);
      } catch (err) {
        return null;
      }
    }

    var CSS = [
      '.cys-panel{position:relative;flex:1 1 auto;min-width:0;min-height:0;height:100%;overflow:hidden;background:transparent;}',
      // One sizing path: the frame always fills the panel. The macOS 48px window
      // clearance is no longer subtracted from the frame (pushing it down while it
      // still asked for height:100% overflowed the panel and the clip ate the dock).
      // It travels into the page as --cys-top-clearance instead, so the page's own
      // top bar paints that strip and the shell never shows a bare warm band.
      '.cys-frame{position:absolute;inset:0;display:block;width:100%;height:100%;border:0;background:transparent;}',
      '.cys-loading{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:var(--dsw-alias-label-secondary,#61666b);background:var(--dsw-alias-bg-base,transparent);font-family:"PingFang SC","Microsoft YaHei",sans-serif;font-size:14px;}',
      '.cys-loading__mark{display:grid;width:42px;height:42px;place-items:center;border:1px solid var(--dsw-alias-border-l3,rgba(120,120,120,.36));border-radius:50%;color:var(--dsw-alias-label-tertiary,#8a8f98);font-family:serif;font-size:17px;}',
      '.cys-loading__sub{color:var(--dsw-alias-label-tertiary,#8a8f98);font-size:12px;}',
      '.cys-error{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;color:var(--dsw-alias-label-secondary,#61666b);background:var(--dsw-alias-bg-base,transparent);font-family:"PingFang SC","Microsoft YaHei",sans-serif;font-size:14px;text-align:center;}',
      '.cys-btn{min-height:34px;padding:6px 16px;border:1px solid var(--dsw-alias-border-l3,rgba(120,120,120,.36));border-radius:3px;color:var(--dsw-alias-label-primary,#222);background:var(--dsw-alias-bg-layer-2,transparent);font:inherit;cursor:pointer;}',
      '.cys-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(120,120,120,.12));}',
      '.cys-sidebar-icon{display:inline-flex;align-items:center;justify-content:center;width:100%;height:100%;}',
      '.cys-sidebar-icon svg{display:block;width:100%;height:100%;overflow:visible;}',
      '.cys-host-note{position:absolute;right:10px;bottom:10px;z-index:4;padding:3px 8px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,120,.24));border-radius:999px;color:var(--dsw-alias-label-tertiary,#8a8f98);background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,rgba(120,120,120,.08)));font:11px/1.4 "PingFang SC","Microsoft YaHei",sans-serif;pointer-events:none;}',
      // Composer entry: a compact chip that matches the host tool row, plus a
      // fixed-position panel (same pattern the host uses for its own popovers,
      // so the composer card's ancestors cannot clip it).
      '.cys-prompt-root{position:relative;display:inline-flex;flex:none;align-items:center;}',
      '.cys-prompt-btn{display:inline-flex;height:24px;align-items:center;gap:4px;padding:0 7px;border:0;border-radius:var(--dsw-radius-sm,4px);color:var(--dsw-alias-label-tertiary);background:transparent;font-family:inherit;font-size:var(--dsh-content-font-size-secondary,13px);line-height:20px;cursor:pointer;white-space:nowrap;}',
      '.cys-prompt-btn:hover,.cys-prompt-btn[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);}',
      '.cys-prompt-btn svg{display:block;width:14px;height:14px;flex:none;}',
      '.cys-prompt-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px;}',
      '.cys-prompt-pop{position:fixed;z-index:1200;display:flex;width:320px;max-height:340px;flex-direction:column;overflow:hidden;border:1px solid var(--dsw-alias-border-l1,rgba(120,120,120,.2));border-radius:var(--dsw-radius-lg,10px);background:var(--dsw-specific-menu,#fff);box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.18));backdrop-filter:var(--dsw-menu-backdrop-filter,none);font-family:inherit;color:var(--dsw-alias-label-primary,#222);}',
      '.cys-prompt-pop__head{display:flex;flex:none;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(120,120,120,.16));color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;}',
      '.cys-prompt-pop__list{margin:0;padding:4px;list-style:none;overflow-y:auto;min-height:0;}',
      '.cys-prompt-pop__item{display:block;width:100%;box-sizing:border-box;padding:7px 9px;border:0;border-radius:var(--dsw-radius-sm,4px);background:transparent;text-align:left;cursor:pointer;color:inherit;font:inherit;}',
      '.cys-prompt-pop__item:hover,.cys-prompt-pop__item[data-active="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));}',
      '.cys-prompt-pop__title{display:flex;align-items:center;gap:5px;font-size:13px;font-weight:500;line-height:19px;}',
      '.cys-prompt-pop__pin{flex:none;color:var(--dsw-alias-label-tertiary);font-size:11px;}',
      '.cys-prompt-pop__body{display:-webkit-box;overflow:hidden;margin-top:1px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:17px;-webkit-box-orient:vertical;-webkit-line-clamp:2;}',
      '.cys-prompt-pop__foot{display:flex;flex:none;align-items:center;justify-content:flex-end;gap:8px;padding:7px 10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(120,120,120,.16));}',
      '.cys-prompt-pop__link{border:0;background:transparent;color:var(--dsw-alias-state-business-primary,#2b6cb0);font:inherit;font-size:12px;line-height:18px;cursor:pointer;padding:2px 4px;border-radius:var(--dsw-radius-sm,4px);}',
      '.cys-prompt-pop__link:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));}',
      '.cys-prompt-pop__hint{padding:14px 12px;color:var(--dsw-alias-label-tertiary);font-size:12.5px;line-height:19px;text-align:center;}',
      '.cys-linked{width:min(340px,calc(100vw - 16px));max-height:min(380px,calc(100vh - 16px));overflow:auto;padding:6px;box-sizing:border-box;}',
      '.cys-linked h4{margin:6px 8px;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:500;line-height:18px;}',
      '.cys-linked__row{display:flex;align-items:center;gap:6px;padding:0 6px;border-radius:6px;}',
      '.cys-linked__row:hover{background:var(--dsw-alias-interactive-bg-hover);}',
      '.cys-linked__row input{flex:none;cursor:pointer;accent-color:var(--dsw-alias-brand-primary);}',
      '.cys-linked__row button{min-width:0;flex:1;display:flex;align-items:center;gap:8px;padding:7px 2px;border:0;background:none;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer;}',
      '.cys-linked__row small{color:var(--dsw-alias-label-secondary);white-space:nowrap;}',
      '.cys-linked__row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.cys-linked__row input:checked+button span{text-decoration:line-through;opacity:.65;}',
      '.cys-linked__notice{padding:6px 8px;color:var(--dsw-alias-state-error-primary);font-size:12px;}',
      // Modern skin (0.6.0): the composer chip and its popup follow the desk's
      // native-soft language. Host tokens only — the shell still paints no plugin
      // colour, and classic keeps every value above untouched.
      // The popup is portaled to <body> (0.6.1), so its skin is read from its own
      // data-cys-skin instead of an ancestor selector inside the composer card.
      '.cys-prompt-root[data-cys-skin="modern"] .cys-prompt-btn{height:28px;padding:0 9px;border-radius:10px;color:var(--dsw-alias-label-secondary,inherit);background:var(--dsw-alias-bg-layer-2,transparent);}',
      '.cys-prompt-root[data-cys-skin="modern"] .cys-prompt-btn:hover,.cys-prompt-root[data-cys-skin="modern"] .cys-prompt-btn[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover,transparent);color:var(--dsw-alias-label-primary,inherit);}',
      '.cys-prompt-pop[data-cys-skin="modern"]{width:340px;border-radius:14px;}',
      '.cys-prompt-pop[data-cys-skin="modern"] .cys-prompt-pop__head{padding:10px 13px;}',
      '.cys-prompt-pop[data-cys-skin="modern"] .cys-prompt-pop__item{border-radius:8px;padding:8px 10px;}',
      '.cys-prompt-pop[data-cys-skin="modern"] .cys-prompt-pop__foot{padding:8px 12px;}',
    ].join('');

    function ensureStyle() {
      if (document.querySelector('style[data-plugin="' + NS + '"]')) return;
      var style = document.createElement('style');
      style.dataset.plugin = NS;
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    function SidebarIcon(props) {
      var size = props && props.size ? props.size : 16;
      return React.createElement('span', {
        className: 'cys-sidebar-icon',
        style: { width: size + 'px', height: size + 'px' },
        'aria-hidden': 'true',
        dangerouslySetInnerHTML: { __html: ICON_SVG },
      });
    }

    function hostFetch(method, body, keepalive) {
      return fetch(ROUTE, {
        method: method,
        credentials: 'same-origin',
        headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        keepalive: !!keepalive,
      });
    }

    /* ---------- host workspace: one read, shared ---------- */

    /* The desk page is the only writer. This half only reads, and it reads
       through one cache: the plugin prefetches on start-up (see apply), so the
       composer entry and the panel both get that same response and opening the
       panel does not pay a second round trip before it can paint. Every write
       that lands invalidates the cache, so a later read is never served stale. */
    var workspaceCache = { data: null, promise: null };
    var closingDesk = Promise.resolve(true);

    function flushDeskBeforeNavigation() {
      return closingDesk.then(function (closed) {
        if (!deskApi) return closed;
        return deskApi.flushBeforeNavigation();
      }).catch(function () { return false; });
    }

    function acceptDeskPatch(data) {
      if (!data || !data.ok || workspaceCache.data && workspaceCache.data.revision > data.revision) return;
      workspaceCache.data = data;
      publishSnapshot(data.snapshot);
      notifyRevision(data);
      if (deskApi && deskApi.acceptPatch) deskApi.acceptPatch(data);
    }

    function loadWorkspace(options) {
      var force = !!(options && options.force);
      if (!force && workspaceCache.data) return Promise.resolve(workspaceCache.data);
      if (workspaceCache.promise) return workspaceCache.promise;
      workspaceCache.promise = hostFetch('GET').then(function (response) {
        if (!response.ok) throw new Error('workspace ' + response.status);
        return response.json();
      }).then(function (data) {
        if (!data || data.ok !== true || !Number.isSafeInteger(data.revision) || data.revision < 0) throw new Error('workspace unavailable');
        if (workspaceCache.data && workspaceCache.data.revision > data.revision) return workspaceCache.data;
        workspaceCache.data = data;
        notifyRevision({ snapshot: data.snapshot || null, revision: Number(data.revision) || 0, savedAt: data.savedAt || null });
        /* First read fills the shared snapshot (the composer entry resolves its
           language from it); a later read never overwrites a newer live state. */
        if (!latestSnapshot) publishSnapshot(data.snapshot || null);
        return data;
      }).finally(function () {
        workspaceCache.promise = null;
      });
      return workspaceCache.promise;
    }

    function invalidateWorkspace() {
      workspaceCache.data = null;
    }

    /* ---------- prompt library: data + composer entry ---------- */

    /* Built-in prompts: one source (assets/builtin-prompts.json), injected at build
       for both languages so the composer and the desk page always agree. */
    var BUILTIN_PROMPTS = /*__BUILTIN_PROMPTS_I18N__*/{zh:[],en:[]};

    function builtinPromptsFor(lang) {
      var table = BUILTIN_PROMPTS || {};
      var list = lang === 'en' ? table.en : table.zh;
      return Array.isArray(list) ? list : [];
    }

    /* Composer-side view of the prompt list, derived from the cached workspace. */
    var promptCache = { snapshot: null, savedAt: 0, inflight: null };

    /* @prompt-model-begin */
    /* 提示词列表顺序：用户置顶（更新时间倒序）→ 内置（固定顺序）→ 其他用户提示词。
       Built-ins are read-only product content, never part of the stored snapshot. */
    function normalizePrompts(snapshot, builtins) {
      var user = snapshot && Array.isArray(snapshot.prompts) ? snapshot.prompts.filter(function (item) {
        return item && typeof item.id === 'string' && typeof item.body === 'string';
      }).map(function (item) {
        var title = typeof item.title === 'string' ? item.title : '';
        /* Old versions stored a language-specific title sentinel in the data. The page
           normalizes it on load, but the composer can read a legacy snapshot before
           that save lands, so fold the two known legacy values here as well. */
        if (title === '未命名提示词' || title === 'Untitled prompt') title = '';
        return {
          id: item.id,
          /* An empty title stays empty: the data must never carry a language-specific
             sentinel. untitled is the flag the UI uses to draw a localized placeholder. */
          title: title,
          untitled: !title,
          body: item.body,
          pinned: !!item.pinned,
          updatedAt: Number(item.updatedAt) || 0,
          builtin: false,
        };
      }) : [];
      user.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      var preset = (Array.isArray(builtins) ? builtins : []).filter(function (item) {
        return item && typeof item.id === 'string' && typeof item.body === 'string';
      }).map(function (item) {
        var title = typeof item.title === 'string' ? item.title : '';
        return {
          id: item.id,
          title: title,
          untitled: !title,
          body: item.body,
          pinned: false,
          builtin: true,
          updatedAt: 0,
        };
      });
      var presetIds = {};
      preset.forEach(function (item) { presetIds[item.id] = true; });
      user = user.filter(function (item) { return !presetIds[item.id]; });
      return user.filter(function (item) { return item.pinned; })
        .concat(preset, user.filter(function (item) { return !item.pinned; }));
    }

    /* Insert semantics, kept pure so it can be tested without a browser:
       1) caret insertion through the public action face (one undoable edit)
       2) empty/stale draft falls back to whole-draft fill (keeps paragraphs)
       3) a second attempt before giving up, then an honest refusal. */
    function applyPrompt(inputActions, body) {
      if (!inputActions) return { ok: false, reason: 'unavailable' };
      if (typeof body !== 'string' || !body.trim()) return { ok: false, reason: 'empty' };
      var canInsert = typeof inputActions.captureInsertion === 'function' && typeof inputActions.insertText === 'function';
      if (canInsert) {
        try {
          var span = inputActions.captureInsertion();
          if (span && inputActions.insertText(body, span) === true) return { ok: true, via: 'insert' };
        } catch (err) { /* fall through to the draft fallback */ }
      }
      if (typeof inputActions.setDraft === 'function') {
        try {
          inputActions.setDraft(body);
          return { ok: true, via: 'draft' };
        } catch (err2) { /* fall through */ }
      }
      if (canInsert) {
        try {
          var retry = inputActions.captureInsertion();
          if (retry && inputActions.insertText(body, retry) === true) return { ok: true, via: 'retry' };
        } catch (err3) { /* give up below */ }
      }
      return { ok: false, reason: 'busy' };
    }
    /* @prompt-model-end */

    function loadPrompts(options) {
      if (promptCache.inflight) return promptCache.inflight;
      promptCache.inflight = loadWorkspace(options).then(function (data) {
        promptCache.snapshot = data.snapshot || null;
        promptCache.savedAt = Number(data.savedAt) || 0;
        return promptCache.snapshot;
      }).finally(function () {
        promptCache.inflight = null;
      });
      return promptCache.inflight;
    }

    var PROMPT_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2.6h10v7.2L9.4 13.4H3z"/><path d="M12.6 9.8H9.4v3.6"/><path d="M5.2 5.2h5.6M5.2 7.6h3.8"/></svg>';

    /* @popover-box-begin */
    /* Pure viewport math for the composer popup (0.6.1). The panel hangs above
       its anchor when that fits, otherwise it flips below; either edge stays
       inside the viewport with a margin. DOM- and state-free on purpose: the
       composer seat's own `will-change: transform` (DSH 0.2.2) is what used to
       displace every fixed-position child, so this part must be provable in
       plain Node instead of only on a real machine. */
    function promptPopoverBox(anchor, panel, viewport, margin) {
      var m = margin > 0 ? margin : 8;
      var width = panel.width > 0 ? panel.width : 320;
      var height = panel.height > 0 ? panel.height : 320;
      var left = anchor.left;
      if (left + width > viewport.width - m) left = viewport.width - m - width;
      if (left < m) left = m;
      var above = anchor.top - height - m;
      var top = above >= m ? above : anchor.bottom + m;
      if (top + height > viewport.height - m) top = viewport.height - m - height;
      if (top < m) top = m;
      return { left: Math.round(left), top: Math.round(top) };
    }
    /* @popover-box-end */

    function PromptEntry(props) {
      var inputActions = props && props.inputActions;
      var [open, setOpen] = React.useState(false);
      var [snapshot, setSnapshot] = React.useState(promptCache.snapshot);
      var [status, setStatus] = React.useState(promptCache.snapshot ? 'ready' : 'loading');
      var [active, setActive] = React.useState(0);
      var [notice, setNotice] = React.useState('');
      var [pos, setPos] = React.useState(null);
      var rootRef = React.useRef(null);
      var panelRef = React.useRef(null);
      var listRef = React.useRef(null);
      var returnFocusRef = React.useRef(null);
      var [, setLangTick] = React.useState(0);
      var [, setSkinTick] = React.useState(0);

      /* A host language switch does not remount this component, and the template
         function is live, so one render pass is all the translated text needs. */
      React.useEffect(function () {
        return onUiLang(function () { setLangTick(function (value) { return value + 1; }); });
      }, []);

      /* A skin switch inside the desk arrives as an ordinary snapshot save. The
         chip re-renders from the same resolver the first frame used. */
      React.useEffect(function () {
        return onUiSkin(function () { setSkinTick(function (value) { return value + 1; }); });
      }, []);

      /* The composer popup always asks for a fresh copy (the desk page may have
         edited a prompt since the cache was filled); the mount-time call rides
         the cache so a plugin start-up prefetch is not wasted. */
      var refresh = React.useCallback(function (force) {
        setStatus(function (prev) { return promptCache.snapshot ? prev : 'loading'; });
        loadPrompts({ force: !!force }).then(function (next) {
          setSnapshot(next);
          setStatus('ready');
          setActive(0);
        }).catch(function () {
          setStatus('error');
        });
      }, []);

      React.useEffect(function () {
        refresh();
      }, [refresh]);

      var close = React.useCallback(function (restoreFocus) {
        setOpen(false);
        setNotice('');
        /* A closed popup forgets where it was: the next open measures again and
           paints at its new anchor instead of flashing the previous position. */
        setPos(null);
        if (restoreFocus !== false) {
          var previous = returnFocusRef.current;
          returnFocusRef.current = null;
          if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
            try { previous.focus({ preventScroll: true }); } catch (err) { /* focus is best-effort */ }
          }
        }
      }, []);

      var items = normalizePrompts(snapshot, builtinPromptsFor(uiLang));

      /* Placement is viewport math on purpose: the popup is portaled to <body>
         (0.6.1), so `position: fixed` is relative to the viewport again. DSH
         0.2.2 gives the composer seat `will-change: transform` while a
         conversation is active, which turns that ancestor into the containing
         block for fixed descendants — every coordinate computed here used to be
         added to the seat's origin, so the popup landed near the bottom edge (or
         off-screen) and jumped whenever its measured height changed. */
      var place = React.useCallback(function () {
        var root = rootRef.current;
        if (!root) return;
        var rect = root.getBoundingClientRect();
        var panel = panelRef.current;
        var width = panel && panel.offsetWidth ? panel.offsetWidth : 320;
        var height = panel ? Math.min(panel.offsetHeight || 320, 340) : 320;
        var box = promptPopoverBox(
          { left: rect.left, top: rect.top, bottom: rect.bottom },
          { width: width, height: height },
          { width: window.innerWidth, height: window.innerHeight },
          8);
        setPos({ left: box.left + 'px', top: box.top + 'px' });
      }, []);

      var openPanel = React.useCallback(function () {
        if (open) { close(); return; }
        returnFocusRef.current = document.activeElement;
        setPos(null);
        setOpen(true);
        setNotice('');
        refresh(true);
      }, [open, close, refresh]);

      /* Place once the panel is in the layout (its real height decides the flip
         and the top edge), then again on the next frame for fonts or a scrollbar
         that land after it. `items` re-runs it when the list arrives later. */
      React.useLayoutEffect(function () {
        if (!open) return undefined;
        place();
        var frame = window.requestAnimationFrame(function () {
          place();
          var list = listRef.current;
          if (list && !list.contains(document.activeElement)) {
            try { list.focus({ preventScroll: true }); } catch (err) { /* focus is best-effort */ }
          }
        });
        return function () { window.cancelAnimationFrame(frame); };
      }, [open, place, items.length, status]);

      React.useEffect(function () {
        if (!open) return undefined;
        function onPointerDown(event) {
          var root = rootRef.current;
          var panel = panelRef.current;
          if (!root || !panel) return;
          if (root.contains(event.target) || panel.contains(event.target)) return;
          close();
        }
        function onKeyDown(event) {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }
        /* A scrolling transcript or a resized window moves the anchor; follow it
           instead of dismissing the popup (0.6.1). */
        var followFrame = 0;
        function onViewportChange() {
          if (followFrame) return;
          followFrame = window.requestAnimationFrame(function () {
            followFrame = 0;
            place();
          });
        }
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('resize', onViewportChange);
        window.addEventListener('scroll', onViewportChange, true);
        return function () {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown, true);
          window.removeEventListener('resize', onViewportChange);
          window.removeEventListener('scroll', onViewportChange, true);
          if (followFrame) window.cancelAnimationFrame(followFrame);
        };
      }, [open, close, place]);

      var insert = React.useCallback(function (item) {
        if (!inputActions || !item) return;
        var body = item.body;
        if (!body.trim()) {
          setNotice(textFor(uiLang, 'prompt.emptyBody'));
          return;
        }
        var result = applyPrompt(inputActions, body);
        if (!result.ok) {
          setNotice(result.reason === 'empty'
            ? textFor(uiLang, 'prompt.emptyBody')
            : (result.reason === 'unavailable' ? textFor(uiLang, 'prompt.notReady') : textFor(uiLang, 'prompt.busy')));
          return;
        }
        close();
      }, [inputActions, close]);

      var onListKeyDown = React.useCallback(function (event) {
        if (!items.length) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          var delta = event.key === 'ArrowDown' ? 1 : -1;
          var next = (active + delta + items.length) % items.length;
          setActive(next);
          var node = listRef.current && listRef.current.querySelector('[data-index="' + next + '"]');
          if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
          return;
        }
        if (event.key === 'Home') { event.preventDefault(); setActive(0); return; }
        if (event.key === 'End') { event.preventDefault(); setActive(items.length - 1); return; }
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          insert(items[active]);
        }
      }, [items, active, insert]);

      var label = textFor(uiLang, 'prompt.title');
      var body = null;
      if (status === 'loading') {
        body = React.createElement('div', { className: 'cys-prompt-pop__hint' }, textFor(uiLang, 'prompt.loading'));
      } else if (status === 'error') {
        body = React.createElement('div', { className: 'cys-prompt-pop__hint' },
          textFor(uiLang, 'prompt.error'),
          React.createElement('button', {
            type: 'button',
            className: 'cys-prompt-pop__link',
            onClick: function () { refresh(); },
          }, textFor(uiLang, 'prompt.retry')));
      } else if (!items.length) {
        body = React.createElement('div', { className: 'cys-prompt-pop__hint' },
          textFor(uiLang, 'prompt.empty'));
      } else {
        body = React.createElement('ul', {
          className: 'cys-prompt-pop__list',
          ref: listRef,
          role: 'listbox',
          tabIndex: -1,
          'aria-label': textFor(uiLang, 'prompt.listLabel'),
          onKeyDown: onListKeyDown,
        }, items.map(function (item, index) {
          return React.createElement('li', { key: item.id, role: 'none' },
            React.createElement('button', {
              type: 'button',
              role: 'option',
              'aria-selected': index === active ? 'true' : 'false',
              'data-active': index === active ? 'true' : 'false',
              'data-index': String(index),
              className: 'cys-prompt-pop__item',
              onMouseEnter: function () { setActive(index); },
              onClick: function () { insert(item); },
            },
              React.createElement('span', { className: 'cys-prompt-pop__title' },
                item.untitled ? textFor(uiLang, 'prompt.untitled') : item.title,
                item.builtin
                  ? React.createElement('span', { className: 'cys-prompt-pop__pin', 'data-builtin': 'true' }, textFor(uiLang, 'prompt.builtin'))
                  : (item.pinned ? React.createElement('span', { className: 'cys-prompt-pop__pin', 'aria-label': textFor(uiLang, 'prompt.pinnedLabel') }, textFor(uiLang, 'prompt.pin')) : null)),
              React.createElement('span', { className: 'cys-prompt-pop__body' }, item.body)));
        }));
      }

      /* The popup is portaled to <body>: inside the composer it would inherit the
         host's containing block for fixed descendants (see `place`). The skin
         travels on the panel itself, because the composer root is no longer an
         ancestor of it. */
      var panel = open ? React.createElement('div', {
        className: 'cys-prompt-pop',
        ref: panelRef,
        role: 'dialog',
        'aria-label': textFor(uiLang, 'prompt.title'),
        'data-cys-skin': uiSkin,
        style: pos || { visibility: 'hidden' },
        onMouseDown: function (event) { event.preventDefault(); },
      },
        React.createElement('div', { className: 'cys-prompt-pop__head' },
          React.createElement('span', null, items.length ? textFor(uiLang, 'prompt.count', { n: items.length }) : textFor(uiLang, 'prompt.title')),
          React.createElement('span', null, textFor(uiLang, 'prompt.keys'))),
        notice ? React.createElement('div', { className: 'cys-prompt-pop__hint' }, notice) : null,
        body,
        React.createElement('div', { className: 'cys-prompt-pop__foot' },
          React.createElement('button', {
            type: 'button',
            className: 'cys-prompt-pop__link',
            onClick: function () { close(); openDesk('prompts'); },
          }, textFor(uiLang, 'prompt.manage')))) : null;

      return React.createElement('span', { className: 'cys-prompt-root', ref: rootRef, 'data-cys-skin': uiSkin },
        React.createElement('button', {
          type: 'button',
          className: 'cys-prompt-btn',
          'aria-haspopup': 'dialog',
          'aria-expanded': open ? 'true' : 'false',
          title: textFor(uiLang, 'prompt.buttonTitle'),
          onClick: openPanel,
          onMouseDown: function (event) { event.preventDefault(); },
          dangerouslySetInnerHTML: { __html: PROMPT_ICON + '<span>' + label + '</span>' },
        }),
        panel ? ReactDOM.createPortal(panel, document.body) : null);
    }

    /* Deep link into the desk panel: select the panel, then hand the page an
       open-app instruction once its iframe is mounted (see PaperPanel). */
    var pendingApp = null;
    var panelSelector = null;

    function openDesk(appId, target) {
      pendingLocateTarget = locationFor(target);
      pendingApp = pendingLocateTarget ? null : appId;
      var select = (deskApi && deskApi.selectPanel) || panelSelector;
      try {
        select(PANEL_ID);
        return true;
      } catch (err) {
        pendingApp = pendingLocateTarget = null;
        return false;
      }
    }

    var deskApi = null;
    var uiWorkspaceService = null;
    var deskRecord = { revision: 0, snapshot: null };
    var pendingLocateTarget = null;
    var lastCatalogBody = '';
    var deskRevisionListeners = [];

    function notifyDeskRevision(data) {
      if (!data || !Number.isSafeInteger(data.revision) || data.revision < 0) return;
      deskRecord = { snapshot: data.snapshot || null, revision: data.revision };
      deskRevisionListeners.slice().forEach(function (listener) {
        try { listener(); } catch (err) { /* one view must not starve the others */ }
      });
    }

    function subscribeDeskRevision(listener) {
      deskRevisionListeners.push(listener);
      return function () {
        var index = deskRevisionListeners.indexOf(listener);
        if (index !== -1) deskRevisionListeners.splice(index, 1);
      };
    }

    function readDeskRecord() { return deskRecord; }

    function postDeskMessage(message) {
      var frame = deskApi && typeof deskApi.frame === 'function' ? deskApi.frame() : null;
      if (!frame || !frame.contentWindow) return false;
      try {
        frame.contentWindow.postMessage(message, window.location.origin);
        return true;
      } catch (err) {
        return false;
      }
    }

    /* @desk-links-begin */
    /* Only send display metadata. Paths, history and Session projections stay in DSH. */
    function deskCatalogFromProps(workspaceState, byId) {
      if (!workspaceState || workspaceState.phase === 'pending' || workspaceState.state === 'error' ||
          !Array.isArray(workspaceState.items) || !byId) return null;
      var archived = new Set(workspaceState.archivedSessionIds);
      return workspaceState.items.map(function (workspace) {
        var sessions = workspace.sessionIds.filter(function (id) {
          var row = byId[id];
          return row && !row.blank && row.origin !== 'side' && row.origin !== 'subagent';
        }).sort(function (a, b) {
          return Number(archived.has(a)) - Number(archived.has(b)) || byId[b].updatedAt - byId[a].updatedAt;
        }).map(function (id) {
          return { sessionId: id, title: byId[id].title || textFor(uiLang, 'refs.untitled'), archived: archived.has(id) };
        });
        return { workspaceId: workspace.workspaceId, title: workspace.title || textFor(uiLang, 'refs.untitled'), sessions: sessions };
      });
    }

    function workspaceIdForSession(workspaceState, sessionId) {
      var items = workspaceState && Array.isArray(workspaceState.items) ? workspaceState.items : [];
      var found = items.find(function (workspace) {
        return Array.isArray(workspace.sessionIds) && workspace.sessionIds.some(function (id) {
          return String(id) === String(sessionId || '');
        });
      });
      return found ? String(found.workspaceId) : '';
    }

    function localDay(date) {
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    }

    function locationFor(row) {
      if (!row || !['calendar', 'notes', 'stickies'].includes(row.appId) || typeof row.id !== 'string' || !row.id) return null;
      var result = { appId: row.appId, id: row.id };
      if (row.appId === 'calendar' && /^\d{4}-\d{2}-\d{2}$/.test(row.day)) result.day = row.day;
      return result;
    }

    function contentReferenceRows(snapshot, sessionId, workspaceId, today, undoId) {
      if (!snapshot || !sessionId || !workspaceId) return [];
      var rows = [];
      function collect(list, appId) {
        if (!Array.isArray(list)) return;
        list.forEach(function (item) {
          if (!item || !item.id || !Array.isArray(item.references) || item.trashedAt > 0) return;
          if (appId === 'notes' && item.kind !== 'note') return;
          var type = null;
          item.references.forEach(function (ref) {
            if (!ref || ref.workspaceId !== workspaceId) return;
            if (ref.type === 'session' && ref.sessionId === sessionId) type = 'session';
            if (!type && ref.type === 'workspace') type = 'workspace';
          });
          if (!type) return;
          var row = { appId: appId, id: item.id, type: type,
            label: String(item.title || item.name || item.text || '').trim().slice(0, 120) || textFor(uiLang, 'refs.untitled') };
          if (appId === 'calendar') {
            if (item.resolvedAt > 0 || !item.date || (item.repeat === 'daily' && item.date > today)) return;
            row.day = item.repeat === 'daily' ? today : item.date;
            row.done = Array.isArray(item.doneOn) && item.doneOn.includes(row.day);
            if (row.done && row.day !== today && item.id !== undoId) return;
          }
          rows.push(row);
        });
      }
      collect(snapshot.tasks, 'calendar');
      collect(snapshot.stickies, 'stickies');
      collect(snapshot.nodes, 'notes');
      return rows;
    }

    function sendCatalog(catalog) {
      var body = JSON.stringify(catalog);
      if (body === lastCatalogBody) return;
      if (postDeskMessage({ type: PREFIX + 'catalog', workspaces: catalog })) lastCatalogBody = body;
    }

    function deskReady(frame, catalog) {
      if (!deskApi || deskApi.frame() !== frame) return;
      lastCatalogBody = '';
      sendCatalog(catalog);
      if (pendingLocateTarget && postDeskMessage({ type: PREFIX + 'locate', target: pendingLocateTarget })) {
        pendingLocateTarget = null;
      }
    }

    async function navigateReference(ref, source, catalogRef, frame) {
      var unavailable = new Error(textFor(uiLang, 'refs.unavailable'));
      if (!ref || !['session', 'workspace'].includes(ref.type) || !uiWorkspaceService) throw unavailable;
      if (!await flushDeskBeforeNavigation()) throw new Error(textFor(uiLang, 'refs.unsaved'));
      // A different panel, a new frame or a changed catalog supersedes the original request.
      if (!deskApi || deskApi.frame() !== frame) return;
      var group = (catalogRef.current || []).find(function (item) { return item.workspaceId === ref.workspaceId; });
      if (!group) throw unavailable;
      var session = group.sessions.find(function (row) {
        return ref.type === 'workspace' ? !row.archived : row.sessionId === ref.sessionId;
      });
      if (ref.type === 'session' && !session) throw unavailable;
      if (session && session.archived) throw new Error(textFor(uiLang, 'refs.archived'));
      if (!session && !window.confirm(textFor(uiLang, 'refs.confirm', { title: group.title }))) return;
      var target = locationFor(source);
      pendingLocateTarget = target;
      try {
        if (session) uiWorkspaceService.openSession(session.sessionId);
        else await uiWorkspaceService.openWorkspace(group.workspaceId);
      } catch (err) {
        if (pendingLocateTarget === target) pendingLocateTarget = null;
        throw unavailable;
      }
    }

    async function patchTaskDone(row, baseRevision) {
      if (!await flushDeskBeforeNavigation()) throw new Error('desk busy');
      var response = await hostFetch('PATCH', {
        taskId: row.id, day: row.day, done: !row.done, baseRevision: baseRevision,
      });
      if (response.status === 409) throw new Error('conflict');
      if (!response.ok) throw new Error('write failed');
      var data = await response.json();
      if (!data || data.ok !== true || !data.snapshot || !Number.isSafeInteger(data.revision)) throw new Error('invalid response');
      acceptDeskPatch(data);
    }
    /* @desk-links-end */

    function HeaderReferenceAction(props) {
      var workspaceId = props.useWorkspaces(function (state) { return workspaceIdForSession(state, props.sessionId); });
      var record = React.useSyncExternalStore(subscribeDeskRevision, readDeskRecord);
      var lang = React.useSyncExternalStore(onUiLang, function () { return uiLang; });
      var [today, setToday] = React.useState(function () { return localDay(new Date()); });
      var [undoId, setUndoId] = React.useState(null);
      var [open, setOpen] = React.useState(false);
      var [notice, setNotice] = React.useState('');
      var [busy, setBusy] = React.useState(false);
      var trigger = React.useRef(null);
      var popup = React.useRef(null);
      var rows = React.useMemo(function () {
        return contentReferenceRows(record.snapshot, props.sessionId, workspaceId, today, undoId);
      }, [record, props.sessionId, workspaceId, today, undoId, lang]);
      function refText(key, args) { return textFor(lang, 'refs.' + key, args); }
      React.useEffect(function () {
        var midnight = new Date();
        midnight.setHours(24, 0, 0, 100);
        function update() { setToday(localDay(new Date())); }
        var timer = setTimeout(update, midnight.getTime() - Date.now());
        document.addEventListener('visibilitychange', update);
        return function () { clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
      }, [today]);
      React.useEffect(function () {
        setOpen(false); setUndoId(null); setNotice('');
      }, [props.sessionId, today]);
      React.useLayoutEffect(function () {
        if (!open || !popup.current || !trigger.current) return;
        var el = popup.current;
        function place() {
          if (!trigger.current) return;
          var box = promptPopoverBox(trigger.current.getBoundingClientRect(), el.getBoundingClientRect(),
            { width: window.innerWidth, height: window.innerHeight }, 8);
          el.style.left = box.left + 'px'; el.style.top = box.top + 'px';
        }
        function outside(event) {
          if (!el.contains(event.target) && trigger.current && !trigger.current.contains(event.target)) setOpen(false);
        }
        function escape(event) {
          if (event.key !== 'Escape') return;
          event.stopPropagation(); setOpen(false); if (trigger.current) trigger.current.focus();
        }
        place();
        if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', escape, true);
        return function () {
          window.removeEventListener('resize', place);
          window.removeEventListener('scroll', place, true);
          document.removeEventListener('pointerdown', outside, true);
          document.removeEventListener('keydown', escape, true);
        };
      }, [open, rows.length, notice]);
      if (!rows.length) return null;
      async function update(row) {
        if (busy) return;
        setBusy(true); setNotice('');
        try {
          if (row) {
            await patchTaskDone(row, record.revision);
            setUndoId(row.done ? null : row.id);
          } else await loadWorkspace({ force: true });
        } catch (err) { setNotice(err.message === 'conflict' ? 'conflict' : 'error'); }
        finally { setBusy(false); }
      }
      var h = React.createElement;
      function group(type) {
        var items = rows.filter(function (row) { return row.type === type; });
        if (!items.length) return null;
        return h('section', null, h('h4', null, refText(type)), items.map(function (row) {
          return h('div', { key: row.appId + ':' + row.id, className: 'cys-linked__row' },
            row.day ? h('input', { type: 'checkbox', checked: row.done, disabled: busy || !!notice,
              'aria-label': refText(row.done ? 'undo' : 'complete', { title: row.label }), onChange: function () { update(row); } }) : null,
            h('button', { type: 'button', disabled: busy, title: row.label, onClick: function () {
              if (openDesk(row.appId, row)) setOpen(false); else setNotice('unavailable');
            } }, h('span', null, row.label), h('small', null, row.day || refText(row.appId))));
        }));
      }
      var dialog = open ? h('div', { ref: popup, className: 'cys-prompt-pop cys-linked', role: 'dialog',
        'aria-label': refText('title'), tabIndex: -1, 'aria-busy': busy },
        notice ? h('div', { className: 'cys-linked__notice', role: 'alert' }, refText(notice),
          h('button', { type: 'button', className: 'cys-prompt-pop__link', disabled: busy, onClick: function () { update(null); } }, refText('refresh')),
          h('button', { type: 'button', className: 'cys-prompt-pop__link', onClick: function () { setOpen(false); } }, refText('keep'))) : null,
        group('session'), group('workspace')) : null;
      return h(React.Fragment, null, h('button', { ref: trigger, type: 'button', className: 'cys-prompt-btn',
        'aria-expanded': open, 'aria-haspopup': 'dialog', title: refText('title'), onClick: function () { setOpen(!open); } },
        refText('title') + ' · ' + rows.length), dialog ? ReactDOM.createPortal(dialog, document.body) : null);
    }

    function deliverPendingApp() {
      if (!pendingApp || !deskApi) return;
      var frame = deskApi.frame();
      if (!frame || !frame.contentWindow) return;
      var appId = pendingApp;
      pendingApp = null;
      try {
        frame.contentWindow.postMessage({ type: PREFIX + 'open-app', appId: appId }, '*');
      } catch (err) { /* best effort */ }
    }

    function PaperPanel() {
      var props = arguments[0] || {};
      var hostRef = React.useRef(null);
      var statusRef = React.useRef('loading');
      var stateRef = React.useRef(null);
      var catalogRef = React.useRef(null);
      var workspaceState = props && props.useWorkspaces ? props.useWorkspaces(function (state) { return state; }) : null;
      var summaries = props.useSessions ? props.useSessions(function (state) { return state.phase === 'pending' ? null : state.byId; }) : null;
      var catalog = React.useMemo(function () {
        return deskCatalogFromProps(workspaceState, summaries);
      }, [workspaceState, summaries, uiLang]);
      React.useLayoutEffect(function () {
        catalogRef.current = catalog;
        if (statusRef.current === 'ready') sendCatalog(catalog);
      }, [catalog]);
      React.useEffect(function () {
        return function () {
          if (stateRef.current && deskApi && deskApi.frame() === stateRef.current.iframe) deskApi = null;
        };
      }, []);
      var [status, setStatus] = React.useState('loading');
      var [maskVisible, setMaskVisible] = React.useState(false);
      var [hostError, setHostError] = React.useState(false);
      var [, setLangTick] = React.useState(0);

      React.useLayoutEffect(function () {
        var bridge = {
          disposed: false,
          hostMode: false,
          hadSnapshot: false,
          /* 页面在 ready / status 里告诉我们工作区是否只读（损坏、来自更新版本、
             读取失败都会进只读）。只读时外壳一次写入都不许发 —— 05 §6 的硬边界。 */
          readOnly: false,
          iframe: null,
          timer: 0,
          pending: null,
          lastBody: '',
          revision: 0,
          inFlight: null,
          conflict: false,
          generation: 0,
          attempts: 0,
          maskTimer: 0,
          lang: '',
          onMessage: null,
        };
        stateRef.current = bridge;
        deskApi = {
          selectPanel: panelSelector,
          frame: function () { return bridge.iframe; },
          flushBeforeNavigation: function () {
            if (bridge.readOnly || bridge.conflict || !bridge.hostMode || bridge.restarting) return Promise.resolve(false);
            return requestFinalSnapshot(500).then(function (ok) { return ok && flush(false); });
          },
          acceptPatch: function (data) {
            if (!bridge.iframe || bridge.revision >= data.revision) return;
            // A hidden, still-mounted desk may have edits since navigation.
            // Never give that snapshot a newer base revision without reloading.
            var storage = bridge.iframe.contentWindow?.PaperOS?.storage;
            var dataStatus = storage && typeof storage.getDataStatus === 'function' ? storage.getDataStatus() : null;
            if (bridge.inFlight || bridge.pending || (dataStatus && dataStatus.phase !== 'saved')) {
              bridge.conflict = true;
              showHostError(true);
              return;
            }
            finish(data);
          },
        };
        var host = hostRef.current;
        if (!host) return;

        /* The mask is an apology for a slow paint, not a splash screen. The frame
           is created only after the snapshot arrives and it paints the real page,
           so covering that window from the first frame is what painted a band of
           shell colour on every entry. Show it only when loading really drags. */
        bridge.maskTimer = setTimeout(function () {
          bridge.maskTimer = 0;
          if (bridge.disposed || statusRef.current !== 'loading') return;
          setMaskVisible(true);
        }, 300);

        /* The resolved language changed: swap the desk page variant (or just the
           chrome text when prefs.lang pinned the desk to its current language).
           Ask the page for a final snapshot first: the frame and its document are
           thrown away, so whatever sits inside the page's save debounce goes with
           it. */
        var stopLang = onUiLang(function () {
          setLangTick(function (value) { return value + 1; });
          if (!bridge.iframe) return;
          if (uiLang === bridge.lang || bridge.restarting || bridge.conflict) return;
          var original = bridge.iframe;
          requestFinalSnapshot(300).then(function (ok) {
            return ok && (!bridge.hostMode || flush(false));
          }).then(function (ok) {
            if (!ok || bridge.disposed || bridge.restarting || original !== bridge.iframe) return;
            createFrame(latestSnapshot);
          });
        });

        function setPhase(next) {
          statusRef.current = next;
          if (next !== 'loading' && bridge.maskTimer) {
            clearTimeout(bridge.maskTimer);
            bridge.maskTimer = 0;
            setMaskVisible(false);
          }
          setStatus(next);
        }

        function showHostError(next) {
          if (!bridge.disposed) setHostError(!!next);
        }

        function flush(keepalive) {
          if (!bridge.hostMode || bridge.conflict) return Promise.resolve(false);
          if (bridge.timer) {
            clearTimeout(bridge.timer);
            bridge.timer = 0;
          }
          /* 只读工作区：连排队的快照也不许落盘，更不能重试。 */
          if (bridge.readOnly) {
            bridge.pending = null;
            return Promise.resolve(false);
          }
          if (bridge.inFlight) return bridge.inFlight;
          var pending = bridge.pending;
          if (!pending) return Promise.resolve(true);
          var snapshot = pending.snapshot;
          bridge.pending = null;
          var body = snapshotKey(snapshot);
          if (snapshot && body === bridge.lastBody) {
            reportSave('saved', pending);
            return Promise.resolve(true);
          }
          var payload = { baseRevision: bridge.revision };
          if (snapshot) payload.snapshot = snapshot;
          // Chromium rejects keepalive bodies above 64 KiB. The parent survives
          // ordinary panel switches, so send larger snapshots as normal fetches.
          var small = keepalive && new TextEncoder().encode(body).length < 60000;
          reportSave('saving', pending);
          var request = hostFetch(snapshot ? 'POST' : 'DELETE', payload, small).then(async function (response) {
            if (response.status === 409) {
              bridge.conflict = true;
              invalidateWorkspace();
              // A lost ACK may be retried after the first POST actually landed.
              // Only an identical winner can safely advance this frame's base.
              var winner = await loadWorkspace({ force: true });
              if (snapshotKey(winner.snapshot) !== body) throw new Error('workspace revision conflict');
              bridge.conflict = false;
              return winner;
            }
            if (!response.ok) throw new Error('workspace write failed: ' + response.status);
            var data = await response.json();
            if (!data.ok || data.revision !== payload.baseRevision + 1) throw new Error('invalid workspace acknowledgement');
            return { ok: true, snapshot: snapshot, revision: data.revision, savedAt: data.savedAt };
          }).then(function (data) {
            bridge.revision = data.revision;
            bridge.lastBody = body;
            bridge.attempts = 0;
            showHostError(false);
            if (!workspaceCache.data || workspaceCache.data.revision <= data.revision) {
              workspaceCache.data = data;
              notifyRevision(data);
            }
            reportSave('saved', pending);
            return true;
          }).catch(function () {
            showHostError(true);
            reportSave('error', pending);
            if (bridge.conflict || bridge.readOnly || pending.restart) return false;
            if (!bridge.pending) bridge.pending = pending;
            bridge.attempts += 1;
            if (!bridge.disposed && bridge.attempts <= 3) {
              bridge.timer = setTimeout(function () { flush(false); }, 1000 * bridge.attempts);
            }
            return false;
          });
          bridge.inFlight = request.then(function (ok) {
            bridge.inFlight = null;
            return ok && bridge.pending ? flush(keepalive) : ok;
          });
          return bridge.inFlight;
        }

        function snapshotKey(snapshot) {
          // capture() stamps each export even when no persistent data changed.
          if (!snapshot) return 'null';
          var stable = Object.assign({}, snapshot);
          delete stable.exportedAt;
          delete stable.journalAt;
          return JSON.stringify(stable);
        }

        function reportSave(phase, pending) {
          var peer = bridge.iframe && bridge.iframe.contentWindow;
          if (!peer) return;
          try {
            peer.postMessage({ type: PREFIX + 'host-save', phase: phase, revision: bridge.revision,
              generation: pending.generation, conflict: bridge.conflict }, '*');
          } catch (err) { /* frame already gone */ }
        }

        function queueSave(snapshot) {
          if (!snapshot || bridge.conflict || bridge.restarting) return;
          /* Whatever the page last told us is the newest state any surface can
             render from, the composer entry included. */
          publishSnapshot(snapshot);
          /* 只读：最多更新当前展示快照，不排 POST、不设 pending。 */
          if (bridge.readOnly) {
            bridge.pending = null;
            return;
          }
          if (!bridge.hostMode) return;
          bridge.pending = { snapshot: snapshot, generation: bridge.generation };
          if (bridge.timer || bridge.inFlight || bridge.disposed) return;
          bridge.timer = setTimeout(function () { flush(false); }, 180);
        }

        function createFrame(snapshot) {
          bridge.lang = resolveLang(snapshot);
          publishSnapshot(snapshot);
          if (bridge.iframe) {
            bridge.iframe.remove();
            bridge.iframe = null;
          }
          setPhase('loading');
          var iframe = document.createElement('iframe');
          iframe.className = 'cys-frame';
          iframe.title = textFor(uiLang, 'panel.frameTitle');
          iframe.setAttribute('allow', 'clipboard-read; clipboard-write');
          iframe.addEventListener('load', function () {
            setTimeout(function () {
              if (!bridge.disposed && statusRef.current === 'loading') setPhase('ready');
            }, 5000);
          });
          iframe.srcdoc = embed(snapshot, bridge.hostMode, bridge.revision);
          host.appendChild(iframe);
          bridge.iframe = iframe;
        }

        function applyRestart(payload) {
          var cleared = !!(payload && payload.cleared);
          var snapshot = cleared ? null : (payload && payload.snapshot ? payload.snapshot : null);
          if (bridge.readOnly || bridge.conflict || bridge.restarting || (!cleared && !snapshot)) return;
          bridge.restarting = true;
          // Drain the old desk first so workspace.prev.json contains its last edit.
          var saved = bridge.hostMode ? flush(false) : Promise.resolve(true);
          bridge.restart = saved.then(function (ok) {
            if (!ok || !bridge.hostMode) return ok;
            bridge.pending = { snapshot: snapshot, restart: true, generation: bridge.generation };
            return flush(false);
          }).then(function (ok) {
            bridge.restarting = false;
            if (ok && !bridge.disposed) {
              bridge.hadSnapshot = !!snapshot;
              createFrame(snapshot);
            }
            return ok;
          });
        }

        function onMessage(event) {
          if (!bridge.iframe || event.source !== bridge.iframe.contentWindow) return;
          var data = event.data;
          if (!data || typeof data.type !== 'string' || data.type.indexOf(PREFIX) !== 0) return;
          var kind = data.type.slice(PREFIX.length);
          if (Number.isSafeInteger(data.generation)) bridge.generation = data.generation;
          if (kind === 'ready') {
            bridge.readOnly = data.readOnly === true;
            setPhase('ready');
            if (data.snapshot) publishSnapshot(data.snapshot);
            if (bridge.hostMode && (!bridge.hadSnapshot || data.recovered) && data.snapshot) queueSave(data.snapshot);
            /* A deep link may have been requested before this frame existed. */
            if (pendingApp) deliverPendingApp();
            deskReady(bridge.iframe, catalogRef.current);
            return;
          }
          if (kind === 'navigate') {
            if (bridge.disposed || event.origin !== window.location.origin || bridge.navigating) return;
            bridge.navigating = true;
            var originFrame = bridge.iframe;
            navigateReference(data.ref, data.source, catalogRef, originFrame).catch(function (error) {
              if (!bridge.disposed && originFrame === bridge.iframe) {
                postDeskMessage({ type: PREFIX + 'navigation-error', message: error.message || textFor(uiLang, 'refs.unavailable') });
              }
            }).finally(function () { bridge.navigating = false; });
            return;
          }
          if (kind === 'status') {
            /* 只读状态在运行中变化：外壳必须跟着变，不能只在启动时读一次。 */
            bridge.readOnly = data.readOnly === true;
            if (bridge.readOnly) bridge.pending = null;
            return;
          }
          if (kind === 'save') {
            queueSave(data.snapshot);
            if (data.immediate) flush(false);
            return;
          }
          if (kind === 'snapshot') {
            /* 页面在卸载前主动推来的一份最新快照（同步路径）。 */
            if (data.readOnly === true) bridge.readOnly = true;
            if (bridge.finalSnapshotResolver) {
              bridge.finalSnapshotResolver(!!data.snapshot && !bridge.readOnly && !data.busy);
              bridge.finalSnapshotResolver = null;
            }
            queueSave(data.snapshot);
            return;
          }
          if (kind === 'restart') {
            applyRestart(data);
          }
        }

        /* 卸载时向页面要一份"现在就保存"的快照，并等它回。
           以前这里只 flush 已经排队的快照：页面的 420ms 防抖还没到，
           iframe 就被销毁，那一段操作等于从没发生过。 */
        function requestFinalSnapshot(timeoutMs) {
          // React removes the frame before passive cleanup. Capture synchronously
          // in layout cleanup while srcdoc still has its browsing context.
          var peer = bridge.iframe && bridge.iframe.contentWindow;
          if (peer && typeof peer.__SCHEDULE_CAPTURE__ === 'function') {
            try {
              var final = peer.__SCHEDULE_CAPTURE__();
              if (!final || final.readOnly || !final.snapshot) return Promise.resolve(false);
              bridge.generation = final.generation;
              queueSave(structuredClone(final.snapshot));
              return Promise.resolve(!final.busy);
            } catch (error) { return Promise.resolve(false); }
          }
          return new Promise(function (resolve) {
            var frame = bridge.iframe;
            /* Even without a host (degraded mode) the page in the frame owns the newest
               edits; a language switch rebuilds that frame, so ask it for a snapshot first. */
            if (!frame || !frame.contentWindow) {
              resolve(false);
              return;
            }
            var settled = false;
            var timer = setTimeout(function () {
              if (settled) return;
              settled = true;
              resolve(false);
            }, timeoutMs);
            function settle(value) {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve(value);
            }
            bridge.finalSnapshotResolver = settle;
            try {
              frame.contentWindow.postMessage({ type: PREFIX + 'flush-now' }, '*');
            } catch (error) {
              settle(false);
            }
          });
        }

        bridge.onMessage = onMessage;
        window.addEventListener('message', onMessage);

        function finish(host) {
          if (bridge.disposed) return;
          bridge.hostMode = host.ok;
          bridge.revision = Number(host.revision) || 0;
          bridge.lastBody = snapshotKey(host.snapshot);
          bridge.hadSnapshot = !!host.snapshot;
          if (!host.ok) showHostError(true);
          createFrame(host.snapshot || null);
        }

        /* Served from the start-up prefetch when it is already here: that is what
           lets the frame appear as soon as the panel paints. */
        closingDesk.then(function () {
          if (bridge.disposed) return;
          return loadWorkspace().then(function (data) { finish(data); });
        }).catch(function () {
          finish({ ok: false, snapshot: null });
        });

        return function () {
          bridge.disposed = true;
          if (stopLang) stopLang();
          if (bridge.timer) clearTimeout(bridge.timer);
          if (bridge.maskTimer) clearTimeout(bridge.maskTimer);
          /* 先请页面立刻存一次（最多等 200ms），再 flush，最后才拆 iframe。
             顺序不能反：iframe 一拆，页面里的防抖保存就再也没机会送出。 */
          var final = bridge.restarting ? bridge.restart : requestFinalSnapshot(200).then(function (captured) {
            if (!bridge.iframe) return true;
            return flush(true).then(function (saved) { return captured && saved; });
          });
          closingDesk = Promise.all([closingDesk, final]).then(function (results) {
            return results[1];
          }).catch(function () { return false; }).finally(function () {
            window.removeEventListener('message', onMessage);
            invalidateWorkspace();
            if (bridge.iframe) bridge.iframe.remove();
            bridge.iframe = null;
          });
        };
      }, []);

      return React.createElement('div', { className: 'cys-panel', ref: hostRef },
        status === 'loading' && maskVisible ? React.createElement('div', { className: 'cys-loading' },
          React.createElement('span', { className: 'cys-loading__mark', 'aria-hidden': 'true' }, '屿'),
          React.createElement('span', null, textFor(uiLang, 'panel.opening')),
          React.createElement('span', { className: 'cys-loading__sub' }, textFor(uiLang, 'panel.autosave'))
        ) : null,
        hostError ? React.createElement('span', { className: 'cys-host-note' }, textFor(uiLang, 'panel.hostNote')) : null
      );
    }

    ensureStyle();

    return {
      name: NS,
      version: VERSION,
      /* layout stays optional on purpose: it is only needed for the "manage in the
         desk" deep link. A hard dependency would take the whole panel (and the
         composer entry) down if that service were ever renamed. */
      inject: ['slots', 'locale'],
      apply(ctx) {
        var t = ctx.locale.bind(NS);
        /* The host locale is the fallback for every desk whose prefs.lang is
           "system"; keep it current so a switch can rebuild the desk page with
           the other variant instead of waiting for the next open. */
        var initialLang = readHostLang(ctx);
        if (initialLang) localeHost = initialLang;
        refreshUiLang();
        ctx.effect(function () {
          if (!ctx.locale || typeof ctx.locale.subscribe !== 'function') return;
          return ctx.locale.subscribe(function () { publishHostLang(readHostLang(ctx)); });
        }, NS + ': host locale');
        /* Prefetch the workspace once at start-up. The panel then paints from
           the cache instead of waiting for its own round trip. A failure is
           not fatal: the panel retries through loadWorkspace() when opened. */
        ctx.effect(function () {
          loadWorkspace().catch(function () { /* the panel asks again on open */ });
        }, NS + ': workspace prefetch');
        ctx.inject(['layout'], function (scope) {
          var layout = scope.layout;
          if (layout && typeof layout.selectPanel === 'function') {
            panelSelector = function (id) { return layout.selectPanel(id); };
          }
        });
        ctx.effect(function () {
          return ctx.locale.register(NS, DICTIONARY);
        }, NS + ': dictionaries');
        ctx.effect(function () {
          return ctx.slots.inject('sidebar.panellist', function () {
            return ctx.slots.register({
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 50,
              label: function () { return t('panel'); },
              locale: NS,
            }, SidebarIcon);
          });
        }, NS + ': sidebar entry');
        ctx.effect(function () {
          return ctx.slots.inject('main', function () {
            return ctx.slots.register({
              name: 'main',
              key: PANEL_ID,
              locale: NS,
            }, PaperPanel);
          });
        }, NS + ': main panel');
        ctx.inject(['uiWorkspace'], function (scope) {
          var service = scope.uiWorkspace;
          uiWorkspaceService = service;
          return function () { if (uiWorkspaceService === service) uiWorkspaceService = null; };
        });
        ctx.effect(function () {
          return ctx.slots.inject('conversation.session.header.actions', function () {
            return ctx.slots.register({
              name: 'conversation.session.header.actions', id: 'paper-os-links', order: 10, locale: NS,
            }, HeaderReferenceAction);
          });
        }, NS + ': linked desk items');
        /* The composer entry is registered on its own so a missing desk slot can
           never take it down (and vice versa). */
        ctx.effect(function () {
          return ctx.slots.inject('conversation.input.left', function () {
            return ctx.slots.register({
              name: 'conversation.input.left',
              id: 'prompts',
              order: 20,
              locale: NS,
            }, PromptEntry);
          });
        }, NS + ': composer prompt entry');
      },
    };
  },
});
