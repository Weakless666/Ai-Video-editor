import { useEffect, useRef } from "react";
import { analyzeWithClaude, autoClean, clearRange, cutSelection, goHome, markIn, markOut, redo, setDialog, setTab, undo, useStore, type Tab } from "../store";
import { Player, stepMedia } from "../components/Player";
import { Timeline } from "../components/Timeline";
import { SuggestionsPanel } from "../components/SuggestionsPanel";
import { TranscriptPanel } from "../components/TranscriptPanel";
import { CaptionsPanel } from "../components/CaptionsPanel";
import { PublishPanel } from "../components/PublishPanel";
import { ExportDialog } from "../components/ExportDialog";
import { Icon, type IconName } from "../components/Icon";
import { money } from "../format";

const TABS: [Tab, string, IconName][] = [
  ["suggestions", "Suggestions", "sparkle"],
  ["transcript", "Transcript", "text"],
  ["captions", "Captions", "captions"],
  ["publish", "Publish", "publish"],
];

function SaveState() {
  const s = useStore((st) => st.saveState);
  return (
    <span className={`savestate ${s === "saving" ? "saving" : ""}`} title="Edits are saved automatically">
      <i style={s === "error" ? { background: "var(--cut)" } : undefined} />
      {s === "saving" ? "Saving…" : s === "error" ? "Not saved" : "Saved"}
    </span>
  );
}

export function Editor() {
  const project = useStore((s) => s.project)!;
  const tab = useStore((s) => s.tab);
  const dialog = useStore((s) => s.dialog);
  const canUndo = useStore((s) => s.canUndo);
  const canRedo = useStore((s) => s.canRedo);
  const estimate = useStore((s) => s.estimate);
  const jobs = Object.values(useStore((s) => s.jobs));
  const claudeBusy = jobs.some((j) => j.label.includes("Claude"));
  const transcribing = jobs.find((j) => j.label === "Transcribing");
  const tState = useStore((s) => s.transcription.state);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingCount = project.suggestions.filter((s) => s.status === "pending").length;

  // Playback keys. Undo/redo/export etc. come from the app menu accelerators.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (useStore.getState().dialog) return;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const v = videoRef.current;
      if (!v) return;
      const k = e.key.toLowerCase();
      const fps = useStore.getState().project?.media.fps || 30;
      if (e.key === " ") {
        e.preventDefault();
        if (v.paused) void v.play();
        else v.pause();
      } else if (k === "j") stepMedia(v, -5);
      else if (k === "k") v.pause();
      else if (k === "l") stepMedia(v, 5);
      else if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepMedia(v, e.shiftKey ? -1 : -1 / fps);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepMedia(v, e.shiftKey ? 1 : 1 / fps);
      } else if (k === "i") markIn(v.currentTime);
      else if (k === "o") markOut(v.currentTime);
      else if (k === "x") clearRange();
      else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        cutSelection();
      } else if (k === "m") v.muted = !v.muted;
      else if (k === "f") {
        const wrap = v.closest(".video-wrap");
        if (document.fullscreenElement) void document.exitFullscreen();
        else void wrap?.requestFullscreen();
      } else if (e.key === "Escape") clearRange();
      else if (e.key === "?") setDialog("shortcuts");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="editor">
      <header className="ebar drag">
        <button className="ghost icon-only" onClick={() => void goHome()} aria-label="All projects" title="All projects">
          <Icon name="back" />
        </button>
        <div className="title">
          <b className="truncate" title={project.name}>
            {project.name}
          </b>
          {transcribing ? (
            <span className="savestate saving">
              <i /> Transcribing{transcribing.progress !== null ? ` ${Math.round(transcribing.progress * 100)}%` : "…"}
            </span>
          ) : tState === "failed" ? (
            <span className="savestate">
              <i style={{ background: "var(--cut)" }} /> Transcription failed
            </span>
          ) : (
            <SaveState />
          )}
        </div>
        <div className="grow" />
        <button className="ghost icon-only" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo">
          <Icon name="undo" />
        </button>
        <button className="ghost icon-only" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo">
          <Icon name="redo" />
        </button>
        <span className="divider" />
        <button onClick={autoClean} disabled={!project.transcript} title="Remove long pauses and filler words. Free.">
          <Icon name="bolt" /> Auto-clean
        </button>
        <button
          className="ai"
          onClick={() => void analyzeWithClaude()}
          disabled={!project.transcript || claudeBusy}
          title="Find bad takes and tangents; write chapters, titles and tags"
        >
          <Icon name="sparkle" />
          {claudeBusy ? "Claude is reading…" : "Analyze with Claude"}
          {estimate !== null && !claudeBusy && (
            <span className="mono" style={{ opacity: 0.7, fontSize: 12 }}>
              ~{money(estimate)}
            </span>
          )}
        </button>
        <span className="divider" />
        <button className="ghost icon-only" onClick={() => setDialog("settings")} aria-label="Settings" title="Settings">
          <Icon name="sliders" />
        </button>
        <button className="primary" onClick={() => setDialog("export")}>
          <Icon name="export" /> Export
        </button>
      </header>

      <Player videoRef={videoRef} />

      <aside className="side">
        <nav className="tabs" role="tablist">
          {TABS.map(([id, label, icon]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
              <Icon name={icon} size={15} />
              {label}
              {id === "suggestions" && pendingCount > 0 && <span className="count">{pendingCount}</span>}
            </button>
          ))}
        </nav>
        {tab === "suggestions" && <SuggestionsPanel />}
        {tab === "transcript" && <TranscriptPanel />}
        {tab === "captions" && <CaptionsPanel />}
        {tab === "publish" && <PublishPanel />}
      </aside>

      <Timeline />
      {dialog === "export" && <ExportDialog />}
    </div>
  );
}
