#!/usr/bin/env node
/**
 * 把免安装版目录打成可分发的 zip，并生成 SHA256 校验文件。
 *
 * 用法：node scripts/pack-zip.mjs
 * 产物：release/Pinxiang-<版本>-win64-portable.zip
 *       release/Pinxiang-<版本>-win64-portable.zip.sha256
 *
 * 用系统自带的 bsdtar（Windows 10 1803+ 内置的 tar.exe）打包，不额外装依赖。
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT, "release", "portable");
const NAME = "Pinxiang";
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const OUT = path.join(ROOT, "release", `Pinxiang-${version}-win64-portable.zip`);

function main() {
  const appDir = path.join(SRC_DIR, NAME);
  if (!fs.existsSync(appDir)) {
    console.error(`找不到 ${appDir}，请先运行 npm run package:portable`);
    process.exit(1);
  }

  if (fs.existsSync(OUT)) {
    // 不删除（删除大文件会被系统保护拦截），改名保留
    const prev = `${OUT}.prev-${Date.now()}`;
    fs.renameSync(OUT, prev);
    console.log(`上一份压缩包已保留：${path.basename(prev)}`);
  }

  console.log("打包中（约 1~3 分钟）…");
  // 必须用 Windows 自带的 bsdtar（System32\tar.exe）：它能按 .zip 扩展名压缩。
  // Git Bash 里的 /usr/bin/tar 是 GNU tar，不支持 -a，会产出未压缩的假 zip。
  const TAR = "C:////Windows////System32////tar.exe";
  if (!fs.existsSync(TAR)) {
    console.error("找不到系统 tar.exe（需要 Windows 10 1803+）");
    process.exit(1);
  }
  execFileSync(TAR, ["-a", "-c", "-f", OUT, "-C", SRC_DIR, NAME], { stdio: "inherit" });

  const size = fs.statSync(OUT).size;
  const hash = createHash("sha256").update(fs.readFileSync(OUT)).digest("hex");
  const sumFile = `${OUT}.sha256`;
  fs.writeFileSync(sumFile, `${hash}  ${path.basename(OUT)}\n`, "utf8");

  console.log(`\n压缩包：${OUT}`);
  console.log(`体积：${(size / 1024 / 1024).toFixed(0)} MB`);
  console.log(`SHA256：${hash}`);
  console.log(`校验文件：${sumFile}`);
}

main();
