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
import { Icon } from "./Icon";

type Filter = "all" | "claude" | "local";

function quote(s: Suggestion, words: Word[]): string {
  const inRange = words.filter((w) =>
    s.fromWord !== undefined && s.toWord !== undefined ? w.id >= s.fromWord && w.id <= s.toWord : w.start < s.end && w.end > s.start,
  );
  if (!inRange.length) return s.kind === "silence" ? `${(s.end - s.start).toFixed(1)} s of silence` : "";
  const text = inRange.map((w) => w.text).join(" ");
  return text.length > 220 ? text.slice(0, 220) + "…" : text;
}

function Confidence({ value }: { value: number }) {
  const bars = Math.max(1, Math.round(value * 5));
  return (
    <span className="conf" title={`${Math.round(value * 100)}% confident`} aria-label={`${Math.round(value * 100)}% confident`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} className={i < bars ? "on" : ""} />
      ))}
    </span>
  );
}

function Card({ s, words, selected }: { s: Suggestion; words: Word[]; selected: boolean }) {
  const isAi = s.source === "claude";
  return (
    <article className={`sug ${s.status} ${isAi ? "claude" : ""} ${selected ? "sel" : ""}`} onClick={() => selectSuggestion(s.id)}>
      <div className="sug-head">
        <b>{KIND_LABEL[s.kind] ?? s.kind}</b>
        {isAi ? (
          <span className="tag ai">
            <Icon name="sparkle" size={11} /> Claude
          </span>
        ) : (
          <span className="tag free">Free</span>
        )}
        <div className="grow" />
        <a
          className="faint mono"
          onClick={(e) => {
            e.stopPropagation();
            seek(s.start);
          }}
          title="Jump to this moment"
        >
          {clock(s.start)}–{clock(s.end)}
        </a>
        <Confidence value={s.confidence} />
      </div>
      {isAi && <div className="title">{s.title}</div>}
      <div className="quote">{quote(s, words)}</div>
      {isAi && s.reason && <div className="reason">{s.reason}</div>}
      <div className="sug-actions" onClick={(e) => e.stopPropagation()}>
        {s.status === "pending" ? (
          <>
            <button className="primary sm" onClick={() => applySuggestions([s.id])}>
              <Icon name="scissors" size={14} /> Cut
            </button>
            <button className="sm" onClick={() => skipSuggestions([s.id])}>
              Keep
            </button>
            <div className="grow" />
            <button className="ghost sm" onClick={() => previewSuggestion(s)} title="Play the moment with this part removed">
              <Icon name="headphones" size={14} /> Preview cut
            </button>
          </>
        ) : (
          <>
            <span className={`tag ${s.status === "applied" ? "ok" : ""}`}>{s.status === "applied" ? "Cut" : "Kept"}</span>
            <div className="grow" />
            <button className="ghost sm" onClick={() => resetSuggestion(s.id)}>
              <Icon name="restore" size={14} /> Reconsider
            </button>
          </>
        )}
      </div>
    </article>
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
  const done = project.suggestions.filter((s) => s.status !== "pending").length;
  const counts = {
    claude: project.suggestions.filter((s) => s.source === "claude" && s.status === "pending").length,
    local: project.suggestions.filter((s) => s.source === "local" && s.status === "pending").length,
  };
  const analyzed = project.suggestions.some((s) => s.source === "claude") || !!project.summary;

  const send = () => {
    const text = q.trim();
    if (!text) return;
    setQ("");
    void askClaude(text);
  };

  return (
    <>
      {project.suggestions.length > 0 && (
        <div className="tabbar">
          <div className="seg" role="tablist">
            {(["all", "claude", "local"] as Filter[]).map((f) => (
              <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {f === "all" ? `All ${counts.claude + counts.local}` : f === "claude" ? `Claude ${counts.claude}` : `Cleanup ${counts.local}`}
              </button>
            ))}
          </div>
          <div className="grow" />
          {done > 0 && (
            <label className="faint row" style={{ gap: 6 }}>
              <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show reviewed ({done})
            </label>
          )}
        </div>
      )}
      <div className="tabbody">
        {!project.transcript ? (
          <div className="empty">
            <div className="glyph">
              <Icon name="wave" size={22} />
            </div>
            <h3>Transcribing your video</h3>
            <p>Suggestions appear once the transcript is ready. This runs on your computer and usually takes a fraction of the video's length.</p>
          </div>
        ) : project.suggestions.length === 0 ? (
          <div className="empty">
            <h2 className="display">Two passes to a tight edit</h2>
            <div className="next-steps">
              <div className="next-step">
                <span className="num">1</span>
                <div className="txt">
                  <b>Auto-clean</b>
                  <span>Removes long pauses and filler words. Free.</span>
                </div>
                <button className="primary" onClick={autoClean}>
                  <Icon name="bolt" /> Auto-clean
                </button>
              </div>
              <div className="next-step">
                <span className="num">2</span>
                <div className="txt">
                  <b>Analyze with Claude</b>
                  <span>Bad takes, tangents, chapters, titles{estimate !== null && <> · about {money(estimate)}</>}</span>
                </div>
                <button className="ai" onClick={() => void analyzeWithClaude()} disabled={busy}>
                  <Icon name="sparkle" /> Analyze
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {project.summary && (
              <div className="summary">
                <Icon name="sparkle" />
                <span>{project.summary}</span>
              </div>
            )}
            {!analyzed && (
              <div className="bulk">
                <span className="grow faint">Next: let Claude look for bad takes and tangents{estimate !== null && <> (about {money(estimate)})</>}.</span>
                <button className="ai sm" onClick={() => void analyzeWithClaude()} disabled={busy}>
                  <Icon name="sparkle" size={14} /> Analyze
                </button>
              </div>
            )}
            {pending.length > 1 && (
              <div className="bulk">
                <span className="grow muted">{pending.length} suggestions to review</span>
                <button className="sm" onClick={() => skipSuggestions(pending.map((s) => s.id))}>
                  Keep all
                </button>
                <button className="primary sm" onClick={() => applySuggestions(pending.map((s) => s.id))}>
                  <Icon name="scissors" size={14} /> Cut all
                </button>
              </div>
            )}
            {list.length === 0 && (
              <div className="empty">
                <div className="glyph">
                  <Icon name="check" size={22} />
                </div>
                <h3>Everything reviewed</h3>
                <p>Play it back once, then export when you're happy.</p>
              </div>
            )}
            {list.map((s) => (
              <Card key={s.id} s={s} words={words} selected={s.id === selected} />
            ))}
          </>
        )}
        {askLog.map((l, i) => (
          <div key={i} className="asklog">
            <div className="q">{l.q}</div>
            <div>{l.a}</div>
            <div className="faint mono" style={{ marginTop: 4 }}>
              {money(l.cost)}
            </div>
          </div>
        ))}
      </div>
      <div className="ask">
        <input
          placeholder="Ask Claude to find something to cut…"
          aria-label="Ask Claude"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          disabled={!project.transcript || busy}
        />
        <button className="ai icon-only" onClick={send} disabled={!q.trim() || !project.transcript || busy} aria-label="Send to Claude">
          <Icon name="send" />
        </button>
      </div>
    </>
  );
}
