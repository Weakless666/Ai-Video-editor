# AI Video Editor

A desktop video editor (Windows + macOS) for talking-head videos, podcasts and course lessons.
Students drop in a video, click buttons, and Claude recommends the edits.

**What it does**

| Control             | What happens                                                                                                                                                                    | Cost                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Auto-clean          | Cuts long pauses and filler words (um, uh…)                                                                                                                                     | Free (runs on the computer)                   |
| Analyze with Claude | Finds bad takes, tangents, repetition and slow intros; writes chapters, title options, description and tags; flags misheard words                                               | A few cents per video, shown before you click |
| Ask Claude          | "Remove the part about pricing" → suggestion cards                                                                                                                              | A few cents                                   |
| Timeline            | Thumbnail strip + waveform; zoom with Ctrl/⌘+wheel; mark a range with I/O or Shift-drag and press Delete to cut it (works for videos without speech); click a cut to restore it | Free                                          |
| Player              | Frame-by-frame (← →), J/K/L, speed 0.5–2×, volume, full screen, frame-accurate timecode, Edited ⇄ Original preview                                                              | Free                                          |
| Transcript          | Select words, press Delete, and that part of the video is cut                                                                                                                   | Free                                          |
| Export              | YouTube 1080p, original-resolution MP4 or podcast MP3; captions burned in or as `.srt`; progress with time remaining, then Open video / Show in folder                          | Free                                          |

Every suggestion is a card with **Cut / Keep / Preview cut**. Nothing changes until you click,
everything is undoable, edits save automatically, and the original video file is never modified.

**Professional details:** native menus and keyboard shortcuts (press `?`), single-instance app, remembered window
size, crash screen with log files for support (Help → Open Logs Folder), edits flushed to disk on close, API key
encrypted with the OS keychain and redacted from logs.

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

## Design

"The cutting room": warm paper-white on graphite ink. Removed material is always drawn with the diagonal hatch an
editor would grease-pencil onto film; that hatch is the one signature element. Claude's work is marked in clay, free
cleanup in amber, kept material in green. Type: IBM Plex Sans (UI), IBM Plex Mono (timecode), Instrument Serif
(headlines). Tokens live at the top of `apps/desktop/src/renderer/src/styles.css`; the app icon source is
`apps/desktop/build/icon.svg` (`node apps/desktop/scripts/render-icon.cjs` re-renders it).

## Develop

Requirements: Node 22, and `ffmpeg` on PATH for the engine tests.

```bash
npm install
npm test               # engine unit + ffmpeg integration tests
npm run typecheck
npm run lint           # ESLint; `npm run format` applies Prettier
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

**Licensing:** read `THIRD_PARTY_NOTICES.md` before selling. The bundled FFmpeg is GPL-licensed.

## Roadmap

1. **Shorts mode:** find the best 30–60 s moments → 9:16 crop → animated captions.
2. **Montage mode:** assemble many clips from a story brief (uses Claude vision on frames).
3. License keys for course buyers (Gumroad / LemonSqueezy), auto-update.
