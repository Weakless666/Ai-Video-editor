import { keepSegments, type Chapter, type Edl, type TimeRange } from "@ave/engine/core";

export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? m.toString().padStart(2, "0") : String(m);
  return `${h ? h + ":" : ""}${mm}:${sec.toString().padStart(2, "0")}`;
}

/** m:ss.t (tenths), for precise positions on the timeline. */
export function preciseClock(t: number): string {
  const v = Math.max(0, t);
  const m = Math.floor(v / 60);
  const sec = v - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
}

/** h:mm:ss:ff broadcast-style timecode at the media's frame rate. */
export function timecode(t: number, fps: number): string {
  const f = fps > 0 ? fps : 30;
  const total = Math.max(0, Math.round(t * f));
  const frames = total % Math.round(f);
  const secs = Math.floor(total / Math.round(f));
  const p = (n: number) => n.toString().padStart(2, "0");
  return `${Math.floor(secs / 3600)}:${p(Math.floor((secs % 3600) / 60))}:${p(secs % 60)}:${p(frames)}`;
}

export function money(usd: number): string {
  if (usd < 0.01) return "<$0.01";
  return `$${usd.toFixed(2)}`;
}

/** Source time → edited-video time; times inside a cut map to the next kept frame. */
export function toOutputTime(t: number, segments: TimeRange[]): number {
  let offset = 0;
  for (const s of segments) {
    if (t < s.start) return offset;
    if (t < s.end) return offset + (t - s.start);
    offset += s.end - s.start;
  }
  return offset;
}

/** YouTube-ready chapter list, timed to the EDITED video. */
export function chaptersText(chapters: Chapter[], edl: Edl, duration: number): string {
  const segs = keepSegments(edl, duration);
  const seen = new Set<number>();
  const lines: string[] = [];
  for (const c of chapters) {
    const t = Math.floor(toOutputTime(c.start, segs));
    if (seen.has(t)) continue;
    seen.add(t);
    lines.push(`${clock(t)} ${c.title}`);
  }
  return lines.join("\n");
}

export const KIND_LABEL: Record<string, string> = {
  silence: "Silence",
  filler: "Filler word",
  bad_take: "Bad take",
  tangent: "Tangent",
  hook: "Stronger hook",
  redundant: "Repetition",
  custom: "Your request",
};
