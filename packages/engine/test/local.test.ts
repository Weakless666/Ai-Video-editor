import { describe, expect, it } from "vitest";
import { detectFillers, detectSilences, AUTO_CLEAN_MIN_CONFIDENCE } from "../src/analyze/local.js";
import { words } from "./helpers.js";

describe("detectSilences", () => {
  const w = words("Hello@1-1.4 world.@1.5-2 Next@4-4.5 part@4.6-5");
  it("finds leading, middle and trailing gaps with padding", () => {
    const s = detectSilences(w, 8, { minGap: 0.7, padding: 0.15 });
    expect(s.map((x) => [x.start, +x.end.toFixed(2)])).toEqual([
      [0, 0.85], // leading: cut from 0, keep padding before speech
      [2.15, 3.85],
      [5.15, 8], // trailing: cut to end
    ]);
    expect(s.every((x) => x.confidence >= AUTO_CLEAN_MIN_CONFIDENCE)).toBe(true);
  });
  it("ignores short pauses", () => {
    expect(detectSilences(words("a@0-1 b@1.3-2"), 2, { minGap: 0.7, padding: 0.15 })).toEqual([]);
  });
});

describe("detectFillers", () => {
  it("finds single fillers ignoring case/punctuation", () => {
    const w = words("So@0-0.2 Um,@0.3-0.6 this@0.8-1 is@1-1.2 uh@1.3-1.5 great@1.6-2");
    const f = detectFillers(w, "en");
    expect(f.map((x) => [x.fromWord, x.toWord])).toEqual([
      [1, 1],
      [4, 4],
    ]);
    // extends to next word start, bounded
    expect(f[0].end).toBeCloseTo(0.8);
    expect(f[0].confidence).toBeGreaterThanOrEqual(AUTO_CLEAN_MIN_CONFIDENCE);
  });
  it("finds phrases with low confidence (not auto-applied)", () => {
    const f = detectFillers(words("you@0-0.2 know@0.2-0.4 it@0.5-0.6"), "en");
    expect(f).toHaveLength(1);
    expect([f[0].fromWord, f[0].toWord]).toEqual([0, 1]);
    expect(f[0].confidence).toBeLessThan(AUTO_CLEAN_MIN_CONFIDENCE);
  });
  it("uses language-specific lists", () => {
    expect(detectFillers(words("euh@0-0.3 bonjour@0.4-1"), "fr")).toHaveLength(1);
    expect(detectFillers(words("euh@0-0.3 hello@0.4-1"), "en")).toHaveLength(0);
  });
});
