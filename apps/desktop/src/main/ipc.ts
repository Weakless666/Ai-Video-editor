import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve, sep } from "node:path";
import {
  ClaudeEditor,
  ProjectSchema,
  createAnthropic,
  downloadModel,
  extractPeaks,
  extractFilmstrip,
  type Filmstrip,
  isValidModel,
  loadProject,
  modelPath,
  newProject,
  probe,
  render,
  run,
  saveProject,
  transcribe,
  MODELS,
  type ModelQuality,
  type Project,
} from "@ave/engine";
import { modelsDir, projectsDir, toolPaths, whisperAvailable } from "./paths";
import { getApiKey, getPublic, getSettings, storeApiKey, updateSettings } from "./settings";
import { cancelJob, startJob } from "./jobs";
import { allowMedia, mediaUrl } from "./media-protocol";
import { log, logsDir } from "./logger";
import type { AnalyzeJobResult, AskJobResult, ExportRequest, FilmstripView, OpenedProject, ProjectSummary } from "../shared/api";

const PEAKS_PER_SECOND = 50;
const VIDEO_EXTS = ["mp4", "mov", "m4v", "mkv", "webm", "avi", "mp3", "wav", "m4a"];

/** Renderer-supplied dirs must be project folders we created. */
function projectDir(dir: string): string {
  const root = resolve(projectsDir()) + sep;
  const d = resolve(dir);
  if (!d.startsWith(root)) throw new Error("Invalid project location.");
  return d;
}

/** Renderer-supplied projects are re-validated before use. */
function parseProject(p: unknown): Project {
  const r = ProjectSchema.safeParse(p);
  if (!r.success) throw new Error("Project data is invalid.");
  return r.data;
}

async function editor(): Promise<ClaudeEditor> {
  const key = await getApiKey();
  if (!key) throw new Error("Add your Claude API key in Settings first.");
  return new ClaudeEditor(createAnthropic(key), (await getSettings()).aiQuality);
}

async function openProject(dir: string): Promise<OpenedProject> {
  const project = await loadProject(dir);
  if (!existsSync(project.media.path)) throw new Error(`The original video was moved or deleted:\n${project.media.path}`);
  let peaks: number[] = [];
  try {
    peaks = JSON.parse(await readFile(join(dir, "peaks.json"), "utf8"));
  } catch {
    /* regenerated on demand */
  }
  allowMedia(project.media.path);
  return { dir, project, peaks, peaksPerSecond: PEAKS_PER_SECOND, mediaUrl: mediaUrl(project.media.path), filmstrip: await readFilmstrip(dir) };
}

const FILMSTRIP_META = "filmstrip.json";

async function readFilmstrip(dir: string): Promise<FilmstripView | null> {
  try {
    const f = JSON.parse(await readFile(join(dir, FILMSTRIP_META), "utf8")) as Filmstrip;
    const img = join(dir, f.file);
    if (!existsSync(img)) return null;
    allowMedia(img);
    return { url: mediaUrl(img), count: f.count, interval: f.interval, tileWidth: f.tileWidth, tileHeight: f.tileHeight };
  } catch {
    return null;
  }
}

async function buildFilmstrip(dir: string, project: Project, signal?: AbortSignal): Promise<FilmstripView | null> {
  if (!project.media.hasVideo) return null;
  const f = await extractFilmstrip(toolPaths().ffmpeg, project.media.path, project.media.duration, join(dir, "filmstrip.jpg"), signal);
  await writeFile(join(dir, FILMSTRIP_META), JSON.stringify(f));
  return readFilmstrip(dir);
}

/** Save paths the user picked in a dialog; export only writes to those. */
const approvedOutputs = new Set<string>();

