import { useState } from "react";
import { api, cleanError } from "../api";
import { downloadModel, goHome, refreshSettings, useStore } from "../store";
import type { ModelQualityName } from "../../../shared/types";

export const MODEL_CHOICES: { q: ModelQualityName; label: string; size: string; note: string }[] = [
  { q: "fast", label: "Fast", size: "148 MB", note: "Quick. Good for clear audio." },
  { q: "balanced", label: "Balanced", size: "488 MB", note: "Recommended for most videos." },
  { q: "accurate", label: "Accurate", size: "574 MB", note: "Best for accents & noisy rooms. Slower." },
];

const KEY_URL = "https://console.anthropic.com/settings/keys";

export function ApiKeyForm({ onSaved }: { onSaved: () => void }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.settings.setApiKey(key);
      if (r.ok) {
        await refreshSettings();
        onSaved();
      } else setError(r.error);
    } catch (e) {
      setError(cleanError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="col">
      <div className="row">
        <input
          className="grow"
          type="password"
          placeholder="sk-ant-..."
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && key && void save()}
          autoFocus
        />
        <button className="primary" disabled={!key || busy} onClick={save}>
          {busy ? "Checking…" : "Test & save"}
        </button>
      </div>
      {error && <div className="error">{error}</div>}
    </div>
  );
}

export function Setup() {
  const settings = useStore((s) => s.settings);
  const modelStatus = useStore((s) => s.modelStatus);
  const jobs = useStore((s) => s.jobs);
  const [step, setStep] = useState(settings?.hasApiKey ? 2 : 0);
  const [quality, setQuality] = useState<ModelQualityName>(settings?.modelQuality ?? "balanced");
  const downloading = Object.values(jobs).some((j) => j.label.includes("speech model"));
  const ready = !!modelStatus?.[quality];

  const download = async () => {
    await api.settings.update({ modelQuality: quality });
    if (await downloadModel(quality)) setStep(3);
  };
  const finish = async () => {
    await api.settings.update({ setupDone: true, modelQuality: quality });
    await refreshSettings();
    await goHome();
  };

  return (
    <div className="center">
      <div className="card setup">
        <div className="steps">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={i <= step ? "on" : ""} />
          ))}
        </div>

        {step === 0 && (
          <>
            <h1>Welcome 👋</h1>
            <p>This editor uses Claude AI to clean up your talking-head videos: it removes pauses and filler words, finds bad takes, writes chapters, titles and captions.</p>
            <p>Setup takes about 3 minutes and only happens once.</p>
            <button className="primary big" onClick={() => setStep(1)}>
              Let's start →
            </button>
          </>
        )}

        {step === 1 && (
          <>
            <h1>Connect Claude</h1>
            <p>The app talks to Claude with your own API key. You only pay for what you use, usually a few cents per video.</p>
            <ol className="howto">
              <li>
                Open the <a onClick={() => void api.shell.openExternal(KEY_URL)}>Anthropic Console</a> and sign up or log in.
              </li>
              <li>Go to <b>Billing</b> and add credit ($5 lasts most people a long time).</li>
              <li>Go to <b>API Keys</b> → <b>Create Key</b>, name it "Video Editor".</li>
              <li>Copy the key (starts with <kbd>sk-ant-</kbd>) and paste it below.</li>
            </ol>
            <ApiKeyForm onSaved={() => setStep(2)} />
            <p className="faint" style={{ marginTop: 12 }}>
              Your key is encrypted with your computer's keychain and is only ever sent to Anthropic.
            </p>
          </>
        )}

        {step === 2 && (
          <>
            <h1>Choose transcription quality</h1>
            <p>Speech-to-text runs on your computer (private and free). Pick a model; you can change it later in Settings.</p>
            <div className="choice">
              {MODEL_CHOICES.map((m) => (
                <button key={m.q} className={quality === m.q ? "sel" : ""} onClick={() => setQuality(m.q)} disabled={downloading}>
                  <b>
                    {m.label} {modelStatus?.[m.q] && <span className="pill ok">ready</span>}
                  </b>
                  <span className="faint">{m.size}</span>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {m.note}
                  </span>
                </button>
              ))}
            </div>
            {ready ? (
              <button className="primary big" onClick={() => setStep(3)}>
                Continue →
              </button>
            ) : (
              <button className="primary big" onClick={download} disabled={downloading}>
                {downloading ? "Downloading… (see progress bottom-left)" : "Download & continue"}
              </button>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <h1>You're all set 🎬</h1>
            <p>Here's how editing works:</p>
            <ol className="howto">
              <li>Drop a video in. It's transcribed automatically.</li>
              <li>
                Click <b>⚡ Auto-clean</b> to remove pauses & filler words (free).
              </li>
              <li>
                Click <b>✨ Analyze with Claude</b> for bad takes, tangents, chapters & titles.
              </li>
              <li>Review the suggestion cards: Apply or Skip each one.</li>
              <li>
                <b>Export</b> your video with captions.
              </li>
            </ol>
            <button className="primary big" onClick={finish}>
              Start editing →
            </button>
          </>
        )}
      </div>
    </div>
  );
}
