import { create } from "zustand";
import {
  History,
  addCut,
  analyzeLocal,
  applySuggestion,
  isRemoved,
  removeCutsForSuggestion,
  restoreRange,
  AUTO_CLEAN_MIN_CONFIDENCE,
  type Edl,
  type Project,
  type Suggestion,
  type TimeRange,
} from "@ave/engine/core";
import { api, awaitJob, cleanError, JobError, onJobEvent } from "./api";
import type { AnalyzeJobResult, AskJobResult, FilmstripView, OpenedProject, ProjectSummary, PublicSettings } from "../../shared/api";
import type { CaptionModeName, ExportPresetName, ModelQualityName } from "../../shared/types";
import { money } from "./format";

type Screen = "loading" | "setup" | "home" | "editor";
export type Tab = "suggestions" | "transcript" | "captions" | "publish";
interface Snap {
  edl: Edl;
  suggestions: Suggestion[];
}
export interface JobView {
  id: string;
  label: string;
  stage: string;
  progress: number | null;
  /** Blocking jobs show a full overlay. */
  blocking: boolean;
}
export interface Toast {
  id: number;
  kind: "info" | "error" | "success";
  text: string;
  action?: { label: string; run: () => void };
}

interface State {
  screen: Screen;
  settings: PublicSettings | null;
  modelStatus: Record<ModelQualityName, boolean> | null;
  projects: ProjectSummary[];
  opened: OpenedProject | null;
  project: Project | null;
  history: History<Snap> | null;
  canUndo: boolean;
  canRedo: boolean;
  jobs: Record<string, JobView>;
  toasts: Toast[];
  estimate: number | null;
  askLog: { q: string; a: string; cost: number }[];
  tab: Tab;
  time: number;
  seekReq: { t: number; play: boolean; n: number } | null;
  preview: { skip: TimeRange; stopAt: number } | null;
  /** In/out marks (I / O keys, Shift-drag on the timeline, or a transcript selection). */
  range: { in: number | null; out: number | null };
  /** Preview plays the untouched original instead of the edit. */
  playOriginal: boolean;
  exportState: ExportState;
  selectedSuggestion: string | null;
  dialog: "export" | "settings" | "shortcuts" | "about" | null;
  lastAnalyzeCost: number | null;
  saveState: "saved" | "saving" | "error";
  /** Transcription lifecycle for the open project; drives the empty states. */
  transcription: { state: "idle" | "running" | "failed" | "nospeech"; error?: string };
}

const set = (p: Partial<State> | ((s: State) => Partial<State>)) => useStore.setState(p);
const get = () => useStore.getState();

export const useStore = create<State>(() => ({
  screen: "loading",
  settings: null,
  modelStatus: null,
  projects: [],
  opened: null,
  project: null,
  history: null,
  canUndo: false,
  canRedo: false,
  jobs: {},
  toasts: [],
  estimate: null,
  askLog: [],
  tab: "suggestions",
  time: 0,
  seekReq: null,
  preview: null,
  selectedSuggestion: null,
  dialog: null,
  lastAnalyzeCost: null,
  saveState: "saved",
  transcription: { state: "idle" },
  range: { in: null, out: null },
  playOriginal: false,
  exportState: { phase: "idle" },
}));

// ---------------------------------------------------------------- toasts

