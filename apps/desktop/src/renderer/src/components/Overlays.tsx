import { cancelJob, dismissToast, useStore, type JobView } from "../store";
import { Icon } from "./Icon";

export function ProgressBar({ value }: { value: number | null }) {
  return (
    <div className={`bar ${value === null ? "indet" : ""}`} role="progressbar" aria-valuenow={value === null ? undefined : Math.round(value * 100)}>
      <i style={value === null ? undefined : { width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

function JobCard({ j }: { j: JobView }) {
  return (
    <div className="job">
      <div className="row">
        <span className="grow truncate">{j.stage}</span>
        {j.progress !== null && <span className="faint mono">{Math.round(j.progress * 100)}%</span>}
        <button className="ghost sm" onClick={() => cancelJob(j.id)}>
          Cancel
        </button>
      </div>
      <ProgressBar value={j.progress} />
    </div>
  );
}

export function Jobs() {
  const all = useStore((s) => s.jobs);
  const exportOpen = useStore((s) => s.dialog === "export");
  // The export dialog shows its own progress; don't duplicate it while it's open.
  const jobs = Object.values(all).filter((j) => !(exportOpen && j.label === "Exporting"));
  const blocking = jobs.find((j) => j.blocking);
  return (
    <>
      {blocking && (
        <div className="blocker">
          <JobCard j={blocking} />
        </div>
      )}
      <div className="jobs" aria-live="polite">
        {jobs
          .filter((j) => !j.blocking)
          .map((j) => (
            <JobCard key={j.id} j={j} />
          ))}
      </div>
    </>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role={t.kind === "error" ? "alert" : "status"}>
          <Icon name={t.kind === "error" ? "alert" : t.kind === "success" ? "check" : "info"} />
          <span className="grow">{t.text}</span>
          {t.action && (
            <button
              className="sm"
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button className="ghost icon-only sm" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
