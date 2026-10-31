import { useState } from "react";
import { outputDuration } from "@ave/engine/core";
import { exportVideo, setDialog, useStore } from "../store";
import { clock } from "../format";
import { Icon, type IconName } from "./Icon";
import { Modal } from "./Modal";
import type { CaptionModeName, ExportPresetName } from "../../../shared/types";

const PRESETS: { id: ExportPresetName; label: string; note: string; ext: string; video: boolean; icon: IconName }[] = [
  { id: "youtube1080", label: "YouTube 1080p", note: "MP4 · H.264 · for YouTube, course platforms and social", ext: "mp4", video: true, icon: "film" },
  { id: "original", label: "Original resolution", note: "MP4 · H.264 · highest quality, larger file", ext: "mp4", video: true, icon: "film" },
  { id: "podcast", label: "Podcast audio", note: "MP3 · 192 kbps · audio only", ext: "mp3", video: false, icon: "mic" },
];

function Option({
  sel,
  onClick,
  icon,
  title,
  note,
  disabled,
}: {
  sel: boolean;
  onClick: () => void;
  icon?: IconName;
  title: string;
  note?: string;
  disabled?: boolean;
}) {
  return (
    <div
      className={`option ${sel ? "sel" : ""} ${disabled ? "disabled" : ""}`}
      role="radio"
      aria-checked={sel}
      tabIndex={0}
      onClick={() => !disabled && onClick()}
      onKeyDown={(e) => e.key === "Enter" && !disabled && onClick()}
    >
      <span className="radio" />
      {icon && <Icon name={icon} />}
      <div className="grow">
        <b>{title}</b>
        {note && <div className="faint">{note}</div>}
      </div>
    </div>
  );
}

export function ExportDialog() {
  const project = useStore((s) => s.project)!;
  const [preset, setPreset] = useState<ExportPresetName>(project.media.hasVideo ? "youtube1080" : "podcast");
  const [captions, setCaptions] = useState<CaptionModeName>(project.transcript ? "burn" : "none");
  const p = PRESETS.find((x) => x.id === preset)!;
  const pending = project.suggestions.filter((s) => s.status === "pending").length;
  const effectiveCaptions: CaptionModeName = !p.video && captions === "burn" ? "srt" : captions;
  const close = () => setDialog(null);
  const length = outputDuration(project.edl, project.media.duration);

  return (
    <Modal
      title="Export"
      onClose={close}
      footer={
        <>
          <span className="faint grow">
            Final length <span className="mono">{clock(length)}</span> · was <span className="mono">{clock(project.media.duration)}</span>
          </span>
          <button onClick={close}>Cancel</button>
          <button className="primary" onClick={() => void exportVideo(preset, effectiveCaptions, p.ext)}>
            <Icon name="export" /> Export…
          </button>
        </>
      }
    >
      {pending > 0 && (
        <div className="summary" style={{ background: "var(--amber-soft)" }}>
          <Icon name="info" />
          <span>
            {pending} suggestion{pending > 1 ? "s are" : " is"} still waiting for review and won't be cut.
          </span>
        </div>
      )}
      <div className="field">
        <span className="eyebrow">Format</span>
        {PRESETS.filter((x) => (x.video ? project.media.hasVideo : true)).map((x) => (
          <Option key={x.id} sel={preset === x.id} onClick={() => setPreset(x.id)} icon={x.icon} title={x.label} note={x.note} />
        ))}
      </div>
      <div className="field">
        <span className="eyebrow">Captions</span>
        {p.video && (
          <Option
            sel={effectiveCaptions === "burn"}
            onClick={() => setCaptions("burn")}
            title="Burn into the video"
            note="Always visible, using your caption style"
            disabled={!project.transcript}
          />
        )}
        <Option
          sel={effectiveCaptions === "srt"}
          onClick={() => setCaptions("srt")}
          title="Separate .srt file"
          note="Upload to YouTube so viewers can turn captions on and off"
          disabled={!project.transcript}
        />
        <Option sel={effectiveCaptions === "none"} onClick={() => setCaptions("none")} title="No captions" />
      </div>
    </Modal>
  );
}
