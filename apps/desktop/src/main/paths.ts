import { app } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import type { ToolPaths } from "@ave/engine";

/** Binaries inside app.asar can't be executed; electron-builder unpacks them. */
function unpacked(p: string): string {
  return p.replace(`app.asar${process.platform === "win32" ? "\\" : "/"}`, `app.asar.unpacked${process.platform === "win32" ? "\\" : "/"}`);
}

function whisperPath(): string {
  if (process.env.AVE_WHISPER_PATH) return process.env.AVE_WHISPER_PATH;
  const exe = process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli";
  const sub = `${process.platform}-${process.arch}`;
  const base = app.isPackaged ? join(process.resourcesPath, "bin") : join(app.getAppPath(), "resources", "bin");
  return join(base, sub, exe);
}

export function toolPaths(): ToolPaths {
  return {
    ffmpeg: unpacked(process.env.AVE_FFMPEG_PATH || (ffmpegStatic as unknown as string)),
    ffprobe: unpacked(process.env.AVE_FFPROBE_PATH || ffprobeStatic.path),
    whisper: whisperPath(),
  };
}

export function whisperAvailable(): boolean {
  return existsSync(toolPaths().whisper);
}

export const dataDir = () => app.getPath("userData");
export const projectsDir = () => join(dataDir(), "projects");
export const modelsDir = () => join(dataDir(), "models");
export const settingsFile = () => join(dataDir(), "settings.json");
