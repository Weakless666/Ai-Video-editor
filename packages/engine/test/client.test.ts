import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { ClaudeEditor, ClaudeError, toClaudeError, type AnthropicLike } from "../src/ai/client.js";
import { emptyEdl } from "../src/edl/edl.js";
import type { AnalysisOutput } from "../src/ai/schemas.js";
import { words } from "./helpers.js";

const w = words("So@0-1 the@1-2 the@2-3 thing@3-4 is.@4-5 Great@40-41 stuff.@41-42 More@80-81 here.@81-82");

function fake(parsed: unknown, stop = "end_turn", capture: { params?: any } = {}): AnthropicLike {
  return {
    beta: {
      messages: {
        parse: async (params: any) => {
          capture.params = params;
          return {
            stop_reason: stop,
            parsed_output: parsed,
            usage: { input_tokens: 1000, output_tokens: 500, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
          };
        },
        countTokens: async () => ({ input_tokens: 12000 }),
      },
    },
    models: { retrieve: async () => ({}) },
  } as unknown as AnthropicLike;
}

const output: AnalysisOutput = {
  summary: "A short test.",
  edits: [
    { kind: "bad_take", from_word: 1, to_word: 1, title: "Repeated 'the'", reason: "Stutter.", confidence: 0.9 },
    { kind: "tangent", from_word: 5, to_word: 4242, title: "Ghost", reason: "Hallucinated.", confidence: 0.9 },
  ],
  chapters: [
    { start_word: 0, title: "Intro" },
    { start_word: 7, title: "More" },
  ],
  publish: { titles: [" Title A ", ""], description: "Desc", tags: ["a", "a", "b"] },
  transcript_fixes: [{ word_id: 3, replacement: "Thing" }],
};

describe("ClaudeEditor.analyze", () => {
  it("sends word-id transcript with caching, fallbacks and structured output", async () => {
    const cap: { params?: any } = {};
    await new ClaudeEditor(fake(output, "end_turn", cap)).analyze(w, emptyEdl(), 90);
    const p = cap.params;
    expect(p.model).toBe("claude-sonnet-5-5");
    expect(p.fallbacks).toBe("default");
    expect(p.betas).toContain("server-side-fallback-2026-07-01");
    expect(p.output_config.format).toBeTruthy();
    expect(p.messages[0].content[0].text).toContain("[w0]So [w1]the");
    expect(p.messages[0].content[0].cache_control).toEqual({ type: "ephemeral" });
  });

  it("uses Opus in high-quality mode", async () => {
    const cap: { params?: any } = {};
    await new ClaudeEditor(fake(output, "end_turn", cap), "high").analyze(w, emptyEdl(), 90);
    expect(cap.params.model).toBe("claude-opus-5-5");
  });

  it("validates output: drops hallucinated edits, cleans publish data", async () => {
    const r = await new ClaudeEditor(fake(output)).analyze(w, emptyEdl(), 90);
    expect(r.suggestions).toHaveLength(1);
    expect(r.suggestions[0]).toMatchObject({ kind: "bad_take", start: 1, fromWord: 1 });
    expect(r.rejected).toHaveLength(1);
    expect(r.chapters).toEqual([
      { start: 0, title: "Intro" },
      { start: 80, title: "More" },
    ]);
    expect(r.publish).toEqual({ titles: ["Title A"], description: "Desc", tags: ["a", "b"] });
    expect(r.fixes).toEqual([{ word_id: 3, replacement: "Thing" }]);
    expect(r.usage.costUsd).toBeCloseTo((1000 * 2 + 500 * 10) / 1e6);
  });

  it("refusal and truncation become friendly errors, nothing applied", async () => {
    await expect(new ClaudeEditor(fake(null, "refusal")).analyze(w, emptyEdl(), 90)).rejects.toMatchObject({ kind: "refusal" });
    await expect(new ClaudeEditor(fake(null, "max_tokens")).analyze(w, emptyEdl(), 90)).rejects.toMatchObject({ kind: "truncated" });
  });
});

describe("ClaudeEditor misc", () => {
  it("estimates cost from token count", async () => {
    const e = await new ClaudeEditor(fake(output)).estimate(w, emptyEdl());
    expect(e.inputTokens).toBe(12000);
    expect(e.costUsd).toBeCloseTo((12000 * 2 + 3000 * 10) / 1e6);
  });
  it("ask rejects empty questions", async () => {
    await expect(new ClaudeEditor(fake(output)).ask("  ", w, emptyEdl(), 90)).rejects.toBeInstanceOf(ClaudeError);
  });
  it("maps SDK errors to friendly kinds", () => {
    const auth = new Anthropic.AuthenticationError(401, undefined, "bad key", new Headers());
    expect(toClaudeError(auth).kind).toBe("auth");
    const rate = new Anthropic.RateLimitError(429, undefined, "slow down", new Headers());
    expect(toClaudeError(rate).kind).toBe("rate");
    expect(toClaudeError(new Anthropic.APIConnectionError({ message: "x" })).kind).toBe("network");
  });
});
