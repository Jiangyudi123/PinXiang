const { app, BrowserWindow, dialog, Menu, ipcMain, shell, clipboard, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

// 固定用户数据目录：默认会跟随显示名（productName 为中文「品相」），
// 于是数据落在 AppData\品相\ 下；显示名一旦调整，历史数据就"找不到"了。
// 这里钉死成英文名，数据固定落在 %APPDATA%\pinxiang\data
try {
  app.setPath('userData', path.join(app.getPath('appData'), 'pinxiang'));
} catch (e) {
  console.warn('设置用户数据目录失败，沿用默认:', e && e.message);
}
const { spawn } = require('child_process');

let mainWindow = null;
let apiProcess = null;
let apiPort = 4000;

// 优先用这些端口；都被占用就往后找
const PREFERRED_PORT = 4000;
const PORT_TRIES = 12;

const LOG_MAX_BYTES = 5 * 1024 * 1024; // 单个日志最多 5MB，超了就滚一份备份

process.env.PINXIANG_VERSION = app.getVersion();

// ---------------- 窗口尺寸 / 位置记忆 ----------------
// 关掉再开还是你上次的位置和大小，这是"软件"和"网页"最直观的区别之一。
function windowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  const fallback = { width: 1400, height: 900 };
  try {
    const saved = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8'));
    if (!saved || !Number.isFinite(saved.width) || !Number.isFinite(saved.height)) return fallback;
    // 校验位置是否还落在某块屏幕上（换过显示器后不能跑到看不见的地方）
    let visible = false;
    try {
      const { screen } = require('electron');
      visible = screen.getAllDisplays().some((d) => {
        const b = d.workArea;
        return saved.x >= b.x - 120 && saved.y >= b.y - 60
          && saved.x < b.x + b.width - 200 && saved.y < b.y + b.height - 160;
      });
    } catch { /* 取不到屏幕信息就不校位置 */ }
    return {
      width: Math.max(saved.width, 1024),
      height: Math.max(saved.height, 700),
      x: visible ? saved.x : undefined,
      y: visible ? saved.y : undefined,
      maximized: !!saved.maximized,
    };
  } catch {
    return fallback;
  }
}

let saveStateTimer = null;
function saveWindowState() {
  if (!mainWindow) return;
  try {
    const bounds = (mainWindow.isMaximized() || mainWindow.isFullScreen())
      ? mainWindow.getNormalBounds()
      : mainWindow.getBounds();
    fs.writeFileSync(windowStateFile(), JSON.stringify({
      ...bounds,
      maximized: mainWindow.isMaximized(),
    }));
  } catch { /* 写不进去就下次再说 */ }
}

function scheduleSaveWindowState() {
  clearTimeout(saveStateTimer);
  saveStateTimer = setTimeout(saveWindowState, 500);
}

