import { createWriteStream } from "node:fs";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type ModelQuality = "fast" | "balanced" | "accurate";

export const MODELS: Record<ModelQuality, { file: string; label: string; sizeMB: number; note: string }> = {
  fast: { file: "ggml-base.bin", label: "Fast", sizeMB: 148, note: "Quick, good for clear audio" },
  balanced: { file: "ggml-small.bin", label: "Balanced", sizeMB: 488, note: "Recommended for most videos" },
  accurate: { file: "ggml-large-v3-turbo-q5_0.bin", label: "Accurate", sizeMB: 574, note: "Best for accents & noisy audio (slower)" },
};

export const MODEL_BASE_URL = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";

export function modelPath(dir: string, q: ModelQuality): string {
  return join(dir, MODELS[q].file);
}

/** ggml model files start with the magic "lmgg" (0x67676d6c little-endian). */
export async function isValidModel(path: string): Promise<boolean> {
  try {
    const st = await stat(path);
    if (st.size < 10_000_000) return false;
    const fh = await open(path, "r");
    try {
      const buf = Buffer.alloc(4);
      await fh.read(buf, 0, 4, 0);
      return buf.toString("latin1") === "lmgg";
    } finally {
      await fh.close();
    }
  } catch {
    return false;
  }
}

export async function downloadModel(
  dir: string,
  q: ModelQuality,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const dest = modelPath(dir, q);
  if (await isValidModel(dest)) return dest;
  await mkdir(dirname(dest), { recursive: true });
  const part = dest + ".part";
  const res = await fetchImpl(MODEL_BASE_URL + MODELS[q].file, { signal });
  if (!res.ok || !res.body) throw new Error(`Model download failed (HTTP ${res.status}). Check your internet connection and try again.`);
  const total = Number(res.headers.get("content-length")) || MODELS[q].sizeMB * 1024 * 1024;
  let done = 0;
  const body = Readable.fromWeb(res.body as never);
  body.on("data", (c: Buffer) => {
    done += c.length;
    onProgress?.(Math.min(0.999, done / total));
  });
  try {
    await pipeline(body, createWriteStream(part), { signal });
  } catch (e) {
    await rm(part, { force: true });
    throw e;
  }
  await rename(part, dest);
  if (!(await isValidModel(dest))) {
    await rm(dest, { force: true });
    throw new Error("The downloaded speech model is damaged. Please try again.");
  }
  onProgress?.(1);
  return dest;
}
