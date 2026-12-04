// Browser stub for node:fs
// In browser environment, fs operations silently no-op
export const existsSync = (_path: string) => false;
export const mkdirSync = (_path: string, _opts?: any) => undefined;
export const writeFileSync = (_path: string, _data: any) => undefined;
export const unlinkSync = (_path: string) => undefined;
export const statSync = (_path: string) => ({ size: 0, isFile: () => true, isDirectory: () => false });
export const readFileSync = (_path: string, _opts?: any) => '';
export const readdirSync = (_path: string) => [] as string[];
export const appendFileSync = (_path: string, _data: any) => undefined;
export const copyFileSync = (_src: string, _dest: string) => undefined;
export const createReadStream = (_path: string) => ({ on: () => undefined, pipe: () => undefined, end: () => undefined, destroy: () => undefined });
export const rmSync = (_path: string, _opts?: any) => undefined;
export const openSync = (_path: string, _flags?: string) => 0;
export const closeSync = (_fd: number) => undefined;
export const readSync = () => 0;
export const writeSync = () => 0;
export const constants = { O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_TRUNC: 512, O_APPEND: 8, O_RDONLY: 0 };
export const promises = {
  readFile: async () => '',
  writeFile: async () => undefined,
  mkdir: async () => undefined,
  rm: async () => undefined,
  readdir: async () => [] as string[],
  access: async () => undefined,
  stat: async () => ({ size: 0, isFile: () => true, isDirectory: () => false }),
  copyFile: async () => undefined,
  unlink: async () => undefined,
  open: async () => ({ close: async () => undefined, read: async () => ({ length: 0, buffer: Buffer.from('') }), write: async () => undefined, stat: async () => ({ size: 0 }) }),
};

export default {
  existsSync, mkdirSync, writeFileSync, unlinkSync, statSync, readFileSync,
  readdirSync, appendFileSync, copyFileSync, createReadStream, constants,
  rmSync, openSync, closeSync, readSync, writeSync, promises,
};
