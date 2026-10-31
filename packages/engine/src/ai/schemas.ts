import { z } from "zod";

/**
 * Shapes Claude must answer with (structured outputs). Kept free of numeric
 * min/max constraints — those are enforced in validate.ts instead.
 */
export const ClaudeEditSchema = z.object({
  kind: z.enum(["bad_take", "tangent", "hook", "redundant", "custom"]),
  from_word: z.number().int(),
  to_word: z.number().int(),
  title: z.string(),
  reason: z.string(),
  confidence: z.number(),
});
export type ClaudeEdit = z.infer<typeof ClaudeEditSchema>;

export const ClaudeChapterSchema = z.object({ start_word: z.number().int(), title: z.string() });
export type ClaudeChapter = z.infer<typeof ClaudeChapterSchema>;

export const ClaudeFixSchema = z.object({ word_id: z.number().int(), replacement: z.string() });
export type ClaudeFix = z.infer<typeof ClaudeFixSchema>;

export const AnalysisOutputSchema = z.object({
  summary: z.string(),
  edits: z.array(ClaudeEditSchema),
  chapters: z.array(ClaudeChapterSchema),
  publish: z.object({
    titles: z.array(z.string()),
    description: z.string(),
    tags: z.array(z.string()),
  }),
  transcript_fixes: z.array(ClaudeFixSchema),
});
export type AnalysisOutput = z.infer<typeof AnalysisOutputSchema>;

export const AskOutputSchema = z.object({
  answer: z.string(),
  edits: z.array(ClaudeEditSchema),
});
export type AskOutput = z.infer<typeof AskOutputSchema>;
