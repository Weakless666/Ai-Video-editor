# AI Video Editor

A desktop video editor (Windows + macOS) for talking-head videos, podcasts and course lessons.
Students drop in a video, click buttons, and Claude recommends the edits.

**What it does**

| Button | What happens | Cost |
|---|---|---|
| ⚡ Auto-clean | Removes long pauses and filler words (um, uh…) | Free (runs locally) |
| ✨ Analyze with Claude | Finds bad takes, tangents, repetition, weak intros; writes chapters, 3 titles, description, tags; spots transcription errors | ~cents per video (shown before you click) |
| 💬 Ask Claude | "Remove the part about pricing" → suggestion cards | ~cents |
| Transcript tab | Edit video by deleting words | Free |
| ⬇ Export | YouTube 1080p / original MP4 / podcast MP3, captions burned in or `.srt` | Free |

Every suggestion is a card with **Apply / Skip / ▶ Preview**. Nothing changes until you click,
everything is undoable (Ctrl+Z), and the original video file is never modified.

## How it works

```
apps/desktop      Electron app: React UI (renderer) ⇄ typed IPC (preload) ⇄ main process (jobs, settings)
packages/engine   Pure TypeScript engine, no Electron: edit list, ffmpeg, whisper.cpp, Claude
```

- **Speech-to-text:** [whisper.cpp](https://github.com/ggml-org/whisper.cpp) on the user's computer (private, free).
  The model (150–575 MB) downloads on first run.
- **Video:** ffmpeg (bundled via `ffmpeg-static` / `ffprobe-static`).
- **AI:** each user's own Claude API key (stored encrypted with the OS keychain). Default model
  `claude-sonnet-5-5`; a "High quality" switch uses `claude-opus-5-5`.
- **No hallucinated cuts:** Claude only sees `[w123]word` tokens and must answer with word IDs, via a strict
  JSON schema. The engine rejects unknown IDs, reversed or overlapping ranges, and any single cut over 40% of
  the video, then converts IDs to exact times from Whisper's timestamps. See `packages/engine/src/ai/validate.ts`.

Design spec: `docs/superpowers/specs/2026-10-31-ai-video-editor-core-design.md`.

## Develop

Requirements: Node 22, and `ffmpeg` on PATH for the engine tests.

```bash
npm install
npm test               # engine unit + ffmpeg integration tests
npm run typecheck
node scripts/build-whisper.mjs   # builds whisper-cli for your OS (needs git, cmake, C++ toolchain)
npm run dev            # launches the app with hot reload
```

Live Claude check (costs < $0.01): `ANTHROPIC_API_KEY=sk-ant-... npm test`

App smoke test (Linux, needs xvfb + playwright):
`npm run build && cd apps/desktop && xvfb-run -a node scripts/e2e-smoke.mjs e2e-out`

## Build installers

Push to GitHub. The `Test & build installers` workflow builds:
- Windows `.exe` (x64)
- macOS `.dmg` for Apple Silicon and Intel

Download them from the workflow run's **Artifacts**.

**Code signing (strongly recommended before selling).** Without it, Windows shows "Windows protected your PC"
and macOS refuses to open the app until the user right-clicks → Open. Add these repository secrets and the
workflow signs automatically: `CSC_LINK`, `CSC_KEY_PASSWORD` (certificate), and for macOS notarization
`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`.

## Roadmap

1. **Shorts mode:** find the best 30–60 s moments → 9:16 crop → animated captions.
2. **Montage mode:** assemble many clips from a story brief (uses Claude vision on frames).
3. License keys for course buyers (Gumroad / LemonSqueezy), auto-update.
