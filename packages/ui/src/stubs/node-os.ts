// Browser stub for node:os
// In browser, os functions return safe defaults.

export function tmpdir(): string {
  return '/tmp';
}
export function homedir(): string {
  return '/';
}
export function platform(): string {
  return 'browser';
}
export function arch(): string {
  return 'x64';
}
export function cpus(): any[] {
  return [];
}
export function totalmem(): number {
  return 0;
}
export function freeMemory(): number {
  return 0;
}
export function EOL(): string {
  return '\n';
}

export default {
  tmpdir, homedir, platform, arch, cpus, totalmem, freeMemory, EOL,
};
