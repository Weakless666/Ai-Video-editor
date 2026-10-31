import type { Api, JobEvent } from "../../shared/api";

declare global {
  interface Window {
    api: Api;
  }
}

export const api = window.api;

type Listener = (e: JobEvent) => void;
const waiters = new Map<string, Listener>();
const progressListeners = new Set<Listener>();
const early = new Map<string, JobEvent[]>();

api.jobs.onEvent((e) => {
  progressListeners.forEach((l) => l(e));
  const w = waiters.get(e.id);
  if (w) w(e);
  else if (e.type !== "progress") early.set(e.id, [...(early.get(e.id) ?? []), e]);
});

export function onJobEvent(l: Listener): () => void {
  progressListeners.add(l);
  return () => progressListeners.delete(l);
}

export class JobError extends Error {
  constructor(
    message: string,
    readonly cancelled: boolean,
  ) {
    super(message);
  }
}

/** Await the result of a background job started in the main process. */
export function awaitJob<T>(id: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const handle: Listener = (e) => {
      if (e.type === "done") {
        waiters.delete(id);
        resolve(e.result as T);
      } else if (e.type === "error") {
        waiters.delete(id);
        reject(new JobError(e.error, e.cancelled));
      }
    };
    waiters.set(id, handle);
    for (const e of early.get(id) ?? []) handle(e);
    early.delete(id);
  });
}

/** Electron prefixes IPC errors with "Error invoking remote method ...: Error: ". */
export function cleanError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, "");
}
