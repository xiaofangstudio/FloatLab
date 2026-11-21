# FloatLab → Copper 2D 引擎：重构规划

> 2026-11-21 · 本轮只写规划，不改代码、不构建、不打包
> 目标：把 FloatLab 从「Scratch/TurboWarp 换皮 + 贴几块 Copper 积木」改成「Copper 驱动的 2D 游戏引擎」。
> 读者：明天的我。

---

## 0. 一句话结论

**现在的问题不是 UI 不够好看，是骨架错了。**

只要运行时还是 `scratch-vm`、渲染还是 `scratch-render`、积木还是 Scratch opcode 的外壳，
那么圆角改 100 次、颜色换 100 次，它仍然是 Scratch。
明天不再修皮，先做引擎的垂直切片：**一个场景、一个实体、一段真正的 Copper 脚本、一个 60 帧循环。**

---

## 1. 你提过的问题，逐条对账

| # | 你说过的话 | 现在实际是什么 | 判定 | 明天动作 |
|---|---|---|---|---|
| 1 | 「这他妈不还是浏览器吗？」 | 原生壳已经换成 WinForms + WebView2，`AppUserModelID = FloatLab.Copper.Workbench`；但当前截图的任务栏右键仍显示 Microsoft Edge，旧进程可能还在跑旧壳。 | **不能算验收通过** | 先杀旧进程，只用新壳启动；用 UIAutomation 读任务栏项，必须显示 FloatLab，不能显示 Edge。截图存档。 |
| 2 | 「你是忘记了我们的规矩是吧？我有没有说过我很讨厌 Scratch 的 UI？」 | 是。当前截图就是左分类轨 + 中积木画布 + 右舞台 + 角色条，标准 scratch-gui 三栏骨架，只换了玻璃和颜色。 | **是，仍然是 Scratch UI** | 不再在这个骨架上改布局。新工作台按第 6 节重做：场景树 / 视口 / 检查器 / 资源坞 / 脚本抽屉。 |
| 3 | 「积木吸还吸不上去了」 | 已修：`NOTCH_HEIGHT = 0`，右侧 24px、左侧 3.4px 非对称圆角，连接处抹平；CDP 拖拽 `motion_movesteps` 到开始块下方返回 `connected:true`。 | **局部已修** | 不再动积木几何。只补一个遗留：flyout 固定 250px，最宽块 286.7px，右圆角会被裁。 |
| 4 | 「你他妈但凡翻一下历史就说过」 | 历史记录里你明确说过：**「不能直接照搬 Scratch，要融合编程猫和 Scratch 的优点，建立 FloatLab 自己的 UI 规范。」** 后来我们又滑回了 Scratch 骨架。 | **你说过，我违背了** | 把这条写进 ADR，作为 UI 的硬约束；以后任何布局改动先对照这条。 |
| 5 | 「除了当开始被点击这些，有特殊形状的开头的这种，侧面的统一都是平的……」 | 已按你的规则做了：开始块平顶、左上/右上大圆角、右侧箭头；普通块右侧 24、左侧 3.4；上方有块则左上抹平，下方有块则左下抹平；终止块左下大圆角。代码在 `float-block-feel.js`、`float-start-block.js`。 | **局部已按规则实现** | 保留，不再改。只在新工作台里重新摆放，不重新发明形状。 |
| 6 | 「这他妈不还是浏览器吗？」之后又说「就光骂你啊？里头有什么问题吗？」 | 之前只处理了「任务栏图标」一个点，没有把「仍然是 Scratch UI / 只是换皮 / 没有引擎」一起回答。 | **我漏了** | 这份 MD 就是逐条对账；以后每轮先列问题清单，再动手。 |
| 7 | 「现在积木吸还吸不上去了，我的天呐，就这样我还不如去用 Scratch 呢。」 | 吸附本身已修；但整体仍是 Scratch，所以你觉得「不如用 Scratch」是合理的。 | **体验结论成立** | 不再用「修了一个细节」冒充「产品变好了」。引擎垂直切片跑通之前，不再发 UI 版本。 |
| 8 | 「Copper 它是有指针的」 | 语言层确实有：`addr` / `read` / `write`、`ptr`、`&` / `*`、指针加减、列表元素取址、越界/悬空/重复 free 检查。但 FloatLab 里只有 `copper_core_deref` 一块贴纸，引擎完全没用上。 | **语言有，产品没有** | 引擎 API 必须真正吃指针：对象池、子弹数组、空间哈希、批量读写。见 5.8。 |
| 9 | 「我们要的是一个 2D 游戏引擎的 Copper」 | 没有。Copper 的 `cogame2d` 只有 13 个 API 的设计稿，明确写着「只定 API，不实现」。FloatLab 没有世界、场景、实体、渲染循环。 | **不存在** | 明天先做最小引擎循环；`cogame2d` 设计稿只作参考，不照抄。 |
| 10 | 「Copper 能干的事情比 Scratch 和 Python 都要多」 | 语言层有类、继承、闭包、lazy 参数、指针、类型标注、模块、高阶函数；AOT 的 `fib(30)` 约 4ms。但当前 wasm 只暴露一个 one-shot 的 `copper_run`，VM 每次 `run` 都重置全局，不能逐帧跑。 | **语言潜力有，运行时没接上** | 先做持久 VM + 逐帧回调；这是明天最大的技术门槛。 |
| 11 | 「你都不理一下，里头有什么问题吗？」 | README 仍写「拼接内核照搬 Scratch/TurboWarp」「不重写舞台渲染/拼接引擎」；`package.json` 还是 `scratch-gui` GPL-3.0，依赖 `scratch-vm`、`scratch-render`、`scratch-blocks`；`docs/界面规格.md` 还是旧版 Scratch 边界文档。 | **文档和目标互相打脸** | 明天先写 ADR-001 作废旧定位，再改 README；代码不动。 |

