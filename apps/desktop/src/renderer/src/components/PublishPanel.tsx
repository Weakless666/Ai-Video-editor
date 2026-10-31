import { useState } from "react";
import { analyzeWithClaude, toast, useStore } from "../store";
import { chaptersText, money } from "../format";

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }, () => toast("error", "Couldn't copy to clipboard."));
      }}
    >
      {done ? "✓ Copied" : `⧉ ${label}`}
    </button>
  );
}

export function PublishPanel() {
  const project = useStore((s) => s.project)!;
  const estimate = useStore((s) => s.estimate);
  const pub = project.publish;
  const chapters = chaptersText(project.chapters, project.edl, project.media.duration);
  const description = pub ? (chapters ? `${pub.description}\n\nChapters\n${chapters}` : pub.description) : "";

  if (!pub)
    return (
      <div className="tabbody empty">
        <div style={{ fontSize: 32 }}>🚀</div>
        <h2>Titles, description, tags & chapters</h2>
        <p>Claude writes YouTube-ready publishing info from your transcript.</p>
        <button className="primary big" onClick={() => void analyzeWithClaude()} disabled={!project.transcript}>
          ✨ Analyze with Claude {estimate !== null && `(~${money(estimate)})`}
        </button>
      </div>
    );

  return (
    <div className="tabbody">
      <div className="section-h">Title ideas</div>
      {pub.titles.map((t, i) => (
        <div key={i} className="row" style={{ marginBottom: 6 }}>
          <div className="copybox grow">{t}</div>
          <Copy text={t} label="" />
        </div>
      ))}
      <div className="section-h">
        Description {chapters && "+ chapters"} <div className="grow" /> <Copy text={description} />
      </div>
      <div className="copybox">{description}</div>
      {chapters && <p className="faint" style={{ marginTop: 6 }}>Chapter times follow your edit; re-copy after cutting more.</p>}
      <div className="section-h">
        Tags <div className="grow" /> <Copy text={pub.tags.join(", ")} />
      </div>
      <div className="copybox">{pub.tags.join(", ")}</div>
    </div>
  );
}
