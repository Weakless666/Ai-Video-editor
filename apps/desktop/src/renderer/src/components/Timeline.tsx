import { useEffect, useRef, useState } from "react";
import { mergeRanges } from "@ave/engine/core";
import { seek, useStore } from "../store";
import { clock } from "../format";

const C = {
  wave: "#5d5a55",
  waveKept: "#a9a49b",
  amber: "rgba(232,176,75,0.28)",
  clay: "rgba(217,119,87,0.32)",
  sel: "rgba(238,234,227,0.22)",
  cut: "#e5534b",
  ruler: "#6f6c67",
};

function hatch(g: CanvasRenderingContext2D, dpr: number): CanvasPattern | string {
  const s = Math.round(7 * dpr);
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  x.fillStyle = "rgba(229,83,75,0.12)";
  x.fillRect(0, 0, s, s);
  x.strokeStyle = "rgba(229,83,75,0.75)";
  x.lineWidth = 1.6 * dpr;
  x.beginPath();
  for (const o of [-s, 0, s]) {
    x.moveTo(o, s);
    x.lineTo(o + s, 0);
  }
  x.stroke();
  const p = g.createPattern(c, "repeat");
  p?.setTransform(new DOMMatrix().scale(1 / dpr));
  return p ?? "rgba(229,83,75,0.4)";
}

/** Whole-video overview. Click or drag to scrub. Cut regions are hatched. */
export function Timeline() {
  const opened = useStore((s) => s.opened)!;
  const project = useStore((s) => s.project)!;
  const time = useStore((s) => s.time);
  const selected = useStore((s) => s.selectedSuggestion);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const dragging = useRef(false);
  const duration = project.media.duration;

  useEffect(() => {
    const c = canvas.current!;
    const ro = new ResizeObserver(() => setWidth(c.clientWidth));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !width) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth;
    const H = c.clientHeight;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, W, H);
    const x = (t: number) => (t / duration) * W;
    const top = 24;
    const h = H - top - 22;
    const cuts = mergeRanges(project.edl.cuts, duration);
    const isCut = (t: number) => cuts.some((r) => t >= r.start && t < r.end);

    // suggestion bands (behind the waveform)
    for (const s of project.suggestions) {
      if (s.status !== "pending") continue;
      g.fillStyle = s.id === selected ? C.sel : s.source === "claude" ? C.clay : C.amber;
      g.fillRect(x(s.start), top, Math.max(2, x(s.end) - x(s.start)), h);
    }
    // waveform: bright where kept, dim where cut
    const peaks = opened.peaks;
    if (peaks.length) {
      const per = peaks.length / W;
      for (let px = 0; px < W; px++) {
        let m = 0;
        const a = Math.floor(px * per);
        const b = Math.max(a + 1, Math.floor((px + 1) * per));
        for (let i = a; i < b && i < peaks.length; i++) m = Math.max(m, peaks[i]);
        const bh = Math.max(1, Math.min(1, m * 2.4) * h);
        g.fillStyle = isCut(((px + 0.5) / W) * duration) ? C.wave : C.waveKept;
        g.fillRect(px, top + (h - bh) / 2, 1, bh);
      }
    }
    // cut regions: hatch + edges
    const pat = hatch(g, dpr);
    for (const r of cuts) {
      const x0 = x(r.start);
      const w = Math.max(1.5, x(r.end) - x0);
      g.fillStyle = pat;
      g.fillRect(x0, top, w, h);
      g.fillStyle = C.cut;
      g.fillRect(x0, top, 1, h);
      g.fillRect(x0 + w - 1, top, 1, h);
    }
    // ruler
    g.fillStyle = C.ruler;
    g.font = "10.5px 'IBM Plex Mono', monospace";
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find((s) => (s / duration) * W > 64) ?? 3600;
    for (let t = 0; t <= duration; t += step) {
      g.fillRect(Math.round(x(t)), 0, 1, 7);
      g.fillText(clock(t), x(t) + 4, 15);
    }
  }, [opened.peaks, project.suggestions, project.edl, duration, width, selected]);

  const tAt = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((e.clientX - r.left) / r.width) * duration));
  };

  return (
    <div className="timeline">
      <canvas
        ref={canvas}
        aria-label="Timeline"
        onMouseDown={(e) => {
          dragging.current = true;
          seek(tAt(e));
        }}
        onMouseMove={(e) => {
          const t = tAt(e);
          setHover(t);
          if (dragging.current && e.buttons === 1) seek(t);
        }}
        onMouseUp={() => (dragging.current = false)}
        onMouseLeave={() => {
          dragging.current = false;
          setHover(null);
        }}
      />
      <div className="playhead" style={{ left: `${(time / duration) * 100}%` }} />
      {hover !== null && (
        <div className="hovertime" style={{ left: `${(hover / duration) * 100}%` }}>
          {clock(hover)}
        </div>
      )}
      <div className="legend">
        <span>
          <i style={{ background: "var(--hatch), rgba(229,83,75,.12)" }} /> Cut
        </span>
        <span>
          <i style={{ background: "var(--amber)", opacity: 0.7 }} /> Cleanup to review
        </span>
        <span>
          <i style={{ background: "var(--clay)", opacity: 0.8 }} /> Claude suggestion
        </span>
      </div>
    </div>
  );
}