---

## 2. 根因：不是 bug，是产品合同错了

旧合同是：

> **保留 Scratch 的拼接内核、舞台、角色、积木语义，只把外壳换成 FloatLab 的皮肤。**

这份合同决定了：

- UI 只能是 Scratch 三栏的变体；
- 积木只能是 Scratch opcode 的变体；
- 舞台只能是 stage/sprite 的变体；
- Copper 只能是「额外贴上去的几块积木」，永远进不了主路径；
- 指针、类、闭包这些能力只能当展品，不能当引擎的骨头。

所以每一轮「改 UI」都变成在同一副骨架上刷漆。
**新合同必须是：**

> **FloatLab 是一个 2D 游戏引擎；Copper 是它的脚本语言；积木是 Copper AST 的一种编辑视图，不是能力上限。**

---

## 3. 新定位

### 3.1 一句话

**FloatLab = Copper 2D 游戏引擎 + 场景编辑器 + Copper 积木/代码双视图。**

### 3.2 四条硬边界

1. **运行时不再有 `scratch-vm`。** 普通积木也不能偷偷回退到 scratch-vm。
2. **渲染不再有 `scratch-render`。** 场景、精灵、图层、相机、碰撞都由自己的 2D 渲染器负责。
3. **积木不是 Scratch 方言。** 每块积木直接生成 Copper AST / 源码；不是「opcode → scratch-vm」。
4. **Copper 的高级能力是一等公民。** 指针、类、闭包、类型、模块、列表高阶函数，既能在代码视图写，也能在积木视图里表达；不是贴纸。

### 3.3 不做的事（v1）

- 不做 3D；
- 不做多人联机；
- 不做完整骨骼动画/IK；
- 不做完整刚体物理（先做 AABB/圆、扫掠、射线、瓦片碰撞）；
- 不承诺直接打开 `.sb3`；旧工程迁移以后单独做工具；
- 不做移动端。

---

## 4. 目标能力（按层）

| 层 | v0 必须有 | v1 补齐 | 以后 |
|---|---|---|---|
| 世界 | 场景、实体、父子变换、组件 | 预制体、场景切换、持久化实体 | 子场景、流式加载 |
| 渲染 | WebGL2 精灵批处理、相机、图层、纹理图集 | 瓦片地图、动画、粒子、文字、混合模式 | 2D 光照、法线、自定义 shader |
| 脚本 | 持久 Copper VM、每帧 `on_update`、实体句柄 | 每实体脚本、`wait` 协程、事件、热重载 | 共享 VM + fiber、调试器 |
| 物理 | AABB/圆碰撞、瓦片碰撞、射线 | 触发器、层掩码、扫掠、简单平台角色 | 可选 Rapier2D |
| 音频 | WebAudio 音效/音乐、音量组 | 音频总线、随机音效、淡入淡出 | 空间音频 |
| 资源 | PNG/WebP、图集 JSON、音频 | 动画剪辑、字体、预制体 | 资源热重载、依赖图 |
| 编辑器 | 场景树、视口、检查器、运行控制 | 资源坞、撤销重做、Prefab 编辑 | 动画编辑器、瓦片编辑器 |
| 积木/代码 | 代码视图能跑完整 Copper | 积木视图接同一套 AST | 双向无损、可视化调试 |
| 导出 | HTML5 单目录可运行 | Windows 桌面包 | 原生 AOT |

