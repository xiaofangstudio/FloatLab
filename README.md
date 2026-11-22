# Float Lab · 小方工作室积木编程工作室

> **小方工作室 · 出品** ｜ 原生桌面版 `v2.3` ｜ 2026-11-22
> 积木外观：scratch-blocks（只负责画和拖） ｜ 执行内核：Copper（Rust / wasm） ｜ 舞台：FloatLab Canvas2D 2D 引擎 ｜ 全中文

## 快速开始

- 双击 `dist\FloatLab\FloatLab.exe`。这是原生 WebView2 桌面窗口，不拉起 Edge、不依赖 Python；任务栏图标是 FloatLab。
- 直接开发：`cd app && npm start`，访问 `http://127.0.0.1:8601/editor.html`（仅开发预览，不是交付形态）。
- 生产构建：`cd app && npm run build`，产物在 `app/build`。
- 打包 EXE：把 `app/build` 同步到 `dist\FloatLab\app\build`，再编译 `launcher\FloatLabLauncher.cs` 生成 `dist\FloatLab\FloatLab.exe`；同时随包携带 `Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`。
- 运行：工作区里拖任意积木，点顶栏「运行」；整棵积木树会被编译成 Copper 源码，交给内嵌 `copper/copper.wasm` 的持久 VM 执行，舞台由 FloatLab 自己的 Canvas2D 引擎逐帧渲染。
- 默认角色/开始积木都是小方；开始积木是深蓝宽帽头（`132px` 起宽、12px 帽檐、右侧启动图标），不是绿旗圆帽。

## 一 定位

一句话：**拼接引擎照搬 Scratch/TurboWarp，界面外壳按 FloatLab 自己的规范重做。**

用户定的边界：

1. **拼接内核照搬**：积木拖拽、吸附、填充、缩放、舞台渲染、角色坐标继续用上游源码，不自研。
2. **视觉壳不照搬**：菜单栏、标签、面板语言、配色、函数弹窗全部换成 FloatLab 的冰蓝磨砂壳；布局是「分类轨 → 积木画布 → 舞台 / Copper 控制台 / 角色区」的代码优先结构，舞台在右侧，不再是 Scratch 的左舞台剪影。
3. 执行从 scratch-vm 换成 Copper——积木只是 Copper 的图形化外皮。
4. 增加 Copper 有而 Scratch 没有的能力（类型、遍历、指针、函数返回）。
5. 工程格式自建、默认素材换掉，交付可双击的 EXE。

不做的事：不重写积木渲染/拼接引擎、不重写舞台调度、不重写物理/碰撞/画笔算法——这些照搬来的部分继续用，只做必要的对接和外观改动。

## 二 架构：换心也换壳

```
┌─────────────────────────────────────────┐
│  FloatLab UI 壳（冰蓝磨砂 · 自有布局）      │
│  FloatHeader · 页面条 · 舞台 · 控制台 · 角色区 │
│  分类轨 · 积木画布                          │
├─────────────────────────────────────────┤
│  积木可视化层（scratch-blocks）              │
│  积木块渲染 · 拖拽拼接 · 分类单栏显示          │
├──────────────────┬──────────────────────┘
                   │ 整棵积木树
┌──────────────────▼──────────────────────┐
│  FloatLab 编译层                           │
│  积木树 → 一个 Copper 程序（全局 + 函数）     │
└──────────────────┬──────────────────────┘
                   │
┌──────────────────▼──────────────────────┐
│  Copper 持久 VM（Rust / wasm）              │
│  顶层全局 · on_start / on_update 逐帧调用     │
└──────────────────┬──────────────────────┘
                   │ 坐标 / 造型 / 图层 / 气泡
┌──────────────────▼──────────────────────┐
│  FloatLab 2D 引擎（Canvas2D）               │
│  精灵 · 造型 · 背景 · 旋转缩放 · 输入 · 气泡   │
└─────────────────────────────────────────┘
```

关键差异：**积木不再由 scratch-vm 解释执行**。scratch-vm 只保留工程模型、角色/造型素材和舞台元数据；所有积木在运行时先编译成一份 Copper 程序，由 `copper.wasm` 的持久 VM 执行，舞台由 FloatLab 自己的 Canvas2D 引擎按 60fps 重绘。

