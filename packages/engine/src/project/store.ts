import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { PROJECT_VERSION, ProjectSchema, type MediaInfo, type Project } from "./types.js";
import { emptyEdl } from "../edl/edl.js";
import { newId } from "../util/id.js";

export const PROJECT_FILE = "project.json";

export function newProject(media: MediaInfo): Project {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: newId("p_"),
    name: basename(media.path, extname(media.path)),
    createdAt: now,
    updatedAt: now,
    media,
    transcript: null,
    edl: emptyEdl(),
    suggestions: [],
    chapters: [],
    publish: null,
    captions: { style: "clean", position: "bottom", size: "medium" },
    summary: null,
    fixes: [],
  };
}

/** Atomic write: temp file then rename, so a crash never leaves half a project. */
export async function saveProject(dir: string, project: Project): Promise<Project> {
  await mkdir(dir, { recursive: true });
  const p = { ...project, updatedAt: new Date().toISOString() };
  const file = join(dir, PROJECT_FILE);
  const tmp = file + ".tmp";
  await writeFile(tmp, JSON.stringify(p, null, 2), "utf8");
  await rename(tmp, file);
  return p;
}

export async function loadProject(dir: string): Promise<Project> {
  const raw = JSON.parse(await readFile(join(dir, PROJECT_FILE), "utf8"));
  const parsed = ProjectSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`This project file is damaged or from a newer version: ${parsed.error.issues[0]?.message}`);
  return parsed.data;
}
