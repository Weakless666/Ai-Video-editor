import { describe, expect, it } from "vitest";
import { buildLines, retimeWords, toAss, toSrt } from "../src/captions/captions.js";
import { addCut, emptyEdl, keepSegments } from "../src/edl/edl.js";
import { words } from "./helpers.js";

describe("captions", () => {
  const w = words("Hello@0-0.5 um@0.6-0.9 world.@1-1.5 This@2-2.3 is@2.3-2.5 fine@2.5-3");
  const edl = addCut(emptyEdl(), { start: 0.55, end: 0.95 }, "suggestion");
  const segs = keepSegments(edl, 4);

  it("drops cut words and retimes the rest", () => {
    const r = retimeWords(w, segs);
    expect(r.map((x) => x.text)).toEqual(["Hello", "world.", "This", "is", "fine"]);
    expect(r[1].start).toBeCloseTo(0.6); // 1.0 - 0.4 removed
  });

  it("breaks lines at sentence ends and limits", () => {
    const lines = buildLines(retimeWords(w, segs));
    expect(lines.map((l) => l.text)).toEqual(["Hello world.", "This is fine"]);
  });

  it("formats SRT", () => {
    const srt = toSrt(buildLines(retimeWords(w, segs)));
    expect(srt).toContain("1\n00:00:00,000 --> ");
    expect(srt).toContain("Hello world.");
  });

  it("formats ASS with karaoke tags", () => {
    const ass = toAss(buildLines(retimeWords(w, segs)), { style: "karaoke", position: "bottom", size: "medium" }, 1920, 1080);
    expect(ass).toContain("PlayResY: 1080");
    expect(ass).toMatch(/Dialogue: 0,0:00:00\.00,.*\{\\kf\d+\}Hello/);
  });

  it("escapes braces so text can't inject ASS tags", () => {
    const ass = toAss([{ start: 0, end: 1, text: "a {\\b1} b", words: [] }], { style: "clean", position: "top", size: "small" }, 0, 0);
    expect(ass).not.toContain("{\\b1}");
  });
});
