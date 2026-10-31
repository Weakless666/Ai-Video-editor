import type { Chapter, Suggestion, Word } from "../project/types.js";
import type { ClaudeChapter, ClaudeEdit, ClaudeFix } from "./schemas.js";
import { newId } from "../util/id.js";

export interface Rejected {
  item: unknown;
  reason: string;
}

/** A single AI cut may never remove more than this share of the video. */
export const MAX_CUT_SHARE = 0.4;
/** YouTube requires chapters to be at least 10 s long. */
export const MIN_CHAPTER_GAP = 10;

function indexWords(words: Word[]): Map<number, number> {
  const m = new Map<number, number>();
  words.forEach((w, i) => m.set(w.id, i));
  return m;
}

/**
 * Convert Claude's word-ID edits into time-based suggestions. Anything that
 * references unknown IDs, is reversed, too large, or overlaps an earlier
 * accepted edit is rejected — never silently "fixed".
 */
export function validateEdits(edits: ClaudeEdit[], words: Word[], duration: number): { suggestions: Suggestion[]; rejected: Rejected[] } {
  const idx = indexWords(words);
  const suggestions: Suggestion[] = [];
  const rejected: Rejected[] = [];
  for (const e of edits) {
    const i = idx.get(e.from_word);
    const j = idx.get(e.to_word);
    if (i === undefined || j === undefined) {
      rejected.push({ item: e, reason: "unknown word id" });
      continue;
    }
    if (i > j) {
      rejected.push({ item: e, reason: "from_word after to_word" });
      continue;
    }
    const first = words[i];
    const last = words[j];
    const next = words[j + 1];
    const start = first.start;
    const end = Math.max(last.end, next ? Math.min(next.start, last.end + 0.3) : last.end);
    if (end - start > duration * MAX_CUT_SHARE) {
      rejected.push({ item: e, reason: "cut too large" });
      continue;
    }
    if (suggestions.some((s) => start < s.end && end > s.start)) {
      rejected.push({ item: e, reason: "overlaps another edit" });
      continue;
    }
    const conf = Number.isFinite(e.confidence) ? Math.min(1, Math.max(0, e.confidence)) : 0.5;
    suggestions.push({
      id: newId("a_"),
      kind: e.kind,
      source: "claude",
      start,
      end,
      fromWord: first.id,
      toWord: last.id,
      title: e.title.trim() || e.kind,
      reason: e.reason.trim(),
      confidence: conf,
      status: "pending",
    });
  }
  suggestions.sort((a, b) => a.start - b.start);
  return { suggestions, rejected };
}

export function validateChapters(chapters: ClaudeChapter[], words: Word[]): Chapter[] {
  const idx = indexWords(words);
  const valid = chapters
    .filter((c) => idx.has(c.start_word) && c.title.trim())
    .map((c) => ({ start: words[idx.get(c.start_word)!].start, title: c.title.trim() }))
    .sort((a, b) => a.start - b.start);
  const out: Chapter[] = [];
  for (const c of valid) {
    const prev = out[out.length - 1];
    if (prev && c.start - prev.start < MIN_CHAPTER_GAP) continue;
    out.push(c);
  }
  if (out.length) out[0] = { ...out[0], start: 0 };
  return out.length >= 2 ? out : []; // a single chapter is useless on YouTube
}

export function validateFixes(fixes: ClaudeFix[], words: Word[]): ClaudeFix[] {
  const idx = indexWords(words);
  return fixes.filter((f) => {
    const r = f.replacement.trim();
    return idx.has(f.word_id) && r.length > 0 && r.length <= 40 && !/\s{2,}/.test(r);
  });
}
