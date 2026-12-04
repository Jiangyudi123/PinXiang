import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const STUBS_DIR = path.resolve(__dirname, "./src/stubs");

/**
 * [关键修复] 把 pinxiang-core 指向 dist/index.js（而非 src/index.ts）
 *
 * 问题：src/index.ts 导出了 ImageBgRemoveNode，而 ImageBgRemoveNode.ts
 * 使用 node:util / node:child_process 等浏览器不可用的 API。
 * Vite 在解析 pinxiang-core 时跟着 import 链追到了这些文件，
 * 导致浏览器端尝试执行 Node.js 代码 → Uncaught Error。
 *
 * 修复：alias 指向编译后的 dist/index.js。
 */
function coreDistPlugin(): Plugin {
  return {
    name: "core-dist-alias",
    enforce: "pre",
    resolveId(id) {
      if (id === "pinxiang-core") {
        return path.resolve(__dirname, "../core/dist/index.js");
      }
      return null;
    },
  };
}

/**
 * [关键修复] 把 node:* 模块 externalize，避免 Vite 报错
 * 浏览器端不会真正执行这些代码（服务端才跑 ImageBgRemoveNode），
 * 只是不要让 Vite transform 管线在这里崩溃。
 */
function nodeExternalizePlugin(): Plugin {
  return {
    name: "node-externalize",
    enforce: "pre",
    resolveId(id) {
      if (id.startsWith("node:")) {
        return { id, external: true };
      }
      return null;
    },
  };
}

/**
 * 内联 Rollup 插件：在 build 阶段把 node-edge-tts 解析到本地 stub。
 */
function edgeTtsStubPlugin(): Plugin {
  const stubPath = path.resolve(STUBS_DIR, "node-edge-tts.ts");
  return {
    name: "edge-tts-stub",
    enforce: "pre",
    resolveId(id) {
      if (id === "node-edge-tts") return stubPath;
      return null;
    },
  };
}

/**
 * process polyfill 插件：在构建时注入正确的 process polyfill。
 */
function processPolyfillPlugin(): Plugin {
  const polyfillCode = `if(typeof process==="undefined"){if(typeof global!=="undefined"){global.process={env:{ASSETS_DIR:"",FFMPEG_PATH:"ffmpeg"},cwd:function(){return""}};}else if(typeof self!=="undefined"){self.process={env:{ASSETS_DIR:"",FFMPEG_PATH:"ffmpeg"},cwd:function(){return""}};}}`;

  return {
    name: "process-polyfill",
    enforce: "pre",
    transform(code, id) {
      const isEntry = id.includes("main.tsx") || id.includes("main.ts");
      if (isEntry) {
        console.log(`[process-polyfill] Injecting into: ${id}`);
        return { code: polyfillCode + "\n" + code, map: null };
      }
      return null;
    },
  };
}

export default defineConfig({
  // [关键] 明确指定根目录，避免 Vite 误用其他项目路径
  root: path.resolve(__dirname),
  base: './',
  define: {
    "process.env": JSON.stringify({ ASSETS_DIR: "", FFMPEG_PATH: "ffmpeg" }),
  },
  // [关键修复] 把 coreDistPlugin 和 nodeExternalizePlugin 加入 plugins 数组
  plugins: [coreDistPlugin(), nodeExternalizePlugin(), edgeTtsStubPlugin(), processPolyfillPlugin(), react()],
  resolve: {
    alias: {
      // "pinxiang-core" 已由 coreDistPlugin 处理，这里移除避免冲突
      "path": path.resolve(STUBS_DIR, "node-path.ts"),
      "fs": path.resolve(STUBS_DIR, "node-fs.ts"),
      "fs/promises": path.resolve(STUBS_DIR, "node-fs.ts"),
      "child_process": path.resolve(STUBS_DIR, "node-child_process.ts"),
      "node:path": path.resolve(STUBS_DIR, "node-path.ts"),
      "node:fs": path.resolve(STUBS_DIR, "node-fs.ts"),
      "node:fs/promises": path.resolve(STUBS_DIR, "node-fs.ts"),
      "node:child_process": path.resolve(STUBS_DIR, "node-child_process.ts"),
      "node:util": path.resolve(STUBS_DIR, "node-util.ts"),
      "node:os": path.resolve(STUBS_DIR, "node-os.ts"),
      "crypto": path.resolve(STUBS_DIR, "node-crypto.ts"),
      "node:crypto": path.resolve(STUBS_DIR, "node-crypto.ts"),
      "node-edge-tts": path.resolve(STUBS_DIR, "node-edge-tts.ts"),
    },
    // [关键] .tsx 必须在 .ts 前面
    extensions: ['.js', '.mjs', '.tsx', '.ts', '.jsx', '.json'],
    conditions: ["browser", "module", "default"],
  },
  optimizeDeps: {
    include: [
      "d3-zoom",
      "d3-selection",
      "d3-drag",
      "d3-transition",
      "d3-interpolate",
      "d3-dispatch",
    ],
  },
  build: {
    minify: 'esbuild',
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        entryFileNames: `assets/[name]-[hash].js`,
        chunkFileNames: `assets/[name]-[hash].js`,
        assetFileNames: `assets/[name]-[hash].[ext]`
      }
    }
  },
  server: {
    port: 5173,
    host: "0.0.0.0",
    fs: {
      // 只允许访问本包与同级 packages（core 的 dist 在这里）
      allow: [
        path.resolve(__dirname),
        path.resolve(__dirname, ".."),
      ],
      strict: false,
    },
    proxy: {
      "/api": "http://localhost:4000",
      "/ws": {
        target: "ws://localhost:4000",
        ws: true,
      },
    },
  },
});
