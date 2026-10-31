import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProject, newProject, saveProject, PROJECT_FILE } from "../src/project/store.js";

const media = { path: "/v/My Talk.mp4", duration: 12, hasVideo: true, hasAudio: true, width: 1920, height: 1080, fps: 30 };

describe("project store", () => {
  it("round-trips a project", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ave-p-"));
    const p = newProject(media);
    expect(p.name).toBe("My Talk");
    await saveProject(dir, p);
    const back = await loadProject(dir);
    expect(back.id).toBe(p.id);
    expect(back.media).toEqual(media);
  });
  it("rejects a damaged file with a clear message", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ave-p-"));
    await writeFile(join(dir, PROJECT_FILE), JSON.stringify({ version: 99 }));
    await expect(loadProject(dir)).rejects.toThrow(/damaged or from a newer version/);
  });
});
