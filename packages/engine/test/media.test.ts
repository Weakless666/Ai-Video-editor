import { beforeAll, describe, expect, it } from "vitest";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { probe, parseProbe } from "../src/media/probe.js";
import { render, buildRenderPlan, parseProgressLine } from "../src/media/render.js";
import { extractPeaks, computePeaks } from "../src/media/waveform.js";
import { extractFilmstrip, planFilmstrip, TILE_W, TILE_H } from "../src/media/filmstrip.js";
import { addCut, emptyEdl, keepSegments } from "../src/edl/edl.js";
import { run, CancelledError } from "../src/util/proc.js";
import type { MediaInfo } from "../src/project/types.js";
import { words } from "./helpers.js";

const TMP = join(__dirname, ".tmp");
const SRC = join(TMP, "src.mp4");
const FF = "ffmpeg";
const FP = "ffprobe";

function durationOf(file: string): number {
  return Number(execFileSync(FP, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim());
}

beforeAll(async () => {
  await rm(TMP, { recursive: true, force: true });
  await mkdir(TMP, { recursive: true });
  // 10 s, 640x360 @ 25 fps, tone 0–3 s, silence 3–6 s, tone 6–10 s
  await run(FF, [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=640x360:rate=25:duration=10",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=10:sample_rate=48000",
    "-filter_complex",
    "[1:a]volume='if(between(t,3,6),0,1)':eval=frame[a]",
    "-map",
    "0:v",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-c:a",
    "aac",
    "-shortest",
    SRC,
  ]);
}, 60_000);

describe("probe", () => {
  it("reads duration, size, fps, streams", async () => {
    const m = await probe(FP, SRC);
    expect(m.duration).toBeCloseTo(10, 0);
    expect([m.width, m.height, m.fps, m.hasVideo, m.hasAudio]).toEqual([640, 360, 25, true, true]);
  });
  it("rejects files without audio", () => {
    expect(() => parseProbe("x", { streams: [{ codec_type: "video" }], format: { duration: "3" } })).toThrow(/no audio/);
  });
});

describe("waveform", () => {
  it("computes peaks per bucket", () => {
    const b = Buffer.alloc(8);
    b.writeInt16LE(16384, 0);
    b.writeInt16LE(-32768, 6);
    expect(computePeaks(b, 4, 2)).toEqual([0.5, 1]);
  });
  it("shows the silent middle section", async () => {
    const p = await extractPeaks(FF, SRC, 10);
    expect(p.length).toBeGreaterThanOrEqual(99);
    expect(p[45]).toBeLessThan(0.01); // 4.5 s is silent
    expect(p[15]).toBeGreaterThan(0.1); // 1.5 s has tone (lavfi sine amplitude = 1/8)
  });
});

describe("filmstrip", () => {
  it("plans ~1 frame/s, capped for long videos", () => {
    expect(planFilmstrip(10)).toEqual({ count: 10, interval: 1 });
    expect(planFilmstrip(3600).count).toBe(240);
    expect(planFilmstrip(3600).interval).toBe(15);
  });
  it("writes one sprite row of fixed-size tiles", async () => {
    const out = join(TMP, "strip.jpg");
    const f = await extractFilmstrip(FF, SRC, 10, out);
    expect(f).toMatchObject({ file: "strip.jpg", count: 10, tileWidth: TILE_W, tileHeight: TILE_H });
    const dims = execFileSync(FP, ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", out]).toString().trim();
    expect(dims).toBe(`${TILE_W * 10},${TILE_H}`);
  }, 30_000);
  it("still fills the row in keyframe mode when the file has a single keyframe", async () => {
    const out = join(TMP, "strip-long.jpg");
    // pretend it's long → keyframe mode; src.mp4 has exactly one keyframe
    const f = await extractFilmstrip(FF, SRC, 130, out);
    const dims = execFileSync(FP, ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", out]).toString().trim();
    expect(dims).toBe(`${TILE_W * f.count},${TILE_H}`);
  }, 30_000);
});

describe("render", () => {
  const media = (): Promise<MediaInfo> => probe(FP, SRC);

  it("builds a trim/concat graph for each kept segment", async () => {
    const segs = keepSegments(addCut(emptyEdl(), { start: 3, end: 6 }, "manual"), 10);
    const plan = buildRenderPlan({ media: await media(), segments: segs, preset: "youtube1080", burnSubtitles: true, outPath: "o.mp4" });
    expect(plan.filterScript).toContain("trim=start=0.000:end=3.000");
    expect(plan.filterScript).toContain("trim=start=6.000:end=10.000");
    expect(plan.filterScript).toContain("concat=n=2:v=1:a=1");
    expect(plan.filterScript).toContain("subtitles=captions.ass");
    expect(plan.filterScript).not.toContain("scale="); // 360p isn't upscaled
    expect(plan.duration).toBeCloseTo(7);
  });

  it("refuses to export an empty edit", async () => {
    expect(() => buildRenderPlan({ media: { duration: 1 } as MediaInfo, segments: [], preset: "original", burnSubtitles: false, outPath: "x" })).toThrow(
      /nothing left/,
    );
  });

  it("parses progress lines", () => {
    expect(parseProgressLine("out_time_us=2500000")).toBe(2.5);
    expect(parseProgressLine("frame=3")).toBeNull();
  });

  it("renders MP4 with cuts + burned captions; output duration matches the edit", async () => {
    const edl = addCut(addCut(emptyEdl(), { start: 3, end: 6 }, "manual"), { start: 8, end: 9 }, "manual");
    const out = join(TMP, "out.mp4");
    const progress: number[] = [];
    await render({
      ffmpeg: FF,
      media: await media(),
      edl,
      words: words("Hello@0.5-1 world.@1-1.5 Back@6.5-7 again@7-7.5"),
      preset: "youtube1080",
      captions: "burn",
      captionSettings: { style: "bold", position: "bottom", size: "medium" },
      outPath: out,
      onProgress: (p) => progress.push(p),
    });
    expect(Math.abs(durationOf(out) - 6)).toBeLessThan(0.15);
    expect(progress[progress.length - 1]).toBe(1);
  }, 60_000);

  it("renders podcast MP3 and a sidecar SRT", async () => {
    const out = join(TMP, "pod.mp3");
    const r = await render({
      ffmpeg: FF,
      media: await media(),
      edl: addCut(emptyEdl(), { start: 3, end: 6 }, "manual"),
      words: words("Hello@0.5-1 world.@1-1.5 Back@6.5-7"),
      preset: "podcast",
      captions: "srt",
      captionSettings: { style: "clean", position: "bottom", size: "medium" },
      outPath: out,
    });
    expect(Math.abs(durationOf(out) - 7)).toBeLessThan(0.15);
    expect(r.srtPath).toBe(join(TMP, "pod.srt"));
    expect(await readFile(r.srtPath!, "utf8")).toContain("00:00:03,500 --> "); // "Back" moved from 6.5 → 3.5
    expect((await stat(out)).size).toBeGreaterThan(10_000);
  }, 60_000);

  it("can be cancelled", async () => {
    const ac = new AbortController();
    const p = render({
      ffmpeg: FF,
      media: await media(),
      edl: emptyEdl(),
      words: [],
      preset: "original",
      captions: "none",
      captionSettings: { style: "clean", position: "bottom", size: "medium" },
      outPath: join(TMP, "c.mp4"),
      signal: ac.signal,
    });
    setTimeout(() => ac.abort(), 50);
    await expect(p).rejects.toBeInstanceOf(CancelledError);
  }, 30_000);
});