---

## 5. 目标架构

```
┌────────────────────────────────────────────────────────────┐
│ FloatLab 工作台（自有 UI，不再是 scratch-gui 三栏）           │
│  场景树 │ 视口 │ 检查器 │ 资源坞 │ 脚本抽屉（积木/代码）        │
├────────────────────────────────────────────────────────────┤
│ Engine Runtime（TypeScript，纯运行时，可 headless 测试）      │
│  World / Scene / Entity / Component                          │
│  Renderer2D（WebGL2，自建批处理，不用 Pixi/Phaser）           │
│  Input / Audio / Physics2D / Assets / Scheduler              │
│  ScriptHost（持久 VM 管理、逐帧调度、事件分发）                 │
└───────────────────────────┬────────────────────────────────┘
                            │ Host ABI（wasm imports / exports）
┌───────────────────────────▼────────────────────────────────┐
│ Copper VM（Rust / wasm）                                     │
│  持久全局、持久帧栈、可挂起/恢复、逐帧 call                   │
│  指针 / 类 / 闭包 / 模块 / 类型 / 列表字典                    │
└────────────────────────────────────────────────────────────┘
```

### 5.1 为什么引擎先跑 TypeScript

- FloatLab 的宿主已经是 WebView2，WebGL2、输入、音频、文件都在 JS 侧；
- 首版用 TypeScript 做世界/渲染/调度，能最快跑通垂直切片；
- Rust 全部重写会先卡在 wasm 绑定和 WebGL 互操作上，容易又拖成「只改 UI」；
- `EngineHost` 接口按可替换设计，M2 之后可以把 World/Renderer 迁到 Rust/wasm，Copper 脚本层不变。

**这不是最终架构，是先把引擎跑起来的架构。** 如果垂直切片证明 JS 性能不够，再换 Rust 后端，不返工脚本层。

### 5.2 为什么渲染器自建

不用 Pixi/Phaser/Unity：
- 用了就又变成「别人的引擎 + FloatLab 皮肤」，和 Scratch 换皮是同一个错误；
- 2D 精灵批处理本身可控：纹理图集、四边形、正交相机、图层、裁剪，够 v0/v1；
- 出问题能自己修，不被第三方 API 绑死。

### 5.3 世界模型：实体-组件 + 父子变换

```
World
  Scene
    Entity(id: int, name, parent)
      Transform2D(x, y, rotation, scaleX, scaleY)
      Sprite(assetId, frame, tint, layer, anchor)
      Animator(clips, current, speed, events)
      Body2D(vx, vy, gravity, grounded)
      Collider2D(shape, offset, mask, trigger)
      Camera2D(zoom, follow, bounds)
      AudioSource(clips, volume, loop)
      Script(module, instanceId)
      Children[]
```

- 用「实体-组件 + 父子变换」，不是纯 ECS；作者在场景树里看得懂，运行时再把变换扁平化。
- Entity ID 是稳定整数，序列化后不变；脚本拿到的就是整数句柄，不是裸内存指针。
- 没有 `stage` / `target` / `sprite` 这些 Scratch 概念；对应的是 `Scene` / `Entity` / `Sprite` 组件。

### 5.4 脚本模型：一脚本实例一 VM，先跑通再优化

- 每个挂了脚本的实体，创建一个 `ScriptInstance`：一个独立 Copper VM + 一份模块。
- 生命周期函数由引擎调用：
  - `on_start()`
  - `on_update(dt)`
  - `on_event(name, data)`
  - `on_collision(other)`
  - `on_destroy()`
- v0 先按「一实体一 VM」跑，限制 200 个脚本实例；M1 之后再评估「一场景一 VM + fiber」或共享 VM。
- 跨脚本通信不走共享全局变量，走引擎事件/消息：`engine.emit("door_open", data)`。