let toastSeq = 0;
export function toast(kind: Toast["kind"], text: string, action?: Toast["action"]) {
  const id = ++toastSeq;
  set((s) => ({ toasts: [...s.toasts, { id, kind, text, action }] }));
  setTimeout(() => dismissToast(id), kind === "error" ? 9000 : 5000);
}
export function dismissToast(id: number) {
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

// ---------------------------------------------------------------- jobs

onJobEvent((e) => {
  const j = get().jobs[e.id];
  if (!j) return;
  if (e.type === "progress") set((s) => ({ jobs: { ...s.jobs, [e.id]: { ...j, stage: e.stage, progress: e.progress } } }));
  else
    set((s) => {
      const { [e.id]: _, ...rest } = s.jobs;
      return { jobs: rest };
    });
});

/** Start a main-process job, track it in the UI, and await its result. */
async function track<T>(start: Promise<string>, label: string, blocking: boolean): Promise<T> {
  const id = await start;
  set((s) => ({ jobs: { ...s.jobs, [id]: { id, label, stage: label, progress: null, blocking } } }));
  return awaitJob<T>(id);
}

export function cancelJob(id: string) {
  void api.jobs.cancel(id);
}

function fail(e: unknown) {
  if (e instanceof JobError && e.cancelled) return toast("info", "Cancelled.");
  toast("error", cleanError(e));
}

// ---------------------------------------------------------------- app lifecycle

export async function init() {
  const [settings, modelStatus] = await Promise.all([api.settings.get(), api.models.status()]);
  set({ settings, modelStatus });
  if (!settings.setupDone || !settings.hasApiKey) return set({ screen: "setup" });
  await goHome();
}

export async function refreshSettings() {
  const [settings, modelStatus] = await Promise.all([api.settings.get(), api.models.status()]);
  set({ settings, modelStatus });
}

export async function goHome() {
  await flushSave();
  set({ screen: "home", opened: null, project: null, history: null, estimate: null, askLog: [], preview: null });
  set({ projects: await api.projects.list() });
}

export async function downloadModel(q: ModelQualityName) {
  try {
    await track(api.models.download(q), "Downloading speech model", false);
    await refreshSettings();
    toast("success", "Speech model installed.");
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}

// ---------------------------------------------------------------- projects

function load(opened: OpenedProject) {
  const p = opened.project;
  set({
    range: { in: null, out: null },
    playOriginal: false,
    exportState: { phase: "idle" },
    screen: "editor",
    opened,
    project: p,
    history: new History<Snap>({ edl: p.edl, suggestions: p.suggestions }),
    canUndo: false,
    canRedo: false,
    estimate: null,
    askLog: [],
    tab: "suggestions",
    time: 0,
    preview: null,
    selectedSuggestion: null,
    transcription: { state: "idle" },
  });
  if (!p.transcript) void startTranscription();
  else void refreshEstimate();
  if (!opened.filmstrip && p.media.hasVideo) void loadFilmstrip(opened.dir);
}

/** Older projects get timeline thumbnails built in the background. */
async function loadFilmstrip(dir: string) {
  try {
    const f = await track<FilmstripView | null>(api.projects.filmstrip(dir), "Building timeline thumbnails", false);
    const o = get().opened;
    if (o && o.dir === dir && f) set({ opened: { ...o, filmstrip: f } });
  } catch {
    /* thumbnails are optional */
  }
}

export async function createProject(videoPath: string) {
  try {
    load(await track<OpenedProject>(api.projects.create(videoPath), "Importing video", true));
  } catch (e) {
    fail(e);
  }
}

export async function openProject(dir: string) {
  try {
    load(await api.projects.open(dir));
  } catch (e) {
    fail(e);
  }
}

export async function removeProject(dir: string) {
  await api.projects.remove(dir);
  set({ projects: await api.projects.list() });
}

// ---------------------------------------------------------------- saving

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSave: Promise<void> = Promise.resolve();

function writeNow(): Promise<void> {
  const { opened, project } = get();
  if (!opened || !project) return Promise.resolve();
  set({ saveState: "saving" });
  pendingSave = api.projects
    .save(opened.dir, project)
    .then(() => set({ saveState: "saved" }))
    .catch((e) => {
      set({ saveState: "error" });
      toast("error", `Your changes couldn't be saved: ${cleanError(e)}`);
    });
  return pendingSave;
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  set({ saveState: "saving" });
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void writeNow();
  }, 500);
}

export async function flushSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    await writeNow();
  }
  await pendingSave;
}

// Window closing → save first.
api.app.onFlushRequest(flushSave);

export function updateProject(fn: (p: Project) => Project) {
  const p = get().project;
  if (!p) return;
  set({ project: fn(p) });
  scheduleSave();
}

// ---------------------------------------------------------------- editing (undoable)

function commit(fn: (s: Snap) => Snap) {
  const { history, project } = get();
  if (!history || !project) return;
  const next = history.push(fn(history.current));
  set({ project: { ...project, edl: next.edl, suggestions: next.suggestions }, canUndo: history.canUndo, canRedo: history.canRedo });
  scheduleSave();
}

function restore(snap: Snap) {
  const { history, project } = get();
  if (!history || !project) return;
  set({ project: { ...project, edl: snap.edl, suggestions: snap.suggestions }, canUndo: history.canUndo, canRedo: history.canRedo });
  scheduleSave();
}

