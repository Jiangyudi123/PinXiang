#!/usr/bin/env node
/**
 * 组装免安装版（portable）目录，产出 release/portable/Pinxiang/
 *
 * 为什么不用 electron-builder：在 npm workspaces 布局下，它打包前会重装生产依赖，
 * 这一步会失败并把自身的 app-builder 二进制一并清掉。这里改为手工组装，行为确定、不联网。
 *
 * 用法：
 *   npm run build                       # 先产出三个 dist
 *   node scripts/package-portable.mjs   # 再组装
 *
 * 产物结构：
 *   Pinxiang/  Pinxiang.exe              Electron 主程序
 *     resources/app/                     应用代码 + 生产依赖
 *     resources/node/node.exe            随包 Node（服务端需要 node:sqlite）
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "release", "portable", "Pinxiang");
const APP = path.join(OUT, "resources", "app");
const APP_NM = path.join(APP, "node_modules");
const NM = path.join(ROOT, "node_modules");

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const pkgDir = (name) => path.join(NM, ...name.split("/"));
const pkgJson = (name) => path.join(pkgDir(name), "package.json");

function copy(src, dst, filter) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, dereference: true, filter });
}

/** 从入口依赖出发，算出需要随包携带的生产依赖闭包 */
function collectDeps(roots) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    const pj = pkgJson(name);
    if (!fs.existsSync(pj)) {
      console.warn(`  [跳过] 未安装: ${name}`);
      continue;
    }
    seen.add(name);
    let meta;
    try { meta = readJson(pj); } catch { continue; }
    for (const key of ["dependencies", "optionalDependencies"]) {
      for (const dep of Object.keys(meta[key] ?? {})) {
        if (!seen.has(dep)) queue.push(dep);
      }
    }
  }
  return seen;
}

const drop = (src) => !/([\\/])(test|tests|__tests__|\.bin)([\\/]|$)/.test(src) && !/\.(md|map)$/.test(src);

/** 给 exe 写入图标与版本信息，去掉「Electron / GitHub, Inc.」的套壳痕迹 */
async function stampExe() {
  const exe = path.join(OUT, "Pinxiang.exe");
  const ico = path.join(ROOT, "apps", "desktop", "build", "icon.ico");
  const rootPkg = readJson(path.join(ROOT, "package.json"));
  const ver = rootPkg.version;

  if (!fs.existsSync(ico)) {
    console.warn("  找不到 build/icon.ico，跳过图标");
  }
  const { rcedit } = require("rcedit");
  await rcedit(exe, {
    ...(fs.existsSync(ico) ? { icon: ico } : {}),
    "file-version": `${ver}.0`,
    "product-version": ver,
    "version-string": {
      CompanyName: "Pinxiang",
      FileDescription: "品相 · 电商视觉内容生产工具",
      ProductName: "品相",
      LegalCopyright: `Copyright © 2026 Pinxiang`,
      InternalName: "Pinxiang",
      OriginalFilename: "Pinxiang.exe",
    },
  });
  console.log("    已写入图标与版本信息");
}

const USAGE = `品相 · 使用说明   v{VER}

一、怎么开始
   双击 Pinxiang.exe。首次启动需要 10~20 秒（后台服务在启动），
   期间会显示一个加载页，不要因为没反应就重复双击。

二、第一次打开可能遇到的两个提示
   1) “Windows 已保护你的电脑”
      点“更多信息” → “仍要运行”。程序未购买代码签名证书，属正常现象。
   2) 防火墙询问是否允许网络访问
      只允许“专用网络”即可。程序只在本机 127.0.0.1 上通信。

三、模型 Key 在哪里填
   右上角设置 → 填入对应厂商的 API Key。
   不填也能画流程、存工作流，但出图/出视频会失败。

四、数据存在哪里
   %APPDATA%\\pinxiang\\data
   工作流、素材、生成结果、数据库都在这里。
   注意：删除程序文件夹不会删除这些数据。

五、怎么彻底卸载
   1) 删除本文件夹
   2) 再手动删除 %APPDATA%\\pinxiang

六、目录结构
   Pinxiang.exe                主程序
   resources\\app               应用代码
   resources\\node\\node.exe    随包运行的 Node 运行时（服务端需要）

七、三条注意事项
   - 不要只把 Pinxiang.exe 单独拷走：它必须和同级 resources 目录待在一起
   - 不要同时开两份：程序已做单实例限制，第二次启动只会唤出已有窗口
   - 不要让杀毒软件“清理” resources 目录，否则程序无法启动
`;

