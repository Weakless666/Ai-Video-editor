import { useState } from "react";
import { api } from "../api";
import { downloadModel, refreshEstimate, refreshSettings, setDialog, useStore } from "../store";
import { ApiKeyForm, MODEL_CHOICES } from "../screens/Setup";

const LANGUAGES: [string, string][] = [
  ["auto", "Detect automatically"],
  ["en", "English"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["de", "German"],
  ["it", "Italian"],
  ["pt", "Portuguese"],
  ["ru", "Russian"],
  ["bg", "Bulgarian"],
  ["pl", "Polish"],
  ["nl", "Dutch"],
  ["tr", "Turkish"],
  ["uk", "Ukrainian"],
  ["ja", "Japanese"],
  ["zh", "Chinese"],
  ["hi", "Hindi"],
  ["ar", "Arabic"],
];

export function SettingsDialog() {
  const s = useStore((st) => st.settings)!;
  const models = useStore((st) => st.modelStatus);
  const downloading = Object.values(useStore((st) => st.jobs)).some((j) => j.label.includes("speech model"));
  const [replacing, setReplacing] = useState(!s.hasApiKey);
  const update = async (patch: Parameters<typeof api.settings.update>[0]) => {
    await api.settings.update(patch);
    await refreshSettings();
  };

  return (
    <div className="modal-bg" onClick={() => setDialog(null)}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <div className="row">
          <h2 className="grow">Settings</h2>
          <button className="ghost" onClick={() => setDialog(null)}>
            ✕
          </button>
        </div>

        <div className="field">
          <label>Claude API key</label>
          {s.hasApiKey && !replacing ? (
            <div className="row">
              <span className="grow">
                ••••••••{s.apiKeyHint} {s.keyEncrypted ? <span className="pill ok">encrypted</span> : <span className="pill">not encrypted on this system</span>}
              </span>
              <button onClick={() => setReplacing(true)}>Replace</button>
              <button
                className="danger"
                onClick={async () => {
                  await api.settings.clearApiKey();
                  await refreshSettings();
                  setReplacing(true);
                }}
              >
                Remove
              </button>
            </div>
          ) : (
            <ApiKeyForm
              onSaved={() => {
                setReplacing(false);
                void refreshEstimate();
              }}
            />
          )}
        </div>

        <div className="field">
          <label>AI quality</label>
          <div className="seg">
            <button className={s.aiQuality === "standard" ? "on" : ""} onClick={() => update({ aiQuality: "standard" }).then(refreshEstimate)}>
              Standard (Sonnet): cheaper
            </button>
            <button className={s.aiQuality === "high" ? "on" : ""} onClick={() => update({ aiQuality: "high" }).then(refreshEstimate)}>
              High quality (Opus): ~2× cost
            </button>
          </div>
        </div>

        <div className="field">
          <label>Transcription quality</label>
          <div className="choice" style={{ margin: 0 }}>
            {MODEL_CHOICES.map((m) => (
              <button key={m.q} className={s.modelQuality === m.q ? "sel" : ""} disabled={downloading} onClick={() => update({ modelQuality: m.q })}>
                <b>
                  {m.label} {models?.[m.q] && <span className="pill ok">ready</span>}
                </b>
                <span className="faint">{m.size}</span>
              </button>
            ))}
          </div>
          {models && !models[s.modelQuality] && (
            <button style={{ marginTop: 8 }} className="primary" disabled={downloading} onClick={() => void downloadModel(s.modelQuality)}>
              {downloading ? "Downloading…" : "Download this model"}
            </button>
          )}
        </div>

        <div className="field">
          <label>Spoken language</label>
          <select value={s.language} onChange={(e) => void update({ language: e.target.value })}>
            {LANGUAGES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Remove pauses longer than: {s.silenceMinGap.toFixed(1)}s</label>
          <input
            type="range"
            min={0.3}
            max={2}
            step={0.1}
            value={s.silenceMinGap}
            onChange={(e) => void update({ silenceMinGap: Number(e.target.value) })}
            style={{ width: "100%" }}
          />
          <div className="faint">Lower = snappier, faster-paced edit. Used by ⚡ Auto-clean.</div>
        </div>
      </div>
    </div>
  );
}
