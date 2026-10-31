import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseWhisperJson, parseWhisperProgress } from "../src/transcribe/whisper.js";

describe("parseWhisperJson", () => {
  const json = JSON.parse(readFileSync(join(__dirname, "fixtures/whisper-word.json"), "utf8"));
  const t = parseWhisperJson(json, 10);

  it("produces words with ids, attaching punctuation and sub-words", () => {
    expect(t.language).toBe("en");
    expect(t.words.map((w) => w.text)).toEqual(["So", "um,", "today", "we", "don't", "stop.", "Next", "part"]);
    expect(t.words.map((w) => w.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it("drops non-speech markers", () => {
    expect(t.words.some((w) => w.text.includes("BLANK"))).toBe(false);
  });
  it("keeps times monotonic and within duration", () => {
    expect(t.words[4]).toMatchObject({ start: 1.2, end: 1.52 });
    expect(t.words[7].start).toBeGreaterThanOrEqual(t.words[6].end);
    expect(t.words[7].end).toBe(10);
  });
});

describe("parseWhisperProgress", () => {
  it("reads progress lines", () => {
    expect(parseWhisperProgress("whisper_print_progress_callback: progress =  45%")).toBe(0.45);
    expect(parseWhisperProgress("main: processing")).toBeNull();
  });
});
