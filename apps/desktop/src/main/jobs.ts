import { BrowserWindow } from "electron";
import { CancelledError, newId } from "@ave/engine";
import type { JobEvent } from "../shared/api";

const running = new Map<string, AbortController>();

function emit(e: JobEvent) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send("job:event", e);
}

export interface JobContext {
  signal: AbortSignal;
  progress(fraction: number | null, stage: string): void;
}

/**
 * Starts work in the background and returns its id immediately; the renderer
 * receives progress / done / error events. Errors are turned into plain text.
 */
export function startJob<T>(work: (ctx: JobContext) => Promise<T>): string {
  const id = newId("j_");
  const ac = new AbortController();
  running.set(id, ac);
  let last = 0;
  const ctx: JobContext = {
    signal: ac.signal,
    progress(fraction, stage) {
      const now = Date.now();
      if (fraction !== null && fraction < 1 && now - last < 100) return; // throttle
      last = now;
      emit({ id, type: "progress", progress: fraction, stage });
    },
  };
  // Defer so the renderer has the id before the first event.
  setTimeout(() => {
    work(ctx)
      .then((result) => emit({ id, type: "done", result }))
      .catch((err: unknown) => {
        const cancelled = err instanceof CancelledError || ac.signal.aborted;
        const msg = cancelled ? "Cancelled" : err instanceof Error ? err.message : String(err);
        if (!cancelled) console.error(`[job ${id}]`, err);
        emit({ id, type: "error", error: msg, cancelled });
      })
      .finally(() => running.delete(id));
  }, 0);
  return id;
}

export function cancelJob(id: string) {
  running.get(id)?.abort();
}
