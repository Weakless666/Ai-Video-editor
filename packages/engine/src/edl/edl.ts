import type { Cut, Edl, Suggestion, TimeRange } from "../project/types.js";
import { newId } from "../util/id.js";

/** Ranges shorter than this are treated as empty (avoids 1-frame slivers). */
export const MIN_RANGE = 0.01;

export function emptyEdl(): Edl {
  return { cuts: [] };
}

/** Sort + merge overlapping/touching ranges, clamped to [0, duration]. */
export function mergeRanges(ranges: TimeRange[], duration = Infinity): TimeRange[] {
  const clamped = ranges
    .map((r) => ({ start: Math.max(0, Math.min(r.start, duration)), end: Math.max(0, Math.min(r.end, duration)) }))
    .filter((r) => r.end - r.start >= MIN_RANGE)
    .sort((a, b) => a.start - b.start);
  const out: TimeRange[] = [];
  for (const r of clamped) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + 1e-6) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/** The parts of the source that survive the edit, in order. */
export function keepSegments(edl: Edl, duration: number): TimeRange[] {
  const cuts = mergeRanges(edl.cuts, duration);
  const keep: TimeRange[] = [];
  let cursor = 0;
  for (const c of cuts) {
    if (c.start - cursor >= MIN_RANGE) keep.push({ start: cursor, end: c.start });
    cursor = c.end;
  }
  if (duration - cursor >= MIN_RANGE) keep.push({ start: cursor, end: duration });
  return keep;
}

export function outputDuration(edl: Edl, duration: number): number {
  return keepSegments(edl, duration).reduce((s, r) => s + (r.end - r.start), 0);
}

/** Map a source time to output time; returns null if the time is inside a cut. */
export function sourceToOutput(t: number, segments: TimeRange[]): number | null {
  let offset = 0;
  for (const s of segments) {
    if (t >= s.start && t < s.end) return offset + (t - s.start);
    offset += s.end - s.start;
  }
  return null;
}

/** If t is inside a cut, the source time where playback should resume; else null. */
export function skipTarget(t: number, edl: Edl, duration: number): number | null {
  for (const c of mergeRanges(edl.cuts, duration)) {
    if (t >= c.start && t < c.end) return c.end;
  }
  return null;
}

export function isRemoved(range: TimeRange, edl: Edl): boolean {
  const mid = (range.start + range.end) / 2;
  return edl.cuts.some((c) => mid >= c.start && mid < c.end);
}

export function addCut(edl: Edl, range: TimeRange, origin: Cut["origin"], suggestionId?: string): Edl {
  if (range.end - range.start < MIN_RANGE) return edl;
  const cut: Cut = { id: newId("c_"), start: range.start, end: range.end, origin, suggestionId };
  return { cuts: [...edl.cuts, cut] };
}

/** Remove every cut overlapping the range (used to "restore" words). */
export function restoreRange(edl: Edl, range: TimeRange): Edl {
  const cuts: Cut[] = [];
  for (const c of edl.cuts) {
    if (c.end <= range.start || c.start >= range.end) {
      cuts.push(c);
      continue;
    }
    // keep the non-overlapping remainders
    if (c.start < range.start) cuts.push({ ...c, id: newId("c_"), end: range.start });
    if (c.end > range.end) cuts.push({ ...c, id: newId("c_"), start: range.end });
  }
  return { cuts };
}

export function removeCutsForSuggestion(edl: Edl, suggestionId: string): Edl {
  return { cuts: edl.cuts.filter((c) => c.suggestionId !== suggestionId) };
}

export function applySuggestion(edl: Edl, s: Suggestion): Edl {
  return addCut(edl, { start: s.start, end: s.end }, "suggestion", s.id);
}
