import { useState } from "react";
import { api, cleanError } from "../api";
import { downloadModel, goHome, refreshSettings, useStore } from "../store";
import { Icon, Logo } from "../components/Icon";
import type { ModelQualityName } from "../../../shared/types";

export const MODEL_CHOICES: { q: ModelQualityName; label: string; size: string; note: string }[] = [
  { q: "fast", label: "Fast", size: "148 MB", note: "Clear audio, quick results" },
  { q: "balanced", label: "Balanced", size: "488 MB", note: "Right for most videos" },
  { q: "accurate", label: "Accurate", size: "574 MB", note: "Accents and noisy rooms; slower" },
];

const KEY_URL = "https://console.anthropic.com/settings/keys";

export function ApiKeyForm({ onSaved, autoFocus = true }: { onSaved: () => void; autoFocus?: boolean }) {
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
          className="grow mono"
          type="password"
          placeholder="sk-ant-api03-…"
          aria-label="Claude API key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && key && void save()}
          autoFocus={autoFocus}
          spellCheck={false}
        />
        <button className="primary" disabled={!key || busy} onClick={save}>
          {busy ? "Checking key…" : "Connect"}
        </button>
      </div>
      {error && (
        <div className="error">
          <Icon name="alert" size={15} /> {error}
        </div>
      )}
    </div>
  );
}

const STEPS = ["Welcome", "Claude", "Speech", "Ready"];

export function Setup() {
  const settings = useStore((s) => s.settings);
  const modelStatus = useStore((s) => s.modelStatus);
  const jobs = useStore((s) => s.jobs);
  const [step, setStep] = useState(settings?.hasApiKey ? 2 : 0);
  const [quality, setQuality] = useState<ModelQualityName>(settings?.modelQuality ?? "balanced");
  const download = Object.values(jobs).find((j) => j.label.includes("speech model"));
  const ready = !!modelStatus?.[quality];

  const fetchModel = async () => {
    await api.settings.update({ modelQuality: quality });
    if (await downloadModel(quality)) setStep(3);
  };
  const finish = async () => {
    await api.settings.update({ setupDone: true, modelQuality: quality });
    await refreshSettings();
    await goHome();
  };

  return (
    <div className="setup shell">
      <aside className="setup-art">
        <div className="brand">
          <Logo /> AI Video Editor
        </div>
        <div className="strip" aria-hidden="true">
          {[0, 1, 0, 0, 1, 0, 1, 0, 0].map((c, i) => (
            <i key={i} className={c ? "cut" : ""} />
          ))}
        </div>
        <div>
          <h1 className="display" style={{ fontSize: 52, maxWidth: "11ch" }}>
            Keep the good takes. <em>Cut the rest.</em>
          </h1>
          <p style={{ marginTop: 14, maxWidth: "40ch" }}>Claude reads your transcript, marks what to trim, and you approve each cut with one click.</p>
        </div>
      </aside>

      <main className="setup-main">
        <div className="progress-steps" aria-label="Setup progress">
          {STEPS.map((s, i) => (
            <span key={s} className={i === step ? "on" : i < step ? "done" : ""}>
              <b>{i < step ? <Icon name="check" size={12} /> : i + 1}</b>
              {s}
            </span>
          ))}
        </div>

        {step === 0 && (
          <>
            <h1 className="display">Set up in three minutes</h1>
            <p className="lede">You'll connect your Claude account and download a speech-recognition model. Both happen once.</p>
            <ul className="steps-list">
              <li>
                <span>
                  <b>Connect Claude.</b> Paste an API key; editing a video usually costs a few cents.
                </span>
              </li>
              <li>
                <span>
                  <b>Pick transcription quality.</b> Speech recognition runs on this computer, privately and for free.
                </span>
              </li>
            </ul>
            <div>
              <button className="primary lg" onClick={() => setStep(1)}>
                Get started
              </button>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="display">Connect Claude</h1>
            <p className="lede">Your own API key means you only pay Anthropic for what you use, usually a few cents per video.</p>
            <ol className="steps-list">
              <li>
                <span>
                  Open the <a onClick={() => void api.shell.openExternal(KEY_URL)}>Anthropic Console</a> and sign in or create an account.
                </span>
              </li>
              <li>
                <span>
                  Under <b>Billing</b>, add credit. $5 covers a lot of editing.
                </span>
              </li>
              <li>
                <span>
                  Under <b>API Keys</b>, choose <b>Create Key</b> and copy it.
                </span>
              </li>
            </ol>
            <ApiKeyForm onSaved={() => setStep(2)} />
            <div className="note">
              <Icon name="key" size={15} /> The key is encrypted with your system keychain and only ever sent to Anthropic.
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="display">Choose transcription quality</h1>
            <p className="lede">This model turns speech into text on your computer. You can switch later in Settings.</p>
            <div className="choice" role="radiogroup">
              {MODEL_CHOICES.map((m) => (
                <button
                  key={m.q}
                  role="radio"
                  aria-checked={quality === m.q}
                  className={quality === m.q ? "sel" : ""}
                  onClick={() => setQuality(m.q)}
                  disabled={!!download}
                >
                  <b>
                    {m.label} {modelStatus?.[m.q] && <span className="tag ok">Installed</span>}
                  </b>
                  <span className="faint mono">{m.size}</span>
                  <span className="muted" style={{ fontSize: 12.5 }}>
                    {m.note}
                  </span>
                </button>
              ))}
            </div>
            <div>
              {ready ? (
                <button className="primary lg" onClick={() => setStep(3)}>
                  Continue
                </button>
              ) : (
                <button className="primary lg" onClick={fetchModel} disabled={!!download}>
                  {download ? `Downloading… ${download.progress !== null ? Math.round(download.progress * 100) + "%" : ""}` : "Download and continue"}
                </button>
              )}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="display">Ready to edit</h1>
            <p className="lede">Every project follows the same rhythm:</p>
            <ol className="steps-list">
              <li>
                <span>
                  <b>Import a video.</b> It's transcribed automatically.
                </span>
              </li>
              <li>
                <span>
                  <b>Auto-clean</b> removes long pauses and filler words for free.
                </span>
              </li>
              <li>
                <span>
                  <b>Analyze with Claude</b> to find bad takes and tangents, and to write chapters and titles.
                </span>
              </li>
              <li>
                <span>
                  <b>Review each suggestion</b>, then <b>Export</b>.
                </span>
              </li>
            </ol>
            <div>
              <button className="primary lg" onClick={finish}>
                Open the editor
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
