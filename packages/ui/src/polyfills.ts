// Browser polyfill for process object
// This must run before any React/Vite code executes
if (typeof process === 'undefined') {
  (typeof global !== 'undefined' ? global : {}) as any;
  if (typeof global !== 'undefined') {
    (global as any).process = {
      env: {
        ASSETS_DIR: '',
        FFMPEG_PATH: 'ffmpeg'
      },
      cwd: () => ''
    };
  }
}
