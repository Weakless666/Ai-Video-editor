// End-to-end smoke test: launches the built app with a seeded project and screenshots each screen.
// Usage: node scripts/e2e-smoke.mjs <outDir>   (requires `npm run build` first; run under xvfb-run on Linux)

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { _electron: electron } = require("playwright");
const here = fileURLToPath(new URL(".", import.meta.url));
const appDir = resolve(here, "..");
const out = resolve(process.argv[2] ?? join(appDir, "e2e-out"));
const data = join(out, "userdata");
rmSync(out, { recursive: true, force: true });
mkdirSync(data, { recursive: true });

// 1) a 20 s test video: tone "speech" bursts separated by silences
const video = join(out, "talk.mp4");
execFileSync("ffmpeg", [
  "-y",
  "-v",
  "error",
  "-f",
  "lavfi",
  "-i",
  "testsrc2=size=1280x720:rate=30:duration=20",
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=300:duration=20:sample_rate=48000",
  "-filter_complex",
  "[1:a]volume='if(between(t,4,6)+between(t,11,13.5),0,1)':eval=frame[a]",
  "-map",
  "0:v",
  "-map",
  "[a]",
  "-c:v",
  "libx264",
  "-preset",
  "ultrafast",
  "-c:a",
  "aac",
  "-shortest",
  video,
]);

// 2) seed settings (setup done) + a transcribed project
writeFileSync(join(data, "settings.json"), JSON.stringify({ setupDone: true, apiKey: "sk-ant-test-0000000000000000000000", keyEncrypted: false }));
const text =
  "Hi everyone, um, welcome back to the channel. Today we are going to, uh, talk about editing. So the the main idea is simple. You know, cut the boring parts and keep the energy high. Let's go.";
const tokens = text.split(" ");
const speech = [
  [0.3, 3.9],
  [6.1, 10.9],
  [13.6, 19.5],
];
const total = speech.reduce((s, [a, b]) => s + b - a, 0);
let k = 0;
const words = [];
for (const [idx, [a, b]] of speech.entries()) {
  const n = idx === speech.length - 1 ? tokens.length - k : Math.round(((b - a) / total) * tokens.length);
  const slice = tokens.slice(k, k + n);
  slice.forEach((t, i) => {
    const d = (b - a) / slice.length;
    words.push({ id: words.length, text: t, start: +(a + i * d).toFixed(3), end: +(a + (i + 0.85) * d).toFixed(3) });
  });
  k += n;
}
const now = new Date().toISOString();
const pdir = join(data, "projects", "p_demo");
mkdirSync(pdir, { recursive: true });
writeFileSync(
  join(pdir, "project.json"),
  JSON.stringify({
    version: 1,
    id: "p_demo",
    name: "My first lesson",
    createdAt: now,
    updatedAt: now,
    media: { path: video, duration: 20, hasVideo: true, hasAudio: true, width: 1280, height: 720, fps: 30 },
    transcript: { language: "en", words },
    edl: { cuts: [] },
    suggestions: [],
    chapters: [],
    publish: null,
    captions: { style: "clean", position: "bottom", size: "medium" },
    summary: null,
    fixes: [],
  }),
);
const peaks = Array.from({ length: 20 * 50 }, (_, i) => (speech.some(([a, b]) => i / 50 >= a && i / 50 < b) ? 0.12 + 0.1 * Math.abs(Math.sin(i / 3)) : 0.002));
writeFileSync(join(pdir, "peaks.json"), JSON.stringify(peaks));
execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "1", "-i", video, "-frames:v", "1", "-vf", "scale=480:-2", join(pdir, "thumb.jpg")]);

// 3) drive the app
const launch = (userData) =>
  electron.launch({
    executablePath: require("electron"),
    args: [appDir, "--no-sandbox"],
    env: { ...process.env, AVE_USER_DATA: userData, AVE_FFMPEG_PATH: "ffmpeg", AVE_FFPROBE_PATH: "ffprobe" },
  });
const errors = [];
const watch = (win) => {
  win.on("pageerror", (e) => errors.push(String(e)));
  win.on("console", (m) => m.type() === "error" && errors.push(m.text()));
};

// 3a) first-run setup screen (fresh profile)
{
  const fresh = join(out, "fresh");
  mkdirSync(fresh, { recursive: true });
  const app = await launch(fresh);
  const win = await app.firstWindow();
  watch(win);
  await win.setViewportSize({ width: 1440, height: 900 });
  await win.getByText("Set up in three minutes").waitFor();
  await win.screenshot({ path: join(out, "0-setup.png") });
  await win.getByRole("button", { name: "Get started" }).click();
  await win.getByText("Connect Claude", { exact: true }).waitFor();
  await win.screenshot({ path: join(out, "0b-setup-key.png") });
  await app.close();
}

