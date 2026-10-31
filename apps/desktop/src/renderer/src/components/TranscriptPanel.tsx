import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Edl, Word } from "@ave/engine/core";
import { applyFixes, cutRange, dismissFixes, isRemoved, restoreRangeAction, seek, useStore } from "../store";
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

/** Edit by text: select words, press Delete. */
export function TranscriptPanel() {
  const project = useStore((s) => s.project)!;
  const time = useStore((s) => s.time);
  const words = useMemo(() => project.transcript?.words ?? [], [project.transcript]);
  const [sel, setSel] = useState<[number, number] | null>(null);
  const drag = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const fixIds = useMemo(() => new Set(project.fixes.map((f) => f.wordId)), [project.fixes]);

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
      if (drag.current !== null && sel && sel[0] === sel[1]) {
        seek(words[sel[0]].start);
        setSel(null);
      }
      drag.current = null;
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, [sel, words]);

  const range = sel && { start: words[sel[0]].start, end: words[sel[1] + 1]?.start ?? words[sel[1]].end };
  const cut = () => {
    if (!range) return;
    cutRange(range);
    setSel(null);
  };
  const restore = () => {
    if (!range) return;
    restoreRangeAction(range);
    setSel(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && sel && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        cut();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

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
            <button className="ghost sm" onClick={() => setSel(null)}>
              Clear
            </button>
            <button className="sm" onClick={restore}>
              <Icon name="restore" size={14} /> Restore
            </button>
            <button className="primary sm" onClick={cut}>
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
            drag.current = i;
            setSel([i, i]);
          }}
          onEnter={(i) => {
            if (drag.current === null) return;
            setSel([Math.min(drag.current, i), Math.max(drag.current, i)]);
          }}
        />
      </div>
    </>
  );
}
