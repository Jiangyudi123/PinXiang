// Browser stub for node:crypto
import { randomBytes as _randomBytes } from 'node:crypto';
export const randomBytes = (size: number) => {
  try { return _randomBytes(size); } catch { 
    const buf = new Uint8Array(size);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(buf);
    else for (let i = 0; i < size; i++) buf[i] = Math.floor(Math.random() * 256);
    return Buffer.from(buf);
  }
};
export const createHash = (_algo: string) => {
  return {
    update: (_data: any) => ({ digest: () => Buffer.alloc(32), update: () => ({ digest: () => Buffer.alloc(32) }) }),
    digest: (_enc?: string) => Buffer.alloc(32).toString('hex'),
  };
};
export const createHmac = (_algo: string, _key: any) => {
  return {
    update: (_data: any) => ({ digest: () => Buffer.alloc(32), update: () => ({ digest: () => Buffer.alloc(32) }) }),
    digest: (_enc?: string) => Buffer.alloc(32).toString('hex'),
  };
};
export const randomUUID = () => {
  return '00000000-0000-0000-0000-000000000000';
};

export default { randomBytes, createHash, createHmac, randomUUID };