export function registerIpc() {
  const tools = toolPaths();
  const h = ipcMain.handle.bind(ipcMain);

  // ---- app
  h("app:info", () => ({
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: `${process.platform}-${process.arch}`,
  }));
  h("app:openLogs", async () => {
    await mkdir(logsDir(), { recursive: true });
    await shell.openPath(logsDir());
  });
  ipcMain.on("log:renderer", (_e, m: string) => log("error", "[renderer]", m));

  // ---- settings
  h("settings:get", () => getPublic());
  h("settings:update", (_e, patch) => updateSettings(patch));
  h("settings:clearKey", async () => {
    await storeApiKey(null);
    return getPublic();
  });
  h("settings:setKey", async (_e, key: string) => {
    const k = String(key ?? "").trim();
    if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) return { ok: false, error: "That doesn't look like a Claude API key. It should start with sk-ant-" };
    try {
      await new ClaudeEditor(createAnthropic(k), (await getSettings()).aiQuality).testKey();
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    await storeApiKey(k);
    return { ok: true, settings: await getPublic() };
  });

  // ---- speech models
  h("models:status", async () => {
    const out: Record<string, boolean> = {};
    for (const q of Object.keys(MODELS) as ModelQuality[]) out[q] = await isValidModel(modelPath(modelsDir(), q));
    return out;
  });
  h("models:download", (_e, q: ModelQuality) => {
    if (!(q in MODELS)) throw new Error("Unknown model");
    return startJob(async (ctx) => {
      ctx.progress(0, `Downloading ${MODELS[q].label} speech model (${MODELS[q].sizeMB} MB)`);
      await downloadModel(modelsDir(), q, (p) => ctx.progress(p, `Downloading ${MODELS[q].label} speech model (${MODELS[q].sizeMB} MB)`), ctx.signal);
      return true;
    });
  });

  // ---- dialogs
  h("dialog:openVideo", async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { properties: ["openFile"], filters: [{ name: "Video or audio", extensions: VIDEO_EXTS }] });
    return r.canceled ? null : r.filePaths[0];
  });
  h("dialog:saveExport", async (e, defaultName: string, ext: string) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showSaveDialog(win, { defaultPath: `${defaultName} (edited).${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (r.canceled || !r.filePath) return null;
    approvedOutputs.add(r.filePath);
    return r.filePath;
  });

  // ---- projects
  h("projects:list", async () => {
    await mkdir(projectsDir(), { recursive: true });
    const out: ProjectSummary[] = [];
    for (const name of await readdir(projectsDir())) {
      const dir = join(projectsDir(), name);
      try {
        const p = await loadProject(dir);
        const thumb = join(dir, "thumb.jpg");
        if (existsSync(thumb)) allowMedia(thumb);
        out.push({
          dir,
          name: p.name,
          updatedAt: p.updatedAt,
          duration: p.media.duration,
          thumbUrl: existsSync(thumb) ? mediaUrl(thumb) : null,
          transcribed: !!p.transcript,
        });
      } catch {
        /* skip broken folders */
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  });

  h("projects:create", (_e, videoPath: string) => {
    if (!VIDEO_EXTS.includes(extname(videoPath).slice(1).toLowerCase()))
      throw new Error("This file type isn't supported. Use MP4, MOV, MKV, WEBM, MP3 or WAV.");
    return startJob(async (ctx) => {
      ctx.progress(null, "Reading video");
      const media = await probe(tools.ffprobe, videoPath);
      const project = newProject(media);
      const dir = join(projectsDir(), project.id);
      await saveProject(dir, project);
      ctx.progress(null, "Drawing waveform");
      const peaks = await extractPeaks(tools.ffmpeg, videoPath, PEAKS_PER_SECOND, ctx.signal);
      await writeFile(join(dir, "peaks.json"), JSON.stringify(peaks));
      if (media.hasVideo) {
        ctx.progress(null, "Building timeline thumbnails");
        await buildFilmstrip(dir, project, ctx.signal).catch((e) => console.warn("filmstrip failed", e));
      }
      if (media.hasVideo) {
        await run(tools.ffmpeg, [
          "-y",
          "-v",
          "error",
          "-ss",
          String(Math.min(1, media.duration / 2)),
          "-i",
          videoPath,
          "-frames:v",
          "1",
          "-vf",
          "scale=480:-2",
          join(dir, "thumb.jpg"),
        ]).catch(() => undefined);
      }
      return openProject(dir);
    });
  });
  h("projects:open", (_e, dir: string) => openProject(projectDir(dir)));
  h("projects:save", async (_e, dir: string, project: unknown) => {
    await saveProject(projectDir(dir), parseProject(project));
  });
  h("projects:filmstrip", async (_e, dir: string) => {
    const d = projectDir(dir);
    const project = await loadProject(d);
    return startJob((ctx) => {
      ctx.progress(null, "Building timeline thumbnails");
      return buildFilmstrip(d, project, ctx.signal);
    });
  });
  h("projects:remove", async (_e, dir: string) => {
    await rm(projectDir(dir), { recursive: true, force: true });
  });

  // ---- jobs
  h("jobs:transcribe", async (_e, dir: string) => {
    const d = projectDir(dir);
    const settings = await getSettings();
    const model = modelPath(modelsDir(), settings.modelQuality);
    if (!whisperAvailable()) throw new Error("The speech engine is missing from this installation. Please reinstall the app.");
    if (!(await isValidModel(model))) throw new Error("The speech model isn't downloaded yet. Open Settings → Transcription to download it.");
    return startJob(async (ctx) => {
      const project = await loadProject(d);
      const transcript = await transcribe({
        ffmpeg: tools.ffmpeg,
        whisper: tools.whisper,
        modelPath: model,
        input: project.media.path,
        duration: project.media.duration,
        language: settings.language,
        signal: ctx.signal,
        onProgress: (p, stage) => ctx.progress(stage === "audio" ? null : p, stage === "audio" ? "Preparing audio" : "Transcribing speech"),
      });
      await saveProject(d, { ...project, transcript });
      return transcript;
    });
  });

  h("jobs:estimate", async (_e, project: unknown) => {
    const p = parseProject(project);
    if (!p.transcript) throw new Error("Transcribe the video first.");
    return (await editor()).estimate(p.transcript.words, p.edl);
  });

  h("jobs:analyze", async (_e, project: unknown) => {
    const p = parseProject(project);
    if (!p.transcript) throw new Error("Transcribe the video first.");
    const ed = await editor();
    return startJob<AnalyzeJobResult>(async (ctx) => {
      ctx.progress(null, "Claude is watching your video…");
      const r = await ed.analyze(p.transcript!.words, p.edl, p.media.duration, ctx.signal);
      if (r.rejected.length) console.warn("[analyze] rejected edits:", JSON.stringify(r.rejected));
      return {
        summary: r.summary,
        suggestions: r.suggestions,
        chapters: r.chapters,
        publish: r.publish,
        fixes: r.fixes,
        rejectedCount: r.rejected.length,
        costUsd: r.usage.costUsd,
      };
    });
  });

  h("jobs:ask", async (_e, project: unknown, question: string) => {
    const p = parseProject(project);
    if (!p.transcript) throw new Error("Transcribe the video first.");
    const ed = await editor();
    return startJob<AskJobResult>(async (ctx) => {
      ctx.progress(null, "Asking Claude…");
      const r = await ed.ask(String(question), p.transcript!.words, p.edl, p.media.duration, ctx.signal);
      return { answer: r.answer, suggestions: r.suggestions, rejectedCount: r.rejected.length, costUsd: r.usage.costUsd };
    });
  });

  h("jobs:export", async (_e, req: ExportRequest) => {
    if (!approvedOutputs.has(req.outPath)) throw new Error("Choose where to save the file first.");
    const p = parseProject(req.project);
    return startJob(async (ctx) => {
      ctx.progress(0, `Exporting ${basename(req.outPath)}`);
      return render({
        ffmpeg: tools.ffmpeg,
        media: p.media,
        edl: p.edl,
        words: p.transcript?.words ?? [],
        preset: req.preset,
        captions: req.captions,
        captionSettings: p.captions,
        outPath: req.outPath,
        signal: ctx.signal,
        onProgress: (f) => ctx.progress(f, `Exporting ${basename(req.outPath)}`),
      });
    });
  });

  h("jobs:cancel", (_e, id: string) => cancelJob(id));

  // ---- shell
  h("shell:showItem", (_e, path: string) => shell.showItemInFolder(path));
  h("shell:openPath", async (_e, path: string) => {
    if (!approvedOutputs.has(path)) throw new Error("Only exported files can be opened.");
    const err = await shell.openPath(path);
    if (err) throw new Error(err);
  });
  h("shell:openExternal", async (_e, url: string) => {
    const allowedHosts = ["console.anthropic.com", "platform.claude.com", "docs.anthropic.com", "www.anthropic.com"];
    const u = new URL(url);
    if (u.protocol === "https:" && allowedHosts.includes(u.hostname)) await shell.openExternal(url);
  });
}
