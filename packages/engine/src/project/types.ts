import { z } from "zod";

/** Seconds-based half-open-ish time range [start, end). */
export const TimeRangeSchema = z.object({
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
});
export type TimeRange = z.infer<typeof TimeRangeSchema>;

export const MediaInfoSchema = z.object({
  path: z.string(),
  duration: z.number().positive(),
  hasVideo: z.boolean(),
  hasAudio: z.boolean(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  fps: z.number().nonnegative(),
});
export type MediaInfo = z.infer<typeof MediaInfoSchema>;

export const WordSchema = z.object({
  id: z.number().int().nonnegative(),
  text: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
});
export type Word = z.infer<typeof WordSchema>;

export const TranscriptSchema = z.object({
  language: z.string(),
  words: z.array(WordSchema),
});
export type Transcript = z.infer<typeof TranscriptSchema>;

export const CutOriginSchema = z.enum(["suggestion", "manual"]);
export const CutSchema = TimeRangeSchema.extend({
  id: z.string(),
  origin: CutOriginSchema,
  /** Suggestion that produced this cut, if any. */
  suggestionId: z.string().optional(),
});
export type Cut = z.infer<typeof CutSchema>;

export const EdlSchema = z.object({ cuts: z.array(CutSchema) });
export type Edl = z.infer<typeof EdlSchema>;

export const SuggestionKindSchema = z.enum([
  "silence",
  "filler",
  "bad_take",
  "tangent",
  "hook",
  "redundant",
  "custom",
]);
export type SuggestionKind = z.infer<typeof SuggestionKindSchema>;

export const SuggestionSchema = TimeRangeSchema.extend({
  id: z.string(),
  kind: SuggestionKindSchema,
  source: z.enum(["local", "claude"]),
  fromWord: z.number().int().optional(),
  toWord: z.number().int().optional(),
  title: z.string(),
  reason: z.string(),
  confidence: z.number().min(0).max(1),
  status: z.enum(["pending", "applied", "skipped"]),
});
export type Suggestion = z.infer<typeof SuggestionSchema>;

export const ChapterSchema = z.object({ start: z.number().nonnegative(), title: z.string() });
export type Chapter = z.infer<typeof ChapterSchema>;

export const PublishSchema = z.object({
  titles: z.array(z.string()),
  description: z.string(),
  tags: z.array(z.string()),
});
export type Publish = z.infer<typeof PublishSchema>;

export const CaptionStyleSchema = z.enum(["clean", "bold", "karaoke", "minimal"]);
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const CaptionSettingsSchema = z.object({
  style: CaptionStyleSchema,
  position: z.enum(["bottom", "middle", "top"]),
  size: z.enum(["small", "medium", "large"]),
});
export type CaptionSettings = z.infer<typeof CaptionSettingsSchema>;

export const PROJECT_VERSION = 1;

export const ProjectSchema = z.object({
  version: z.literal(PROJECT_VERSION),
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  media: MediaInfoSchema,
  transcript: TranscriptSchema.nullable(),
  edl: EdlSchema,
  suggestions: z.array(SuggestionSchema),
  chapters: z.array(ChapterSchema),
  publish: PublishSchema.nullable(),
  captions: CaptionSettingsSchema,
  summary: z.string().nullable().default(null),
  /** Claude's suggested transcript corrections, pending review. */
  fixes: z.array(z.object({ wordId: z.number().int(), replacement: z.string() })).default([]),
});
export type Project = z.infer<typeof ProjectSchema>;
