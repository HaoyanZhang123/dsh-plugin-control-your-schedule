<p align="center">
  <img src="assets/screenshots/free-board-1.1.png" alt="纸屿自由画板：三张便签围绕今日卡，用手绘箭头和连接线串起想法，旁边画着太阳与笑脸" width="100%">
</p>

<h1 align="center">纸屿</h1>
<p align="center">在 DSH 里随手写、随手画，用连线把便签串起来。</p>
<p align="center"><a href="README.md">English</a></p>

> v1.1.0 · 自由画板

<p align="center">
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%E2%89%A522-339933" alt="Node.js 22 或更高"></a>
  <a href="https://developer.mozilla.org/docs/Web/JavaScript"><img src="https://img.shields.io/badge/JavaScript-ES2022-f7df1e" alt="JavaScript ES2022"></a>
  <a href="https://developer.mozilla.org/docs/Web/API/IndexedDB_API"><img src="https://img.shields.io/badge/IndexedDB-local%20cache-4f7cac" alt="IndexedDB 本地缓存"></a>
  <a href="https://www.python.org/"><img src="https://img.shields.io/badge/Python-3.12-3776AB" alt="Python 3.12"></a>
</p>

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

<p align="center">
  <a href="https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/actions/workflows/ci.yml"><img src="https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/actions/workflows/ci.yml/badge.svg" alt="CI 状态"></a>
  <a href="https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/releases"><img src="https://img.shields.io/github/v/release/HaoyanZhang123/dsh-plugin-control-your-schedule" alt="最新发布"></a>
  <a href="https://www.npmjs.com/package/dsh-plugin-control-your-schedule"><img src="https://img.shields.io/npm/v/dsh-plugin-control-your-schedule" alt="npm 版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT 许可证"></a>
</p>

## 简介

纸屿（Paper Isle）是 DeepSeek Harness 的侧栏面板插件。打开就是便签；点底部应用坞，在便签、纸页笔记、日历待办、画纸与提示词之间切换。每个视图直接铺在桌面上，设置和保存状态也在底部。

它刻意保持安静：不弹浮层提示，没有内容的状态行不占位，主题跟随 DSH，深色也按纸的层次重做过。适合想要一个本地、离线、可导出的轻量工作台，又不想离开 DSH 的人。

## 核心特性

### 两套皮肤，同一套功能

0.6.0 起有两套皮肤，功能完全相同，只换表现：**纸屿经典**（`classic`，老工作区默认；纸面、手写字、自由摆放的便签）与**原生柔光**（`modern`；去掉胶带、印章与纸纹，桌面用极淡的蓝紫 / 青绿环境光，颜色优先吃 DSH 自己的令牌，便签仍可自由拖动并允许重叠）。

在「设置 → 外观 → 界面皮肤」切换，不刷新页面。新装首次打开会问一次，每次升级后再问一次；勾选「下次不再提醒我」后不再主动出现。

### 自由画板

在便签页点应用坞左侧的**桌面画笔**（`B`），即可在便签背后书写。独立画纸仍单独保存。按 `Esc` 退出绘制，切回「选取」可移动或删除笔迹。

- **画线**：按住 `Shift` 画直线。手绘线留在原地；用「连线」依次点两张便签或在两张卡之间拖动，连线则随便签移动。选中线后可换色、切换箭头或从更多工具更换端点。
- **移动与缩放**：拖动空白处、按住空格拖动或用鼠标中键平移。`Alt + 滚轮`、双指或工具栏的加减按钮可缩放到 25%–300%。点百分比复位，点「查看全部」居中查看内容。视野和卡片位置随工作区保存。
- **撤销**：工具栏打开时，`Ctrl/Cmd + Z` 撤销笔迹或连线，`Ctrl/Cmd + Shift + Z` 重做；编辑正文时仍是文本撤销。画板最多保存 2,000 条笔迹、100,000 个采样点和 2,000 条连线。

- 短句速记，自动保存；**整张纸都能拖着走**（正文、滚动条、色块与删除键除外），最后碰过的那张永远在最上面。
- 正文默认使用内置**霞鹜文楷**手写体，可在设置里换成系统字体或纸张宋体。
- **废纸篓保留 7 天**：从便签视图的废纸篓可以放回删除的便签；空便签直接丢弃。双击便签区空白处即可新建，搜索框可按正文或关联名称筛选。
- **待办清单**：便签头部的清单图标可以把一张便签变成待办清单，再点一次切回。每行前有方框，底部显示进度；普通模式显示干净的纯文字，切回清单时恢复之前的勾选状态。旧版 Markdown 清单仍可读取并兼容导出。

