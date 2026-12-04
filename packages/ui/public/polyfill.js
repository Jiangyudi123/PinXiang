// Browser polyfill for Node.js process object
// Must run before any ES module loads
if (typeof process === "undefined") {
  if (typeof global !== "undefined") {
    global.process = {
      env: { ASSETS_DIR: "", FFMPEG_PATH: "ffmpeg" },
      cwd: function() { return ""; }
    };
  } else if (typeof self !== "undefined") {
    self.process = {
      env: { ASSETS_DIR: "", FFMPEG_PATH: "ffmpeg" },
      cwd: function() { return ""; }
    };
  }
}