### 5.5 调度：固定 60Hz + 渲染插值

- 逻辑固定步长 `1/60`，渲染按显示器刷新率插值；
- 每帧顺序：输入 → 脚本 `on_update` → 物理 → 动画 → 音频 → 渲染；
- 每脚本每帧有指令预算（先设 200 万步），超预算报「脚本卡死」并暂停，不让一个脚本拖死整个编辑器；
- `wait(秒)` / `wait_until(条件)` 必须能挂起脚本，不能阻塞整个引擎。这是 VM 改造的重点。

### 5.6 Copper VM 需要新增的 ABI

当前 `runtime/copper-wasm/src/lib.rs` 只有：

- `copper_run(src_ptr, src_len) -> u32`
- `copper_out_ptr()` / `copper_out_len()` / `copper_src_ptr()` / `copper_version()`

这套是一次性跑完的，不够。需要扩成：

```text
copper_vm_new() -> vm_id
copper_vm_load(vm_id, src_ptr, src_len) -> code
copper_vm_has_fn(vm_id, name_ptr, name_len) -> bool
copper_vm_call(vm_id, name_ptr, name_len, args_json_ptr, args_len) -> code
copper_vm_resume(vm_id, args_json_ptr, args_len) -> code
copper_vm_state(vm_id) -> json
copper_vm_dispose(vm_id)
```

底层要改 `float-lang` 的 `Vm`：

- `run()` 现在每次重置 globals、frames、stack；需要 `start/resume` 分离；
- `wait` 不能是「桌面版直接跳过」，要变成可挂起的信号；
- `exec` 要能保存 `ip/sp` 并退出，`resume` 从保存点继续；
- 错误要带脚本实例 ID，控制台能定位到「哪个实体、哪一行」。

**这是明天的第一技术门槛。这个不通，后面全是假的。**

### 5.7 Host ABI：引擎函数怎么被 Copper 调

在 Copper 侧新增 `engine` 命名空间（不要叫 `game`，避免和旧 `cogame2d` 设计稿混淆）：

| 组 | 草案 API |
|---|---|
| 实体 | `engine.spawn(prefab, x, y)`、`engine.destroy(e)`、`engine.find(name)`、`engine.children(e)` |
| 变换 | `engine.pos(e)`、`engine.set_pos(e, x, y)`、`engine.move(e, dx, dy)`、`engine.rotation(e)`、`engine.set_rotation(e, r)` |
| 渲染 | `engine.sprite(e, asset)`、`engine.play(e, clip)`、`engine.frame(e, i)`、`engine.layer(e, n)`、`engine.tint(e, color)` |
| 输入 | `engine.key(name)`、`engine.key_pressed(name)`、`engine.mouse()` |
| 物理 | `engine.overlap(a, b)`、`engine.raycast(x, y, dx, dy, dist)`、`engine.velocity(e)`、`engine.set_velocity(e, vx, vy)` |
| 相机 | `engine.camera_follow(e, smooth)`、`engine.camera_shake(amount, time)`、`engine.camera_bounds(...)` |
| 音频 | `engine.play_sound(name)`、`engine.music(name)`、`engine.stop_music()` |
| 时间 | `engine.dt()`、`engine.time()`、`engine.fps()` |
| 事件 | `engine.emit(name, data)`、`engine.on(name, fn)` |
| 调试 | `engine.log(...)`、`engine.draw_debug(...)` |
| 存档 | `engine.save(slot)`、`engine.load(slot)` |

实现方式：
- `float-lang` 的 `builtins` 只做纯值变换，不能直接碰世界；
- 在 `copper-wasm` 里加一层 `engine_call(name, args_json) -> json` 的 imported host function；
- JS 侧 `ScriptHost` 接这个调用，转发给 `World`；
- 参数/返回值先走 JSON（v0 简单可靠），热路径后再做二进制/共享内存。

### 5.8 指针怎么真正用起来

指针不能只是「能打印地址」。引擎里至少要有三处真实用途：

1. **对象池**：子弹/粒子预分配成 `list`，用 `addr(xs, i)` 直接改元素，避免每帧新建字典；
2. **空间哈希**：网格桶用列表，指针遍历桶内实体，不复制数组；
3. **批量提交**：`engine.write_positions(ptr, count)` 接受指针，一次性把一批位置写进渲染/物理缓冲。