### 纸页笔记

- 长文写作，左侧列表搜索/切换，自动保存。
- 新纸页的标题像正文一样是 placeholder，不写字不会留下一行「未命名纸页」。
- **可以置顶**：编辑器工具栏「置顶 / 取消置顶」带 `aria-pressed`；置顶页排在最前，其余仍按新建时间倒序。置顶在刷新、导出导入与旧快照迁移后都保留。
- **可以插图**（0.7.0）：正文是一个块编辑器，图片能插在任意两段文字之间。截图后 `Ctrl/Cmd + V` 直接进、把文件拖进纸页、或点页脚「插入图片」。图块可拖动排序，点眼睛开灯箱看原图（`Esc` 关闭）。
- **图片存在哪**：字节落在 `$DSH_HOME/control-your-schedule/assets/`，工作区快照里只留一个 id。每张图入库时统一压到长边 2560，有透明通道走 WebP、否则 JPEG，目标 1.5 MB、单图硬上限 4 MB；压不进去就明确告诉你原因，不会静默糊掉。
- **导出仍然自包含**：导出时把字节读回来内联，JSON 拷到别的机器打开图还在。**工作区备份**（`workspace.prev.json`、`workspace.v*.backup.json`）与快照本身一致，只覆盖文字。
- 从别处粘贴带格式的文字，只留文字、丢格式；任何外部 HTML 都写不进纸页。

<img width="1594" alt="纸屿 v1.0.0 纸页编辑器" src="assets/screenshots/v1-modern-notes.png">

### 日历与待办

- 每件事有**四档紧急程度**（重要且紧急 / 重要但不紧急 / 紧急但不重要 / 不紧急也不重要），**在待办行上就地切换**，不用进详情。
- **日历圆点**：未完成的点跟在日期数字下方、按档位着色；完成的点沉到格子底部并转成中性灰，位置固定不互换。
- **持久待办**：选「每天」后从锚定日起每天出现一条当前实例，今天打卡后第二天自动长出未完成的新实例，日历上只留真正打过卡的日子（灰点），未来不铺。勾完当天会出现「这件事算结束了」，收起后不再长新实例、随时可恢复。

<img width="1600" alt="纸屿 v1.0.0 日历与待办视图" src="assets/screenshots/v1-modern-calendar.png">

### 提示词库与对话入口

- **提示词库**：应用坞第 5 个应用，内置 21 条只读提示词，随插件版本一起发布、不写入你的工作区。左列表搜索；排序为「你的置顶 → 内置（固定顺序）→ 其他自己的提示词」。右编辑器里自己的提示词可直接改标题与多行正文并自动保存；内置条目只读，可「复制一条」成自己的副本再改，也不受「清理示例内容」影响。正文上限 20000 字、最多 300 条自己的提示词。新建 / 复制一条 / 置顶 / 删除，删除有确认。
- **对话里随取随用**：每个对话输入框工具行左侧有一个「提示词」小按钮，点开上方弹出列表，`↑↓` 选择、`Enter` 填入、`Esc` 关闭。**只填进草稿**：草稿为空时整段填入，非空时插到光标处（单步可撤销）；输入框正在发送会提示稍后再试。不写系统提示词、不自动发送。

<img width="1594" alt="纸屿 v1.0.0 平面桌面上的提示词库" src="assets/screenshots/v1-modern-prompts.png">

### 画纸

- 手写与绘画：撤销 / 重做、橡皮、画笔颜色与四档笔尖、清空、整页删除、导出 PNG；画纸簿可左右翻页并记住当前页。

<img width="1623" alt="纸屿 v1.0.0 画纸" src="assets/screenshots/v1-modern-draw.png">

### 桌面与应用坞

