import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CaptionSettings, Edl, MediaInfo, TimeRange, Word } from "../project/types.js";
import { keepSegments } from "../edl/edl.js";
import { buildLines, retimeWords, toAss, toSrt } from "../captions/captions.js";
import { run } from "../util/proc.js";

export type ExportPreset = "youtube1080" | "original" | "podcast";

export const PRESETS: Record<ExportPreset, { label: string; ext: string; audioOnly: boolean }> = {
  youtube1080: { label: "YouTube 1080p (MP4)", ext: "mp4", audioOnly: false },
  original: { label: "Original quality (MP4)", ext: "mp4", audioOnly: false },
  podcast: { label: "Podcast audio (MP3)", ext: "mp3", audioOnly: true },
};

export type CaptionMode = "none" | "burn" | "srt";

const f = (n: number) => n.toFixed(3);
/** Short audio fades at every join prevent audible clicks. */
const FADE = 0.012;

export interface RenderPlan {
  filterScript: string;
  /** ffmpeg args; `{SCRIPT}` is replaced with the filter script path. */
  args: string[];
  duration: number;
}

export function buildRenderPlan(opts: {
  media: MediaInfo;
  segments: TimeRange[];
  preset: ExportPreset;
  burnSubtitles: boolean; // expects "captions.ass" in ffmpeg's cwd
  outPath: string;
}): RenderPlan {
  const { media, segments, preset } = opts;
  if (!segments.length) throw new Error("Everything has been cut — there is nothing left to export.");
  const audioOnly = PRESETS[preset].audioOnly || !media.hasVideo;
  const n = segments.length;
  const lines: string[] = [];
  const vLabels: string[] = [];
  const aLabels: string[] = [];
  if (!audioOnly) lines.push(`[0:v:0]split=${n}${segments.map((_, i) => `[vs${i}]`).join("")}`);
  lines.push(`[0:a:0]asplit=${n}${segments.map((_, i) => `[as${i}]`).join("")}`);
  segments.forEach((s, i) => {
    const d = s.end - s.start;
    if (!audioOnly) {
      lines.push(`[vs${i}]trim=start=${f(s.start)}:end=${f(s.end)},setpts=PTS-STARTPTS[v${i}]`);
      vLabels.push(`[v${i}]`);
    }
    const fade = Math.min(FADE, d / 4);
    lines.push(
      `[as${i}]atrim=start=${f(s.start)}:end=${f(s.end)},asetpts=PTS-STARTPTS,afade=t=in:d=${f(fade)},afade=t=out:st=${f(Math.max(0, d - fade))}:d=${f(fade)}[a${i}]`,
    );
    aLabels.push(`[a${i}]`);
  });
  if (audioOnly) {
    lines.push(`${aLabels.join("")}concat=n=${n}:v=0:a=1[aout]`);
  } else {
    lines.push(`${segments.map((_, i) => vLabels[i] + aLabels[i]).join("")}concat=n=${n}:v=1:a=1[vc][aout]`);
    const post: string[] = [];
    if (preset === "youtube1080" && media.height > 1080) post.push("scale=-2:1080");
    if (opts.burnSubtitles) post.push("subtitles=captions.ass");
    post.push("format=yuv420p");
    lines.push(`[vc]${post.join(",")}[vout]`);
  }
  const args = ["-y", "-hide_banner", "-nostats", "-progress", "pipe:1", "-i", media.path, "-filter_complex_script", "{SCRIPT}"];
  if (audioOnly) {
    args.push("-map", "[aout]", "-c:a", "libmp3lame", "-b:a", "192k");
  } else {
    const crf = preset === "original" ? "18" : "20";
    args.push(
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      crf,
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
    );
    if (media.fps > 0) args.push("-r", String(media.fps));
  }
  args.push(opts.outPath);
  const duration = segments.reduce((s, r) => s + r.end - r.start, 0);
  return { filterScript: lines.join(";\n"), args, duration };
}

/** Parse ffmpeg `-progress` output; returns seconds rendered, or null. */
export function parseProgressLine(line: string): number | null {
  const m = /^out_time_(?:us|ms)=(\d+)/.exec(line.trim());
  return m ? Number(m[1]) / 1_000_000 : null;
}

export interface RenderOptions {
  ffmpeg: string;
  media: MediaInfo;
  edl: Edl;
  words: Word[];
  preset: ExportPreset;
  captions: CaptionMode;
  captionSettings: CaptionSettings;
  outPath: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export async function render(o: RenderOptions): Promise<{ outPath: string; srtPath?: string }> {
  const segments = keepSegments(o.edl, o.media.duration);
  const audioOnly = PRESETS[o.preset].audioOnly || !o.media.hasVideo;
  const burn = o.captions === "burn" && !audioOnly && o.words.length > 0;
  const plan = buildRenderPlan({ media: o.media, segments, preset: o.preset, burnSubtitles: burn, outPath: o.outPath });
  const dir = await mkdtemp(join(tmpdir(), "ave-render-"));
  try {
    const scriptPath = join(dir, "filter.txt");
    await writeFile(scriptPath, plan.filterScript, "utf8");
    const lines = buildLines(retimeWords(o.words, segments));
    if (burn) await writeFile(join(dir, "captions.ass"), toAss(lines, o.captionSettings, o.media.width, o.media.height), "utf8");
    let srtPath: string | undefined;
    if (o.captions === "srt" && lines.length) {
      srtPath = o.outPath.replace(/\.[^.\\/]+$/, "") + ".srt";
      await writeFile(srtPath, toSrt(lines), "utf8");
    }
    const args = plan.args.map((a) => (a === "{SCRIPT}" ? scriptPath : a));
    await run(o.ffmpeg, args, {
      cwd: dir,
      signal: o.signal,
      onStdoutLine: (line) => {
        const t = parseProgressLine(line);
        if (t !== null && plan.duration > 0) o.onProgress?.(Math.min(1, t / plan.duration));
      },
    });
    o.onProgress?.(1);
    return { outPath: o.outPath, srtPath };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
