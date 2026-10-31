import { app, BrowserWindow, ipcMain, shell } from "electron";
import { join } from "node:path";
import { registerIpc } from "./ipc";
import { handleMediaProtocol, registerSchemePrivileges } from "./media-protocol";
import { installLogging, log } from "./logger";
import { buildMenu } from "./menu";
import { defaultSize, loadWindowState, trackWindowState } from "./window-state";

// Lets automated tests run against an isolated data folder.
if (process.env.AVE_USER_DATA) app.setPath("userData", process.env.AVE_USER_DATA);
app.setName("AI Video Editor");

// One instance only: a second launch focuses the existing window.
if (!process.env.AVE_USER_DATA && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  installLogging();
  registerSchemePrivileges();
  app.on("second-instance", () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.whenReady().then(() => {
    handleMediaProtocol();
    registerIpc();
    buildMenu();
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}

function createWindow() {
  const state = loadWindowState();
  const win = new BrowserWindow({
    ...(state?.bounds ?? defaultSize()),
    minWidth: 1100,
    minHeight: 680,
    title: "AI Video Editor",
    backgroundColor: "#0d0f13",
    show: false,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 14, y: 18 },
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (state?.maximized) win.maximize();
  trackWindowState(win);
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.on("render-process-gone", (_e, d) => log("error", "renderer gone", d));

  // Before closing, ask the UI to write any unsaved edits (max 3 s).
  let flushed = false;
  win.on("close", (e) => {
    if (flushed) return;
    e.preventDefault();
    const done = () => {
      flushed = true;
      ipcMain.removeListener("app:flushed", done);
      if (!win.isDestroyed()) win.close();
    };
    ipcMain.once("app:flushed", done);
    setTimeout(done, 3000);
    win.webContents.send("app:flush");
  });

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(__dirname, "../renderer/index.html"));
}
