import { memo, useEffect, useMemo, useRef } from "react";
import type { Edl, Word } from "@ave/engine/core";
import { applyFixes, clearRange, cutSelection, dismissFixes, isRemoved, restoreSelection, seek, setRange, useStore } from "../store";
import { Icon } from "./Icon";
import { TranscriptionStatus } from "./TranscriptionStatus";

const Words = memo(function Words({
  words,
  edl,
  sel,
  fixes,
  onDown,
  onEnter,
}: {
  words: Word[];
  edl: Edl;
  sel: [number, number] | null;
  fixes: Set<number>;
  onDown: (i: number) => void;
  onEnter: (i: number) => void;
}) {
  return (
    <>
      {words.map((w, i) => {
        const cls = [isRemoved(w, edl) ? "cut" : "", sel && i >= sel[0] && i <= sel[1] ? "sel" : "", fixes.has(w.id) ? "fix" : ""].join(" ");
        return (
          <span key={w.id} data-i={i} className={cls} onMouseDown={() => onDown(i)} onMouseEnter={() => onEnter(i)}>
            {w.text}{" "}
          </span>
        );
      })}
    </>
  );
});

/** Edit by text: drag across words (this marks the same in/out range as the timeline), press Delete. */
export function TranscriptPanel() {
  const project = useStore((s) => s.project)!;
  const time = useStore((s) => s.time);
  const range = useStore((s) => s.range);
  const words = useMemo(() => project.transcript?.words ?? [], [project.transcript]);
  const drag = useRef<{ from: number; moved: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const fixIds = useMemo(() => new Set(project.fixes.map((f) => f.wordId)), [project.fixes]);

  // Words inside the marked range (from here or from the timeline).
  const sel = useMemo<[number, number] | null>(() => {
    if (range.in === null || range.out === null) return null;
    const a = Math.min(range.in, range.out);
    const b = Math.max(range.in, range.out);
    let first = -1;
    let last = -1;
    words.forEach((w, i) => {
      const mid = (w.start + w.end) / 2;
      if (mid >= a && mid < b) {
        if (first < 0) first = i;
        last = i;
      }
    });
    return first < 0 ? null : [first, last];
  }, [range, words]);

  const select = (a: number, b: number) => {
    const i = Math.min(a, b);
    const j = Math.max(a, b);
    setRange({ in: words[i].start, out: words[j + 1]?.start ?? words[j].end });
  };

  // Highlight the word under the playhead without re-rendering thousands of spans.
  useEffect(() => {
    const el = box.current;
    if (!el || !words.length) return;
    let lo = 0;
    let hi = words.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (words[mid].start <= time) lo = mid;
      else hi = mid - 1;
    }
    el.querySelector("span.now")?.classList.remove("now");
    const span = el.querySelector(`span[data-i="${lo}"]`);
    span?.classList.add("now");
  }, [time, words]);

  useEffect(() => {
    const up = () => {
      const d = drag.current;
      drag.current = null;
      if (d && !d.moved) {
        seek(words[d.from].start);
        clearRange();
      }
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, [words]);

  if (!project.transcript)
    return (
      <div className="tabbody">
        <TranscriptionStatus />
      </div>
    );

  return (
    <>
      <div className="tabbar">
        {sel ? (
          <>
            <span className="faint mono">{sel[1] - sel[0] + 1} words</span>
            <div className="grow" />
            <button className="ghost sm" onClick={clearRange}>
              Clear
            </button>
            <button className="sm" onClick={restoreSelection}>
              <Icon name="restore" size={14} /> Restore
            </button>
            <button className="primary sm" onClick={cutSelection}>
              <Icon name="scissors" size={14} /> Cut <kbd>Del</kbd>
            </button>
          </>
        ) : (
          <span className="faint">Click a word to jump to it. Drag across words, then press Delete to cut them.</span>
        )}
      </div>
      {project.fixes.length > 0 && (
        <div className="summary" style={{ margin: "12px 14px 0" }}>
          <Icon name="sparkle" />
          <div className="grow">
            Claude spotted {project.fixes.length} likely transcription mistake{project.fixes.length > 1 ? "s" : ""}, underlined below:{" "}
            {project.fixes
              .slice(0, 5)
              .map((f) => `"${words.find((w) => w.id === f.wordId)?.text}" → "${f.replacement}"`)
              .join(", ")}
            {project.fixes.length > 5 && "…"}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="primary sm" onClick={() => applyFixes(project.fixes.map((f) => f.wordId))}>
                Correct all
              </button>
              <button className="sm" onClick={dismissFixes}>
                Ignore
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="tabbody transcript" ref={box} style={{ padding: "18px 20px" }}>
        <Words
          words={words}
          edl={project.edl}
          sel={sel}
          fixes={fixIds}
          onDown={(i) => {
            drag.current = { from: i, moved: false };
          }}
          onEnter={(i) => {
            const d = drag.current;
            if (!d) return;
            d.moved = true;
            select(d.from, i);
          }}
        />
      </div>
    </>
  );
}
