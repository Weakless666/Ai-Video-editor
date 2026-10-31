import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import type { Chapter, Edl, Suggestion, Word } from "../project/types.js";
import { AnalysisOutputSchema, AskOutputSchema, type ClaudeFix } from "./schemas.js";
import { ANALYZE_INSTRUCTIONS, SYSTEM_PROMPT, askInstructions, formatTranscript } from "./prompts.js";
import { validateChapters, validateEdits, validateFixes, type Rejected } from "./validate.js";

export type AiQuality = "standard" | "high";
export const AI_MODELS: Record<AiQuality, { id: string; label: string; inputPerM: number; outputPerM: number }> = {
  standard: { id: "claude-sonnet-5-5", label: "Standard (Sonnet 5.5)", inputPerM: 2, outputPerM: 10 },
  high: { id: "claude-opus-5-5", label: "High quality (Opus 5.5)", inputPerM: 4, outputPerM: 20 },
};

/** Typical output size for a full analysis, used for the cost estimate. */
const EXPECTED_OUTPUT_TOKENS = 3000;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export type ClaudeErrorKind = "auth" | "permission" | "rate" | "busy" | "network" | "refusal" | "truncated" | "bad_request" | "unknown";

/** Errors with a student-friendly message. */
export class ClaudeError extends Error {
  constructor(
    readonly kind: ClaudeErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "ClaudeError";
  }
}

export function toClaudeError(e: unknown): ClaudeError {
  if (e instanceof ClaudeError) return e;
  if (e instanceof Anthropic.AuthenticationError)
    return new ClaudeError("auth", "Your Claude API key is invalid or was revoked. Open Settings and paste a new key.");
  if (e instanceof Anthropic.PermissionDeniedError)
    return new ClaudeError("permission", "Your API key doesn't have access to this model. Check your Anthropic Console account.");
  if (e instanceof Anthropic.RateLimitError) return new ClaudeError("rate", "Claude rate limit reached. Wait a minute and try again.");
  if (e instanceof Anthropic.BadRequestError) return new ClaudeError("bad_request", `Claude rejected the request: ${e.message}`);
  if (e instanceof Anthropic.InternalServerError) return new ClaudeError("busy", "Claude is busy right now. Please try again in a moment.");
  if (e instanceof Anthropic.APIConnectionError) return new ClaudeError("network", "Can't reach Claude. Check your internet connection.");
  if (e instanceof Anthropic.APIError) {
    if (e.status && e.status >= 500) return new ClaudeError("busy", "Claude is busy right now. Please try again in a moment.");
    return new ClaudeError("unknown", `Claude error ${e.status ?? ""}: ${e.message}`);
  }
  return new ClaudeError("unknown", e instanceof Error ? e.message : String(e));
}

/** The subset of the SDK we use — lets tests inject a fake. */
export type AnthropicLike = Pick<Anthropic, "beta" | "models">;

export function createAnthropic(apiKey: string): AnthropicLike {
  return new Anthropic({ apiKey, maxRetries: 3, timeout: 10 * 60 * 1000 });
}

export interface AnalyzeResult {
  summary: string;
  suggestions: Suggestion[];
  chapters: Chapter[];
  publish: { titles: string[]; description: string; tags: string[] };
  fixes: ClaudeFix[];
  rejected: Rejected[];
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}

export interface AskResult {
  answer: string;
  suggestions: Suggestion[];
  rejected: Rejected[];
  usage: AnalyzeResult["usage"];
}

function buildMessages(words: Word[], edl: Edl, instructions: string): Anthropic.Beta.BetaMessageParam[] {
  return [
    {
      role: "user",
      content: [
        // Transcript first and cached: repeated "Ask Claude" calls reuse it cheaply.
        { type: "text", text: `<transcript>\n${formatTranscript(words, edl)}\n</transcript>`, cache_control: { type: "ephemeral" } },
        { type: "text", text: instructions },
      ],
    },
  ];
}

function cost(q: AiQuality, inputTokens: number, outputTokens: number): number {
  const m = AI_MODELS[q];
  return (inputTokens * m.inputPerM + outputTokens * m.outputPerM) / 1_000_000;
}

export class ClaudeEditor {
  constructor(
    private readonly client: AnthropicLike,
    private readonly quality: AiQuality = "standard",
  ) {}

  private get model() {
    return AI_MODELS[this.quality].id;
  }

  /** Validates the key without spending tokens. */
  async testKey(): Promise<void> {
    try {
      await this.client.models.retrieve(this.model);
    } catch (e) {
      throw toClaudeError(e);
    }
  }

  async estimate(words: Word[], edl: Edl): Promise<{ inputTokens: number; costUsd: number }> {
    try {
      const r = await this.client.beta.messages.countTokens({
        model: this.model,
        system: SYSTEM_PROMPT,
        messages: buildMessages(words, edl, ANALYZE_INSTRUCTIONS),
      });
      return { inputTokens: r.input_tokens, costUsd: cost(this.quality, r.input_tokens, EXPECTED_OUTPUT_TOKENS) };
    } catch (e) {
      throw toClaudeError(e);
    }
  }

  private async call<S extends z.ZodType>(schema: S, words: Word[], edl: Edl, instructions: string, signal?: AbortSignal) {
    let res;
    try {
      res = await this.client.beta.messages.parse(
        {
          model: this.model,
          max_tokens: 16000,
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
          messages: buildMessages(words, edl, instructions),
          output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
        },
        { signal },
      );
    } catch (e) {
      throw toClaudeError(e);
    }
    if (res.stop_reason === "refusal") throw new ClaudeError("refusal", "Claude declined to analyze this transcript.");
    if (res.stop_reason === "max_tokens")
      throw new ClaudeError("truncated", "Claude's answer was cut off (video too long). Try again or ask a narrower question.");
    if (!res.parsed_output) throw new ClaudeError("unknown", "Claude returned an answer in an unexpected format. Please try again.");
    const u = res.usage;
    const inputTokens = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    // Cache reads are ~10% of input price; writes ~125%. Close enough for a UI estimate.
    const billedInput = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
    return {
      output: res.parsed_output as z.infer<S>,
      usage: { inputTokens, outputTokens: u.output_tokens, costUsd: cost(this.quality, billedInput, u.output_tokens) },
    };
  }

  async analyze(words: Word[], edl: Edl, duration: number, signal?: AbortSignal): Promise<AnalyzeResult> {
    const { output, usage } = await this.call(AnalysisOutputSchema, words, edl, ANALYZE_INSTRUCTIONS, signal);
    const { suggestions, rejected } = validateEdits(output.edits, words, duration);
    return {
      summary: output.summary,
      suggestions,
      chapters: validateChapters(output.chapters, words),
      publish: {
        titles: output.publish.titles
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 5),
        description: output.publish.description.trim(),
        tags: [...new Set(output.publish.tags.map((t) => t.trim()).filter(Boolean))].slice(0, 20),
      },
      fixes: validateFixes(output.transcript_fixes, words),
      rejected,
      usage,
    };
  }

  async ask(question: string, words: Word[], edl: Edl, duration: number, signal?: AbortSignal): Promise<AskResult> {
    const q = question.trim().slice(0, 2000);
    if (!q) throw new ClaudeError("bad_request", "Type a question or instruction first.");
    const { output, usage } = await this.call(AskOutputSchema, words, edl, askInstructions(q), signal);
    const { suggestions, rejected } = validateEdits(output.edits, words, duration);
    return { answer: output.answer, suggestions, rejected, usage };
  }
}
