import { setDialog, startTranscription, useStore } from "../store";
import { Icon } from "./Icon";
import { ProgressBar } from "./Overlays";

/** What the side panels show while there is no transcript: progress, a failure with retry, or "no speech". */
export function TranscriptionStatus() {
  const t = useStore((s) => s.transcription);
  const job = Object.values(useStore((s) => s.jobs)).find((j) => j.label === "Transcribing" || j.label.includes("speech model"));

  if (t.state === "failed")
    return (
      <div className="empty">
        <div className="glyph" style={{ color: "var(--cut)" }}>
          <Icon name="alert" size={22} />
        </div>
        <h3>Transcription didn't finish</h3>
        <p>{t.error}</p>
        <div className="row">
          <button className="primary" onClick={() => void startTranscription()}>
            <Icon name="restore" /> Try again
          </button>
          <button onClick={() => setDialog("settings")}>
            <Icon name="sliders" /> Settings
          </button>
        </div>
      </div>
    );

  if (t.state === "nospeech")
    return (
      <div className="empty">
        <div className="glyph">
          <Icon name="mic" size={22} />
        </div>
        <h3>No speech found</h3>
        <p>
          This editor works from what is said in the video: pauses, filler words, bad takes and captions all come from speech. This clip has no detectable
          speech, so there is nothing to suggest.
        </p>
        <p className="faint">If people do talk in it, set the spoken language in Settings and try again.</p>
        <div className="row">
          <button onClick={() => setDialog("settings")}>
            <Icon name="sliders" /> Settings
          </button>
          <button onClick={() => void startTranscription()}>
            <Icon name="restore" /> Try again
          </button>
        </div>
      </div>
    );

  return (
    <div className="empty">
      <div className="glyph">
        <Icon name="wave" size={22} />
      </div>
      <h3>{job?.label.includes("speech model") ? "Downloading the speech model" : "Transcribing your video"}</h3>
      <p>Suggestions appear once the transcript is ready. This runs on your computer.</p>
      {job && (
        <div style={{ width: "100%", maxWidth: 280 }}>
          <ProgressBar value={job.progress} />
          <div className="faint mono" style={{ marginTop: 6 }}>
            {job.progress !== null ? `${Math.round(job.progress * 100)}%` : job.stage}
          </div>
        </div>
      )}
    </div>
  );
}
