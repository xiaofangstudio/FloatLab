# Float Lab · 小方工作室积木编程工作室

> **小方工作室 · 出品** ｜ 原生桌面版 `v2.3` ｜ 2026-11-21
> 拼接内核：TurboWarp / scratch-blocks（保留手感） ｜ 视觉壳：FloatLab 冰蓝玻璃规范 ｜ 执行内核：Copper（Rust / wasm） ｜ 全中文

## 快速开始

- 双击 `dist\FloatLab\FloatLab.exe`。这是原生 WebView2 桌面窗口，不拉起 Edge、不依赖 Python；任务栏图标是 FloatLab。
- 直接开发：`cd app && npm start`，访问 `http://127.0.0.1:8601/editor.html`（仅开发预览，不是交付形态）。
- 生产构建：`cd app && npm run build`，产物在 `app/build`。
- 打包 EXE：把 `app/build` 同步到 `dist\FloatLab\app\build`，再编译 `launcher\FloatLabLauncher.cs` 生成 `dist\FloatLab\FloatLab.exe`；同时随包携带 `Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`。
- Copper 试跑：工作区里放 Copper 积木，点顶栏「试跑」或点绿旗；积木会被编译成 Copper 源码，交给内嵌 `copper/copper.wasm` 执行，源码与输出都进控制台。
- 默认角色/开始积木都是小方；开始积木是浅冰蓝胶囊，右侧圆形箭头，不是绿旗圆帽。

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
│  拼接引擎（照搬 scratch-blocks / render）  │
│  积木块渲染 · 拖拽拼接 · 舞台 · 素材面板      │
└──────────────────┬──────────────────────┘
                   │ 工程模型（积木树 JSON）
┌──────────────────▼──────────────────────┐
│  翻译层（本项目核心工作量）                  │
│  积木树 → Copper AST → .co 源码            │
└──────────────────┬──────────────────────┘
                   │
┌──────────────────▼──────────────────────┐
│  Copper 引擎（Rust，已有）                 │
│  VM + AOT · 中文标识符 · 指针 · 类 · 函数   │
└──────────────────┬──────────────────────┘
                   │ 舞台状态
┌──────────────────▼──────────────────────┐
│  舞台渲染（照搬 scratch-render 思路）        │
│  精灵 · 造型 · 图层 · 画笔 · 碰撞 · 克隆     │
└─────────────────────────────────────────┘
```

关键差异：**去掉 scratch-vm**。原来积木由 scratch-vm 解释执行，现在积木翻译成 Copper 程序由 Copper 跑。舞台侧（精灵、造型、图层、画笔、碰撞、克隆）保留原有实现，只把状态读写接到 Copper 的舞台指令上。

## 三 积木与 Copper 的对应

| 层 | 来源 | 说明 |
| --- | --- | --- |
| 积木定义（几何、拼接、分类） | 照搬上游 | 吸附/填充/缩放沿用源码；颜色与玻璃外观按 FloatLab 规范 |
| 积木语义（点了之后做什么） | Copper 重写 | 每个积木映射为一条 Copper 语句或表达式 |
| 舞台指令 | Copper `stage.json` 十组 | 移动/外观/画笔/造型/克隆/感知/碰撞/事件/联机/变量面板，当年设计好但被归档，本项目复活 |
| 新增积木 | Copper 独有能力 | 函数、类、指针、列表高阶函数、中文变量名、try/catch——Scratch 没有的，做成积木加进去 |

积木 ↔ `.co` 双向：拼好的积木可无损导出为 Copper 源码，拿到 Float IDE 里继续写；`.co` 里舞台指令范围内的代码也能转回积木。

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
