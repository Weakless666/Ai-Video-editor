import { useEffect, useRef, useState } from "react";
import { mergeRanges } from "@ave/engine/core";
import { seek, useStore } from "../store";
import { clock } from "../format";

/** Whole-video overview: waveform, removed parts (red), pending suggestions (amber). */
export function Timeline() {
  const opened = useStore((s) => s.opened)!;
  const project = useStore((s) => s.project)!;
  const time = useStore((s) => s.time);
  const selected = useStore((s) => s.selectedSuggestion);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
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
    const top = 22;
    const h = H - top - 22; // bottom strip holds the legend

    // waveform
    const peaks = opened.peaks;
    g.fillStyle = "#5b6475";
    if (peaks.length) {
      const per = peaks.length / W;
      for (let px = 0; px < W; px++) {
        let m = 0;
        const a = Math.floor(px * per);
        const b = Math.max(a + 1, Math.floor((px + 1) * per));
        for (let i = a; i < b && i < peaks.length; i++) m = Math.max(m, peaks[i]);
        const bh = Math.max(1, Math.min(1, m * 2.2) * h);
        g.fillRect(px, top + (h - bh) / 2, 1, bh);
      }
    }
    // pending suggestions
    for (const s of project.suggestions) {
      if (s.status !== "pending") continue;
      g.fillStyle = s.id === selected ? "rgba(124,108,255,0.55)" : s.source === "claude" ? "rgba(165,151,255,0.35)" : "rgba(245,184,74,0.3)";
      g.fillRect(x(s.start), top, Math.max(2, x(s.end) - x(s.start)), h);
    }
    // cuts
    g.fillStyle = "rgba(255,107,107,0.45)";
    for (const r of mergeRanges(project.edl.cuts, duration)) g.fillRect(x(r.start), top, Math.max(1, x(r.end) - x(r.start)), h);
    // time ruler
    g.fillStyle = "#6b7385";
    g.font = "11px Inter, sans-serif";
    const step = [5, 10, 30, 60, 120, 300, 600, 1200].find((s) => (s / duration) * W > 70) ?? 1800;
    for (let t = 0; t < duration; t += step) {
      g.fillRect(x(t), 0, 1, 6);
      g.fillText(clock(t), x(t) + 3, 14);
    }
  }, [opened.peaks, project.suggestions, project.edl, duration, width, selected]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * duration);
  };

  return (
    <div className="timeline">
      <canvas ref={canvas} onClick={onClick} />
      <div style={{ position: "absolute", top: 0, bottom: 0, left: `${(time / duration) * 100}%`, width: 2, background: "#fff", pointerEvents: "none" }} />
      <div className="faint" style={{ position: "absolute", right: 10, bottom: 3, pointerEvents: "none" }}>
        <span style={{ color: "#ff8a8a" }}>■</span> removed <span style={{ color: "#f5b84a", marginLeft: 6 }}>■</span> cleanup <span style={{ color: "#a597ff", marginLeft: 6 }}>■</span> AI suggestion
      </div>
    </div>
  );
}