export const undo = () => {
  const h = get().history;
  if (h?.canUndo) restore(h.undo());
};
export const redo = () => {
  const h = get().history;
  if (h?.canRedo) restore(h.redo());
};

const setStatus = (list: Suggestion[], ids: Set<string>, status: Suggestion["status"]) => list.map((s) => (ids.has(s.id) ? { ...s, status } : s));

export function applySuggestions(ids: string[]) {
  const set_ = new Set(ids);
  commit((s) => {
    let edl = s.edl;
    for (const sug of s.suggestions) if (set_.has(sug.id) && sug.status !== "applied") edl = applySuggestion(edl, sug);
    return { edl, suggestions: setStatus(s.suggestions, set_, "applied") };
  });
}

export function skipSuggestions(ids: string[]) {
  const set_ = new Set(ids);
  commit((s) => ({ edl: s.edl, suggestions: setStatus(s.suggestions, set_, "skipped") }));
}

/** Undo one applied/skipped suggestion back to pending. */
export function resetSuggestion(id: string) {
  commit((s) => ({ edl: removeCutsForSuggestion(s.edl, id), suggestions: setStatus(s.suggestions, new Set([id]), "pending") }));
}

// ---------------------------------------------------------------- in/out range

export function setRange(r: { in: number | null; out: number | null }) {
  set({ range: r });
}
export function markIn(t = get().time) {
  const out = get().range.out;
  set({ range: { in: t, out: out !== null && out > t ? out : null } });
}
export function markOut(t = get().time) {
  const inn = get().range.in;
  set({ range: { in: inn !== null && inn < t ? inn : 0, out: t } });
}
export function clearRange() {
  set({ range: { in: null, out: null } });
}
/** The marked range, normalized, or null when incomplete/empty. */
export function selectedRange(): TimeRange | null {
  const { in: a, out: b } = get().range;
  if (a === null || b === null || Math.abs(b - a) < 0.02) return null;
  return { start: Math.min(a, b), end: Math.max(a, b) };
}
export function cutSelection() {
  const r = selectedRange();
  if (!r) return toast("info", "Mark a range first: press I at the start and O at the end, or Shift-drag on the timeline.");
  cutRange(r);
  clearRange();
}
export function restoreSelection() {
  const r = selectedRange();
  if (!r) return;
  restoreRangeAction(r);
  clearRange();
}
export function togglePlayOriginal() {
  set((s) => ({ playOriginal: !s.playOriginal }));
}

export function cutRange(range: TimeRange) {
  commit((s) => ({ ...s, edl: addCut(s.edl, range, "manual") }));
}

export function restoreRangeAction(range: TimeRange) {
  commit((s) => {
    const edl = restoreRange(s.edl, range);
    // Suggestions whose cuts were removed go back to pending.
    const live = new Set(edl.cuts.map((c) => c.suggestionId).filter(Boolean));
    return { edl, suggestions: s.suggestions.map((x) => (x.status === "applied" && !live.has(x.id) ? { ...x, status: "pending" } : x)) };
  });
}

/** Free, one-click clean-up: high-confidence silences + fillers. */
export function autoClean() {
  const p = get().project;
  if (!p?.transcript) return toast("info", "Auto-clean is available once transcription finishes.");
  const minGap = get().settings?.silenceMinGap ?? 0.7;
  const fresh = analyzeLocal(p.transcript.words, p.media.duration, p.transcript.language, { minGap, padding: 0.15 });
  // Re-running replaces earlier pending local suggestions, keeps applied/skipped ones.
  const kept = p.suggestions.filter((s) => s.source !== "local" || s.status !== "pending");
  const covered = (s: Suggestion) => kept.some((k) => k.source === "local" && Math.abs(k.start - s.start) < 0.05 && Math.abs(k.end - s.end) < 0.05);
  const added = fresh.filter((s) => !covered(s));
  const auto = new Set(added.filter((s) => s.confidence >= AUTO_CLEAN_MIN_CONFIDENCE).map((s) => s.id));
  let removed = 0;
  commit((s) => {
    let edl = s.edl;
    const suggestions = [...kept, ...added.map((a) => (auto.has(a.id) ? { ...a, status: "applied" as const } : a))];
    for (const a of added)
      if (auto.has(a.id)) {
        edl = applySuggestion(edl, a);
        removed += a.end - a.start;
      }
    return { edl, suggestions: suggestions.sort((a, b) => a.start - b.start) };
  });
  const review = added.length - auto.size;
  toast(
    "success",
    auto.size
      ? `Auto-clean cut ${auto.size} pauses and filler words (${removed.toFixed(1)} s).${review ? ` ${review} more to review.` : ""}`
      : "No long pauses or filler words found.",
    { label: "Undo", run: undo },
  );
  void refreshEstimate();
}

