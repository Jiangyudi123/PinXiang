# 收录说明与来源核对

本仓库内容来自「品相」桌面发行版的 `resources/app` 目录，逐文件比对后按下列规则收录。

## 核对方法

1. 遍历发行包 `resources/app` 下全部条目（含依赖与产物）
2. 按规则排除，得到「源码类文件」清单
3. 与仓库 `git ls-files` 做双向比对：
   - 正向：原始包有、仓库没有 → 找遗漏
   - 反向：仓库有、原始包没有 → 找误加

## 核对结果

| 项目 | 数值 |
|---|---|
| 原始包中 `resources/app` 条目总数 | 约 12,100 |
| 按规则排除 | 约 11,600 |
| 应收录的源码类文件 | 459 |
| **`src/` 下 `.ts` / `.tsx` 源码** | **290 个，仓库缺失 0** |
| 仓库跟踪文件 | 365 |
| 反向检查：仓库有、原始包无 | 9 个（均为本次新增，见文末） |

三个包的源码分布与原始包完全一致：核心 139、服务端 31、界面 120。

## 收录了什么

- 三个包的 `src/`、`__tests__/`、测试与示例
- 各包的 `package.json`、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts`
- 桌面外壳的 `main.js`、`preload.js`、图标

## 排除了什么，以及为什么

**依赖与产物**（约 11,600 条，占绝大多数）

`node_modules/`、`dist/`、`*.tsbuildinfo`。克隆后 `npm install && npm run build` 可完全重建。

**运行时数据**

`data/`、`data.old-20261020/`、`*.sqlite`、`*.db`、`generated-images/`、`assets/images/`。

其中包含 222MB 的数据库、七百余张商品原图与生成图。这些既不属于源码，也会带来体积与版权问题。

**一次性调试脚本**（约 40 个）

`check-*.mjs`、`read-*.mjs`、`probe-*.mjs`、`diag-*.mjs`、`test-*.mjs`、`_write-e2e*.cjs`、`_debug*.cjs`、`save-9imgs.mjs`、`fix_app.py` 等。

都是开发过程中临时写的一次性脚本，多数指向本机绝对路径。

**内部过程文档**（30 个）

`PHASE9_PRD.md` ~ `PHASE22_PRD.md`、`*_COMPLETE.md`、`UI_OPTIMIZATION_PLAN.md`。

属于开发排期与验收记录，不是产品文档。

**启动脚本与日志**

`*.bat`、`log4000.txt`、`tsc_*_out.txt`、`build_out.txt`、`*.log`。

**无引用的遗留文件**（逐个确认过，均无任何代码引用）

| 文件 | 判定依据 |
|---|---|
| `index.html`（外壳根目录） | `main.js` 中零引用，且无 `loadFile` 调用；启动页是内联 HTML |
| `run_server.js` | 引用 `./routes/index.js` 与 `./storage/database.js`，两者在源码中均不存在，是重构前的旧入口 |
| `core/vitest.config.ts` | 核心包实际用 `node:test`，包内无 vitest 依赖 |
| `ui/tsconfig.emit.json` | 全仓零引用 |
| `vite.config.ts.new` | 草稿文件 |
| `0)` | 空文件名，误产生的垃圾文件 |
| `scripts/_envkeys.cjs` | 读取本机 `.env` 的临时诊断脚本，无引用 |

## 相比原始包做过的修改

| 修改 | 原因 |
|---|---|
| 包名 `@ai-workflow/*` → `pinxiang-*` | 原包名不可发布；同步改了 25 处 import |
| 目录 `packages/api-server` → `packages/server` | 与其余命名对齐 |
| 品牌统一为「品相」 | 原始包内并存 `mai-huo-wang`（根 package.json）与「品相」（界面 18 处），确认以后者为准 |
| 解压为 monorepo 结构 | 原包是打包产物，缺 workspace 配置与完整锁文件，无法直接构建 |
| 补 `README.md`、`docs/`、`.gitignore`、`LICENSE` | 原包无这些仓库级文件 |

## 反向检查：仓库里这 9 个文件原始包中没有

| 文件 | 来源 |
|---|---|
| `package.json`、`package-lock.json`、`.gitignore`、`LICENSE`、`README.md`、`docs/` | 本次新增的仓库基础设施 |
| `packages/core/__tests__/engine-smoke.test.ts` | 由原始包的 `debug-e2e.test.ts` 与 `debug2.test.ts` 合并精简而来 |
| `packages/core/examples/minimal-workflow.mjs` | 新增的最小可运行示例 |
| `packages/ui/src/data/errorReference.ts` | 原始包中**存在**，此前因 `.gitignore` 的 `data/` 规则误伤未入库，已修正 |

## 已知未收录

- `test-assets/`、`test_assets/` 下的测试用图（二进制素材，端到端脚本改为通过 `PINXIANG_SAMPLE_IMAGE` 环境变量传入）
- 原始 `pnpm-lock.yaml`：原包为 pnpm 布局，仓库改用 npm workspaces，锁文件已重建
