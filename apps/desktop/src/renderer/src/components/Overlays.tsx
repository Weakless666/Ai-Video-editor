import { cancelJob, dismissToast, useStore, type JobView } from "../store";

export function ProgressBar({ value }: { value: number | null }) {
  return (
    <div className={`bar ${value === null ? "indet" : ""}`}>
      <i style={value === null ? undefined : { width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

function JobCard({ j }: { j: JobView }) {
  return (
    <div className="job">
      <div className="row">
        <span className="grow">{j.stage}</span>
        {j.progress !== null && <span className="faint">{Math.round(j.progress * 100)}%</span>}
        <button className="ghost" onClick={() => cancelJob(j.id)} title="Cancel">
          ✕
        </button>
      </div>
      <ProgressBar value={j.progress} />
    </div>
  );
}

export function Jobs() {
  const jobs = Object.values(useStore((s) => s.jobs));
  const blocking = jobs.find((j) => j.blocking);
  return (
    <>
      {blocking && (
        <div className="blocker">
          <div className="card" style={{ width: 420 }}>
            <h2>{blocking.label}…</h2>
            <JobCard j={blocking} />
          </div>
        </div>
      )}
      <div className="jobs">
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
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span className="grow">{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button className="ghost" onClick={() => dismissToast(t.id)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
