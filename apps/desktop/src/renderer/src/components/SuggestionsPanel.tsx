import { useMemo, useState } from "react";
import type { Suggestion, Word } from "@ave/engine/core";
import {
  analyzeWithClaude,
  applySuggestions,
  askClaude,
  autoClean,
  previewSuggestion,
  resetSuggestion,
  seek,
  selectSuggestion,
  skipSuggestions,
  useStore,
} from "../store";
import { KIND_LABEL, clock, money } from "../format";

type Filter = "all" | "claude" | "local";

function quote(s: Suggestion, words: Word[]): string {
  const inRange = words.filter((w) => (s.fromWord !== undefined && s.toWord !== undefined ? w.id >= s.fromWord && w.id <= s.toWord : w.start < s.end && w.end > s.start));
  if (!inRange.length) return s.kind === "silence" ? `(${(s.end - s.start).toFixed(1)}s of silence)` : "";
  const text = inRange.map((w) => w.text).join(" ");
  return text.length > 220 ? text.slice(0, 220) + "…" : text;
}

function Card({ s, words, selected }: { s: Suggestion; words: Word[]; selected: boolean }) {
  return (
    <div className={`sug ${s.status} ${selected ? "sel" : ""}`} onClick={() => selectSuggestion(s.id)}>
      <div className="row">
        <b>{KIND_LABEL[s.kind] ?? s.kind}</b>
        <span className={`pill ${s.source === "claude" ? "ai" : ""}`}>{s.source === "claude" ? "✨ Claude" : "free"}</span>
        <a
          className="faint"
          onClick={(e) => {
            e.stopPropagation();
            seek(s.start);
          }}
        >
          {clock(s.start)}–{clock(s.end)}
        </a>
        <div className="grow" />
        <div className="conf" title={`Confidence ${Math.round(s.confidence * 100)}%`}>
          <i style={{ width: `${s.confidence * 100}%` }} />
        </div>
      </div>
      {s.source === "claude" && <div style={{ fontSize: 13, marginTop: 4 }}>{s.title}</div>}
      <div className="quote">{quote(s, words)}</div>
      {s.reason && s.source === "claude" && <div className="reason">{s.reason}</div>}
      <div className="row" onClick={(e) => e.stopPropagation()}>
        {s.status === "pending" ? (
          <>
            <button className="primary" onClick={() => applySuggestions([s.id])}>
              ✂ Apply
            </button>
            <button onClick={() => skipSuggestions([s.id])}>Skip</button>
            <button className="ghost" onClick={() => previewSuggestion(s)} title="Hear how it sounds with this part removed">
              ▶ Preview
            </button>
          </>
        ) : (
          <>
            <span className={`pill ${s.status === "applied" ? "ok" : ""}`}>{s.status === "applied" ? "✓ Applied" : "Skipped"}</span>
            <button className="ghost" onClick={() => resetSuggestion(s.id)}>
              Undo
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function SuggestionsPanel() {
  const project = useStore((s) => s.project)!;
  const selected = useStore((s) => s.selectedSuggestion);
  const askLog = useStore((s) => s.askLog);
  const estimate = useStore((s) => s.estimate);
  const busy = Object.values(useStore((s) => s.jobs)).some((j) => j.label.includes("Claude"));
  const [filter, setFilter] = useState<Filter>("all");
  const [showDone, setShowDone] = useState(false);
  const [q, setQ] = useState("");
  const words = project.transcript?.words ?? [];

  const list = useMemo(
    () => project.suggestions.filter((s) => (filter === "all" || s.source === filter) && (showDone || s.status === "pending")),
    [project.suggestions, filter, showDone],
  );
  const pending = list.filter((s) => s.status === "pending");
  const counts = {
    claude: project.suggestions.filter((s) => s.source === "claude" && s.status === "pending").length,
    local: project.suggestions.filter((s) => s.source === "local" && s.status === "pending").length,
  };

  const send = () => {
    const text = q.trim();
    if (!text) return;
    setQ("");
    void askClaude(text);
  };

  return (
    <>
      <div className="tabbody">
        {!project.transcript ? (
          <div className="empty">
            <div style={{ fontSize: 32 }}>📝</div>
            <p>Transcribing your video… suggestions appear when it's done.</p>
          </div>
        ) : project.suggestions.length === 0 ? (
          <div className="empty">
            <div style={{ fontSize: 32 }}>✨</div>
            <h2>Where to start</h2>
            <p>
              <b>⚡ Auto-clean</b> removes pauses and "um"s instantly, for free.
            </p>
            <button className="primary big" onClick={autoClean}>
              ⚡ Auto-clean now
            </button>
            <p style={{ marginTop: 16 }}>
              Then let Claude find bad takes, tangents, chapters & titles{estimate !== null && <> (~{money(estimate)})</>}.
            </p>
            <button className="big" onClick={() => void analyzeWithClaude()} disabled={busy}>
              ✨ Analyze with Claude
            </button>
          </div>
        ) : (
          <>
            {project.summary && <div className="summary">✨ {project.summary}</div>}
            <div className="row" style={{ marginBottom: 10 }}>
              <div className="seg">
                {(["all", "claude", "local"] as Filter[]).map((f) => (
                  <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                    {f === "all" ? `All (${counts.claude + counts.local})` : f === "claude" ? `✨ AI (${counts.claude})` : `Cleanup (${counts.local})`}
                  </button>
                ))}
              </div>
              <div className="grow" />
              <label className="faint row" style={{ gap: 4 }}>
                <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> show done
              </label>
            </div>
            {pending.length > 1 && (
              <div className="row" style={{ marginBottom: 10 }}>
                <button className="primary" onClick={() => applySuggestions(pending.map((s) => s.id))}>
                  ✂ Apply all {pending.length}
                </button>
                <button onClick={() => skipSuggestions(pending.map((s) => s.id))}>Skip all</button>
              </div>
            )}
            {list.length === 0 && <div className="empty">All done here 🎉 Ready to export?</div>}
            {list.map((s) => (
              <Card key={s.id} s={s} words={words} selected={s.id === selected} />
            ))}
          </>
        )}
        {askLog.map((l, i) => (
          <div key={i} className="asklog">
            <div className="faint">You: {l.q}</div>
            <div>✨ {l.a}</div>
            <div className="faint">{money(l.cost)}</div>
          </div>
        ))}
      </div>
      <div className="ask">
        <input
          placeholder='Ask Claude… e.g. "remove the part about pricing"'
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          disabled={!project.transcript || busy}
        />
        <button className="primary" onClick={send} disabled={!q.trim() || !project.transcript || busy}>
          Ask
        </button>
      </div>
    </>
  );
}
