# 架构说明

## 分层

```
┌─────────────────────────────────────────────────────┐
│  serializer/     工作流 JSON 读写与版本迁移           │
├─────────────────────────────────────────────────────┤
│  engine/         调度：拓扑排序、执行、暂停恢复、事件  │
├─────────────────────────────────────────────────────┤
│  nodes/          节点基类 + 注册表 + 58 个内置节点     │
├─────────────────────────────────────────────────────┤
│  providers/      IApiProvider 接口 + 12 家厂商适配器   │
├─────────────────────────────────────────────────────┤
│  models/         模型能力清单、参数 schema             │
├─────────────────────────────────────────────────────┤
│  types/  config/  connections/  utils/               │
└─────────────────────────────────────────────────────┘
```

依赖方向单向向下：引擎不认识具体的 AI 厂商，节点通过 `ProviderRegistry` 按 id 取适配器，厂商细节被限制在 `providers/adapters/` 内。

## 一次执行的完整时序

入口是 `WorkflowEngine.execute(workflow, overrides?)`：

1. **校验连线** — 遍历 `workflow.connections`，用 `ConnectionValidator` 检查端口是否存在、类型是否兼容。任何一条不合法就整体拒绝，不做「跳过坏连线继续跑」。
2. **建实例** — 按 `nodeType` 从 `NodeRegistry` 取构造器，实例化节点，把 `params` 和 `overrides` 合并进去。
3. **算执行顺序** — `DAGDetector` 检测环路，拓扑排序得到 `executionOrder`；有环则返回错误，不出顺序。
4. **建上下文** — 创建 `WorkflowContext`（持有 workflowId、taskId、素材、生成历史、参数快照），整条链路共用这一个实例。
5. **逐节点执行** — 按序取节点：
   - `_collectInputs` 按连线从上游结果里取输入，组装成 `Map<portId, NodeResult>`
   - 注入 `context`、`asyncTaskManager`、`emitProgress`
   - `await node.execute(ctx)` 拿到该节点的端口结果
   - 结果写入 `result.nodeResults` 与节点执行状态
   - 期间依次发 `NODE_STARTED` / `NODE_COMPLETED` / `NODE_ERROR` 事件
6. **收尾** — 全部成功则 `workflowState.status = success`；任一节点抛错则中断并记录，`errors` 里带上节点 id 和原因。

输出节点只做汇总展示，不产生新数据，因此不会出现在 `nodeResults` 里。

## 数据类型与端口校验

`DataType` 定义 13 种：文本、数字、布尔、图片、视频、音频、JSON、Prompt、参数、模型配置、文件、任务 ID、结果。

`isDataTypeCompatible(source, target)` 决定一条连线是否成立。默认只有同类型互通，另有若干**有意为之**的放宽：

| 放宽 | 原因 |
|---|---|
| 任意类型 → `RESULT`，`RESULT` → 任意类型 | `RESULT` 是运行时容器，具体类型由下游决定 |
| `TEXT` → `IMAGE` | 文本值就是图片 URL，下游按字符串读取，不传二进制 |
| `NUMBER` / `BOOLEAN` → `TEXT` | 隐式转字符串 |
| `PARAMS` → `IMAGE` | 参数对象里带 `image` / `url` 字段 |
| `MODEL_CONFIG` ↔ `PARAMS` | 参数对象同时承载模型配置 |

反过来不成立：`IMAGE` 不能写进 `TEXT` 端口。这类不对称是有意的，用来在编辑器里提前拦住错误连线。

## 异步任务：视频为什么不能同步等

视频生成通常几十秒到几分钟。同步等会占死执行线程，也让「关掉程序再打开」变成不可能。

`AsyncTaskManager` 负责这部分：

1. 节点提交任务后立刻返回 `taskId`，节点状态置 `pending`
2. 引擎调用 `pauseForAsyncTask()` 存下断点（已完成到哪个节点、远程 taskId 是什么）
3. `AgnesVideoWorker` 这类 worker 定时轮询 `provider.queryStatus(taskId)`
4. 失败按指数退避重试（4s → 8s → 16s → 30s），超过 `maxRetries` 判定失败
5. 查询到完成后，用 `resume()` 从断点继续往下跑

任务状态共五个：`queued` / `running` / `completed` / `failed` / `cancelled`。

## 事件

`EventBus` 是进程内的轻量发布订阅，12 种事件分三类：

- 工作流级：`WORKFLOW_STARTED` / `WORKFLOW_FINISHED` / `WORKFLOW_PAUSED` / `WORKFLOW_CANCELLED`
- 节点级：`NODE_STARTED` / `NODE_COMPLETED` / `NODE_ERROR` / `NODE_PROGRESS`
- 生成级：`GENERATION_STARTED` / `GENERATION_PROCESSING` / `GENERATION_COMPLETED` / `GENERATION_FAILED`

`NODE_PROGRESS` 是逐张粒度的进度上报：批量出图时每出一张推一次，前端拿到就能让格子一个个亮起来，不用等整批结束。

订阅返回一个取消函数：

```js
const off = eventBus.on(WorkflowEvent.NODE_PROGRESS, (p) => render(p.done, p.total));
off(); // 取消订阅
```

## 扩展点

**加一个节点**：继承 `BaseNode`，声明 `static DEFINITION`（nodeId、分类、端口、参数、校验），实现 `execute(ctx)`，注册到 `NodeRegistry`。引擎不需要任何改动。

**加一家模型厂商**：实现 `IApiProvider` 的四个成员（`providerId`、`execute`、`queryStatus`、`cancel`），在 `ProviderRegistry.getInstance().register()` 里注册，再到 `src/models/` 补一份模型清单。节点侧只认 `providerId`，不认厂商实现。

**改工作流格式**：`types/workflow-types.ts` 里的 `CURRENT_SCHEMA_VERSION` 加一，在 `serializer/` 里补迁移分支，旧工作流仍能读。

## 序列化

`WorkflowSerializer` 负责工作流与 JSON 的互转，写入时带 `version` 字段。读取旧版本时按版本号逐级迁移，不做「版本不对就丢弃」。
