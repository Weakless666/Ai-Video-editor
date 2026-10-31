import { useState } from "react";
import { analyzeWithClaude, toast, useStore } from "../store";
import { chaptersText, money } from "../format";
import { Icon } from "./Icon";

function Copy({ text, label }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={`sm ${label ? "" : "icon-only ghost"}`}
      aria-label={label ?? "Copy"}
      title="Copy"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1400);
          },
          () => toast("error", "Couldn't copy to the clipboard."),
        );
      }}
    >
      <Icon name={done ? "check" : "copy"} size={14} />
      {label && (done ? "Copied" : label)}
    </button>
  );
}

export function PublishPanel() {
  const project = useStore((s) => s.project)!;
  const estimate = useStore((s) => s.estimate);
  const busy = Object.values(useStore((s) => s.jobs)).some((j) => j.label.includes("Claude"));
  const pub = project.publish;
  const chapters = chaptersText(project.chapters, project.edl, project.media.duration);
  const description = pub ? (chapters ? `${pub.description}\n\n${chapters}` : pub.description) : "";

  if (!pub)
    return (
      <div className="tabbody empty">
        <div className="glyph">
          <Icon name="publish" size={22} />
        </div>
        <h3>Titles, description, tags and chapters</h3>
        <p>Claude writes them from your transcript, and chapter times follow your edit.</p>
        <button className="ai" onClick={() => void analyzeWithClaude()} disabled={!project.transcript || busy}>
          <Icon name="sparkle" /> Analyze with Claude {estimate !== null && <span className="mono">~{money(estimate)}</span>}
        </button>
      </div>
    );

  return (
    <div className="tabbody">
      <div className="block-h">
        <span className="eyebrow grow">Title options</span>
      </div>
      {pub.titles.map((t, i) => (
        <div key={i} className="titlebox">
          <span>{t}</span>
          <span className="faint mono">{t.length}</span>
          <Copy text={t} />
        </div>
      ))}
      <div className="block-h">
        <span className="eyebrow grow">Description{chapters && " with chapters"}</span>
        <Copy text={description} label="Copy" />
      </div>
      <div className="copybox">{description}</div>
      {chapters && (
        <p className="faint" style={{ marginTop: 6 }}>
          Chapter times match the edited video. Copy again after further cuts.
        </p>
      )}
      <div className="block-h">
        <span className="eyebrow grow">Tags</span>
        <Copy text={pub.tags.join(", ")} label="Copy" />
      </div>
      <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
        {pub.tags.map((t) => (
          <span key={t} className="tag">
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
