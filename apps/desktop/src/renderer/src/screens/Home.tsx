import { useState } from "react";
import { api } from "../api";
import { createProject, openProject, pickVideo, removeProject, setDialog, useStore } from "../store";
import { clock } from "../format";
import { Icon, Logo } from "../components/Icon";

function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}

export function Home() {
  const projects = useStore((s) => s.projects);
  const [over, setOver] = useState(false);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) void createProject(api.pathForFile(f));
  };

  return (
    <div className="shell" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div className="brandbar drag">
        <div className="brand">
          <Logo /> AI Video Editor
        </div>
        <div className="grow" />
        <button className="ghost" onClick={() => setDialog("shortcuts")}>
          <Icon name="keyboard" /> Shortcuts
        </button>
        <button className="ghost" onClick={() => setDialog("settings")}>
          <Icon name="sliders" /> Settings
        </button>
      </div>

      <div className="home">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">New project</span>
            <h1 className="display" style={{ fontSize: 50 }}>
              What are we <em>cutting</em> today?
            </h1>
            <p style={{ fontSize: 15, maxWidth: "42ch" }}>
              Import a lesson, podcast or talking-head video. Your original file is never modified; every edit can be undone.
            </p>
          </div>
          <div
            className={`drop ${over ? "over" : ""}`}
            onClick={() => void pickVideo()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && void pickVideo()}
            onDragEnter={() => setOver(true)}
            onDragLeave={() => setOver(false)}
            role="button"
            tabIndex={0}
          >
            <div className="disc">
              <Icon name="upload" size={22} />
            </div>
            <h3 style={{ fontSize: 15 }}>Drop a video here</h3>
            <p className="faint">or click to browse · MP4, MOV, MKV, WEBM, MP3, WAV</p>
          </div>
        </section>

        <div className="section-title">
          <h3>Recent projects</h3>
          <span className="faint">{projects.length || ""}</span>
        </div>
        {projects.length === 0 ? (
          <div className="empty-projects">Projects you create appear here, with every edit saved automatically.</div>
        ) : (
          <div className="grid">
            {projects.map((p) => (
              <div
                key={p.dir}
                className="proj"
                tabIndex={0}
                role="button"
                aria-label={`Open ${p.name}`}
                onClick={() => void openProject(p.dir)}
                onKeyDown={(e) => e.key === "Enter" && void openProject(p.dir)}
              >
                <div className="thumb" style={p.thumbUrl ? { backgroundImage: `url("${p.thumbUrl}")` } : undefined}>
                  {!p.thumbUrl && <Icon name="mic" size={28} />}
                  <span className="dur mono">{clock(p.duration)}</span>
                </div>
                <div className="meta">
                  <div className="truncate" style={{ fontWeight: 500 }}>
                    {p.name}
                  </div>
                  <div className="faint">
                    Edited {ago(p.updatedAt)}
                    {!p.transcribed && " · not transcribed yet"}
                  </div>
                </div>
                <button
                  className="del sm icon-only"
                  aria-label="Delete project"
                  title="Delete project (keeps your video file)"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`Delete the project "${p.name}"?\n\nYour original video file stays where it is.`)) void removeProject(p.dir);
                  }}
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
