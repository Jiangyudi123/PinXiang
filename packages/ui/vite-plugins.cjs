/**
 * Vite 插件：把 node:* 内置模块 externalize，让 Vite 在浏览器 bundle 里
 * 直接保留 import 语句（而非报错解析失败）。
 *
 * 原因：pinxiang-core 同时被浏览器（App.tsx import 节点组件）和服务端
 * （tsx 跑 server.ts）消费。服务端能正常用 node:fs/node:child_process，
 * 但浏览器不行。Vite 遇到 node:* 默认会报错 "has been externalized for browser
 * compatibility, cannot access ..." —— 这里改成 silent externalize，
 * 让浏览器端保留原样 import，运行时由用户（或后续 stub）决定行为。
 *
 * 注意：这不是"让 Node API 在浏览器里工作"，而是"不要让 Vite transform 管线
 * 在这里崩溃"。真正跑抠图的是服务端，浏览器只负责 UI 渲染节点组件。
 */
export function nodeModulesExternalizePlugin() {
  return {
    name: 'node-modules-externalize',
    enforce: 'pre',
    resolveId(id, importer) {
      if (!id.startsWith('node:')) return null;
      // 对 node:* 引入的模块，返回 external 路径，让 Vite 跳过 transform
      return { id, external: true };
    },
  };
}

/**
 * Vite 插件：对 pinxiang-core 的解析，在 dev 模式下
 * 指向编译后的 dist/index.js（而非源码），避免 Vite 把服务端 .ts 文件
 * 打包进浏览器 bundle。
 *
 * 为什么不用 src/：
 *   - src/ 里的 .ts 文件包含 node:* 导入（如 ImageBgRemoveNode.ts 用 node:util）
 *     Vite 会尝试 transform 这些文件，导致浏览器端报错
 *   - dist/ 是 TypeScript 编译后的产物，包含同样的代码但不带 TypeScript
 *     语法（仍用 node:* 导入，但至少不会被 Vite 二次 transform）
 *   - 更好的方案是长期把服务端/客户端模块分离（如 src/server/ vs src/client/）
 *     本期先用 dist 作为最小可行修复
 */
export function coreDistAliasPlugin() {
  const coreDistIndex = require('path').resolve(__dirname, '../core/dist/index.js');
  return {
    name: 'core-dist-alias',
    enforce: 'pre',
    resolveId(id) {
      if (id === 'pinxiang-core') return coreDistIndex;
      return null;
    },
  };
}
