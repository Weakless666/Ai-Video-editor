import { mkdtemp, readFile, rm } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import type { Transcript, Word } from "../project/types.js";
import { run } from "../util/proc.js";

interface WhisperJson {
  result?: { language?: string };
  transcription?: { offsets?: { from: number; to: number }; text?: string }[];
}

/** Non-speech markers whisper emits, e.g. [BLANK_AUDIO], (music), [_BEG_]. */
const NON_SPEECH = /^\s*[[(].*[\])]\s*$/;

/**
 * Parse whisper.cpp `-oj` output produced with `-ml 1 -sow` (one segment per word).
 * Punctuation-only segments are attached to the previous word.
 */
export function parseWhisperJson(json: WhisperJson, duration: number): Transcript {
  const words: Word[] = [];
  let lastEnd = 0;
  for (const seg of json.transcription ?? []) {
    const raw = seg.text ?? "";
    const text = raw.trim();
    if (!text || NON_SPEECH.test(text)) continue;
    let start = (seg.offsets?.from ?? 0) / 1000;
    let end = (seg.offsets?.to ?? 0) / 1000;
    start = Math.min(Math.max(start, lastEnd), duration);
    end = Math.min(Math.max(end, start), duration);
    const prev = words[words.length - 1];
    if (prev && (/^[^\p{L}\p{N}]+$/u.test(text) || !/^\s/.test(raw))) {
      // punctuation or a sub-word continuation ("don" + "'t")
      prev.text += text;
      prev.end = Math.max(prev.end, end);
      lastEnd = prev.end;
      continue;
    }
    words.push({ id: words.length, text, start, end });
    lastEnd = end;
  }
  return { language: json.result?.language ?? "en", words };
}

export function parseWhisperProgress(line: string): number | null {
  const m = /progress\s*=\s*(\d+)%/.exec(line);
  return m ? Number(m[1]) / 100 : null;
}

export interface TranscribeOptions {
  ffmpeg: string;
  whisper: string;
  modelPath: string;
  input: string;
  duration: number;
  /** ISO code or "auto". */
  language: string;
  onProgress?: (fraction: number, stage: "audio" | "speech") => void;
  signal?: AbortSignal;
}

export async function transcribe(o: TranscribeOptions): Promise<Transcript> {
  const dir = await mkdtemp(join(tmpdir(), "ave-whisper-"));
  try {
    const wav = join(dir, "audio.wav");
    o.onProgress?.(0, "audio");
    await run(o.ffmpeg, ["-y", "-v", "error", "-i", o.input, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav], { signal: o.signal });
    o.onProgress?.(0, "speech");
    const base = join(dir, "out");
    const threads = Math.max(1, Math.min(8, cpus().length - 1));
    await run(
      o.whisper,
      ["-m", o.modelPath, "-f", wav, "-l", o.language || "auto", "-ml", "1", "-sow", "-oj", "-of", base, "-pp", "-t", String(threads)],
      {
        signal: o.signal,
        onStderrLine: (line) => {
          const p = parseWhisperProgress(line);
          if (p !== null) o.onProgress?.(p, "speech");
        },
      },
    );
    const json = JSON.parse(await readFile(base + ".json", "utf8")) as WhisperJson;
    const t = parseWhisperJson(json, o.duration);
    if (!t.words.length) throw new Error("No speech was detected in this video.");
    return t;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
