# 品相 · Pinxiang

面向电商视觉内容生产的**节点式 AI 工作流工具**。把「上传素材 → 抠主体 → 拆卖点 → 写提示词 → 批量出图/出视频 → 按平台规格导出」串成一条可视化流水线，底层统一调度十余家图像与视频模型。

本仓库是完整实现：引擎、服务端、可视化编辑器、桌面外壳四层俱全。

```
Start → 素材输入 → 卖点分层 → 提示词分配 → 批量出图 → 平台导出
                     ↑ 每个环节都是一个可替换的节点
```

## 当前版本

**1.5.0**（2026-12-08）· 标签 `v1.5.0`

| 交付物 | 体积 | 说明 |
|---|---|---|
| `Pinxiang-Setup-1.5.0.exe` | 102 MB | NSIS 安装包，可选目录、建快捷方式、可卸载 |
| `Pinxiang-1.5.0-win64-portable.zip` | 145 MB | 免安装版，解压即用 |

1.5.0 是修复版：无 Key 全量测试发现的六个问题全部处理，清单见
[`docs/releases/v1.5.0.md`](docs/releases/v1.5.0.md)。构建可复现，见「打包桌面版」。

## 界面预览

| 首页：继续上次 / 模板 / 新建 | 画布：节点式流程 |
|---|---|
| ![首页](docs/screenshots/01-home.png) | ![画布](docs/screenshots/02-canvas.png) |

| 模板库：开箱即用的五套流程 | 设置：填一家服务商的 Key |
|---|---|
| ![模板库](docs/screenshots/03-templates.png) | ![设置](docs/screenshots/04-settings.png) |

## 仓库组成

| 目录 | 内容 | 说明 |
|---|---|---|
| `packages/core` | 工作流引擎 | 调度、节点、模型适配。零框架依赖，可嵌进任何 Node 服务 |
| `packages/server` | 服务层 | Fastify + WebSocket + SQLite，负责执行调度、任务队列、素材库 |
| `packages/ui` | 可视化编辑器 | React 18 + ReactFlow，画布拖拽、节点参数、实时执行进度 |
| `apps/desktop` | 桌面外壳 | Electron，启动本地服务并加载界面 |

规模：引擎 133 个源文件 / 约 20,000 行，服务端 31 个 / 约 7,500 行，界面 130 个 / 约 22,900 行，外壳约 400 行。测试合计 429 个用例。

## 核心能力

### 引擎（`packages/core`）

| 能力 | 说明 |
|---|---|
| **DAG 调度** | 拓扑排序、环路检测、增量执行、断点续跑（`resume` / `pauseForAsyncTask`） |
| **类型化端口** | 端口带数据类型，连线前校验兼容性，避免「图连错了运行时才炸」 |
| **异步任务管理** | 视频这类分钟级任务走轮询：失败指数退避、超限放弃、状态可查 |
| **多 Provider 适配** | 一套 `IApiProvider` 接口抹平 12 家模型厂商的参数差异 |
| **事件总线** | 节点开始/完成/失败/进度逐条上报，前端可直接驱动进度条 |
| **零框架依赖** | 除 `node-edge-tts`（配音节点）外只用 Node 内置模块 |

### 服务层（`packages/server`）

| 能力 | 说明 |
|---|---|
| **工作流 CRUD** | 创建、读取、版本快照与回滚 |
| **执行调度** | 单次执行、批量排队、失败重试；逐张出图进度经 WebSocket 实时推送 |
| **素材库** | 上传、分类、检索，落盘 + SQLite 元数据双写 |
| **任务中心** | 异步任务状态查询、取消、历史留档 |
| **A/B 与调度** | 同一工作流多版本对比；定时触发 |
| **静态托管** | 直接托管已构建的界面，一条命令起完整应用 |

技术栈：Fastify 5、`node:sqlite`（Node 内置，无原生编译依赖）、`@fastify/websocket`。

### 界面（`packages/ui`）

| 能力 | 说明 |
|---|---|
| **画布编辑** | 拖拽建节点、连线、框选、小地图、快捷键 |
| **参数面板** | 按节点定义动态渲染表单，类型驱动校验 |
| **执行可视化** | 节点状态着色、逐张进度、日志面板、结果预览 |
| **工作流管理** | 模板库、版本历史、导入导出 |
| **主题与引导** | 明暗主题、新手引导、错误码速查表 |

## 快速开始

需要 Node.js 22 或更高（用到 `--experimental-transform-types` 直接跑 TS 测试，以及内置的 `node:sqlite`）。

