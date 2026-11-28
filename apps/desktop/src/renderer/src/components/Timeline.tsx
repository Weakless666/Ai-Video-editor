import { useCallback, useEffect, useRef, useState } from "react";
import { mergeRanges } from "@ave/engine/core";
import { clearRange, cutSelection, restoreSelection, seek, setRange, useStore } from "../store";
import { clock, preciseClock } from "../format";
import { Icon } from "./Icon";

const C = {
  wave: "#5d5a55",
  waveKept: "#a9a49b",
  amber: "rgba(232,176,75,0.28)",
  clay: "rgba(217,119,87,0.32)",
  sel: "rgba(238,234,227,0.22)",
  cut: "#e5534b",
  ruler: "#6f6c67",
  range: "rgba(238,234,227,0.12)",
  rangeEdge: "#eeeae3",
};

const RULER = 20;
const STRIP = 46;
const GAP = 4;
const MIN_SPAN = 2; // seconds visible at maximum zoom

function hatch(g: CanvasRenderingContext2D, dpr: number): CanvasPattern | string {
  const s = Math.round(7 * dpr);
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  x.fillStyle = "rgba(229,83,75,0.14)";
  x.fillRect(0, 0, s, s);
  x.strokeStyle = "rgba(229,83,75,0.8)";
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

/**
 * Zoomable timeline: ruler, thumbnail strip, waveform. Click/drag scrubs, Shift-drag marks a range,
 * clicking a cut selects it (Restore brings it back), Ctrl/⌘+wheel zooms, wheel scrolls.
 */
export function Timeline() {
  const opened = useStore((s) => s.opened)!;
  const project = useStore((s) => s.project)!;
  const time = useStore((s) => s.time);
  const range = useStore((s) => s.range);
  const selected = useStore((s) => s.selectedSuggestion);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);
  const [sprite, setSprite] = useState<HTMLImageElement | null>(null);
  const duration = project.media.duration;
  const [view, setView] = useState({ start: 0, span: duration });
  const drag = useRef<{ mode: "scrub" | "range" | "maybe-cut"; anchor: number; x: number } | null>(null);

  const clampView = useCallback(
    (start: number, span: number) => {
      const s = Math.min(duration, Math.max(Math.min(MIN_SPAN, duration), span));
      return { start: Math.min(Math.max(0, start), duration - s), span: s };
    },
    [duration],
  );

  useEffect(() => setView({ start: 0, span: duration }), [duration]);

  useEffect(() => {
    const c = canvas.current!;
    const ro = new ResizeObserver(() => setSize({ w: c.clientWidth, h: c.clientHeight }));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!opened.filmstrip) return setSprite(null);
    const img = new Image();
    img.onload = () => setSprite(img);
    img.src = opened.filmstrip.url;
  }, [opened.filmstrip]);

  // Keep the playhead in view while playing (page forward like an NLE).
  useEffect(() => {
    if (view.span >= duration) return;
    if (time < view.start || time > view.start + view.span) setView((v) => clampView(time - v.span * 0.1, v.span));
  }, [time, view.start, view.span, duration, clampView]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    const W = size.w;
    const H = size.h;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, W, H);
    const x = (t: number) => ((t - view.start) / view.span) * W;
    const tOf = (px: number) => view.start + (px / W) * view.span;
    const hasStrip = !!opened.filmstrip;
    const stripTop = RULER;
    const waveTop = RULER + (hasStrip ? STRIP + GAP : 0);
    const waveH = H - waveTop - 2;
    const cuts = mergeRanges(project.edl.cuts, duration);
    const isCut = (t: number) => cuts.some((r) => t >= r.start && t < r.end);

    // thumbnails
    const fs = opened.filmstrip;
    if (fs && sprite) {
      const tw = (STRIP * fs.tileWidth) / fs.tileHeight;
      g.save();
      g.beginPath();
      g.roundRect(0, stripTop, W, STRIP, 4);
      g.clip();
      for (let px = 0; px < W; px += tw) {
        const t = tOf(px + tw / 2);
        const idx = Math.min(fs.count - 1, Math.max(0, Math.floor(t / fs.interval)));
        g.drawImage(sprite, idx * fs.tileWidth, 0, fs.tileWidth, fs.tileHeight, px, stripTop, tw, STRIP);
      }
      g.restore();
      g.fillStyle = "rgba(13,15,19,0.35)";
      g.fillRect(0, stripTop, W, STRIP);
    } else if (hasStrip) {
      g.fillStyle = "#1c2028";
      g.fillRect(0, stripTop, W, STRIP);
    }

    // suggestion bands
    for (const s of project.suggestions) {
      if (s.status !== "pending" || s.end < view.start || s.start > view.start + view.span) continue;
      g.fillStyle = s.id === selected ? C.sel : s.source === "claude" ? C.clay : C.amber;
      g.fillRect(x(s.start), waveTop, Math.max(2, x(s.end) - x(s.start)), waveH);
    }

    // waveform: bright where kept, dim where cut
    const peaks = opened.peaks;
    if (peaks.length) {
      const pps = opened.peaksPerSecond;
      for (let px = 0; px < W; px++) {
        const t0 = tOf(px);
        const t1 = tOf(px + 1);
        let m = 0;
        const a = Math.floor(t0 * pps);
        const b = Math.max(a + 1, Math.ceil(t1 * pps));
        for (let i = a; i < b && i < peaks.length; i++) m = Math.max(m, peaks[i]);
        const bh = Math.max(1, Math.min(1, m * 2.4) * waveH);
        g.fillStyle = isCut((t0 + t1) / 2) ? C.wave : C.waveKept;
        g.fillRect(px, waveTop + (waveH - bh) / 2, 1, bh);
      }
    }

    // cut regions across strip + waveform
    const pat = hatch(g, dpr);
    const top = hasStrip ? stripTop : waveTop;
    const bottom = waveTop + waveH;
    for (const r of cuts) {
      if (r.end < view.start || r.start > view.start + view.span) continue;
      const x0 = x(r.start);
      const w = Math.max(1.5, x(r.end) - x0);
      g.fillStyle = pat;
      g.fillRect(x0, top, w, bottom - top);
      g.fillStyle = C.cut;
      g.fillRect(x0, top, 1, bottom - top);
      g.fillRect(x0 + w - 1, top, 1, bottom - top);
    }

    // in/out range
    if (range.in !== null) {
      const a = range.in;
      const b = range.out ?? a;
      const x0 = x(Math.min(a, b));
      const x1 = x(Math.max(a, b));
      g.fillStyle = C.range;
      g.fillRect(x0, RULER, x1 - x0, H - RULER);
      g.fillStyle = C.rangeEdge;
      g.fillRect(x0, RULER, 1.5, H - RULER);
      if (range.out !== null) g.fillRect(x1 - 1.5, RULER, 1.5, H - RULER);
      g.fillRect(x0, 0, x1 - x0 || 1.5, 3);
    }

    // ruler
    g.fillStyle = C.ruler;
    g.font = "10.5px 'IBM Plex Mono', monospace";
    const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find((s) => (s / view.span) * W > 70) ?? 3600;
    for (let t = Math.ceil(view.start / step) * step; t <= view.start + view.span; t += step) {
      g.fillRect(Math.round(x(t)), 0, 1, 6);
      g.fillText(step < 1 ? preciseClock(t) : clock(t), x(t) + 4, 14);
    }
  }, [opened.peaks, opened.peaksPerSecond, opened.filmstrip, sprite, project.suggestions, project.edl, duration, size, selected, view, range]);

  const tAt = (clientX: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return Math.min(duration, Math.max(0, view.start + ((clientX - r.left) / r.width) * view.span));
  };

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      const t = tAt(e.clientX);
      const factor = Math.exp(e.deltaY * 0.0025);
      const span = view.span * factor;
      const frac = (t - view.start) / view.span;
      setView(clampView(t - frac * span, span));
    } else {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (view.span < duration) setView(clampView(view.start + (d / (size.w || 1)) * view.span, view.span));
    }
  };

  const zoomBy = (f: number) => setView((v) => clampView(time - (time - v.start) * f, v.span * f));
  const zoomed = view.span < duration - 0.01;
  const cutAt = (t: number) => mergeRanges(project.edl.cuts, duration).find((r) => t >= r.start && t < r.end);
  const r = range.in !== null && range.out !== null ? { start: Math.min(range.in, range.out), end: Math.max(range.in, range.out) } : null;
  const rangeHasCut = !!r && mergeRanges(project.edl.cuts, duration).some((c) => c.start < r.end && c.end > r.start);

  return (
    <div className="timeline">
      <div className="timeline-canvas" onWheel={onWheel}>
        <canvas
          ref={canvas}
          aria-label="Timeline"
          onMouseDown={(e) => {
            const t = tAt(e.clientX);
            if (e.shiftKey) {
              drag.current = { mode: "range", anchor: t, x: e.clientX };
              setRange({ in: t, out: t });
            } else {
              drag.current = { mode: cutAt(t) ? "maybe-cut" : "scrub", anchor: t, x: e.clientX };
              seek(t);
            }
          }}
          onMouseMove={(e) => {
            const t = tAt(e.clientX);
            setHover(t);
            const d = drag.current;
            if (!d || e.buttons !== 1) return;
            if (d.mode === "range") setRange({ in: d.anchor, out: t });
            else {
              if (d.mode === "maybe-cut" && Math.abs(e.clientX - d.x) > 3) d.mode = "scrub";
              seek(t);
            }
          }}
          onMouseUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (d?.mode === "maybe-cut") {
              const c = cutAt(tAt(e.clientX));
              if (c) setRange({ in: c.start, out: c.end });
            }
          }}
          onMouseLeave={() => {
            drag.current = null;
            setHover(null);
          }}
        />
        <div className="playhead" style={{ left: `${((time - view.start) / view.span) * 100}%` }} />
        {hover !== null && (
          <div className="hovertime" style={{ left: `${((hover - view.start) / view.span) * 100}%` }}>
            {preciseClock(hover)}
          </div>
        )}
      </div>
      <div className="timeline-bar">
        <div className="row" style={{ gap: 2 }}>
          <button className="ghost icon-only sm" onClick={() => zoomBy(1.6)} disabled={!zoomed} aria-label="Zoom out" title="Zoom out (Ctrl/⌘ + wheel)">
            <Icon name="minus" size={14} />
          </button>
          <button className="ghost icon-only sm" onClick={() => zoomBy(1 / 1.6)} aria-label="Zoom in" title="Zoom in (Ctrl/⌘ + wheel)">
            <Icon name="plus" size={14} />
          </button>
          <button className="ghost sm" onClick={() => setView({ start: 0, span: duration })} disabled={!zoomed} title="Show the whole video">
            Fit
          </button>
        </div>
        <span className="divider" />
        {r ? (
          <div className="row" style={{ gap: 6 }}>
            <span className="mono faint">
              {preciseClock(r.start)} → {preciseClock(r.end)} · {(r.end - r.start).toFixed(1)} s
            </span>
            <button className="primary sm" onClick={cutSelection}>
              <Icon name="scissors" size={13} /> Cut <kbd>Del</kbd>
            </button>
            {rangeHasCut && (
              <button className="sm" onClick={restoreSelection}>
                <Icon name="restore" size={13} /> Restore
              </button>
            )}
            <button className="ghost sm" onClick={clearRange}>
              Clear <kbd>X</kbd>
            </button>
          </div>
        ) : (
          <span className="faint">
            Mark a range with <kbd>I</kbd> and <kbd>O</kbd> or Shift-drag, then <kbd>Del</kbd> to cut. Click a cut to restore it.
          </span>
        )}
        <div className="grow" />
        <div className="legend">
          <span>
            <i style={{ background: "var(--hatch), rgba(229,83,75,.12)" }} /> Cut
          </span>
          <span>
            <i style={{ background: "var(--amber)", opacity: 0.7 }} /> Cleanup
          </span>
          <span>
            <i style={{ background: "var(--clay)", opacity: 0.8 }} /> Claude
          </span>
        </div>
      </div>
    </div>
  );
}