function log(msg) {
  try {
    const logFile = path.join(app.getPath('temp'), 'pinxiang_debug.log');
    // 轮转：超上限就把当前文件改名成 .1（只留一份），避免长年累月涨到几百 MB
    try {
      const st = fs.statSync(logFile);
      if (st.size > LOG_MAX_BYTES) {
        const bak = logFile + '.1';
        if (fs.existsSync(bak)) fs.unlinkSync(bak);
        fs.renameSync(logFile, bak);
      }
    } catch (_) { /* 文件还不存在：第一次写 */ }
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${msg}\n`);
  } catch (_) { /* 日志写不了也不能影响启动 */ }
}

log('=== PINXIANG START ===');


/**
 * 解析「应用根目录」：
 *   开发态  apps/desktop/main.js -> 上两级是仓库根
 *   打包态  代码在 app.asar 内，服务端与引擎被 asarUnpack 到 app.asar.unpacked
 *          （asar 里的路径不能直接给子进程用，必须走 unpacked 的真实路径）
 */
function resolveAppRoot() {
  if (app.isPackaged) {
    // asar 打包：解包目录优先
    const unpacked = path.join(process.resourcesPath, 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) return unpacked;
    // 免安装目录（resources/app 平铺）：直接指向它
    return path.join(process.resourcesPath, 'app');
  }
  return path.join(__dirname, '..', '..');
}

/** 优先用随程序附带的 node，找不到再退回系统里的 */
function resolveNodeBin() {
  const candidates = [];
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'node', 'node.exe'));
  candidates.push(path.join(resolveAppRoot(), '..', '..', 'node', 'node.exe'));
  for (const c of candidates) {
    if (fs.existsSync(c)) return { bin: c, bundled: true };
  }
  return { bin: 'node', bundled: false };
}

async function waitForAPI(port, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(`http://127.0.0.1:${port}/health`);
      log(`API is ready on port ${port}`);
      return true;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  log('Warning: API did not become ready in time');
  return false;
}

/** 在指定端口拉起后台服务，返回子进程（不保证启动成功） */
function spawnApi(port) {
  const apiDir = path.join(resolveAppRoot(), 'packages', 'server');
  const serverJs = path.join(apiDir, 'dist', 'server.js');

  // 数据目录：必须传绝对路径（server.js 内部会相对 __dirname 解析相对路径，导致打开错误文件）
  // 打包后程序装在 Program Files 下，安装目录不可写，数据必须落到用户目录
  const dataDir = app.isPackaged
    ? path.join(app.getPath('userData'), 'data')
    : path.join(apiDir, 'data');
  const apiEnv = {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dataDir,
    STORAGE_DIR: path.join(dataDir, 'workflows'),
    ASSETS_DIR: path.join(dataDir, 'assets'),
    DB_PATH: path.join(dataDir, 'db.sqlite'),
    // 后端把「素材相对地址」补成完整网址时用这个，端口变了也不会拼错
    API_BASE: `http://127.0.0.1:${port}`,
    USE_REAL_AGNES_API: 'true'
  };

  const { bin, bundled } = resolveNodeBin();
  log(`Starting API server on port ${port} using node: ${bin} (bundled=${bundled})`);

  const child = spawn(bin, [serverJs], {
    cwd: apiDir,
    env: apiEnv,
    windowsHide: true,
    detached: false,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stdout.on('data', (d) => log(`[api-out] ${d.toString().trim()}`));
  child.stderr.on('data', (d) => log(`[api-err] ${d.toString().trim()}`));

  child.on('error', (err) => {
    log(`API server error: ${err.code || ''} ${err.message}`);
    if (err.code === 'ENOENT') {
      dialog.showMessageBox({
        type: 'error',
        title: '缺少运行环境',
        message: '没找到运行后台服务需要的 Node.js。',
        detail:
          '本程序自带一个运行环境（程序目录下 node 文件夹）。\n' +
          '如果没有，请重新解压完整压缩包，或先安装 Node.js（22 或更高版本）。',
        buttons: ['知道了']
      });
    }
  });

  child.on('exit', (code, signal) => {
    log(`API server exited with code ${code}, signal ${signal}`);
  });

  return child;
}

/**
 * 从 PREFERRED_PORT 开始逐个尝试启动后台服务。
 * Windows 上"先探测端口是否空闲"并不可靠（本地回环和 0.0.0.0 可以同时绑定），
 * 所以这里以"服务是否真的起来了"为准：起不来就换下一个端口。
 */
async function findAndStartApi() {
  for (let i = 0; i < PORT_TRIES; i++) {
    const port = PREFERRED_PORT + i;
    const child = spawnApi(port);
    const result = await new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (!settled) { settled = true; resolve({ ok, child, port }); }
      };
      child.once('exit', () => done(false));
      child.once('error', () => done(false));
      waitForAPI(port, 10000).then((ok) => done(ok));
    });
    if (result.ok) {
      apiProcess = result.child;
      apiPort = port;
      log(`API server ready on port ${apiPort}`);
      return apiPort;
    }
    log(`Port ${port} unusable, trying next`);
    try { result.child.kill(); } catch (_) {}
  }
  return null;
}

