import { useEffect, useRef } from "react";
import { analyzeWithClaude, autoClean, goHome, redo, setDialog, setTab, undo, useStore, type Tab } from "../store";
import { Player } from "../components/Player";
import { Timeline } from "../components/Timeline";
import { SuggestionsPanel } from "../components/SuggestionsPanel";
import { TranscriptPanel } from "../components/TranscriptPanel";
import { CaptionsPanel } from "../components/CaptionsPanel";
import { PublishPanel } from "../components/PublishPanel";
import { ExportDialog } from "../components/ExportDialog";
import { money } from "../format";

const TABS: [Tab, string][] = [
  ["suggestions", "✨ Suggestions"],
  ["transcript", "Transcript"],
  ["captions", "Captions"],
  ["publish", "Publish"],
];

export function Editor() {
  const project = useStore((s) => s.project)!;
  const tab = useStore((s) => s.tab);
  const dialog = useStore((s) => s.dialog);
  const canUndo = useStore((s) => s.canUndo);
  const canRedo = useStore((s) => s.canRedo);
  const estimate = useStore((s) => s.estimate);
  const jobs = Object.values(useStore((s) => s.jobs));
  const claudeBusy = jobs.some((j) => j.label.includes("Claude"));
  const transcribing = jobs.some((j) => j.label === "Transcribing");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingCount = project.suggestions.filter((s) => s.status === "pending").length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      const v = videoRef.current;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === " " && v) {
        e.preventDefault();
        if (v.paused) void v.play();
        else v.pause();
      } else if (e.key.toLowerCase() === "j" && v) v.currentTime = Math.max(0, v.currentTime - 5);
      else if (e.key.toLowerCase() === "k" && v) v.pause();
      else if (e.key.toLowerCase() === "l" && v) v.currentTime = Math.min(v.duration, v.currentTime + 5);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="editor">
      <div className="ebar">
        <button className="ghost" onClick={() => void goHome()} title="Back to projects">
          ◀
        </button>
        <span className="name" title={project.name}>
          {project.name}
        </span>
        {transcribing && <span className="pill">transcribing…</span>}
        <div className="grow" />
        <button onClick={autoClean} disabled={!project.transcript} title="Remove pauses & filler words (free)">
          ⚡ Auto-clean
        </button>
        <button
          className="primary"
          onClick={() => void analyzeWithClaude()}
          disabled={!project.transcript || claudeBusy}
          title="Claude finds bad takes, tangents, chapters, titles & transcript errors"
        >
          ✨ {claudeBusy ? "Claude is working…" : "Analyze with Claude"} {estimate !== null && !claudeBusy && <span style={{ opacity: 0.8 }}>~{money(estimate)}</span>}
        </button>
        <div style={{ width: 8 }} />
        <button className="ghost" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          ↶
        </button>
        <button className="ghost" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
          ↷
        </button>
        <button className="ghost" onClick={() => setDialog("settings")} title="Settings">
          ⚙
        </button>
        <button className="primary" onClick={() => setDialog("export")}>
          ⬇ Export
        </button>
      </div>

      <Player videoRef={videoRef} />

      <div className="side">
        <div className="tabs">
          {TABS.map(([id, label]) => (
            <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
              {label}
              {id === "suggestions" && pendingCount > 0 && <span className="pill">{pendingCount}</span>}
            </button>
          ))}
        </div>
        {tab === "suggestions" && <SuggestionsPanel />}
        {tab === "transcript" && <TranscriptPanel />}
        {tab === "captions" && <CaptionsPanel />}
        {tab === "publish" && <PublishPanel />}
      </div>

      <Timeline />
      {dialog === "export" && <ExportDialog />}
    </div>
  );
}
