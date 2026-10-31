import { app } from "electron";
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Plain-text log in <userData>/logs/main.log so students can send it to support
 * (Help → Open Logs Folder). Rotates at 5 MB. Never logs API keys.
 */
const MAX = 5 * 1024 * 1024;
let file: string | null = null;

export const logsDir = () => join(app.getPath("userData"), "logs");

function target(): string {
  if (!file) {
    mkdirSync(logsDir(), { recursive: true });
    file = join(logsDir(), "main.log");
  }
  return file;
}

const redact = (s: string) => s.replace(/sk-ant-[A-Za-z0-9_-]+/g, "sk-ant-***");

export function log(level: "info" | "warn" | "error", ...parts: unknown[]) {
  const text = parts.map((p) => (p instanceof Error ? `${p.message}\n${p.stack ?? ""}` : typeof p === "string" ? p : JSON.stringify(p))).join(" ");
  const line = `${new Date().toISOString()} [${level}] ${redact(text)}\n`;
  try {
    const f = target();
    if (existsSync(f) && statSync(f).size > MAX) renameSync(f, f + ".old");
    appendFileSync(f, line);
  } catch {
    /* logging must never crash the app */
  }
}

export function installLogging() {
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = (...a: unknown[]) => {
    log("error", ...a);
    origError(...a);
  };
  console.warn = (...a: unknown[]) => {
    log("warn", ...a);
    origWarn(...a);
  };
  process.on("uncaughtException", (e) => log("error", "uncaughtException", e));
  process.on("unhandledRejection", (e) => log("error", "unhandledRejection", e));
  log("info", `App start v${app.getVersion()} electron ${process.versions.electron} ${process.platform}-${process.arch}`);
}