async function main() {
  // 不直接删除：改用重命名保留上一份，避免被系统删除保护拦截（删除大目录会超时）
  if (fs.existsSync(OUT)) {
    const prev = `${OUT}.prev-${Date.now()}`;
    fs.renameSync(OUT, prev);
    console.log(`上一份产物已保留：${prev}`);
  }

  const electronDist = path.join(NM, "electron", "dist");
  if (!fs.existsSync(electronDist)) {
    console.error("找不到 electron/dist，请先 npm install");
    process.exit(1);
  }

  console.log("1/5 复制 Electron 运行时");
  fs.mkdirSync(OUT, { recursive: true });
  for (const item of fs.readdirSync(electronDist)) {
    copy(path.join(electronDist, item), path.join(OUT, item));
  }
  fs.renameSync(path.join(OUT, "electron.exe"), path.join(OUT, "Pinxiang.exe"));
  await stampExe();
  const dflt = path.join(OUT, "resources", "default_app.asar");
  if (fs.existsSync(dflt)) fs.rmSync(dflt);

  console.log("2/5 复制 Node 运行时（服务端用 node:sqlite，需 22+）");
  fs.mkdirSync(path.join(OUT, "resources", "node"), { recursive: true });
  fs.copyFileSync(process.execPath, path.join(OUT, "resources", "node", "node.exe"));

  console.log("3/5 复制应用代码");
  fs.mkdirSync(APP, { recursive: true });
  for (const f of ["main.js", "preload.js"]) {
    fs.copyFileSync(path.join(ROOT, "apps", "desktop", f), path.join(APP, f));
  }
  // 运行时要用 build/icon.ico：窗口图标 + 托盘图标都读它，漏了就只能用默认图标
  const buildDir = path.join(ROOT, "apps", "desktop", "build");
  if (fs.existsSync(buildDir)) {
    copy(buildDir, path.join(APP, "build"));
    console.log("    build/（图标资源）");
  } else {
    console.warn("    警告：缺少 apps/desktop/build，托盘与窗口图标将使用默认值");
  }
  fs.writeFileSync(
    path.join(APP, "package.json"),
    JSON.stringify({
      name: "pinxiang",
      productName: "品相",
      version: readJson(path.join(ROOT, "package.json")).version,
      main: "main.js",
    }, null, 2),
    "utf8",
  );

  for (const p of ["core", "server", "ui"]) {
    const src = path.join(ROOT, "packages", p, "dist");
    if (!fs.existsSync(src)) {
      console.error(`缺少 packages/${p}/dist，请先 npm run build`);
      process.exit(1);
    }
    copy(src, path.join(APP, "packages", p, "dist"));
    console.log(`    packages/${p}/dist`);
  }

  console.log("4/5 放置引擎（服务端以 pinxiang-core 引用它）");
  const coreDst = path.join(APP_NM, "pinxiang-core");
  fs.mkdirSync(coreDst, { recursive: true });
  fs.copyFileSync(path.join(ROOT, "packages", "core", "package.json"), path.join(coreDst, "package.json"));
  copy(path.join(ROOT, "packages", "core", "dist"), path.join(coreDst, "dist"));

  console.log("5/5 收集生产依赖");
  const serverDeps = Object.keys(readJson(path.join(ROOT, "packages", "server", "package.json")).dependencies ?? {});
  const coreDeps = Object.keys(readJson(path.join(ROOT, "packages", "core", "package.json")).dependencies ?? {});
  const roots = [...serverDeps.filter((d) => d !== "pinxiang-core"), ...coreDeps];
  const deps = collectDeps(roots);
  for (const name of deps) {
    copy(pkgDir(name), path.join(APP_NM, ...name.split("/")), drop);
  }
  console.log(`    共 ${deps.size} 个依赖包`);

  console.log("附加：使用说明");
  fs.writeFileSync(
    path.join(OUT, "README.txt"),
    "\ufeff" + USAGE.replace("{VER}", readJson(path.join(ROOT, "package.json")).version),
    "utf8",
  );

  let bytes = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else bytes += fs.statSync(p).size;
    }
  };
  walk(OUT);
  console.log(`\n完成：${OUT}`);
  console.log(`体积：${(bytes / 1024 / 1024).toFixed(0)} MB`);
  console.log("双击 Pinxiang.exe 运行；首次运行会在 %APPDATA% 下建数据目录。");
}

main().catch((e) => { console.error(e); process.exit(1); });
