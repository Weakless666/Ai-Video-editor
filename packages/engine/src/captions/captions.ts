import type { CaptionSettings, TimeRange, Word } from "../project/types.js";
import { sourceToOutput } from "../edl/edl.js";

export interface CaptionWord {
  text: string;
  start: number; // output timeline seconds
  end: number;
}
export interface CaptionLine {
  start: number;
  end: number;
  words: CaptionWord[];
  text: string;
}

export interface LineOptions {
  maxChars: number;
  maxDuration: number;
  /** Break when the pause between words exceeds this. */
  maxGap: number;
}
export const DEFAULT_LINE_OPTIONS: LineOptions = { maxChars: 32, maxDuration: 3.5, maxGap: 0.6 };

/**
 * Words that survive the edit, re-timed onto the output timeline.
 * A word is kept only if its midpoint is in a kept segment.
 */
export function retimeWords(words: Word[], segments: TimeRange[]): CaptionWord[] {
  const out: CaptionWord[] = [];
  for (const w of words) {
    const mid = (w.start + w.end) / 2;
    const seg = segments.find((s) => mid >= s.start && mid < s.end);
    if (!seg) continue;
    const s = sourceToOutput(Math.max(w.start, seg.start), segments)!;
    const e = sourceToOutput(Math.min(w.end, seg.end - 1e-6), segments)!;
    const text = w.text.trim();
    if (text) out.push({ text, start: s, end: Math.max(e, s + 0.05) });
  }
  return out;
}

export function buildLines(words: CaptionWord[], opts: LineOptions = DEFAULT_LINE_OPTIONS): CaptionLine[] {
  const lines: CaptionLine[] = [];
  let cur: CaptionWord[] = [];
  const flush = () => {
    if (!cur.length) return;
    lines.push({ start: cur[0].start, end: cur[cur.length - 1].end, words: cur, text: cur.map((w) => w.text).join(" ") });
    cur = [];
  };
  for (const w of words) {
    if (cur.length) {
      const prev = cur[cur.length - 1];
      const text = cur.map((x) => x.text).join(" ") + " " + w.text;
      const tooLong = text.length > opts.maxChars;
      const tooSlow = w.end - cur[0].start > opts.maxDuration;
      const gap = w.start - prev.end > opts.maxGap;
      const sentenceEnd = /[.!?…]$/.test(prev.text);
      if (tooLong || tooSlow || gap || sentenceEnd) flush();
    }
    cur.push(w);
  }
  flush();
  // Close tiny gaps so captions don't flicker between lines.
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i + 1].start - lines[i].end < 0.3) lines[i].end = lines[i + 1].start;
  }
  return lines;
}

function srtTime(t: number): string {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const r = ms % 1000;
  const p = (n: number, l = 2) => n.toString().padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
}

export function toSrt(lines: CaptionLine[]): string {
  return lines.map((l, i) => `${i + 1}\n${srtTime(l.start)} --> ${srtTime(l.end)}\n${l.text}\n`).join("\n");
}

function assTime(t: number): string {
  const cs = Math.round(t * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const r = cs % 100;
  const p = (n: number) => n.toString().padStart(2, "0");
  return `${h}:${p(m)}:${p(s)}.${p(r)}`;
}

function assEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\n/g, " ");
}

interface StyleDef {
  font: string;
  bold: boolean;
  primary: string; // &HAABBGGRR
  secondary: string;
  outline: string;
  back: string;
  borderStyle: 1 | 3;
  outlineW: number;
  shadow: number;
  upper: boolean;
}

const STYLES: Record<CaptionSettings["style"], StyleDef> = {
  clean: {
    font: "Arial",
    bold: false,
    primary: "&H00FFFFFF",
    secondary: "&H00FFFFFF",
    outline: "&H00000000",
    back: "&H80000000",
    borderStyle: 1,
    outlineW: 2,
    shadow: 1,
    upper: false,
  },
  bold: {
    font: "Arial",
    bold: true,
    primary: "&H00FFFFFF",
    secondary: "&H00FFFFFF",
    outline: "&H00000000",
    back: "&H00000000",
    borderStyle: 1,
    outlineW: 4,
    shadow: 0,
    upper: true,
  },
  karaoke: {
    font: "Arial",
    bold: true,
    primary: "&H0000E5FF",
    secondary: "&H00FFFFFF",
    outline: "&H00000000",
    back: "&H00000000",
    borderStyle: 1,
    outlineW: 3,
    shadow: 0,
    upper: false,
  },
  minimal: {
    font: "Arial",
    bold: false,
    primary: "&H00FFFFFF",
    secondary: "&H00FFFFFF",
    outline: "&H00000000",
    back: "&H99000000",
    borderStyle: 3,
    outlineW: 6,
    shadow: 0,
    upper: false,
  },
};

/** Advanced SubStation Alpha subtitles for burn-in with ffmpeg's `subtitles` filter. */
export function toAss(lines: CaptionLine[], settings: CaptionSettings, width: number, height: number): string {
  const st = STYLES[settings.style];
  const W = width || 1920;
  const H = height || 1080;
  const base = Math.round(H * { small: 0.045, medium: 0.06, large: 0.08 }[settings.size]);
  const align = { bottom: 2, middle: 5, top: 8 }[settings.position];
  const marginV = Math.round(H * 0.08);
  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${st.font},${base},${st.primary},${st.secondary},${st.outline},${st.back},${st.bold ? -1 : 0},0,0,0,100,100,0,0,${st.borderStyle},${st.outlineW},${st.shadow},${align},60,60,${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const events = lines.map((l) => {
    let text: string;
    if (settings.style === "karaoke") {
      // \kf = fill sweep per word, duration in centiseconds
      text = l.words
        .map((w, i) => {
          const next = l.words[i + 1];
          const dur = Math.max(1, Math.round(((next ? next.start : l.end) - w.start) * 100));
          return `{\\kf${dur}}${assEscape(w.text)}`;
        })
        .join(" ");
    } else {
      text = assEscape(l.text);
    }
    if (st.upper) text = text.toUpperCase().replace(/\\KF/g, "\\kf");
    return `Dialogue: 0,${assTime(l.start)},${assTime(l.end)},Default,,0,0,0,,${text}`;
  });
  return [...header, ...events, ""].join("\n");
}
