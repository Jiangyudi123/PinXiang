// P3.1 zip 打包 — 纯 JS 实现，不依赖 node:zlib / node:buffer
// 兼容浏览器端（Vite）和 Node 端
// 策略：STORE 模式（不压缩）打包图片，图片本身已是 JPEG 压缩格式，再 DEFLATE 无收益

import { Buffer as Buf } from 'node:buffer';

/** 转义 zip 文件名里的非法字符 */
function sanitizeZipName(s: string): string {
  return String(s).replace(/[\\/:*?"<>|]/g, '_');
}

/** CRC32（poly 多项式 0xEDB88320） */
function crc32(data: Uint8Array): number {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) {
    c = c ^ data[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
    }
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/**
 * 极简 zip 打包（STORE 模式，不压缩）。
 * 入参 entries：[{ name: '01_slot0.jpg', data: Uint8Array }]
 * 返回 zip 文件 Buffer。
 *
 * 图片是 JPEG（已压缩），DEFLATE 再压收益极小但增加包体大小，
 * 用 STORE 直接存原始字节即可。
 */
export function zipStore(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = new TextEncoder().encode(sanitizeZipName(e.name));
    const data = e.data;
    const crc = crc32(data);

    // DOS 时间戳
    const now = new Date();
    const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
    const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

    // Local File Header (30 bytes)
    const lfh = new Uint8Array(30);
    new DataView(lfh.buffer).setUint32(0, 0x04034b50, true); // signature
    new DataView(lfh.buffer).setUint16(4, 20, true);           // version needed
    new DataView(lfh.buffer).setUint16(6, 0x0800, true);       // flags: UTF-8
    new DataView(lfh.buffer).setUint16(8, 0, true);            // compression: STORE
    new DataView(lfh.buffer).setUint16(10, dosTime, true);
    new DataView(lfh.buffer).setUint16(12, dosDate, true);
    new DataView(lfh.buffer).setUint32(14, crc, true);
    new DataView(lfh.buffer).setUint32(18, data.length, true); // compressed = uncompressed (STORE)
    new DataView(lfh.buffer).setUint32(22, data.length, true);
    new DataView(lfh.buffer).setUint16(26, nameBytes.length, true);
    new DataView(lfh.buffer).setUint16(28, 0, true);           // extra len
    parts.push(lfh, nameBytes, data);

    // Central Directory Header (46 bytes)
    const cdh = new Uint8Array(46);
    const cdv = new DataView(cdh.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, 0, true);  // STORE
    cdv.setUint16(12, dosTime, true);
    cdv.setUint16(14, dosDate, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, data.length, true);
    cdv.setUint32(24, data.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    central.push(cdh, nameBytes);

    offset += 30 + nameBytes.length + data.length;
  }

  const cdBuf = concatU8([...central]);
  const cdSize = cdBuf.length;
  const cdStart = offset;

  // End of Central Directory (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);

  return concatU8([...parts, cdBuf, eocd]);
}

function concatU8(arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const a of arrays) {
    out.set(a, pos);
    pos += a.length;
  }
  return out;
}