- **今日卡**：在「选取」模式下拖动日期，把整张卡移到便签旁边。画板工具的「更多」可固定到屏幕、取消固定或复位。直接勾选今日待办不影响便签清单。
- **底部应用坞**切换视图，重复点击不会关闭应用。拖动或聚焦后按 `Alt + ←/→` 调整顺序；切页方向跟随实际顺序，减少动效时直接切换。
- **命令与应用**：设置左栏第一项，`Ctrl/Cmd + K` 直达；搜索应用、纸页或动作，`↑↓` 选择、`Enter` 执行。
- **新手导览**：首次打开自动播放 9 步可操作示范，覆盖应用坞切换、双击新建、清单、`@` 关联、会话跳转、返回原条目、手动完成待办、备份和减少动效；示范不会写入真实内容。可在「设置 → 教程」重播。

### 关联 DSH 工作区与会话

在便签、纸页正文或日历待办里输入 `@`，或点击 `@` 按钮。输入关键词搜索会话；选工作区可以继续选会话，或只关联工作区。用 `↑↓` 选择、`Enter` 确认、`Esc` 取消。未选中的 `@` 仍是普通文字。

点击会话标签直达对话；工作区标签优先打开最近可用的对话，没有时先确认再打开工作区。在有关联的对话标题旁打开纸屿入口，可以返回原条目、手动勾选或撤销日历待办。每日任务只记录当天，不自动结束。关联只保存 ID 和显示名，不复制聊天记录；导出也会带上这些标识，分享前请检查。失效关联可移除后重新选择。

### 主题与外观

- **配色跟 DSH 一致**：桌面、窗口、浮层、凹槽这些大色块直接用宿主自己的颜色，文字按 DSH 的 label 阶梯取；跟随 DSH（默认，实时）/ 浅色 / 深色三档。插件只读宿主主题信号，不写宿主 DOM。
- **深色是重做过的**：深色下去掉纸纹噪点，桌面比窗口暗一档、浮层再亮一档。
- **纸纹可关**；纸纹与便签字形是经典专属项，切到原生柔光时隐藏但取值保留，切回来立即恢复。

### 数据与升级

- **升级前先备份**：工作区迁移至 v8，原有便签和画纸保留。旧版不认识 v8，请勿交替写入。先备份整个 `control-your-schedule` 数据目录（包括图片）。`workspace.prev.json` 和版本备份只含快照，不含图片字节。
- **保存冲突**：Host 按修订号检查写入。若发现更新冲突，先导出当前编辑再重新打开，避免覆盖其他客户端的更改。不会在启动时自动删除未引用图片。

## 安装

插件装在 DSH 里。DSH 不支持已安装插件的自动更新：升级 = 卸载后重装新版。

### 从 npm 安装

DSH → Plugins → Add plugin，填：

```text
dsh-plugin-control-your-schedule
```

包名默认安装 npm 上的最新版。若版本低于 1.1.0，请从下方 GitHub 仓库安装自由画板。

### 从 GitHub

```text
https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule
```

### 从本地目录

在 Add plugin 里填本目录的**绝对路径**：

```text
<你的检出路径>/dsh-plugin-control-your-schedule
```

安装后左侧栏「插件」下面会出现「便签」。如果没有出现，刷新页面；替换已安装的包需要重启 DSH。

## 使用方式

| 想做什么 | 怎么做 |
|---|---|
| 打开应用 | 点底部应用坞图标，或按 `Ctrl/Cmd + K` 搜一下 |
| 按应用坞顺序切换 | `Ctrl/Cmd + Alt + ←/→` |
| 回到便签 | 房子按钮或 `Ctrl/Cmd + Alt + H` |
| 退出设置 | `Esc` 或再点一次齿轮 |
| 应用坞换顺序 | 拖动图标；或聚焦后按 `Alt + ←/→` |
| 新建纸页 / 便签 / 画纸 / 日历 | `Ctrl/Cmd + Alt + N / B / D / C` |
| 立即保存 | `Ctrl/Cmd + S` |
| 重看导览 | 设置 → 教程 |
| 备份数据 | 设置 → 数据与备份 → 导出工作区 |

每个应用都记住自己正在看的东西，切回 DSH 再回来会回到原处。

## 配置

### 数据存在哪里

- **DSH 数据目录（主存储）**：`$DSH_HOME/control-your-schedule/workspace.json`；Windows 下默认是 `%USERPROFILE%\.dsh\control-your-schedule\workspace.json`。
- **浏览器缓存（备用）**：IndexedDB / localStorage，用于页面快速启动。
- 换设备时在设置里导出 JSON，再导入即可。