示例（草案，未实现）：

```copper
import engine

class Bullet
    int e
    float vx
    float vy

list bullets = []
for i in range(128)
    bullets.push(new Bullet())

fn update_bullets(dt)
    for i in range(len(bullets))
        addr p = addr(bullets, i)
        Bullet b = read(p)
        if b.e == 0
            continue
        b.vx = b.vx
        engine.move(b.e, b.vx * dt, b.vy * dt)

/* 批量接口接受指针，不是把 128 个字典复制一遍 */
engine.write_positions(addr(bullets, 0), len(bullets))
```

注意：**Entity 句柄是整数，不是裸指针。** 指针只指向 VM 内的值/数组；跨到引擎世界的对象用句柄。
这样既保留指针能力，又不会把宿主内存地址暴露给脚本。

---

## 6. 新工作台 UI

### 6.1 布局

```
┌ FloatLab ─ 项目名 ─ 场景 ▾ ──────────────── [运行] [暂停] [单步] [停止] ┐
├──────────────┬──────────────────────────────────┬──────────────────────┤
│ 场景树        │ 视口（16:9 / 自由画布）             │ 检查器                │
│ ├ 世界        │  网格 / 选中框 / 相机框 / 调试绘制    │ 变换 / 精灵 / 动画     │
│ ├ 玩家        │                                  │ 碰撞 / 脚本 / 音频     │
│ ├ 敌人        │                                  │                      │
│ └ 相机        │                                  │                      │
├──────────────┴──────────────────────────────────┴──────────────────────┤
│ 资源坞：图集 / 音频 / 预制体 / 场景                                      │
├────────────────────────────────────────────────────────────────────────┤
│ 脚本抽屉： [积木] [代码]  当前实体：玩家    控制台 / 问题 / 性能           │
└────────────────────────────────────────────────────────────────────────┘
```

- 默认是「场景」工作区；双击实体，底部抽屉打开它的脚本。
- 积木和代码是同一个脚本的两种视图，切换不丢内容。
- 没有 Scratch 的绿旗、角色条、舞台 4:3 固定比例、左侧分类轨。
- 运行控制是自定义药丸：运行 / 暂停 / 单步 / 停止 + FPS。

### 6.2 积木视图

- 保留你已经验收的非对称几何：
  - 普通块右侧 24px 大圆角，左侧 3.4px 近直角；
  - 连接处抹平：上方有块 → 左上直角；下方有块 → 左下直角；
  - 终止块左下大圆角；
  - 开始块平顶 + 左右大圆角 + 右侧箭头。
- 但分类不再是 Scratch 那套。按引擎能力分：
  - 场景 / 实体 / 变换 / 渲染 / 动画 / 物理 / 输入 / 音频 / UI / 流程 / 数据 / Copper 核心。
- 每块积木直接生成 Copper AST，不再有「普通块走 scratch-vm、Copper 块走 wasm」的双轨。
- 高级能力要有真积木：`取地址`、`读指针`、`写指针`、`定义类`、`新建实例`、`调用方法`、`闭包`、`try/catch`。
- 开始块改成生命周期帽：
  - `当场景开始`
  - `当每帧更新`
  - `当碰撞发生`
  - `当按键按下`
  - `当被销毁`
- flyout 宽度改成内容自适应（或至少 320px），不再裁掉最宽块的右圆角。
- C 形控制块的嘴部间距单独调，`control_repeat` 现在偏挤。

### 6.3 视觉

- 保留：用户壁纸、磨砂玻璃、真实小方 PNG、冰蓝主色、全中文。
- 去掉：Scratch 的玩具感高饱和分类色、圆帽、绿旗、猫头、角色条。
- 面板用「工作台」而不是「网页卡片」：更少圆角、更少阴影、更多内容密度。
- 不追求「好看」，先追求「像一个能干活的引擎」。

---

## 7. 工程格式

`.flab`（zip）：

```
project.flab
  project.json          # 名称、引擎版本、入口场景、分辨率、帧率
  scenes/main.scene.json
  prefabs/player.prefab.json
  scripts/player.co
  scripts/enemy.co
  assets/atlas.png
  assets/atlas.json
  assets/audio/*.ogg
  engine.json           # 物理层、输入映射、渲染设置
```

