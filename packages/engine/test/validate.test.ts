import { describe, expect, it } from "vitest";
import { validateChapters, validateEdits, validateFixes } from "../src/ai/validate.js";
import { formatTranscript } from "../src/ai/prompts.js";
import { addCut, emptyEdl } from "../src/edl/edl.js";
import type { ClaudeEdit } from "../src/ai/schemas.js";
import { words } from "./helpers.js";

const w = words("So@0-1 the@1-2 the@2-3 thing@3-4 is.@4-5 So@10-11 the@11-12 thing@12-13 is@13-14 great.@14-15");
const edit = (from: number, to: number, extra: Partial<ClaudeEdit> = {}): ClaudeEdit => ({
  kind: "bad_take",
  from_word: from,
  to_word: to,
  title: "t",
  reason: "r",
  confidence: 0.8,
  ...extra,
});

describe("validateEdits", () => {
  it("converts word ids to times using Whisper timestamps", () => {
    const { suggestions, rejected } = validateEdits([edit(0, 4)], w, 100);
    expect(rejected).toEqual([]);
    expect(suggestions[0]).toMatchObject({ start: 0, end: 5.3, fromWord: 0, toWord: 4, source: "claude" });
  });
  it("rejects hallucinated ids", () => {
    const r = validateEdits([edit(3, 999), edit(-1, 2)], w, 100);
    expect(r.suggestions).toEqual([]);
    expect(r.rejected.map((x) => x.reason)).toEqual(["unknown word id", "unknown word id"]);
  });
  it("rejects reversed, oversized, and overlapping edits", () => {
    const r = validateEdits([edit(4, 2), edit(0, 9), edit(1, 3), edit(3, 4)], w, 15);
    expect(r.rejected.map((x) => x.reason)).toEqual(["from_word after to_word", "cut too large", "overlaps another edit"]);
    expect(r.suggestions).toHaveLength(1);
  });
  it("clamps confidence", () => {
    expect(validateEdits([edit(0, 0, { confidence: 7 })], w, 100).suggestions[0].confidence).toBe(1);
    expect(validateEdits([edit(0, 0, { confidence: NaN })], w, 100).suggestions[0].confidence).toBe(0.5);
  });
});

describe("validateChapters", () => {
  it("drops bad ids, enforces 10s gaps, forces first to 0", () => {
    const c = validateChapters(
      [
        { start_word: 1, title: "Intro" },
        { start_word: 2, title: "Too close" },
        { start_word: 6, title: "Main" },
        { start_word: 77, title: "Ghost" },
      ],
      w,
    );
    expect(c).toEqual([
      { start: 0, title: "Intro" },
      { start: 11, title: "Main" },
    ]);
  });
  it("returns nothing for a single chapter", () => {
    expect(validateChapters([{ start_word: 0, title: "A" }], w)).toEqual([]);
  });
});

describe("validateFixes", () => {
  it("keeps only valid fixes", () => {
    expect(
      validateFixes(
        [
          { word_id: 3, replacement: "Thing" },
          { word_id: 500, replacement: "x" },
          { word_id: 1, replacement: "   " },
        ],
        w,
      ),
    ).toEqual([{ word_id: 3, replacement: "Thing" }]);
  });
});

describe("formatTranscript", () => {
  it("emits word-id tokens and omits removed words", () => {
    const edl = addCut(emptyEdl(), { start: 1, end: 2 }, "manual");
    const t = formatTranscript(w, edl);
    expect(t.split("\n")[0]).toBe("(0:00) [w0]So [w2]the [w3]thing [w4]is.");
    expect(t).toContain("(0:10) [w5]So");
    expect(t).not.toContain("[w1]");
  });
});
