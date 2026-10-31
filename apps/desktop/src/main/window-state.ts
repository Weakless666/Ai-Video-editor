import { app, screen, type BrowserWindow, type Rectangle } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface WindowState {
  bounds: Rectangle;
  maximized: boolean;
}
const file = () => join(app.getPath("userData"), "window.json");
const DEFAULT: Rectangle = { x: 0, y: 0, width: 1440, height: 900 };

/** Last window position/size, if it still fits on a connected display. */
export function loadWindowState(): WindowState | null {
  try {
    const s = JSON.parse(readFileSync(file(), "utf8")) as WindowState;
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return s.bounds.x < a.x + a.width - 100 && s.bounds.x + s.bounds.width > a.x + 100 && s.bounds.y >= a.y - 10 && s.bounds.y < a.y + a.height - 100;
    });
    return visible ? s : null;
  } catch {
    return null;
  }
}

export function defaultSize(): Pick<Rectangle, "width" | "height"> {
  const a = screen.getPrimaryDisplay().workAreaSize;
  return { width: Math.min(DEFAULT.width, a.width), height: Math.min(DEFAULT.height, a.height) };
}

export function trackWindowState(win: BrowserWindow) {
  const save = () => {
    try {
      writeFileSync(file(), JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized() }));
    } catch {
      /* non-critical */
    }
  };
  win.on("close", save);
}