// ---------------------------------------------------------------- AI + jobs

const NO_SPEECH = "No speech was detected in this video.";

export async function startTranscription() {
  const { opened, modelStatus, settings } = get();
  if (!opened) return;
  if (get().transcription.state === "running") return;
  set({ transcription: { state: "running" } });
  const failed = (error: string) => {
    if (get().opened?.dir === opened.dir) set({ transcription: { state: error === NO_SPEECH ? "nospeech" : "failed", error } });
  };
  if (settings && modelStatus && !modelStatus[settings.modelQuality]) {
    toast("info", "Downloading the speech model first. This happens once.");
    if (!(await downloadModel(settings.modelQuality))) return failed("The speech model couldn't be downloaded. Check your internet connection and try again.");
  }
  try {
    const transcript = await track<Project["transcript"]>(api.jobs.transcribe(opened.dir), "Transcribing", false);
    const p = get().project;
    if (!p || get().opened?.dir !== opened.dir) return;
    set({ project: { ...p, transcript }, transcription: { state: "idle" } });
    toast("success", `Transcript ready: ${transcript!.words.length.toLocaleString()} words. Next, Auto-clean removes pauses and filler words.`);
    void refreshEstimate();
  } catch (e) {
    if (e instanceof JobError && e.cancelled) {
      set({ transcription: { state: "failed", error: "Transcription was cancelled." } });
      return;
    }
    failed(cleanError(e));
  }
}

let estimateSeq = 0;
export async function refreshEstimate() {
  const p = get().project;
  if (!p?.transcript || !get().settings?.hasApiKey) return;
  const seq = ++estimateSeq;
  try {
    const r = await api.jobs.estimate(p);
    if (seq === estimateSeq) set({ estimate: r.costUsd });
  } catch {
    if (seq === estimateSeq) set({ estimate: null });
  }
}

export async function analyzeWithClaude() {
  const p = get().project;
  if (!p?.transcript) return toast("info", "Claude can analyze once transcription finishes.");
  try {
    const r = await track<AnalyzeJobResult>(api.jobs.analyze(p), "Analyzing with Claude", false);
    const cur = get().project;
    if (!cur || cur.id !== p.id) return;
    // Replace previous pending Claude suggestions, keep decided ones.
    commit((s) => ({
      edl: s.edl,
      suggestions: [...s.suggestions.filter((x) => x.source !== "claude" || x.status !== "pending"), ...r.suggestions].sort((a, b) => a.start - b.start),
    }));
    updateProject((pp) => ({
      ...pp,
      chapters: r.chapters,
      publish: r.publish,
      summary: r.summary,
      fixes: r.fixes.map((f) => ({ wordId: f.word_id, replacement: f.replacement })),
    }));
    set({ lastAnalyzeCost: r.costUsd, tab: "suggestions" });
    toast(
      "success",
      `Claude suggested ${r.suggestions.length} cut${r.suggestions.length === 1 ? "" : "s"}${r.chapters.length ? ` and ${r.chapters.length} chapters` : ""}. Titles and description are in Publish. Cost ${money(r.costUsd)}.`,
    );
  } catch (e) {
    fail(e);
  }
}

export async function askClaude(question: string) {
  const p = get().project;
  if (!p?.transcript) return;
  try {
    const r = await track<AskJobResult>(api.jobs.ask(p, question), "Asking Claude", false);
    if (r.suggestions.length) commit((s) => ({ edl: s.edl, suggestions: [...s.suggestions, ...r.suggestions].sort((a, b) => a.start - b.start) }));
    set((s) => ({ askLog: [...s.askLog, { q: question, a: r.answer, cost: r.costUsd }] }));
  } catch (e) {
    fail(e);
  }
}