## 三 积木与 Copper 的对应

| 层 | 来源 | 说明 |
| --- | --- | --- |
| 积木定义（几何、拼接、分类） | scratch-blocks | 只做可视化与吸附；颜色与玻璃外观按 FloatLab 规范 |
| 积木语义（点了之后做什么） | FloatLab 编译器 | 每个积木映射为一条 Copper 语句或表达式 |
| 舞台执行 | FloatLab 2D 引擎 | 运动/外观/坐标/输入/碰撞在 Copper 全局里读写，引擎逐帧消费 |
| 新增能力 | Copper 独有 | 输出、计时器、文件导入、跳出循环、继续、抛出、鼠标角色判定 |

积木 ↔ `.co` 双向：拼好的积木可无损导出为 Copper 源码，拿到 Float IDE 里继续写；`.co` 里舞台指令范围内的代码也能转回积木。

### 完整的游戏函数能力

不新增「Copper」或「标准库」分类。261 个函数按用途并入现有的游戏积木分类，函数块仍是可放置的 reporter（带参数槽），组标题只描述玩法用途：

| 现有分类 | 函数数 | 组 |
| --- | ---: | --- |
| **运算** | 175 | 数学、逻辑与比较、文本、文本操作、列表与集合、列表操作、字典、字典操作、数据表、数据交换、内存、类型转换、随机数、文本匹配 |
| **侦测** | 76 | 文件与系统、文件与环境、日期与时间、网络 |
| **外观** | 10 | 界面 |

函数清单由 `tools/copper-functions-data.mjs` 维护；`tools/gen-copper-blocks.mjs` 生成 `app/src/lib/float-copper-catalog.js` 和分类 XML。编译器对 `call` / `method` 统一 lowering，例如 `运算 → 正弦` 输出 `sin(输入)`，`运算 → 文本操作 → 转小写` 输出 `接收者.lower()`，`侦测 → 文件与环境 → 读取文件` 输出 `os.readfile(路径)`。

函数定义、返回和调用会编译成 Copper 的 `function` / `return` / 调用表达式；`运算` 末尾的「指针」组提供取地址、解引用和指针写回块。初次运行后，主工作区的积木变化会在防抖后重新编译并重载舞台，避免舞台继续跑旧代码。当前目录共 422 个积木定义。

实测链路：自定义函数 `greet` 输出 `HELLO_FN`；返回函数 `double(21)` 输出 `42`；函数参数取地址后指针写回 99，控制台输出 99；`移动到 x=100 y=50` 后舞台角色实际移动。拖拽阴影 `dragShadowOpacity` 为 `0.12`；分类切换仍有约 30–40ms 的构建成本，尚未做到零卡。

### 积木外观（v2.3 重做）

- 形状：右侧 8px、左侧 4px 圆角；上沿 4px 凹槽、下沿 4px 凸榫，积木在目录里就能看出拼接方向；块间缝隙吸附后靠凸榫填平。
- 开始块：12px 深蓝帽头 + 底宽 132px 起，标签在左、启动图标在右；帽头是单独绘制的路径，飞窗为帽檐预留 `START_HAT_HEIGHT`。
- 参数槽：深色嵌入式（`rgba(7,33,49,0.24)`）配白字，不再用白色大胶囊压住块体。
- 飞窗：分类轨 96px + 飞窗 340px；最长 321px 的 `copper_stdlib_re_replace` 也不裁切。分类组标题下加 3px 分隔线，长分类有明确节奏。
- 字体：块内 12px / 620，开始块 12.5px / 700，去掉半透明白描边；空转实测约 165fps，最大帧间隔 6.6ms。

## 四 许可（必须先定，决定产品协议）

- **TurboWarp 本体是 GPL-3.0**：直接拿它的构建产物或修改版，Float Lab 必须整体 GPL-3.0 开源
- **它下面的上游是宽松协议**：
  - scratch-gui（编辑器 UI）BSD-3-Clause
  - scratch-blocks（积木块渲染，Blockly 系）Apache-2.0
  - scratch-render（舞台渲染）BSD-3-Clause
  - scratch-vm（本项目要替换掉的）BSD-3-Clause