/** 后台服务起来之前显示的欢迎页 */
function loadingHtml() {
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>品相</title>
<style>
  html,body{height:100%;margin:0}
  body{background:#141726;color:#e8eaf2;font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;
       display:flex;align-items:center;justify-content:center;user-select:none}
  .box{text-align:center}
  .logo{width:96px;height:96px;margin:0 auto 26px;border-radius:26px;
        background:linear-gradient(160deg,#1c2044,#3a2560);position:relative;overflow:hidden;
        box-shadow:0 16px 40px rgba(0,0,0,.45)}
  .logo:before{content:"";position:absolute;left:26px;right:26px;top:44px;bottom:22px;
        background:#fff;border-radius:10px}
  .logo:after{content:"";position:absolute;left:34px;right:34px;top:28px;height:26px;
        border:7px solid #fff;border-bottom:none;border-radius:26px 26px 0 0}
  .t{font-size:20px;font-weight:600;letter-spacing:.5px}
  .s{margin-top:10px;font-size:13px;color:#8b90a8}
  .bar{width:220px;height:4px;margin:26px auto 0;background:#232841;border-radius:4px;overflow:hidden}
  .bar i{display:block;height:100%;width:40%;background:linear-gradient(90deg,#4f7cff,#9b6bff);
        border-radius:4px;animation:run 1.15s ease-in-out infinite}
  @keyframes run{0%{transform:translateX(-110%)}100%{transform:translateX(320%)}}
</style></head><body>
  <div class="box">
    <div class="logo"></div>
    <div class="t">品相 · AI商品图生成器</div>
    <div class="s">正在启动后台服务，请稍候…</div>
    <div class="bar"><i></i></div>
  </div>
</body></html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

/** 把默认的英文菜单（File/Edit/View）换成中文，客户看着才不像半成品 */
/** 数据目录（与服务端保持同一套规则） */
function dataDirPath() {
  return app.isPackaged
    ? path.join(app.getPath('userData'), 'data')
    : path.join(__dirname, 'packages', 'server', 'data');
}

let tray = null;
let isQuitting = false;

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** 托盘常驻：关窗口不等于退程序，这是桌面软件的常见做法 */
function createTray() {
  if (tray) return;
  try {
    const icoPath = path.join(__dirname, 'build', 'icon.ico');
    let image = nativeImage.createFromPath(icoPath);
    if (!image.isEmpty()) {
      const size = image.getSize();
      if (size.width > 32) image = image.resize({ width: 32, height: 32 });
    }
    tray = new Tray(image.isEmpty() ? icoPath : image);
    tray.setToolTip('品相 · AI商品图生成器');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开品相', click: () => showMainWindow() },
      { label: '打开数据目录', click: () => { shell.openPath(dataDirPath()); } },
      { type: 'separator' },
      { label: '退出', click: () => { isQuitting = true; app.quit(); } },
    ]));
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    log('Tray created');
  } catch (e) {
    log('Tray 创建失败: ' + (e && e.message));
  }
}

/** 原生"另存为"：把文本写到你选的位置，不再走浏览器下载 */
function registerFileDialogs() {
  ipcMain.handle('dialog:saveText', async (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const suggested = (options && options.defaultName) || 'workflow.json';
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: (options && options.title) || '保存文件',
        defaultPath: path.join(app.getPath('documents'), suggested),
        filters: (options && options.filters) || [{ name: '工作流文件', extensions: ['json'] }],
      });
      if (canceled || !filePath) return { ok: false, canceled: true };
      fs.writeFileSync(filePath, String((options && options.content) || ''), 'utf8');
      return { ok: true, path: filePath };
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e) };
    }
  });

  ipcMain.handle('dialog:openText', async (event, options) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: (options && options.title) || '打开文件',
        properties: ['openFile'],
        filters: (options && options.filters) || [{ name: '工作流文件', extensions: ['json'] }],
      });
      if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
      const content = fs.readFileSync(filePaths[0], 'utf8');
      return { ok: true, path: filePaths[0], content };
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e) };
    }
  });
}

function buildMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        { label: '退出', click: () => { isQuitting = true; app.quit(); } },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { type: 'separator' },
        { label: '全屏', role: 'togglefullscreen' },
        { label: '开发者工具', role: 'toggleDevTools' },
      ],
    },
  ];
  try {
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
    log('Application menu localized');
  } catch (e) {
    log(`buildMenu failed: ${e.message}`);
  }
}

