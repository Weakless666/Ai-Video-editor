// End-to-end smoke test: launches the built app with a seeded project and screenshots each screen.
// Usage: node scripts/e2e-smoke.mjs <outDir>   (requires `npm run build` first; run under xvfb-run on Linux)

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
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
  "-y", "-v", "error",
  "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=20",
  "-f", "lavfi", "-i", "sine=frequency=300:duration=20:sample_rate=48000",
  "-filter_complex", "[1:a]volume='if(between(t,4,6)+between(t,11,13.5),0,1)':eval=frame[a]",
  "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest", video,
]);

// 2) seed settings (setup done) + a transcribed project
writeFileSync(join(data, "settings.json"), JSON.stringify({ setupDone: true, apiKey: "sk-ant-test-0000000000000000000000", keyEncrypted: false }));
const text = "Hi everyone, um, welcome back to the channel. Today we are going to, uh, talk about editing. So the the main idea is simple. You know, cut the boring parts and keep the energy high. Let's go.";
const tokens = text.split(" ");
const speech = [[0.3, 3.9], [6.1, 10.9], [13.6, 19.5]];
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
writeFileSync(join(pdir, "project.json"), JSON.stringify({
  version: 1, id: "p_demo", name: "My first lesson", createdAt: now, updatedAt: now,
  media: { path: video, duration: 20, hasVideo: true, hasAudio: true, width: 1280, height: 720, fps: 30 },
  transcript: { language: "en", words },
  edl: { cuts: [] }, suggestions: [], chapters: [], publish: null,
  captions: { style: "clean", position: "bottom", size: "medium" }, summary: null, fixes: [],
}));
const peaks = Array.from({ length: 20 * 50 }, (_, i) => (speech.some(([a, b]) => i / 50 >= a && i / 50 < b) ? 0.12 + 0.1 * Math.abs(Math.sin(i / 3)) : 0.002));
writeFileSync(join(pdir, "peaks.json"), JSON.stringify(peaks));
execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "1", "-i", video, "-frames:v", "1", "-vf", "scale=480:-2", join(pdir, "thumb.jpg")]);

// 3) drive the app
const app = await electron.launch({
  executablePath: require("electron"),
  args: [appDir, "--no-sandbox"],
  env: { ...process.env, AVE_USER_DATA: data, AVE_FFMPEG_PATH: "ffmpeg", AVE_FFPROBE_PATH: "ffprobe" },
});
const errors = [];
const win = await app.firstWindow();
win.on("pageerror", (e) => errors.push(String(e)));
win.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await win.setViewportSize({ width: 1440, height: 900 });
const shot = async (name) => win.screenshot({ path: join(out, `${name}.png`) });

await win.getByText("Recent projects").waitFor();
await shot("1-home");
await win.getByText("My first lesson").click();
await win.getByText("Where to start").waitFor();
await shot("2-editor-empty");
await win.getByRole("button", { name: "⚡ Auto-clean now" }).click();
await win.getByText(/Auto-clean removed/).waitFor();
await win.getByText("show done").click();
await win.waitForTimeout(400);
await shot("3-after-autoclean");
const result = {
  toast: await win.locator(".toast").first().innerText(),
  applied: await win.locator(".sug.applied").count(),
  pending: await win.locator(".sug.pending").count(),
  removedPill: await win.locator(".vcontrols .pill").innerText().catch(() => null),
};
await win.getByRole("button", { name: "Transcript" }).click();
await win.waitForTimeout(300);
await shot("4-transcript");
result.cutWords = await win.locator(".transcript span.cut").count();
await win.keyboard.press("Control+z");
await win.waitForTimeout(300);
result.cutWordsAfterUndo = await win.locator(".transcript span.cut").count();
await win.keyboard.press("Control+Shift+z");
await win.getByRole("button", { name: "Captions" }).click();
await shot("5-captions");
await win.getByRole("button", { name: "⬇ Export" }).click();
await shot("6-export");
await win.getByRole("button", { name: "Cancel" }).click();
await win.getByRole("button", { name: "⚙" }).click();
await shot("7-settings");
await app.close();

// project saved to disk?
const saved = JSON.parse(execFileSync("cat", [join(pdir, "project.json")]).toString());
result.savedCuts = saved.edl.cuts.length;
result.errors = errors;
console.log(JSON.stringify(result, null, 2));
