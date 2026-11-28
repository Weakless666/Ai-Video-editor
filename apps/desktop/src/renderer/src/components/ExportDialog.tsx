import { useEffect, useState } from "react";
import { outputDuration } from "@ave/engine/core";
import { api } from "../api";
import { cancelJob, exportVideo, resetExport, setDialog, useStore } from "../store";
import { clock } from "../format";
import { Icon, type IconName } from "./Icon";
import { Modal } from "./Modal";
import { ProgressBar } from "./Overlays";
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

function duration(s: number): string {
  if (!isFinite(s) || s < 0) return "…";
  if (s < 60) return `${Math.max(1, Math.round(s))} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** Ticks once a second while mounted, for elapsed/remaining time. */
function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function ExportDialog() {
  const project = useStore((s) => s.project)!;
  const ex = useStore((s) => s.exportState);
  const job = useStore((s) => (ex.phase === "running" ? s.jobs[ex.jobId] : undefined));
  const [preset, setPreset] = useState<ExportPresetName>(project.media.hasVideo ? "youtube1080" : "podcast");
  const [captions, setCaptions] = useState<CaptionModeName>(project.transcript ? "burn" : "none");
  const now = useNow(ex.phase === "running");
  const p = PRESETS.find((x) => x.id === preset)!;
  const pending = project.suggestions.filter((s) => s.status === "pending").length;
  const effectiveCaptions: CaptionModeName = !p.video && captions === "burn" ? "srt" : captions;
  const close = () => {
    setDialog(null);
    resetExport();
  };
  const length = outputDuration(project.edl, project.media.duration);

  if (ex.phase === "running") {
    const progress = job?.progress ?? 0;
    const elapsed = (now - ex.startedAt) / 1000;
    const remaining = progress > 0.02 ? (elapsed / progress) * (1 - progress) : NaN;
    return (
      <Modal
        title="Exporting"
        onClose={() => setDialog(null)}
        footer={
          <>
            <span className="faint grow">You can keep editing; the export continues in the background.</span>
            <button onClick={() => cancelJob(ex.jobId)}>Cancel export</button>
          </>
        }
      >
        <div className="export-progress">
          <div className="row">
            <Icon name="film" />
            <b className="grow truncate">{fileName(ex.outPath)}</b>
            <span className="mono">{Math.round(progress * 100)}%</span>
          </div>
          <ProgressBar value={progress} />
          <div className="row faint mono">
            <span className="grow">Elapsed {duration(elapsed)}</span>
            <span>About {duration(remaining)} left</span>
          </div>
        </div>
      </Modal>
    );
  }

  if (ex.phase === "done")
    return (
      <Modal
        title="Export finished"
        onClose={close}
        footer={
          <>
            <button onClick={() => void api.shell.showItem(ex.outPath)}>
              <Icon name="folder" /> Show in folder
            </button>
            <div className="grow" />
            <button onClick={close}>Done</button>
            <button className="primary" onClick={() => void api.shell.openPath(ex.outPath)}>
              <Icon name="play" size={13} /> Open video
            </button>
          </>
        }
      >
        <div className="export-done">
          <div className="glyph ok">
            <Icon name="check" size={22} />
          </div>
          <div>
            <b>{fileName(ex.outPath)}</b>
            <div className="faint">
              <span className="mono">{clock(length)}</span> long · exported in {duration(ex.seconds)}
              {ex.srtPath && <> · captions saved as {fileName(ex.srtPath)}</>}
            </div>
          </div>
        </div>
      </Modal>
    );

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
      {ex.phase === "error" && (
        <div className="summary" style={{ background: "rgba(229,83,75,0.12)" }}>
          <Icon name="alert" />
          <span>The last export failed: {ex.error}</span>
        </div>
      )}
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