/** 给客户自己排查用：打开日志文件夹 / 复制一段诊断信息 */
function setupDiagnosticsIpc() {
  ipcMain.handle('diag:openLogFolder', async () => {
    try {
      const dir = app.getPath('temp');
      await shell.openPath(dir);
      return { ok: true, dir };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  ipcMain.handle('diag:copyInfo', async () => {
    try {
      const os = require('os');
      const logFile = path.join(app.getPath('temp'), 'pinxiang_debug.log');
      let tail = '';
      try {
        tail = fs.readFileSync(logFile, 'utf8').split('\n').slice(-80).join('\n');
      } catch (_) { /* 没日志就算了 */ }
      const info = [
        `品相 ${app.getVersion()}`,
        `Electron ${process.versions.electron} / Node ${process.versions.node}`,
        `系统 ${process.platform} ${os.release()}`,
        `后台端口 ${apiPort}`,
        `时间 ${new Date().toISOString()}`,
        '',
        '--- 日志尾部（80 行）---',
        tail,
      ].join('\n');
      clipboard.writeText(info);
      return { ok: true, length: info.length };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
}

/**
 * 单实例锁：避免用户双击两次开出两个窗口、两套后台服务抢端口。
 * 第二个实例拿到 false 后立刻退出，并把已有窗口唤到前面。
 */
const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  log('Another instance is already running, quitting');
  app.quit();
} else {
  app.on('second-instance', () => {
    log('Second instance launched, focusing existing window');
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.on('before-quit', () => { isQuitting = true; });

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;
  log('App ready');
  buildMenu();
  registerFileDialogs();
  createTray();
  setupDiagnosticsIpc();

  try {
    const iconPath = path.join(__dirname, 'build', 'icon.ico');
    const hasIcon = fs.existsSync(iconPath);

    const winState = loadWindowState();

    mainWindow = new BrowserWindow({
      ...winState,
      minWidth: 1024,
      minHeight: 700,
      title: '品相 · AI商品图生成器',
      icon: hasIcon ? iconPath : undefined,
      backgroundColor: '#0d1117',
      // 去掉系统标题栏，由界面自己画一条——这是"像软件"的关键一步
      frame: false,
      titleBarStyle: 'hidden',
      roundedCorners: true,
      trafficLightPosition: undefined,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        preload: path.join(__dirname, 'preload.js')
      },
      show: false
    });

    mainWindow.once('ready-to-show', () => {
      log('Ready to show, focusing window');
      if (winState.maximized) mainWindow.maximize();
      mainWindow.show();
      mainWindow.focus();
      mainWindow.moveTop();
    });

    mainWindow.on('resize', scheduleSaveWindowState);
    mainWindow.on('move', scheduleSaveWindowState);
    mainWindow.on('close', (event) => {
      saveWindowState();
      // 点关闭只收进托盘，真正退出走托盘菜单或"文件 → 退出"
      if (!isQuitting) {
        event.preventDefault();
        mainWindow.hide();
        if (tray) {
          try {
            tray.displayBalloon({
              title: '品相仍在后台运行',
              content: '窗口已收进托盘，点击托盘图标可重新打开；退出请用托盘菜单。',
            });
          } catch { /* 不支持气泡的系统忽略 */ }
        }
      }
    });

    // 自绘标题栏：窗口按钮通过 IPC 控制
    ipcMain.handle('win:minimize', () => { mainWindow && mainWindow.minimize(); });
    ipcMain.handle('win:toggleMaximize', () => {
      if (!mainWindow) return false;
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
      return mainWindow.isMaximized();
    });
    ipcMain.handle('win:close', () => { mainWindow && mainWindow.close(); });
    ipcMain.handle('win:isMaximized', () => !!(mainWindow && mainWindow.isMaximized()));
    const notifyMaximized = () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('win:maximized-changed', mainWindow.isMaximized());
      }
    };
    mainWindow.on('maximize', notifyMaximized);
    mainWindow.on('unmaximize', notifyMaximized);

    // 去掉浏览器行为：刷新、页面缩放、打印；外部链接交给系统浏览器
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const key = String(input.key || '').toLowerCase();
      const ctrl = input.control || input.meta;
      const blockReload = key === 'f5' || (ctrl && key === 'r');
      const blockZoom = ctrl && (key === '=' || key === '+' || key === '-' || key === '0');
      const blockPrint = ctrl && key === 'p';
      const blockDevtools = ctrl && input.shift && key === 'i' && process.env.PINXIANG_DEVTOOLS !== '1';
      if (blockReload || blockZoom || blockPrint || blockDevtools) event.preventDefault();
    });

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });

    mainWindow.webContents.on('will-navigate', (event, url) => {
      const local = url.startsWith('http://127.0.0.1:') || url.startsWith('data:');
      if (!local) {
        event.preventDefault();
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      }
    });

    // 静默记录控制台错误（便于排查，不影响界面）
    mainWindow.webContents.on('console-message', (event, level, message) => {
      if (level >= 2) log(`[console-${level === 3 ? 'err' : 'warn'}] ${message}`);
    });

    // 调试窗口：客户版默认不弹（看着像半成品）。
    // 排查问题时可设 PINXIANG_DEVTOOLS=1 打开，或按 F12 / Ctrl+Shift+I。
    if (process.env.PINXIANG_DEVTOOLS === '1') {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }

    // 先显示欢迎页，避免干等白屏
    await mainWindow.loadURL(loadingHtml());

    // 拉起后台服务（起不来会自动换端口）
    const port = await findAndStartApi();
    if (!port) {
      log(`All ports ${PREFERRED_PORT}-${PREFERRED_PORT + PORT_TRIES - 1} unusable`);
      dialog.showMessageBox(mainWindow, {
        type: 'error',
        title: '无法启动',
        message: `端口 ${PREFERRED_PORT}～${PREFERRED_PORT + PORT_TRIES - 1} 都被占用了，后台服务起不来。`,
        detail: '请关闭占用这些端口的程序（常见的是别的开发工具），然后重新打开本软件。',
        buttons: ['知道了']
      });
      return;
    }

    // 从 API 服务器加载前端（同源，避免 file:// 下 /api 相对路径失效）
    await mainWindow.loadURL(`http://127.0.0.1:${apiPort}`);
    log(`Load initiated (http://127.0.0.1:${apiPort})`);

    mainWindow.webContents.on('did-finish-load', () => log('Page loaded'));
    mainWindow.webContents.on('did-fail-load', (e, code, desc) => log(`Load failed: ${code} ${desc}`));

    mainWindow.on('closed', () => {
      log('Window closed');
      mainWindow = null;
    });
  } catch (e) {
    log(`ERROR: ${e.message}\n${e.stack}`);
    process.exit(1);
  }
});

