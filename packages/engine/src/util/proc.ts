import { spawn } from "node:child_process";

export interface RunOptions {
  cwd?: string;
  signal?: AbortSignal;
  onStdoutLine?: (line: string) => void;
  onStderrLine?: (line: string) => void;
  /** Collect stdout as a Buffer instead of text (for raw PCM). */
  binaryStdout?: boolean;
}

export interface RunResult {
  stdout: string;
  stdoutBuffer: Buffer;
  stderr: string;
}

export class ProcessError extends Error {
  constructor(
    message: string,
    readonly code: number | null,
    readonly stderr: string,
  ) {
    super(message);
    this.name = "ProcessError";
  }
}

export class CancelledError extends Error {
  constructor() {
    super("Cancelled");
    this.name = "CancelledError";
  }
}

function lineSplitter(cb?: (line: string) => void) {
  let buf = "";
  return {
    push(chunk: string) {
      if (!cb) return;
      buf += chunk;
      const parts = buf.split(/\r?\n|\r/);
      buf = parts.pop() ?? "";
      for (const p of parts) if (p) cb(p);
    },
    end() {
      if (cb && buf) cb(buf);
    },
  };
}

/** Spawn a binary (no shell — arguments are never interpreted). */
export function run(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new CancelledError());
    const child = spawn(cmd, args, { cwd: opts.cwd, windowsHide: true });
    const out: Buffer[] = [];
    let stderr = "";
    const so = lineSplitter(opts.onStdoutLine);
    const se = lineSplitter(opts.onStderrLine);
    const onAbort = () => child.kill("SIGKILL");
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", (d: Buffer) => {
      out.push(d);
      if (!opts.binaryStdout) so.push(d.toString("utf8"));
    });
    child.stderr.on("data", (d: Buffer) => {
      const s = d.toString("utf8");
      stderr += s;
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
      se.push(s);
    });
    child.on("error", (e) => {
      opts.signal?.removeEventListener("abort", onAbort);
      reject(new ProcessError(`Could not start ${cmd}: ${e.message}`, null, ""));
    });
    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", onAbort);
      so.end();
      se.end();
      if (opts.signal?.aborted) return reject(new CancelledError());
      const buf = Buffer.concat(out);
      if (code !== 0) {
        const tail = stderr.trim().split("\n").slice(-6).join("\n");
        return reject(new ProcessError(`${cmd} exited with code ${code}\n${tail}`, code, stderr));
      }
      resolve({ stdout: opts.binaryStdout ? "" : buf.toString("utf8"), stdoutBuffer: buf, stderr });
    });
  });
}
