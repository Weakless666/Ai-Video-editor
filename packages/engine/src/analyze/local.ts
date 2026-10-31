import type { Suggestion, Word } from "../project/types.js";
import { newId } from "../util/id.js";

export interface SilenceOptions {
  /** Gaps longer than this (seconds) are suggested for removal. */
  minGap: number;
  /** Silence kept on each side of a cut so speech doesn't sound clipped. */
  padding: number;
}

export const DEFAULT_SILENCE: SilenceOptions = { minGap: 0.7, padding: 0.15 };

/** Single-word fillers per language (lowercase, no punctuation). */
export const FILLERS: Record<string, string[]> = {
  en: ["um", "umm", "uh", "uhh", "uhm", "erm", "er", "ah", "hmm", "mm"],
  es: ["eh", "em", "este", "mmm", "pues"],
  fr: ["euh", "heu", "bah", "ben", "hum"],
  de: ["äh", "ähm", "öhm", "hm", "halt"],
  pt: ["é", "hum", "tipo", "né"],
  it: ["ehm", "cioè", "eh", "mah"],
  ru: ["эм", "ээ", "ну", "типа", "короче"],
  bg: ["ъъ", "ъм", "ми", "демек", "такова"],
};

/** Multi-word fillers (lowercase word sequences). */
export const FILLER_PHRASES: Record<string, string[][]> = {
  en: [
    ["you", "know"],
    ["i", "mean"],
    ["sort", "of"],
    ["kind", "of"],
  ],
};

export function normalizeWord(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
}

function fmt(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Gaps between words (plus leading/trailing dead air) longer than minGap. */
export function detectSilences(words: Word[], duration: number, opts: SilenceOptions = DEFAULT_SILENCE): Suggestion[] {
  const out: Suggestion[] = [];
  const push = (gapStart: number, gapEnd: number, edge: boolean) => {
    const start = edge && gapStart === 0 ? 0 : gapStart + opts.padding;
    const end = edge && gapEnd === duration ? duration : gapEnd - opts.padding;
    if (gapEnd - gapStart < opts.minGap || end - start < 0.05) return;
    const len = gapEnd - gapStart;
    out.push({
      id: newId("s_"),
      kind: "silence",
      source: "local",
      start,
      end,
      title: `Silence ${len.toFixed(1)}s at ${fmt(gapStart)}`,
      reason: "Long pause with no speech.",
      confidence: Math.min(0.99, 0.85 + len / 20),
      status: "pending",
    });
  };
  if (words.length === 0) return out;
  push(0, words[0].start, true);
  for (let i = 1; i < words.length; i++) push(words[i - 1].end, words[i].start, false);
  push(words[words.length - 1].end, duration, true);
  return out;
}

export function detectFillers(words: Word[], language: string): Suggestion[] {
  const lang = language.slice(0, 2).toLowerCase();
  const single = new Set(FILLERS[lang] ?? []);
  const phrases = FILLER_PHRASES[lang] ?? [];
  const norm = words.map((w) => normalizeWord(w.text));
  const out: Suggestion[] = [];
  const make = (i: number, j: number, conf: number) => {
    const first = words[i];
    const last = words[j];
    const next = words[j + 1];
    // Extend to the next word's start (bounded) so the gap left behind isn't awkward.
    const end = next ? Math.min(next.start, last.end + 0.25) : last.end;
    const text = words
      .slice(i, j + 1)
      .map((w) => w.text.trim())
      .join(" ");
    out.push({
      id: newId("f_"),
      kind: "filler",
      source: "local",
      start: first.start,
      end: Math.max(end, last.end),
      fromWord: first.id,
      toWord: last.id,
      title: `Filler "${text}" at ${fmt(first.start)}`,
      reason: "Filler word.",
      confidence: conf,
      status: "pending",
    });
  };
  for (let i = 0; i < words.length; i++) {
    const phrase = phrases.find((p) => p.every((pw, k) => norm[i + k] === pw));
    if (phrase) {
      make(i, i + phrase.length - 1, 0.55); // phrases are sometimes meaningful → lower confidence
      i += phrase.length - 1;
      continue;
    }
    if (single.has(norm[i])) make(i, i, 0.9);
  }
  return out;
}

/** Runs all free analyses. High-confidence ones are what "Auto-clean" applies. */
export function analyzeLocal(words: Word[], duration: number, language: string, silence = DEFAULT_SILENCE): Suggestion[] {
  return [...detectSilences(words, duration, silence), ...detectFillers(words, language)].sort((a, b) => a.start - b.start);
}

/** Threshold used by the one-click Auto-clean button. */
export const AUTO_CLEAN_MIN_CONFIDENCE = 0.8;