```bash
git clone https://github.com/Jiangyudi123/JYD.git
cd JYD
npm install          # 一次装齐四个 workspace
npm run build        # 引擎 → 界面 → 服务端
npm test             # 引擎测试
npm run test:server  # 服务端测试
npm run test:ui      # 界面测试
```

**跑起来看界面**（二选一）：

```bash
npm run serve        # 起服务端，浏览器打开 http://127.0.0.1:4000
npm start            # 起桌面版（需要 Electron，首次启动会自己拉起服务）
```

开发模式（前后端分离，热更新）：

```bash
npm run dev --workspace pinxiang-ui      # 界面 :5173，代理到 :4000
npm run dev --workspace pinxiang-server  # 服务端 :4000
```

服务端可用环境变量：`PORT`、`DB_PATH`、`ASSETS_DIR`、`STORAGE_DIR`、`USE_SQLITE`、`API_TOKEN`。模型凭据按需配置，缺失时对应 Provider 不可用，不会返回假数据。

默认只跑不需要外部凭据的用例。涉及真实模型接口的用例会自动跳过，需要验证时显式开启：

```bash
AGNES_API_KEY=xxx USE_REAL_AGNES_API=true npm test   # Agnes 图像/视频
PINXIANG_LIVE_TTS=1 npm test                         # edge-tts 语音合成
```

## 用法示例

引擎可以脱离界面单独使用：

```js
import {
  WorkflowEngine, NodeRegistry, EventBus, WorkflowEvent,
  ConstantNode, OutputNode,
} from 'pinxiang-core';

const registry = new NodeRegistry();
registry.registerConstructor('constant', ConstantNode);
registry.registerConstructor('output', OutputNode);

const eventBus = new EventBus();
eventBus.on(WorkflowEvent.NODE_COMPLETED, (p) => console.log(`${p.nodeType} 完成`));

const engine = new WorkflowEngine(registry, eventBus);

const result = await engine.execute({
  id: 'demo', name: '最小工作流', version: 1,
  nodes: [
    { nodeId: 'c', nodeType: 'constant', x: 0, y: 0, params: { text: '一件奶白色托特包' } },
    { nodeId: 'out', nodeType: 'output', x: 300, y: 0, params: {} },
  ],
  connections: [
    { id: 'e1', fromNodeId: 'c', fromPortId: 'value', toNodeId: 'out', toPortId: 'result' },
  ],
  createdAt: Date.now(), updatedAt: Date.now(),
});

console.log(result.success);             // true
console.log(engine.getExecutionOrder()); // ['c', 'out']
```

完整可跑版本见 [`packages/core/examples/minimal-workflow.mjs`](packages/core/examples/minimal-workflow.mjs)。

## 节点库

近 60 个内置节点，按职责分 11 类：

| 分类 | 节点 |
|---|---|
| 输入 | 开始、常量、素材输入、素材管理、剧本导入、Prompt 模板库 |
| 处理 | LLM 文本生成、卖点分层、提示词生成 / 扩写 / 反推 / 分配、SKU 抓取、产品特征向量化 |
| 生成 | 图像生成、视频生成、批量主图、图像批量生成、通用图像生成 |
| 后处理 | 抠主体、背景移除、超分辨率、色彩匹配、风格转移、自动裁剪、水印、缩略图提取 |
| 视频 | 首尾帧控制、相机控制、运动控制、多镜头批量生成、视频续接、角色一致性、对口型、字幕合成、背景音乐 |
| 控制流 | 分支、人工输入、子工作流、重试+降级、限速队列、质量评分 |
| 输出 | 结果墙、导出到平台 |

每个节点是一个 `BaseNode` 子类，自带 `DEFINITION`（端口 + 参数 + 校验）和 `execute`。加新节点不用改引擎：实现类 → 注册到 `NodeRegistry` 即可，界面会自动渲染它的参数表单。

## 模型接入

`IApiProvider` 只规定四件事：`execute` 提交任务、`queryStatus` 查状态、`cancel` 取消、`providerId` 标识。适配器列表：

| 类型 | Provider |
|---|---|
| 图像 | Agnes、FLUX、GPT-Image、Qwen Image、Seedream |
| 视频 | Agnes Video、Wan（通义万相）、Vidu、海螺、Runway、Luma、Seedance |
| 文本 | Qwen、通用 OpenAI 兼容接口 |
| 测试 | LocalMock（本地假数据，不产生任何外部请求） |

模型元信息（能力、尺寸档位、参数 schema）集中在 `packages/core/src/models/*-models.ts`，按厂商分文件维护，`ModelRegistry` 统一索引。

## 工程结构

