import { useState } from "react";
import { api } from "../api";
import { createProject, openProject, removeProject, setDialog, useStore } from "../store";
import { clock } from "../format";

export function Home() {
  const projects = useStore((s) => s.projects);
  const [over, setOver] = useState(false);

  const pick = async () => {
    const p = await api.dialog.openVideo();
    if (p) await createProject(p);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) void createProject(api.pathForFile(f));
  };

  return (
    <div className="home" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div className="topbar">
        <div className="logo">
          AI Video <b>Editor</b>
        </div>
        <div className="grow" />
        <button onClick={() => setDialog("settings")}>⚙ Settings</button>
      </div>

      <div
        className={`drop ${over ? "over" : ""}`}
        onClick={pick}
        onDragEnter={() => setOver(true)}
        onDragLeave={() => setOver(false)}
      >
        <div className="icon">🎬</div>
        <h2>Drop a video here, or click to choose one</h2>
        <p>MP4, MOV, MKV, WEBM, or audio (MP3, WAV). Your original file is never changed.</p>
      </div>

      {projects.length > 0 && (
        <>
          <h2 style={{ marginTop: 30 }}>Recent projects</h2>
          <div className="grid">
            {projects.map((p) => (
              <div key={p.dir} className="proj" onClick={() => void openProject(p.dir)}>
                <div className="thumb" style={p.thumbUrl ? { backgroundImage: `url("${p.thumbUrl}")` } : undefined}>
                  {!p.thumbUrl && "🎞"}
                </div>
                <div className="meta">
                  <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                  <div className="faint">
                    {clock(p.duration)} · {new Date(p.updatedAt).toLocaleDateString()} {!p.transcribed && "· not transcribed"}
                  </div>
                </div>
                <button
                  className="del"
                  title="Delete project (your video file is kept)"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`Delete the project "${p.name}"?\nYour original video file is NOT deleted.`)) void removeProject(p.dir);
                  }}
                >
                  🗑
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
