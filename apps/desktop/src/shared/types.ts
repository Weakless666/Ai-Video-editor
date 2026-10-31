// Type-only re-exports so shared/api.ts stays free of runtime engine imports.
export type { Project, Suggestion, Chapter, Word, Edl, CaptionSettings } from "@ave/engine/core";
export type ModelQualityName = "fast" | "balanced" | "accurate";
export type CaptionModeName = "none" | "burn" | "srt";
export type ExportPresetName = "youtube1080" | "original" | "podcast";
