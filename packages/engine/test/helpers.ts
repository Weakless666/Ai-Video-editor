import type { Word } from "../src/project/types.js";

/** Build words from "text@start-end" tokens, e.g. "Hello@0-0.4". */
export function words(spec: string): Word[] {
  return spec
    .trim()
    .split(/\s+/)
    .map((tok, id) => {
      const [text, times] = tok.split("@");
      const [s, e] = times.split("-").map(Number);
      return { id, text, start: s, end: e };
    });
}
