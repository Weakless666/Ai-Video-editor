/**
 * The ONLY contract between the UI (renderer) and the engine (main process).
 * The API key never crosses this boundary in the renderer → it only goes in.
 */
import type { Project, Suggestion, Chapter, ModelQualityName, CaptionModeName, ExportPresetName } from "./types";

export interface PublicSettings {
  hasApiKey: boolean;
  /** Last 4 chars, for display. */
  apiKeyHint: string | null;
  keyEncrypted: boolean;
  aiQuality: "standard" | "high";
  modelQuality: ModelQualityName;
  language: string; // "auto" or ISO code
  silenceMinGap: number;
  setupDone: boolean;
}
export type EditableSettings = Pick<PublicSettings, "aiQuality" | "modelQuality" | "language" | "silenceMinGap" | "setupDone">;

export interface ProjectSummary {
  dir: string;
  name: string;
  updatedAt: string;
  duration: number;
  thumbUrl: string | null;
  transcribed: boolean;
}

export interface OpenedProject {
  dir: string;
  project: Project;
  peaks: number[];
  peaksPerSecond: number;
  mediaUrl: string;
  /** Thumbnail sprite for the timeline; null until generated (audio projects never have one). */
  filmstrip: FilmstripView | null;
}

export interface FilmstripView {
  url: string;
  count: number;
  interval: number;
  tileWidth: number;
  tileHeight: number;
}

export interface AnalyzeJobResult {
  summary: string;
  suggestions: Suggestion[];
  chapters: Chapter[];
  publish: { titles: string[]; description: string; tags: string[] };
  fixes: { word_id: number; replacement: string }[];
  rejectedCount: number;
  costUsd: number;
}
export interface AskJobResult {
  answer: string;
  suggestions: Suggestion[];
  rejectedCount: number;
  costUsd: number;
}

export type JobEvent =
  | { id: string; type: "progress"; progress: number | null; stage: string }
  | { id: string; type: "done"; result: unknown }
  | { id: string; type: "error"; error: string; cancelled: boolean };

export interface ExportRequest {
  dir: string;
  project: Project;
  preset: ExportPresetName;
  captions: CaptionModeName;
  outPath: string;
}

export type MenuAction =
  | "open-video"
  | "home"
  | "export"
  | "settings"
  | "undo"
  | "redo"
  | "auto-clean"
  | "analyze"
  | "tab-suggestions"
  | "tab-transcript"
  | "tab-captions"
  | "tab-publish"
  | "shortcuts"
  | "about";

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  platform: string;
}

export interface Api {
  platform: string;
  app: {
    info(): Promise<AppInfo>;
    openLogs(): Promise<void>;
    /** Report a renderer error to the log file. */
    logError(message: string): void;
    onMenu(cb: (a: MenuAction) => void): () => void;
    /** Main asks the UI to save before the window closes. */
    onFlushRequest(cb: () => Promise<void>): void;
  };
  settings: {
    get(): Promise<PublicSettings>;
    update(patch: Partial<EditableSettings>): Promise<PublicSettings>;
    /** Saves the key only if Anthropic accepts it. */
    setApiKey(key: string): Promise<{ ok: true; settings: PublicSettings } | { ok: false; error: string }>;
    clearApiKey(): Promise<PublicSettings>;
  };
  models: {
    status(): Promise<Record<ModelQualityName, boolean>>;
    download(q: ModelQualityName): Promise<string>; // job id
  };
  dialog: {
    openVideo(): Promise<string | null>;
    saveExport(defaultName: string, ext: string): Promise<string | null>;
  };
  projects: {
    list(): Promise<ProjectSummary[]>;
    create(videoPath: string): Promise<string>; // job id → OpenedProject
    open(dir: string): Promise<OpenedProject>;
    save(dir: string, project: Project): Promise<void>;
    remove(dir: string): Promise<void>;
    /** Builds the timeline thumbnails for an older project; job id → FilmstripView. */
    filmstrip(dir: string): Promise<string>;
  };
  jobs: {
    transcribe(dir: string): Promise<string>; // → Project["transcript"]
    estimate(project: Project): Promise<{ costUsd: number; inputTokens: number }>;
    analyze(project: Project): Promise<string>; // → AnalyzeJobResult
    ask(project: Project, question: string): Promise<string>; // → AskJobResult
    export(req: ExportRequest): Promise<string>; // → { outPath, srtPath? }
    cancel(id: string): Promise<void>;
    onEvent(cb: (e: JobEvent) => void): () => void;
  };
  shell: {
    showItem(path: string): Promise<void>;
    /** Opens an exported file in the default player (only paths chosen in the export dialog). */
    openPath(path: string): Promise<void>;
    openExternal(url: string): Promise<void>;
  };
  /** Path of a dropped File (Electron webUtils). */
  pathForFile(file: File): string;
}