app.on('window-all-closed', async () => {
  log('All windows closed, checking for pending executions...');

  // 如果窗口已不存在，直接退出（避免 dialog 报错）
  if (!mainWindow) {
    log('No main window, quitting directly');
    if (apiProcess) {
      apiProcess.kill();
      log('API server killed');
    }
    app.quit();
    return;
  }

  // 异步查询 pending 执行（最多等待 500ms）
  let hasPending = false;
  const queryPromise = fetch(`http://127.0.0.1:${apiPort}/api/executions`)
    .then((r) => r.json())
    .then((list) => {
      if (Array.isArray(list)) {
        hasPending = list.some((e) => e.status === 'pending' || e.status === 'running');
      }
    })
    .catch(() => { /* 查询失败默认无 pending */ });

  const timeout = new Promise((resolve) => setTimeout(resolve, 500));
  await Promise.race([queryPromise, timeout]);

  if (hasPending) {
    try {
      const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: '执行中',
        message: '当前有工作流正在执行，确认要关闭程序吗？',
        detail: '关闭后执行状态将丢失。',
        buttons: ['确认关闭', '取消'],
        defaultId: 1,
        cancelId: 1
      });

      if (response === 0) {
        log('User confirmed close, killing API process');
        if (apiProcess) apiProcess.kill();
        app.quit();
      } else {
        log('User cancelled close, keeping app running');
      }
    } catch (e) {
      log(`Dialog error: ${e.message}, quitting anyway`);
      if (apiProcess) apiProcess.kill();
      app.quit();
    }
  } else {
    log('No pending executions, closing normally');
    if (apiProcess) {
      apiProcess.kill();
      log('API server killed');
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  }
});
