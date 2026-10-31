import { describe, expect, it } from "vitest";
import {
  addCut,
  emptyEdl,
  keepSegments,
  mergeRanges,
  outputDuration,
  restoreRange,
  skipTarget,
  sourceToOutput,
  removeCutsForSuggestion,
} from "../src/edl/edl.js";
import { History } from "../src/edl/history.js";

describe("mergeRanges", () => {
  it("sorts, merges overlaps and touching ranges, clamps", () => {
    expect(
      mergeRanges(
        [
          { start: 5, end: 6 },
          { start: 1, end: 2 },
          { start: 1.5, end: 3 },
          { start: 3, end: 4 },
          { start: 9, end: 20 },
        ],
        10,
      ),
    ).toEqual([
      { start: 1, end: 4 },
      { start: 5, end: 6 },
      { start: 9, end: 10 },
    ]);
  });
  it("drops empty slivers", () => {
    expect(mergeRanges([{ start: 1, end: 1.001 }])).toEqual([]);
  });
});

describe("keepSegments", () => {
  it("is the whole video with no cuts", () => {
    expect(keepSegments(emptyEdl(), 10)).toEqual([{ start: 0, end: 10 }]);
  });
  it("is the complement of cuts", () => {
    let edl = addCut(emptyEdl(), { start: 0, end: 1 }, "manual");
    edl = addCut(edl, { start: 4, end: 5 }, "manual");
    edl = addCut(edl, { start: 4.5, end: 6 }, "manual");
    expect(keepSegments(edl, 10)).toEqual([
      { start: 1, end: 4 },
      { start: 6, end: 10 },
    ]);
    expect(outputDuration(edl, 10)).toBeCloseTo(7);
  });
});

describe("time mapping", () => {
  const edl = addCut(emptyEdl(), { start: 2, end: 4 }, "manual");
  const segs = keepSegments(edl, 10);
  it("maps source → output", () => {
    expect(sourceToOutput(1, segs)).toBe(1);
    expect(sourceToOutput(5, segs)).toBe(3);
    expect(sourceToOutput(3, segs)).toBeNull();
  });
  it("skipTarget jumps over cuts during preview", () => {
    expect(skipTarget(3, edl, 10)).toBe(4);
    expect(skipTarget(5, edl, 10)).toBeNull();
  });
});

describe("restoreRange", () => {
  it("splits a cut when restoring its middle", () => {
    const edl = addCut(emptyEdl(), { start: 0, end: 10 }, "manual");
    const r = restoreRange(edl, { start: 4, end: 6 });
    expect(mergeRanges(r.cuts)).toEqual([
      { start: 0, end: 4 },
      { start: 6, end: 10 },
    ]);
  });
});

describe("removeCutsForSuggestion", () => {
  it("removes only that suggestion's cuts", () => {
    let edl = addCut(emptyEdl(), { start: 0, end: 1 }, "suggestion", "a");
    edl = addCut(edl, { start: 2, end: 3 }, "suggestion", "b");
    expect(removeCutsForSuggestion(edl, "a").cuts.map((c) => c.suggestionId)).toEqual(["b"]);
  });
});

describe("History", () => {
  it("undo/redo", () => {
    const h = new History(1);
    h.push(2);
    h.push(3);
    expect(h.undo()).toBe(2);
    expect(h.undo()).toBe(1);
    expect(h.undo()).toBe(1);
    expect(h.redo()).toBe(2);
    h.push(9);
    expect(h.canRedo).toBe(false);
    expect(h.current).toBe(9);
  });
});
