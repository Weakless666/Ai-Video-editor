import type { Edl, Word } from "../project/types.js";
import { isRemoved } from "../edl/edl.js";

function clock(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/**
 * Transcript as `[w<id>]word` tokens, one line per ~sentence, prefixed with an
 * approximate clock for orientation. Words already cut are omitted so Claude
 * doesn't re-suggest them; IDs stay the original ones.
 */
export function formatTranscript(words: Word[], edl: Edl): string {
  const lines: string[] = [];
  let line: string[] = [];
  let lineStart = 0;
  for (const w of words) {
    if (isRemoved(w, edl)) continue;
    if (!line.length) lineStart = w.start;
    line.push(`[w${w.id}]${w.text.trim()}`);
    if (/[.!?…]$/.test(w.text.trim()) || line.length >= 30) {
      lines.push(`(${clock(lineStart)}) ${line.join(" ")}`);
      line = [];
    }
  }
  if (line.length) lines.push(`(${clock(lineStart)}) ${line.join(" ")}`);
  return lines.join("\n");
}

export const SYSTEM_PROMPT = `You are a senior video editor helping a creator tighten a talking-head video (YouTube, podcast, course lesson).

You receive the transcript as tokens like [w123]word. Each number is a word ID. Text in (m:ss) is only an approximate clock for orientation.

Rules you must follow:
- Refer to positions ONLY by word IDs that appear in the transcript. Never output timestamps. Never invent IDs.
- An edit removes every word from from_word to to_word inclusive. from_word must be <= to_word.
- Edits must not overlap each other.
- Silences and simple filler words (um, uh) are already handled by another tool — do not suggest those.
- Be conservative: only suggest cuts that clearly improve the video. Prefer fewer, high-quality edits over many marginal ones. Never cut content that the rest of the video depends on.
- confidence is a number from 0 to 1 that reflects how sure you are the cut improves the video.
- Write titles and reasons in the same language as the transcript. Keep reasons to one sentence, addressed to the creator.`;

export const ANALYZE_INSTRUCTIONS = `Analyze this transcript and return:

1. edits — cut suggestions of these kinds:
   - bad_take: the speaker restarts or repeats a sentence; cut the failed attempt(s) and keep the final, best take.
   - tangent: a section that drifts off-topic and adds little.
   - redundant: a point made again without adding anything new.
   - hook: if the real topic starts late, cut the slow intro so the video opens strongly (at most one hook edit).
2. chapters — YouTube chapters. The first chapter must start at the first word. Only add chapters when the video is longer than about 3 minutes and has distinct sections; each chapter should be at least ~30 seconds long. Short titles (2–6 words).
3. publish — 3 title options (under 70 characters), a description of 2–4 short paragraphs (no chapter list; that is added automatically), and 8–15 tags.
4. transcript_fixes — likely transcription mistakes (misheard names, brands, technical terms), as word_id + replacement. Only fix clear errors.
5. summary — two sentences describing the video and the overall editing recommendation.`;

export function askInstructions(question: string): string {
  return `The creator asks: """${question}"""

If the request is about removing or trimming content, return matching edits (kind "custom", or a more specific kind if it fits) and a one-sentence answer describing what you found. If nothing matches, return no edits and say so. If it is a question, answer it briefly in "answer" and return edits only if they directly help.`;
}