export function applyFixes(wordIds: number[]) {
  const ids = new Set(wordIds);
  updateProject((p) => {
    if (!p.transcript) return p;
    const map = new Map(p.fixes.filter((f) => ids.has(f.wordId)).map((f) => [f.wordId, f.replacement]));
    return {
      ...p,
      transcript: { ...p.transcript, words: p.transcript.words.map((w) => (map.has(w.id) ? { ...w, text: map.get(w.id)! } : w)) },
      fixes: p.fixes.filter((f) => !ids.has(f.wordId)),
    };
  });
}
export function dismissFixes() {
  updateProject((p) => ({ ...p, fixes: [] }));
}

/** The export dialog follows this; the job keeps running if the dialog is closed. */
export type ExportState =
  | { phase: "idle" }
  | { phase: "running"; jobId: string; outPath: string; startedAt: number }
  | { phase: "done"; outPath: string; srtPath?: string; seconds: number }
  | { phase: "error"; error: string };

export async function exportVideo(preset: ExportPresetName, captions: CaptionModeName, ext: string) {
  const { opened, project } = get();
  if (!opened || !project) return;
  const outPath = await api.dialog.saveExport(project.name, ext);
  if (!outPath) return;
  const startedAt = Date.now();
  try {
    const id = await api.jobs.export({ dir: opened.dir, project, preset, captions, outPath });
    set((s) => ({
      exportState: { phase: "running", jobId: id, outPath, startedAt },
      jobs: { ...s.jobs, [id]: { id, label: "Exporting", stage: "Exporting", progress: 0, blocking: false } },
    }));
    const r = await awaitJob<{ outPath: string; srtPath?: string }>(id);
    set({ exportState: { phase: "done", outPath: r.outPath, srtPath: r.srtPath, seconds: (Date.now() - startedAt) / 1000 } });
    if (get().dialog !== "export")
      toast("success", `Exported ${r.outPath.split(/[\\/]/).pop()}.`, { label: "Show in folder", run: () => void api.shell.showItem(r.outPath) });
  } catch (e) {
    if (e instanceof JobError && e.cancelled) return set({ exportState: { phase: "idle" } });
    set({ exportState: { phase: "error", error: cleanError(e) } });
    if (get().dialog !== "export") fail(e);
  }
}

export function resetExport() {
  if (get().exportState.phase !== "running") set({ exportState: { phase: "idle" } });
}

// ---------------------------------------------------------------- playback

let seekN = 0;
export function seek(t: number, play = false) {
  set({ seekReq: { t, play, n: ++seekN }, preview: null });
}
export function previewSuggestion(s: Suggestion) {
  // Play 2 s before → skip the region (as if applied) → stop 2 s after.
  set({
    seekReq: { t: Math.max(0, s.start - 2), play: true, n: ++seekN },
    preview: { skip: { start: s.start, end: s.end }, stopAt: s.end + 2 },
    selectedSuggestion: s.id,
  });
}
export const setTime = (t: number) => set({ time: t });
export const setTab = (tab: Tab) => set({ tab });
export const setDialog = (dialog: State["dialog"]) => set({ dialog });

/** Undo/redo from the menu: text fields keep their own undo. */
function isTyping() {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

export async function pickVideo() {
  const p = await api.dialog.openVideo();
  if (p) await createProject(p);
}

api.app.onMenu((a) => {
  const inEditor = get().screen === "editor";
  switch (a) {
    case "open-video":
      if (get().screen !== "setup") void pickVideo();
      break;
    case "home":
      if (inEditor) void goHome();
      break;
    case "export":
      if (inEditor) setDialog("export");
      break;
    case "settings":
      if (get().screen !== "setup") setDialog("settings");
      break;
    case "undo":
      if (isTyping()) document.execCommand("undo");
      else if (inEditor) undo();
      break;
    case "redo":
      if (isTyping()) document.execCommand("redo");
      else if (inEditor) redo();
      break;
    case "auto-clean":
      if (inEditor) autoClean();
      break;
    case "analyze":
      if (inEditor) void analyzeWithClaude();
      break;
    case "tab-suggestions":
    case "tab-transcript":
    case "tab-captions":
    case "tab-publish":
      if (inEditor) setTab(a.slice(4) as Tab);
      break;
    case "shortcuts":
    case "about":
      setDialog(a);
      break;
  }
});
export const selectSuggestion = (id: string | null) => set({ selectedSuggestion: id });

export { isRemoved };
