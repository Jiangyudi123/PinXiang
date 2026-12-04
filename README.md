# 品相 · Core

面向电商视觉内容生产的**节点式 AI 工作流引擎**。把「上传素材 → 抠主体 → 拆卖点 → 写提示词 → 批量出图/出视频 → 按平台规格导出」串成一条可视化流水线，底层统一调度十余家图像与视频模型。

这是品相桌面版里的引擎层（`packages/core`），从产品中抽出来独立开源：不含界面、不含服务端，只保留可复用的调度内核。

```
Start → 素材输入 → 卖点分层 → 提示词分配 → 批量出图 → 平台导出
                     ↑ 每个环节都是一个可替换的节点
```

## 目录

- [核心能力](#核心能力)
- [快速开始](#快速开始)
- [用法示例](#用法示例)
- [节点库](#节点库)
- [模型接入](#模型接入)
- [工程结构](#工程结构)
- [设计取舍](#设计取舍)
- [已知限制](#已知限制)

## 核心能力

| 能力 | 说明 |
|---|---|
| **DAG 调度** | 拓扑排序、环路检测、增量执行、断点续跑（`resume` / `pauseForAsyncTask`） |
| **类型化端口** | 端口带数据类型，连线前校验兼容性，避免「图连错了运行时才炸」 |
| **异步任务管理** | 视频这类分钟级任务走轮询：失败退避重试、超限放弃、状态可查 |
| **多 Provider 适配** | 一套 `IApiProvider` 接口抹平 12 家模型厂商的参数差异 |
| **事件总线** | 节点开始/完成/失败/进度逐条上报，前端可直接驱动进度条 |
| **工作流序列化** | 带 schema 版本号，旧工作流可迁移读取 |
| **零 UI 依赖** | 除 `node-edge-tts`（配音节点）外只用 Node 内置模块，可嵌进任何 Node 服务 |

源码 133 个文件、约 20,000 行 TypeScript；测试 39 个文件、约 5,200 行。

## 快速开始

需要 Node.js 22 或更高（用到 `--experimental-transform-types` 直接跑 TS 测试）。

```bash
git clone https://github.com/Jiangyudi123/JYD.git
cd JYD
npm install
npm run build     # tsc 编译到 dist/
npm test          # 跑单元测试
node examples/minimal-workflow.mjs   # 跑一个最小可执行工作流
```

`npm test` 默认只跑不需要外部凭据的用例。涉及真实模型接口的用例会自动跳过，需要验证时显式开启：

```bash
AGNES_API_KEY=xxx USE_REAL_AGNES_API=true npm test   # Agnes 图像/视频
PINXIANG_LIVE_TTS=1 npm test                         # edge-tts 语音合成
```

## 用法示例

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

console.log(result.success);            // true
console.log(engine.getExecutionOrder()); // ['c', 'out']
```

完整可跑版本见 [`examples/minimal-workflow.mjs`](examples/minimal-workflow.mjs)。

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

每个节点是一个 `BaseNode` 子类，自带 `DEFINITION`（端口 + 参数 + 参数校验）和 `execute`。加新节点不用改引擎：实现类 → 注册到 `NodeRegistry` 即可。

## 模型接入

`IApiProvider` 只规定四件事：`execute` 提交任务、`queryStatus` 查状态、`cancel` 取消、`providerId` 标识。适配器列表：

| 类型 | Provider |
|---|---|
| 图像 | Agnes、FLUX、GPT-Image、Qwen Image、Seedream |
| 视频 | Agnes Video、Wan（通义万相）、Vidu、海螺、Runway、Luma、Seedance |
| 文本 | Qwen、通用 OpenAI 兼容接口 |
| 测试 | LocalMock（本地假数据，不产生任何外部请求） |

模型元信息（能力、尺寸档位、参数 schema）集中在 `src/models/*-models.ts`，按厂商分文件维护，`ModelRegistry` 统一索引。

## 工程结构

```
src/
├── engine/        # 调度核心：执行、暂停恢复、事件、校验、任务管理
├── nodes/         # 节点基类、注册表、58 个内置节点
├── providers/     # IApiProvider 接口 + 12 家厂商适配器
├── models/        # 各厂商模型清单与参数 schema
├── types/         # 数据类型、执行状态、工作流 schema
├── connections/   # 连接校验、DAG 检测
├── serializer/    # 工作流序列化与版本迁移
├── config/        # 运行时配置
└── utils/         # 纯 JS 工具（浏览器可用）
```

更细的模块职责与一次执行的完整时序见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

## 设计取舍

**类型化端口 > 自由连线。** 早期版本任意两个端口都能连，错误要等执行到一半才暴露。现在每条连线在提交前校验类型兼容性，代价是灵活度，换来的是一眼能看出配错。

**不做隐式降级。** 模型不支持某尺寸就报错并且停下，不会偷偷换成 1:1 再出图。电商主图对尺寸敏感，静默降级比失败更糟。

**没有 Key 就不出假图。** Provider 没有凭据时直接失败并说明原因，不返回占位图。演示数据会掩盖真实问题。

**长任务不阻塞。** 视频生成走 `AsyncTaskManager`：提交拿 taskId，之后轮询，失败按指数退避重试。工作流可以暂停，保存状态，再恢复。

## 已知限制

- 需要 Node.js 22+，测试依赖实验性的类型剥离特性
- 涉及真实模型的用例需自备 API Key，默认跳过
- 只做执行内核，不含工作流编辑器界面与 HTTP 服务层
- `ecommerce_chain_test.mjs` 是端到端链路演示，需用 `PINXIANG_SAMPLE_IMAGE=<产品图路径> node ecommerce_chain_test.mjs` 提供一张素材图，未提供时自动跳过

## License

[MIT](LICENSE)