```
.
├── package.json              # 私有根包，npm workspaces
├── docs/ARCHITECTURE.md      # 引擎架构与执行时序
├── apps/
│   └── desktop/              # Electron 外壳：拉起服务端 + 加载界面
└── packages/
    ├── core/                 # 工作流引擎
    │   ├── src/engine/       # 调度：执行、暂停恢复、事件、校验、任务管理
    │   ├── src/nodes/        # 节点基类、注册表、58 个内置节点
    │   ├── src/providers/    # IApiProvider 接口 + 12 家厂商适配器
    │   ├── src/models/       # 模型清单与参数 schema
    │   └── src/serializer/   # 工作流序列化与版本迁移
    ├── server/               # HTTP/WebSocket 服务层
    │   ├── src/routes/       # 13 组路由
    │   ├── src/storage/      # SQLite / 文件存储、迁移、生成图缓存
    │   └── src/queue/        # 任务队列
    └── ui/                   # 可视化编辑器
        ├── src/components/   # 画布、面板、节点表单
        ├── src/hooks/        # 执行、选择、设置等状态逻辑
        └── src/stubs/        # 浏览器端 Node 模块替身
```

更细的模块职责与一次执行的完整时序见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)；
本仓库从发行包里收录了哪些文件、排除了哪些以及为什么，见 [`docs/INCLUSION.md`](docs/INCLUSION.md)。

测试与验收记录（自动化用例、功能验收、已知未覆盖项）见 [`docs/TEST-REPORT.md`](docs/TEST-REPORT.md)。

## 设计取舍

**类型化端口 > 自由连线。** 早期版本任意两个端口都能连，错误要等执行到一半才暴露。现在每条连线在提交前校验类型兼容性，代价是灵活度，换来的是一眼能看出配错。

**不做隐式降级。** 模型不支持某尺寸就报错并且停下，不会偷偷换成 1:1 再出图。电商主图对尺寸敏感，静默降级比失败更糟。

**没有 Key 就不出占位内容。** Provider 没有凭据时直接失败并说明原因，不返回占位图。演示数据会掩盖真实问题。

**长任务不阻塞。** 视频生成走 `AsyncTaskManager`：提交拿 taskId，之后轮询，失败按指数退避重试。工作流可以暂停，保存状态，再恢复。

**后台清理任务不挂住进程。** 缓存清理用 `unref()` 的定时器：进程该退就退，不被清理任务拖着。

**界面只认节点定义，不认具体实现。** 节点表单由 `DEFINITION` 动态生成，所以新增节点不需要改前端代码。

## 打包桌面版

### 免安装版（可用）

```bash
npm run build
npm run package:portable     # 产出 release/portable/Pinxiang/
```

产物是一个 360MB 的目录，双击 `Pinxiang.exe` 即可运行，不写注册表、不留残留，删掉目录就是卸载。

组装规则见 [`scripts/package-portable.mjs`](scripts/package-portable.mjs)：Electron 运行时 + 随包 Node 22
（服务端用内置 `node:sqlite`，需要 22+）+ 三个 `dist` + 106 个生产依赖（按 package.json 依赖图算出闭包，
不带 `vite`/`esbuild` 这类构建工具）。

已实测（用包内自带的 node 直接跑服务端）：`/health` 返回 200（providers 14、models 30、sqlite 开启）、
首页 HTML 200、静态资源 200、`/api/nodes` 返回节点清单。

### 安装包（可用）

`apps/desktop/package.json` 里配了 electron-builder（NSIS、asar、快捷方式、可卸载）。
npm workspaces 布局下，直接 `electron-builder` 会先重装生产依赖并失败（`spawn ... ENOENT`）。

**绕开方式：先出免安装目录，再用 `--prepackaged` 直接喂给它**，跳过依赖重装：

```bash
npm run build
npm run package:portable
cd apps/desktop
npx electron-builder --win nsis \
  --prepackaged "../../release/portable/Pinxiang" \
  --config.directories.output="<你的输出目录>"
```

已实测：产出约 102MB 的 `Pinxiang-Setup-x.y.z.exe`，静默安装到默认目录可正常启动，
卸载干净（文件清零、注册表无残留、用户数据保留）。

## 已知限制

- 需要 Node.js 22+，测试依赖实验性的类型剥离特性
- 涉及真实模型的用例需自备 API Key，默认跳过
- 免安装版与 NSIS 安装包均可打包（安装包需用 `--prepackaged`，见「打包桌面版」）

## License

[保留所有权利](LICENSE)（All Rights Reserved）

允许阅读源码用于学习与评估；禁止复制、修改、再分发或商业使用。
如需商业授权、二次开发或私有部署，请与作者联系。
