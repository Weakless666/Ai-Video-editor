import { useState } from "react";
import { outputDuration } from "@ave/engine/core";
import { exportVideo, setDialog, useStore } from "../store";
import { clock } from "../format";
import type { CaptionModeName, ExportPresetName } from "../../../shared/types";

const PRESETS: { id: ExportPresetName; label: string; note: string; ext: string; video: boolean }[] = [
  { id: "youtube1080", label: "YouTube 1080p", note: "Best for YouTube, courses & social. MP4 (H.264).", ext: "mp4", video: true },
  { id: "original", label: "Original quality", note: "Keeps your original resolution, larger file.", ext: "mp4", video: true },
  { id: "podcast", label: "Podcast audio", note: "Audio only, MP3.", ext: "mp3", video: false },
];

export function ExportDialog() {
  const project = useStore((s) => s.project)!;
  const [preset, setPreset] = useState<ExportPresetName>(project.media.hasVideo ? "youtube1080" : "podcast");
  const [captions, setCaptions] = useState<CaptionModeName>(project.transcript ? "burn" : "none");
  const p = PRESETS.find((x) => x.id === preset)!;
  const pending = project.suggestions.filter((s) => s.status === "pending").length;
  const effectiveCaptions: CaptionModeName = !p.video && captions === "burn" ? "srt" : captions;

  return (
    <div className="modal-bg" onClick={() => setDialog(null)}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <h2>Export</h2>
        <p>
          Final length <b>{clock(outputDuration(project.edl, project.media.duration))}</b> (original {clock(project.media.duration)}).
          {pending > 0 && <> You still have {pending} suggestion{pending > 1 ? "s" : ""} to review; they won't be applied.</>}
        </p>
        <div className="field">
          <label>Format</label>
          {PRESETS.filter((x) => x.video ? project.media.hasVideo : true).map((x) => (
            <div key={x.id} className={`option ${preset === x.id ? "sel" : ""}`} onClick={() => setPreset(x.id)}>
              <input type="radio" readOnly checked={preset === x.id} />
              <div>
                <b>{x.label}</b>
                <div className="faint">{x.note}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="field">
          <label>Captions</label>
          {(
            [
              ["burn", "Burn into video", "Always visible. Best for social media.", p.video],
              ["srt", "Separate .srt file", "Upload to YouTube for viewer-toggleable captions.", true],
              ["none", "No captions", "", true],
            ] as [CaptionModeName, string, string, boolean][]
          )
            .filter(([, , , ok]) => ok)
            .map(([id, label, note]) => (
              <div key={id} className={`option ${effectiveCaptions === id ? "sel" : ""} ${!project.transcript && id !== "none" ? "disabled" : ""}`} onClick={() => project.transcript && setCaptions(id)}>
                <input type="radio" readOnly checked={effectiveCaptions === id} />
                <div>
                  <b>{label}</b>
                  {note && <div className="faint">{note}</div>}
                </div>
              </div>
            ))}
        </div>
        <div className="row">
          <div className="grow" />
          <button onClick={() => setDialog(null)}>Cancel</button>
          <button className="primary big" onClick={() => void exportVideo(preset, effectiveCaptions, p.ext)}>
            Choose location & export
          </button>
        </div>
      </div>
    </div>
  );
}
