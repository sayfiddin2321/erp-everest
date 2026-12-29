const { app, BrowserWindow, ipcMain, Menu, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_CONFIG = loadBundledConfig();
const STATE_FILE = () => path.join(app.getPath("userData"), "window-state.json");
const OVERRIDE_FILE = () => path.join(app.getPath("userData"), "server-override.json");

function loadBundledConfig() {
  const localPath = path.join(__dirname, "runtime-config.json");
  const sharedPath = path.resolve(__dirname, "..", "server-config.json");
  for (const candidate of [localPath, sharedPath]) {
    if (fs.existsSync(candidate)) {
      try {
        return JSON.parse(fs.readFileSync(candidate, "utf8"));
      } catch {
        // fallback below
      }
    }
  }
  return { serverUrl: "http://localhost:3000", startPath: "/erp/login", appName: "EVEREST ERP" };
}

function getServerUrl() {
  const envUrl = (process.env.EVEREST_SERVER_URL || "").trim().replace(/\/+$/, "");
  if (envUrl) return envUrl;
  try {
    if (fs.existsSync(OVERRIDE_FILE())) {
      const saved = JSON.parse(fs.readFileSync(OVERRIDE_FILE(), "utf8"));
      if (saved && typeof saved.serverUrl === "string" && /^https?:\/\//i.test(saved.serverUrl)) {
        return saved.serverUrl.replace(/\/+$/, "");
      }
    }
  } catch {
    // ignore corrupt override
  }
  return (DEFAULT_CONFIG.serverUrl || "http://localhost:3000").replace(/\/+$/, "");
}

function saveServerOverride(url) {
  const cleaned = String(url || "").trim().replace(/\/+$/, "");
  if (!cleaned) {
    if (fs.existsSync(OVERRIDE_FILE())) fs.unlinkSync(OVERRIDE_FILE());
    return getServerUrl();
  }
  if (!/^https?:\/\//i.test(cleaned)) {
    throw new Error("Manzil http:// yoki https:// bilan boshlanishi kerak.");
  }
  fs.writeFileSync(OVERRIDE_FILE(), JSON.stringify({ serverUrl: cleaned }, null, 2));
  return cleaned;
}

function loadWindowState() {
  try {
    if (fs.existsSync(STATE_FILE())) {
      return JSON.parse(fs.readFileSync(STATE_FILE(), "utf8"));
    }
  } catch {
    // ignore
  }
  return { width: 1360, height: 860, maximized: true };
}

function saveWindowState(win) {
  try {
    const maximized = win.isMaximized();
    const bounds = win.getNormalBounds();
    fs.writeFileSync(STATE_FILE(), JSON.stringify({ ...bounds, maximized }));
  } catch {
    // ignore
  }
}

let mainWindow = null;

function targetStartUrl() {
  const startPath = DEFAULT_CONFIG.startPath || "/erp/login";
  return `${getServerUrl()}${startPath.startsWith("/") ? startPath : `/${startPath}`}`;
}

function createWindow() {
  const state = loadWindowState();
  const iconPath = path.join(__dirname, "assets", "icon.png");

  mainWindow = new BrowserWindow({
    width: state.width || 1360,
    height: state.height || 860,
    minWidth: 1024,
    minHeight: 680,
    title: DEFAULT_CONFIG.appName || "EVEREST ERP",
    backgroundColor: "#121315",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);

  if (state.maximized) mainWindow.maximize();
  mainWindow.once("ready-to-show", () => mainWindow.show());

  const allowedOrigin = () => {
    try {
      return new URL(getServerUrl()).origin;
    } catch {
      return "";
    }
  };

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(allowedOrigin())) {
      mainWindow.loadURL(url);
      return { action: "deny" };
    }
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    mainWindow.loadFile(path.join(__dirname, "offline.html"), {
      query: {
        url: validatedURL || targetStartUrl(),
        reason: errorDescription || "Server bilan aloqa yo'q",
      },
    });
  });

  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    // F5 / Ctrl+R: qayta yuklash
    if (input.key === "F5" || ((input.control || input.meta) && input.key.toLowerCase() === "r")) {
      event.preventDefault();
      mainWindow.webContents.reload();
    }
    // F11: to'liq ekran (POS rejimi)
    if (input.key === "F11") {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
    // Ctrl+Shift+S: faqat admin uchun server sozlamasiga o'tish (oddiy xodimdan yashirin)
    if ((input.control || input.meta) && input.shift && input.key.toLowerCase() === "s") {
      event.preventDefault();
      mainWindow.loadFile(path.join(__dirname, "offline.html"), {
        query: { url: getServerUrl(), mode: "settings" },
      });
    }
  });

  mainWindow.on("close", () => saveWindowState(mainWindow));
  mainWindow.loadURL(targetStartUrl());
}

ipcMain.handle("everest:get-config", () => ({
  serverUrl: getServerUrl(),
  defaultServerUrl: DEFAULT_CONFIG.serverUrl,
  startPath: DEFAULT_CONFIG.startPath,
  version: app.getVersion(),
  platform: process.platform,
}));

ipcMain.handle("everest:retry", () => {
  if (mainWindow) mainWindow.loadURL(targetStartUrl());
});

ipcMain.handle("everest:save-server", (_event, url) => {
  const next = saveServerOverride(url);
  if (mainWindow) mainWindow.loadURL(targetStartUrl());
  return next;
});

ipcMain.handle("everest:print", () => {
  if (mainWindow) mainWindow.webContents.print({ silent: false, printBackground: true });
});

ipcMain.handle("everest:print-html", (_event, html) => {
  return new Promise((resolve) => {
    const printWin = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    printWin.webContents.once("did-finish-load", () => {
      printWin.webContents.print({ silent: false, printBackground: true }, () => {
        if (!printWin.isDestroyed()) printWin.close();
        resolve(true);
      });
    });
    printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(html || ""))}`);
  });
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
