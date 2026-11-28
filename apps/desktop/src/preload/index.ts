import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { Api, JobEvent, MenuAction } from "../shared/api";

const i = ipcRenderer.invoke.bind(ipcRenderer);

const api: Api = {
  platform: process.platform,
  app: {
    info: () => i("app:info"),
    openLogs: () => i("app:openLogs"),
    logError: (m) => ipcRenderer.send("log:renderer", String(m).slice(0, 4000)),
    onMenu: (cb) => {
      const l = (_e: unknown, a: MenuAction) => cb(a);
      ipcRenderer.on("menu", l);
      return () => ipcRenderer.removeListener("menu", l);
    },
    onFlushRequest: (cb) => {
      ipcRenderer.on("app:flush", () => {
        void cb().finally(() => ipcRenderer.send("app:flushed"));
      });
    },
  },
  settings: {
    get: () => i("settings:get"),
    update: (p) => i("settings:update", p),
    setApiKey: (k) => i("settings:setKey", k),
    clearApiKey: () => i("settings:clearKey"),
  },
  models: {
    status: () => i("models:status"),
    download: (q) => i("models:download", q),
  },
  dialog: {
    openVideo: () => i("dialog:openVideo"),
    saveExport: (n, e) => i("dialog:saveExport", n, e),
  },
  projects: {
    list: () => i("projects:list"),
    create: (p) => i("projects:create", p),
    open: (d) => i("projects:open", d),
    save: (d, p) => i("projects:save", d, p),
    remove: (d) => i("projects:remove", d),
    filmstrip: (d) => i("projects:filmstrip", d),
  },
  jobs: {
    transcribe: (d) => i("jobs:transcribe", d),
    estimate: (p) => i("jobs:estimate", p),
    analyze: (p) => i("jobs:analyze", p),
    ask: (p, q) => i("jobs:ask", p, q),
    export: (r) => i("jobs:export", r),
    cancel: (id) => i("jobs:cancel", id),
    onEvent: (cb) => {
      const listener = (_e: unknown, ev: JobEvent) => cb(ev);
      ipcRenderer.on("job:event", listener);
      return () => ipcRenderer.removeListener("job:event", listener);
    },
  },
  shell: {
    showItem: (p) => i("shell:showItem", p),
    openPath: (p) => i("shell:openPath", p),
    openExternal: (u) => i("shell:openExternal", u),
  },
  pathForFile: (f) => webUtils.getPathForFile(f),
};

contextBridge.exposeInMainWorld("api", api);
