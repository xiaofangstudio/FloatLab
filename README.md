# Float Lab · 小方工作室积木编程工作室

> **小方工作室 · 出品** ｜ 原生桌面版 `v2.3` ｜ 2026-11-23
> 积木外观：FloatLab 自绘圆角渲染器（`floatlab` renderer）｜ 执行内核：Copper（Rust / wasm）｜ 舞台：FloatLab Canvas2D 2D 引擎 ｜ 全中文

## 快速开始

- 双击 `dist\FloatLab\FloatLab.exe`。这是原生 WebView2 桌面窗口，不拉起 Edge、不依赖 Python；任务栏图标是 FloatLab。
- 直接开发：在项目根运行 `node tools\serve-studio.js 8765`，访问 `http://127.0.0.1:8765/`（Studio 是独立静态入口，不走旧 webpack 流程）。
- 生产同步：把 `app\studio` 整目录同步到 `app\build\studio`；`app\build\editor.html` 只做跳转，不再承载旧编辑器。
- 打包 EXE：把 `app\build` 同步到 `dist\FloatLab\app\build`，再编译 `launcher\FloatLabLauncher.cs` 生成 `dist\FloatLab\FloatLab.exe`；同时随包携带 `Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`。
- 运行：工作区里拖任意积木，点顶栏「运行」；整棵积木树会被编译成 Copper 源码，交给内嵌 `copper/copper.wasm` 的持久 VM 执行，舞台由 FloatLab 自己的 Canvas2D 引擎逐帧渲染。
- 默认角色/开始积木都是小方；开始积木是普通浅色圆角卡，不再有绿旗、帽形、C 形或 Scratch 拼图缺口。

## 一 定位

一句话：**编辑器基于 Blockly 13，但积木几何和界面都换成 FloatLab 自绘的浅色圆角系统；不加载 Scratch / scratch-blocks / scratch-vm。**

用户定的边界：

1. **积木层独立**：拖拽、吸附、分类由 Blockly 负责；所有积木使用 FloatLab 自己的 `floatlab` renderer，统一浅色、18px 圆角卡片，不使用 zelos 的帽形、C 形、椭圆值槽或拼图齿。
2. **界面不照搬**：FloatLab 顶栏、脚本卡、右侧舞台 / 角色 / 控制台全部自有；没有绿旗、Scratch 角色缩略图或 Scratch 三栏壳。
3. 执行由 Copper 负责——积木只是 Copper 的图形化外皮。
4. 增加 Copper 独有的能力（类型、遍历、指针、函数返回）。
5. 工程格式自建、默认素材换掉，交付可双击的 EXE。

不做的事：不沿用 Scratch 的积木运行时或界面框架；Blockly 只承担编辑器的几何与拖拽层。

## 二 架构：换心也换壳

```
┌─────────────────────────────────────────┐
│  FloatLab UI 壳（冰蓝磨砂 · 自有布局）      │
│  FloatHeader · 页面条 · 舞台 · 控制台 · 角色区 │
│  分类轨 · 积木画布                          │
├─────────────────────────────────────────┤
│  积木可视化层（FloatLab custom renderer）          │
│  圆角卡几何 · 拖拽拼接 · 分类单栏显示              │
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

关键差异：**编辑器与运行时彻底分离**。Blockly 只负责积木的绘制、拖拽和分类；所有积木在运行时先编译成一份 Copper 程序，由 `copper.wasm` 的持久 VM 执行，舞台由 FloatLab 自己的 Canvas2D 引擎按 60fps 重绘。新入口不加载任何 Scratch 运行时。

## 三 积木与 Copper 的对应

| 层 | 来源 | 说明 |
| --- | --- | --- |
| 积木定义（几何、拼接、分类） | FloatLab `floatlab` renderer | 自绘统一浅色圆角卡；只做可视化与吸附，不使用 Scratch 积木轮廓 |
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

### 积木外观（FloatLab 自绘圆角版）

- 形状：Blockly 仅负责布局、拖拽和连接；`app/studio/src/renderer.js` 继承 zelos.Drawer 并重写 `drawOutline_()`，整块绘制为 18px 圆角卡，不再出现帽形、C 形 mouth、椭圆值槽或拼图齿。
- 开始块：普通浅色圆角卡，不再有帽檐，也不再使用绿旗、深色帽头或 Scratch 启动图标。
- 语句块：头行下有一条细分隔线，语句体使用内嵌浅色槽；不再用 Scratch 的 C 形轮廓。
- 参数槽：干净的 `field_input` 文本框和浅色圆角字段矩形，移除 Scratch 引号图标；值块统一使用同色系浅底。
- 分类：9 个分类，分类轨 96px；飞窗按内容固定 360px；切换分类时按真实用户点击重新排布，最长分类也不重叠。
- 字体：块内 13px、字重 580–600，工作区默认 100%。
- 已验证：13 块示例载入、9 个分类逐一切换、真实拖拽、函数定义/调用、Copper 舞台执行；控制台无异常。

## 四 许可

- Blockly：Apache-2.0
- Copper / FloatLab Studio 自有代码：按小方工作室项目约定发布
- 旧版 `app` 目录中的 Scratch 源码与依赖仅为历史存档，不参与新 Studio 构建或运行时加载

待确认的只剩产品发布协议，不再涉及 Scratch/TurboWarp 代码路径。

## 五 参考目录说明

`参考/` 是从本机微软商店版 TurboWarp 1.17.1 的 `app.asar` 里**只读提取**的历史调研副本，仅作对照，不参与新 Studio 构建。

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

注意：这些是**旧版调研的构建产物**，不是可编译源码，也不参与当前构建；当前 Studio 直接使用 `app\studio` 下的 Blockly 13 静态入口。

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

1. ~~源码路线~~：已定 **Blockly 13 + 自研 Copper**，不再 fork Scratch/TurboWarp；旧问题仅作历史存档
2. **主题色**：家族规矩，直接报一个
3. **工程格式名**：`.lab` / `.floatlab` / 其他
4. **新增积木清单**：Copper 的函数/类/指针/高阶函数，哪些做成积木、哪些只留给文本模式
5. **默认素材**：全自绘，还是先用合规开源素材过渡
6. **中文音效与角色命名**：素材库要不要全部中文化
7. **清单 v1.6 欠账**：Groma、FangUTAU、fgent、Float Lab 入表；Copper 改名、Float Studio 补条目
