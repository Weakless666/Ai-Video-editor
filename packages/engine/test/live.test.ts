/**
 * Live check against the real Claude API. Skipped unless ANTHROPIC_API_KEY is set.
 *   ANTHROPIC_API_KEY=sk-ant-... npm test -- live
 * Costs well under $0.01.
 */
import { describe, expect, it } from "vitest";
import { ClaudeEditor, createAnthropic } from "../src/ai/client.js";
import { emptyEdl } from "../src/edl/edl.js";
import { words } from "./helpers.js";

const key = process.env.ANTHROPIC_API_KEY;

describe.skipIf(!key)("live Claude API", () => {
  const w = words(
    "Hi@0-0.3 everyone,@0.3-0.7 welcome@0.8-1.2 back.@1.2-1.6 Today@2-2.3 we@2.3-2.4 talk@2.4-2.7 about@2.7-3 the@3-3.1 the@3.5-3.6 " +
      "about@4-4.2 the@4.2-4.3 three@4.3-4.6 rules@4.6-5 of@5-5.1 editing.@5.1-5.6 Rule@6-6.3 one:@6.3-6.6 cut@6.6-6.9 pauses.@6.9-7.4",
  );
  const editor = () => new ClaudeEditor(createAnthropic(key!));

  it("accepts the key", async () => {
    await editor().testKey();
  });

  it("estimates and analyzes with structured output", async () => {
    const e = await editor().estimate(w, emptyEdl());
    expect(e.inputTokens).toBeGreaterThan(100);
    const r = await editor().analyze(w, emptyEdl(), 8);
    expect(typeof r.summary).toBe("string");
    expect(r.publish.titles.length).toBeGreaterThan(0);
    for (const s of r.suggestions) expect(s.end).toBeGreaterThan(s.start);
    console.log(
      JSON.stringify({ suggestions: r.suggestions.map((s) => [s.kind, s.fromWord, s.toWord, s.title]), rejected: r.rejected, cost: r.usage.costUsd }, null, 2),
    );
  }, 180_000);
});