### 语言、主题与动效

- 界面语言默认跟随 DSH 的语言设置；「设置 → 外观 → 语言」可以把桌面固定成中文或 English，切换时桌面会重建并把正在看的内容恢复回来。
- 主题：跟随 DSH（默认）/ 浅色 / 深色；动效可选跟随系统或减少动画。
- 纸纹、便签字形、桌面网格与界面皮肤都在「设置 → 外观」。

## 兼容性

- 新版关联功能按 DSH **0.3.0-rc.5** 的接口设计，尚未在已安装的新版插件中验证端到端跳转。旧版 DSH 可能不提供关联入口。
- CI 在 **Windows / macOS / Ubuntu** 三个 runner 上执行构建、页面契约、DOM 嵌套、宿主路由与客户端语法检查。
- **未在 macOS / Linux 真机 DSH 上实测**：数据路径使用 `DSH_HOME` 或 `~/.dsh`，没有平台专属二进制。发现问题请提 issue。
- 中英两页由同一份源构建，示例内容按首次创建时的语言生成，内置提示词的标题与正文跟随界面语言；你自己写的内容不会被翻译。

## 项目结构

| 路径 | 作用 |
|---|---|
| `index.js` | Host 半边：工作区读写路由与内置字体路由 |
| `src/client.src.js` | Client 半边：侧栏入口、主面板、iframe 桥接、对话入口 |
| `assets/paper-os.html` | 纸屿页面（唯一 UI 源） |
| `client.js` | 构建产物，禁止手改 |
| `tools/build_page.py` | 构建脚本：把页面内嵌进客户端并注入版本 |
| `smoke/run_all_checks.py` | 项目门禁（页面契约、DOM 嵌套、构建、迁移、宿主路由） |
| `smoke/page_e2e.mjs` | 真机浏览器检查（无头 Edge/Chrome），覆盖两套皮肤与升级路径 |
| `smoke/k3_stickies_test.mjs` | 便签数据与指针拖动契约 |
| `smoke/sticky_list_test.mjs` | 待办清单的解析 / 序列化（往返、上限、恶意输入） |
| `smoke/classic_visual_regression.mjs` | 经典皮肤直接进入与切换往返的逐像素对照 |
| `assets/i18n/` | 英文词典与带参模板（构建输入） |
| `assets/builtin-prompts.json` | 21 条内置提示词的中英文唯一来源（构建输入） |
| `assets/fonts/` | 内置手写体子集（霞鹜文楷，OFL）及其许可 |

## 开发

```bash
# 构建 client.js（把 assets/paper-os.html 内嵌进客户端包）
python tools/build_page.py

# 校验产物是否与源码一致（CI 用）
python tools/build_page.py --check

# 项目门禁
python smoke/run_all_checks.py

# 连真机浏览器一起跑（需要本机有 Edge/Chrome；不加 --cdp 时该套件只算 SKIP，不算通过）
python smoke/run_all_checks.py --cdp
```

### 设计取舍

- 同源 iframe 承载桌面；外壳负责 DSH 目录、导航、保存回执和对话入口。
- 页面保留浏览器缓存和恢复日志，Host 串行校验修订号；对话勾选仅提交目标待办的日期和完成状态。
- 单一加载闸门：Host 快照 / IndexedDB / localStorage / 恢复日志 / 导入文件全部先过 `ingestWorkspace`（迁移阶梯 + 当前版本严格校验）。
- 持久待办用「模板 + 读时投影」，不物化每日实例：跨天只重绘、零写盘。
- 主题只读不写：读宿主 `data-ds-dark-theme`，用 `MutationObserver` 跟着宿主实时切换。
- 宿主颜色在运行时从父文档的 `--dsw-alias-*` 变量读取，因为 iframe 不继承父文档的自定义属性。
- 无第三方运行时依赖；Host 只用 Node 内置模块，构建只用 Python 标准库。

## 更新与发布

- 当前版本：[v1.1.0 · 自由画板](https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/releases/tag/v1.1.0)
- [CHANGELOG.md](CHANGELOG.md) · [Releases](https://github.com/HaoyanZhang123/dsh-plugin-control-your-schedule/releases) · [npm](https://www.npmjs.com/package/dsh-plugin-control-your-schedule)

## 许可证

MIT，见 [LICENSE](LICENSE)。