const app = await launch(data);
const win = await app.firstWindow();
watch(win);
await win.setViewportSize({ width: 1440, height: 900 });
const shot = async (name) => win.screenshot({ path: join(out, `${name}.png`) });

await win.getByText("Recent projects").waitFor();
await shot("1-home");
await win.getByText("My first lesson").click();
await win.getByText("Two passes to a tight edit").waitFor();
await shot("2-editor-empty");
await win.locator(".next-step button.primary").click();
await win.getByText(/Auto-clean cut/).waitFor();
await win.getByText(/Show reviewed/).click();
await win.waitForTimeout(400);
await shot("3-after-autoclean");
const result = {
  toast: await win.locator(".toast").first().innerText(),
  applied: await win.locator(".sug.applied").count(),
  pending: await win.locator(".sug.pending").count(),
  cutTag: await win
    .locator(".vcontrols .tag")
    .innerText()
    .catch(() => null),
};
await win.getByRole("tab", { name: "Transcript" }).click();
await win.waitForTimeout(300);
await shot("4-transcript");
result.cutWords = await win.locator(".transcript span.cut").count();
await win.evaluate(() => document.activeElement && document.activeElement.blur());
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send("menu", "undo"));
await win.waitForTimeout(300);
result.cutWordsAfterUndo = await win.locator(".transcript span.cut").count();
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send("menu", "redo"));
await win.waitForTimeout(200);
result.cutWordsAfterRedo = await win.locator(".transcript span.cut").count();
await win.getByRole("tab", { name: "Captions" }).click();
await shot("5-captions");
await win.getByRole("button", { name: "Export", exact: true }).click();
await shot("6-export");
await win.getByRole("button", { name: "Cancel" }).click();
await win.getByRole("button", { name: "Settings" }).click();
await shot("7-settings");
await win.keyboard.press("Escape");
await win.keyboard.press("?");
await win.getByText("Keyboard shortcuts").waitFor();
await shot("8-shortcuts");
await win.keyboard.press("Escape");
// ---- pro timeline: thumbnails, I/O range cut, click-to-restore, original preview, export
for (let i = 0; i < 100 && !existsSync(join(pdir, "filmstrip.json")); i++) await win.waitForTimeout(100);
result.filmstrip = existsSync(join(pdir, "filmstrip.json"));
await win.waitForTimeout(600);
const tl = await win.locator(".timeline-canvas canvas").boundingBox();
const clickAt = (sec) => win.mouse.click(tl.x + (sec / 20) * tl.width, tl.y + tl.height - 20);
const cutTag = () => win.locator(".vcontrols .tag.cut").innerText();
const before = await cutTag();
await clickAt(7);
await win.keyboard.press("i");
await clickAt(9);
await win.keyboard.press("o");
await win.waitForTimeout(200);
result.rangeReadout = await win.locator(".timeline-bar .mono").first().innerText();
await shot("9-timeline-range");
await win.keyboard.press("Delete");
await win.waitForTimeout(300);
const afterCut = await cutTag();
await clickAt(8); // inside the new cut → selects it
await win.waitForTimeout(200);
await win
  .locator(".timeline-bar")
  .getByRole("button", { name: /Restore/ })
  .click();
await win.waitForTimeout(300);
result.rangeCut = { before, afterCut, afterRestore: await cutTag() };
await win.getByRole("button", { name: "Original", exact: true }).click();
result.originalBadge = await win.locator(".original-badge").isVisible();
await shot("10-original");
await win.getByRole("button", { name: "Edited", exact: true }).click();
// export through the real pipeline; the native save dialog is replaced with a fixed path
const exportPath = join(out, "exported.mp4");
await app.evaluate(({ dialog }, p) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
}, exportPath);
await win.getByRole("button", { name: "Export", exact: true }).click();
await win.getByRole("button", { name: /Export…/ }).click();
await win.getByText("Export finished").waitFor({ timeout: 60000 });
await shot("11-export-done");
result.exportedSeconds = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", exportPath]).toString().trim());
await win.getByRole("button", { name: "Done" }).click();

// edit, then close immediately: the close handshake must still save it
await win.getByRole("tab", { name: "Suggestions" }).click();
await win.locator(".sug.pending button.primary").first().click();
await app.close();

const saved = JSON.parse(readFileSync(join(pdir, "project.json"), "utf8"));
result.savedCuts = saved.edl.cuts.length;
result.logFile = existsSync(join(data, "logs", "main.log"));
result.errors = errors;
console.log(JSON.stringify(result, null, 2));
