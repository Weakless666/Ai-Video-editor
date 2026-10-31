import { app, BrowserWindow, Menu, shell, type MenuItemConstructorOptions } from "electron";
import { logsDir } from "./logger";
import type { MenuAction } from "../shared/api";

const send = (action: MenuAction) => () =>
  BrowserWindow.getFocusedWindow()?.webContents.send("menu", action) ?? BrowserWindow.getAllWindows()[0]?.webContents.send("menu", action);

export function buildMenu() {
  const isMac = process.platform === "darwin";
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { label: `About ${app.name}`, click: send("about") },
              { type: "separator" },
              { label: "Settings…", accelerator: "Cmd+,", click: send("settings") },
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ] as MenuItemConstructorOptions[],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [
        { label: "New Project from Video…", accelerator: "CmdOrCtrl+O", click: send("open-video") },
        { label: "All Projects", accelerator: "CmdOrCtrl+Shift+H", click: send("home") },
        { type: "separator" },
        { label: "Export…", accelerator: "CmdOrCtrl+E", click: send("export") },
        ...(isMac
          ? []
          : ([
              { type: "separator" },
              { label: "Settings…", accelerator: "Ctrl+,", click: send("settings") },
              { type: "separator" },
              { role: "quit" },
            ] as MenuItemConstructorOptions[])),
      ],
    },
    {
      label: "Edit",
      submenu: [
        // App-level undo; falls through to text undo when typing in a field (handled in renderer).
        { label: "Undo", accelerator: "CmdOrCtrl+Z", click: send("undo") },
        { label: "Redo", accelerator: isMac ? "Cmd+Shift+Z" : "Ctrl+Y", click: send("redo") },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "Edit Video",
      submenu: [
        { label: "Auto-clean Pauses && Fillers", accelerator: "CmdOrCtrl+Shift+C", click: send("auto-clean") },
        { label: "Analyze with Claude", accelerator: "CmdOrCtrl+Shift+A", click: send("analyze") },
        { type: "separator" },
        { label: "Suggestions", accelerator: "CmdOrCtrl+1", click: send("tab-suggestions") },
        { label: "Transcript", accelerator: "CmdOrCtrl+2", click: send("tab-transcript") },
        { label: "Captions", accelerator: "CmdOrCtrl+3", click: send("tab-captions") },
        { label: "Publish", accelerator: "CmdOrCtrl+4", click: send("tab-publish") },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        ...(app.isPackaged ? [] : ([{ type: "separator" }, { role: "toggleDevTools" }, { role: "reload" }] as MenuItemConstructorOptions[])),
      ],
    },
    {
      role: "help",
      submenu: [
        { label: "Keyboard Shortcuts", accelerator: "CmdOrCtrl+/", click: send("shortcuts") },
        { label: "Get a Claude API Key", click: () => void shell.openExternal("https://console.anthropic.com/settings/keys") },
        { label: "Check Claude Usage & Billing", click: () => void shell.openExternal("https://console.anthropic.com/settings/billing") },
        { type: "separator" },
        { label: "Open Logs Folder", click: () => void shell.openPath(logsDir()) },
        ...(isMac ? [] : ([{ type: "separator" }, { label: `About ${app.name}`, click: send("about") }] as MenuItemConstructorOptions[])),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