- 两条路线：
  - **A（推荐）**：积木区取 **Scratch 上游源码**（BSD/Apache），TurboWarp 只当运行参照——观感一致，产品保持 MIT
  - **B**：直接 fork TurboWarp——省事，但全产品转 GPL-3.0

待确认问题 1 定这条。

## 五 参考目录说明

`参考/` 是从本机微软商店版 TurboWarp 1.17.1（`C:\Program Files\WindowsApps\45747ThomasWeber.TurboWarpDesktop_1.17.1.0_x64__dx91esefr5w5e`）的 `app.asar` 里**只读提取**的副本，原安装目录一个字节没动，TurboWarp 照常能用。

```
参考/
  积木区-gui/          编辑器完整构建产物（494 文件，17.11 MB）
    index.js           主包 7.27 MB（webpack 压缩，可读性有限）
    *.index.js         按需加载分包
    static/assets/     界面图标、音效（SVG/PNG/MP3）
    static/blocks-media/ 积木皮肤资源：绿旗、删除、下拉箭头、吸管、光标等
  积木渲染/
    scratchblocks.js   积木绘制库（已从 .br 解压，0.10 MB）
  addons/              TurboWarp 插件机制（16 文件，0.87 MB）
work/
  turbowarp-1.17.1.asar  原始包（67.91 MB，提取完可删）
  asar-list.js         asar 结构查看工具
  asar-extract.js      asar 按路径提取工具
  structure.txt        完整文件清单（1928 行）
```

注意：这些是**构建产物**（webpack 压缩后的 bundle），不是可编译的源码。能读布局、资源、模块划分，但改不动逻辑。要真正动工，需从 GitHub 拉 scratch-gui / scratch-blocks 源码（BSD/Apache），工作量见问题 1。

## 六 分期

### 一期——跑通换心

- 积木树 → Copper 源码的翻译层（运动/外观/控制/运算/变量/事件基础组）
- Copper 侧舞台状态接口（十组指令复活）
- 舞台渲染对接：精灵移动、旋转、画笔、造型切换跑通
- 一个最小工程：绿旗 → 角色走一圈 → 停

### 二期——完整积木集

- 十组指令全量积木化 + 声音组、气泡、随机数、计时器（stage.json 没有的补齐）
- 克隆、碰撞、图层、广播
- 积木 ↔ `.co` 双向

### 三期——美化与增强

- 界面重做：配色、间距、圆角、图标统一（主题色待定）
- 新增 Copper 积木：函数、类、指针、列表高阶函数、try/catch
- 默认素材替换：全原创中文向素材包

### 四期——发布体验

- 工程格式定稿（`.lab` / `.floatlab`，zip + 积木树 JSON + 素材）
- 导出单文件 HTML（浏览器直接玩）、导出桌面程序（走 Copper AOT）
- 安装包、FangBox 上架

## 七 里程碑

| 里程碑 | 内容 | 出口标准 |
| --- | --- | --- |
| M0 | 许可与源码路线定稿 | 问题 1 拍板；拿到可编译源码 |
| M1 | 换心跑通 | 一节六一期出口 |
| M2 | 完整积木集 | 十组 + 补缺，克隆碰撞广播可用 |
| M3 | 美化 + 新积木 | 界面定稿、Copper 能力积木上线 |
| M4 | 格式与导出 | 工程格式、HTML/桌面导出 |
| M5 | 发布 v1.0 | 安装包 + GitHub Release |

## 八 待确认问题

1. **源码路线**：A 取 Scratch 上游（BSD/Apache，保持 MIT）还是 B fork TurboWarp（转 GPL-3.0）——推荐 A
2. **主题色**：家族规矩，直接报一个
3. **工程格式名**：`.lab` / `.floatlab` / 其他
4. **新增积木清单**：Copper 的函数/类/指针/高阶函数，哪些做成积木、哪些只留给文本模式
5. **默认素材**：全自绘，还是先用合规开源素材过渡
6. **中文音效与角色命名**：素材库要不要全部中文化
7. **清单 v1.6 欠账**：Groma、FangUTAU、fgent、Float Lab 入表；Copper 改名、Float Studio 补条目