- 不再用 Scratch 的 `project.json` / `.sb3`。
- 场景和预制体是纯 JSON，可手改、可 diff。
- 脚本是 `.co` 原文，积木视图是它的另一种编辑方式。
- 资源用 GUID 引用，重命名不破坏引用。

---

## 8. 里程碑

### M0：明天的垂直切片（只证明引擎能跑）

**目标：一个窗口、一个精灵、一段 Copper 脚本、60 帧。**

必须全部通过：

- [ ] `scratch-vm` / `scratch-render` 不在运行路径里（用 import graph 或 grep 证明）。
- [ ] WebGL2 清屏 + 画一个带纹理的四边形。
- [ ] Copper VM 持久化：同一个 VM 连续调用 `on_update(dt)` 60 次，全局变量保持。
- [ ] 一个 Entity 句柄能传给 Copper，`engine.set_pos(e, x, y)` 能改变渲染位置。
- [ ] 固定 60Hz 循环，掉帧时有统计。
- [ ] 原生壳启动，任务栏显示 FloatLab，不是 Edge。
- [ ] 录一张 GIF / 截图，证明精灵在动。

**M0 不做：** 场景树、检查器、积木重做、资源导入、物理、音频、打包。

### M1：一个房间的垂直切片

- 玩家 WASD/方向键移动，跳跃；
- 瓦片地图 + 碰撞；
- 相机跟随；
- 精灵动画；
- 拾取物 + 计分；
- 一个音效 + 一段音乐；
- 一个 UI 文本；
- 重开；
- 全部脚本用 Copper 写，不用 Scratch 块；
- 500 个精灵 60fps（集显）。

**出口：** 一个能玩 5 分钟的小房间，证明「这是游戏引擎，不是积木玩具」。

### M2：场景编辑器

- 场景树、选中、父子关系；
- 视口移动/缩放/网格/吸附；
- 检查器编辑 Transform / Sprite / Collider；
- 资源坞导入 PNG / 图集 / 音频；
- 保存/加载 `.flab`；
- 撤销/重做；
- 运行中 Inspector 只读。

### M3：积木/代码双视图

- 新分类、新工具箱、新开始帽；
- 积木 → Copper AST 直接生成；
- 代码视图（Monaco 或 CodeMirror）；
- 双向切换；
- 错误面板定位到实体 + 行；
- 热重载；
- 删除 scratch-vm / scratch-render 依赖。

### M4：内容管线

- 预制体；
- 动画剪辑编辑器；
- 瓦片地图编辑器；
- 粒子；
- UI 控件；
- 音频总线；
- 存档。

### M5：导出

- HTML5：`index.html` + `engine.js` + `copper.wasm` + assets，离线可跑；
- Windows：WebView2 壳或 Copper AOT；
- 项目模板；
- 文档/教程。

---

## 9. 明天的时间表（建议）

| 时间 | 任务 | 出口 |
|---|---|---|
| 09:00–09:30 | 杀旧进程，只用新壳启动；UIAutomation 验证任务栏是 FloatLab | 截图 + 进程 ID + AppID 记录 |
| 09:30–10:15 | 写 `docs/adr/ADR-001-引擎定位.md`，作废旧 README 定位 | 一页 ADR，明确「不做 Scratch 换皮」 |
| 10:15–12:00 | 建 `app/src/engine/`：`loop.ts`、`world.ts`、`renderer2d.ts`、`input.ts` | WebGL2 清屏 + 一个彩色四边形 |
| 13:30–15:00 | 改 `runtime/copper-wasm`：持久 VM + `copper_vm_new/load/call` | 连续 60 次 `on_update`，全局计数到 60 |
| 15:00–16:30 | Entity 句柄 + `engine.set_pos` + 一个精灵贴图 | 精灵随脚本移动 |
| 16:30–17:30 | 60fps 统计 + 截图/GIF + headless 测试 | M0 验收清单 |
| 17:30–18:00 | Go / No-Go | 如果 VM 持久化没通，停止一切 UI 工作，明天只修 VM |

### 明天绝对不碰

- 不改积木圆角；
- 不改欢迎页；
- 不调颜色 / 阴影 / 玻璃；
- 不补 Scratch 积木；
- 不打包 EXE；
- 不做「看起来像引擎」的假界面。

