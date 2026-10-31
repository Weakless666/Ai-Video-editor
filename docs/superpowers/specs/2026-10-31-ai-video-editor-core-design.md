# AI Video Editor — Core + Talking-Head Mode (v1) Design

Status: approved in conversation 2026-10-31 (sections 1–3 reviewed; owner asked to proceed with build).

## Goal

A desktop app (Windows + macOS) sold alongside a course. Students drop in a talking-head /
podcast / YouTube video, click buttons, and get a clean edit. Claude (via the student's own
Anthropic API key) recommends edits; the student accepts each with one click.

Success = a non-technical student can: install → paste key → drop video → Auto-clean →
Analyze with Claude → Apply suggestions → Export MP4 with captions, in under 10 minutes,
without reading docs.

## Decisions

| Topic                         | Decision                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Distribution                  | Desktop app, each student brings their own Claude API key (BYOK)                                                      |
| Stack                         | Electron + React + TypeScript, npm workspaces                                                                         |
| Speech-to-text                | whisper.cpp (`whisper-cli`) bundled, model downloaded on first run                                                    |
| Video engine                  | ffmpeg / ffprobe (bundled via `ffmpeg-static` / `ffprobe-static`)                                                     |
| AI                            | `@anthropic-ai/sdk`, structured outputs (Zod). Default `claude-sonnet-5-5`, "High quality" toggle → `claude-opus-5-5` |
| Key storage                   | Electron `safeStorage` (OS keychain encryption)                                                                       |
| Licensing / piracy protection | Out of scope for v1                                                                                                   |
| v1 projects                   | One source video per project (multi-clip arrives with Montage mode)                                                   |

Out of scope for v1: Shorts mode (9:16 clipper), Montage mode, license keys, auto-update,
cloud anything.

## Architecture

```
renderer (React)  ──typed IPC (preload)──▶  main (jobs, settings, keychain)  ──▶  engine (pure TS)
```

`packages/engine` has **no Electron imports** so it is unit-testable headless and portable to
a server later.

### Data model (`project.json`, non-destructive)

- `media`: path + probe info (duration, width, height, fps, hasAudio/hasVideo)
- `transcript`: `{ language, words: [{ id, text, start, end }] }` (seconds)
- `edl`: `{ cuts: [{ id, start, end, origin }] }` — removed time ranges. Kept segments are
  derived: `keepSegments(edl, duration)` = complement of merged cuts.
- `suggestions`: `{ id, kind, source: local|claude, start, end, fromWord?, toWord?, title, reason, confidence, status }`
- `chapters`, `publish` (titles/description/tags), `captions` (style, enabled)

Apply suggestion = add a cut. Undo/redo = history stack of EDL snapshots.

## Suggestion engine

Local (free, deterministic): silences longer than threshold (default 0.7 s, keeps 0.15 s
padding), filler words per language.

Claude (paid, cost shown first): bad takes, tangents, hook check, chapters, publish metadata,
transcript fixes, and free-text "Ask Claude".

**Anti-hallucination contract**

1. Claude receives the transcript as `[w<id>]word` tokens and must answer with word IDs only.
2. Response is a strict JSON schema (structured output).
3. Engine validates: IDs exist, from ≤ to, no overlap with each other, a single cut must not
   exceed 40 % of the video, chapters ascending. Invalid items are dropped and logged.
4. Engine converts IDs → times from Whisper timestamps. Claude never produces a time.
5. Each card shows the exact transcript text that would be removed.

## UI

Setup wizard → Home (drop zone + recent projects) → Editor (player, waveform timeline,
tabs: Suggestions / Transcript / Captions / Publish; top bar: Auto-clean, Analyze with Claude
(cost shown), Undo/Redo, Export) → Export dialog (YouTube 1080p, Original, Podcast MP3;
captions burned-in or .srt).

Preview plays the source and skips cut regions in real time.

## Error handling

- Every long task is a job with progress, cancel, and a human-readable error message.
- Claude errors mapped by SDK class: 401 → "Your API key is invalid", 429 → "Rate limited,
  try again in a minute", 529/5xx → "Claude is busy", network → "No internet connection".
- `stop_reason: refusal` / `max_tokens` → clear message, nothing applied.
- `project.json` written atomically (temp file + rename).
- Missing whisper model / binary → setup wizard step reopens.

## Testing / verification criteria

- Engine unit tests (vitest): EDL ops, keep-segments, silence/filler detection, validation of
  Claude output (including hallucinated IDs), caption line building + SRT/ASS, render argument
  building, whisper JSON parsing, transcript prompt formatting.
- Engine integration tests with real ffmpeg: generated test video → probe → render with cuts →
  output duration equals expected ± 0.1 s; waveform peaks length.
- Claude client tested with a fake SDK client (no network); optional live smoke test when
  `ANTHROPIC_API_KEY` is set.
- Desktop: typecheck + production build + launch under Xvfb with screenshot.
- CI (GitHub Actions) builds Windows `.exe` and macOS `.dmg`; final manual check on real
  machines is required (cannot be done from the Linux build container).
