// Browser stub for child_process
export const spawn = (_cmd: string, _args?: any[], _opts?: any) => {
  return {
    on: () => undefined,
    kill: () => false,
    pid: 0,
    stdout: { on: () => undefined },
    stderr: { on: () => undefined },
    stdio: [undefined, undefined, undefined],
  };
};
export const execSync = (_cmd: string, _opts?: any) => {
  return '';
};
export const execFileSync = (_cmd: string, _args?: any[], _opts?: any) => {
  return '';
};
export const exec = (_cmd: string, _opts?: any, _cb?: any) => {
  return { on: () => undefined, kill: () => undefined };
};
export const execFile = (_cmd: string, _args?: any[], _opts?: any, _cb?: any) => {
  return { on: () => undefined };
};

export default { spawn, execSync, execFileSync, exec, execFile };