---

## 10. 验收与风险

### 10.1 M0 验收（硬指标）

- [ ] 运行路径里没有 `scratch-vm`；
- [ ] 运行路径里没有 `scratch-render`；
- [ ] Copper VM 跨帧保持状态；
- [ ] 一个实体被 Copper 脚本移动；
- [ ] 60Hz 稳定，掉帧有日志；
- [ ] 任务栏是 FloatLab；
- [ ] 截图/GIF 可复现。

### 10.2 风险

| 风险 | 说明 | 应对 |
|---|---|---|
| **VM 持久化/挂起** | 当前 `Vm::run()` 每次重置全局和帧栈；`wait` 还不能真正挂起。这是最大阻塞。 | 明天上午先做技术 spike；不通就停 UI，不掩盖。 |
| **一实体一 VM 内存** | 200 个脚本实例可能太重。 | v0 先限量；M1 测内存；再评估共享 VM + fiber。 |
| **WebGL2 在 WebView2** | 需要确认原生壳里 WebGL2 可用、驱动兼容。 | 第一行代码就测 `getContext('webgl2')`，不要等到渲染阶段。 |
| **积木重做工作量** | 新分类 + 新语义 + 双向转换，可能比引擎还大。 | 放到 M3；M0/M1 代码优先，不被积木拖死。 |
| **许可证** | 当前 `app/package.json` 是 `scratch-gui` GPL-3.0，依赖 scratch-vm/render/blocks。 | 新引擎代码保持 MIT/Apache；M3 移除 scratch-gui 依赖后再谈发布协议。 |
| **「比 Python 强」的预期** | 语言层有 AOT 性能，但引擎层还没有。 | 不在 M0 吹性能；用 M1 的 500 精灵 60fps + 指针批量 API 证明。 |
| **旧进程/旧壳** | 旧 PID 45392 可能还在跑旧页面，截图会误导验收。 | 每次验收先列出所有 FloatLab 进程，只保留新壳。 |

---

## 11. 需要你拍板的 5 件事（不急，先给建议）

1. **引擎运行时先 TS 还是直接 Rust/wasm？**
   建议：先 TS 跑通垂直切片，`EngineHost` 留接口；M2 后再评估 Rust 后端。
2. **渲染器自建还是用 Pixi/Phaser？**
   建议：自建 WebGL2。用了第三方又会变成「别人的引擎 + FloatLab 皮肤」。
3. **积木视图保留还是干脆代码优先？**
   建议：保留，但必须接同一套 Copper AST；M0/M1 先代码优先，M3 再接积木。
4. **要不要兼容 `.sb3`？**
   建议：v1 不做。旧工程迁移以后单独做工具，不让它绑架新架构。
5. **工程后缀用 `.flab` 还是 `.lab`？**
   建议：`.flab`，和 FloatLab 绑定，避免和别的 `.lab` 冲突。

---

## 12. 本轮交付边界

- 本文档只做规划。
- 不改任何 `.js` / `.css` / `.cs` / `.rs`。
- 不构建、不打包、不启动新进程。
- 明天从第 9 节 09:00 开始，按 M0 清单执行。

---

## 13. 附：旧文档/旧代码的债务清单

| 文件 | 现在的问题 | 何时处理 |
|---|---|---|
| `README.md` | 仍写「拼接内核照搬 Scratch/TurboWarp」「不重写舞台渲染/拼接引擎」 | 明天 ADR 后重写 |
| `docs/界面规格.md` | 旧版 Scratch 边界文档，圆角/布局/角色区描述已过时 | M2 新工作台时重写 |
| `docs/UI规范.md` | 仍是旧冰蓝玻璃规范，部分圆角/开始块描述已过时 | M2 时合并成新设计规范 |
| `app/package.json` | `scratch-gui` GPL-3.0 + scratch-vm/render/blocks | M3 移除 |
| `app/src/lib/float-copper-runner.js` | 只编译 `copper_` 块；普通块仍走 scratch-vm | M0/M1 用新 `ScriptHost` 取代 |
| `runtime/copper-wasm/src/lib.rs` | 只有 one-shot `copper_run` | 明天扩持久 VM ABI |
| `docs/Copper-2D引擎重构规划.md` | 本文档 | 明天执行后更新为「M0 结果」 |
