import { useState } from "react";
import { api } from "../api";
import { downloadModel, refreshEstimate, refreshSettings, setDialog, useStore } from "../store";
import { ApiKeyForm, MODEL_CHOICES } from "../screens/Setup";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

const LANGUAGES: [string, string][] = [
  ["auto", "Detect automatically"],
  ["en", "English"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["de", "German"],
  ["it", "Italian"],
  ["pt", "Portuguese"],
  ["nl", "Dutch"],
  ["pl", "Polish"],
  ["ru", "Russian"],
  ["uk", "Ukrainian"],
  ["bg", "Bulgarian"],
  ["tr", "Turkish"],
  ["ar", "Arabic"],
  ["hi", "Hindi"],
  ["ja", "Japanese"],
  ["zh", "Chinese"],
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
    <Modal title="Settings" onClose={() => setDialog(null)} width={600}>
      <div className="field">
        <span className="eyebrow">Claude API key</span>
        {s.hasApiKey && !replacing ? (
          <div className="row">
            <Icon name="key" />
            <span className="mono">sk-ant-…{s.apiKeyHint}</span>
            {s.keyEncrypted ? <span className="tag ok">Encrypted</span> : <span className="tag">Stored unencrypted on this system</span>}
            <div className="grow" />
            <button className="sm" onClick={() => setReplacing(true)}>
              Replace
            </button>
            <button
              className="sm danger"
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
            autoFocus={false}
            onSaved={() => {
              setReplacing(false);
              void refreshEstimate();
            }}
          />
        )}
      </div>

      <div className="field">
        <span className="eyebrow">Claude model</span>
        <div className="seg">
          <button className={s.aiQuality === "standard" ? "on" : ""} onClick={() => void update({ aiQuality: "standard" }).then(refreshEstimate)}>
            Standard · Sonnet
          </button>
          <button className={s.aiQuality === "high" ? "on" : ""} onClick={() => void update({ aiQuality: "high" }).then(refreshEstimate)}>
            High quality · Opus (about 2× cost)
          </button>
        </div>
      </div>

      <div className="field">
        <span className="eyebrow">Transcription quality</span>
        <div className="choice" style={{ marginBottom: 0 }}>
          {MODEL_CHOICES.map((m) => (
            <button key={m.q} className={s.modelQuality === m.q ? "sel" : ""} disabled={downloading} onClick={() => void update({ modelQuality: m.q })}>
              <b>
                {m.label} {models?.[m.q] && <span className="tag ok">Installed</span>}
              </b>
              <span className="faint mono">{m.size}</span>
            </button>
          ))}
        </div>
        {models && !models[s.modelQuality] && (
          <button style={{ marginTop: 10 }} className="primary sm" disabled={downloading} onClick={() => void downloadModel(s.modelQuality)}>
            {downloading ? "Downloading…" : `Download ${s.modelQuality} model`}
          </button>
        )}
      </div>

      <div className="field">
        <span className="eyebrow">Spoken language</span>
        <select value={s.language} onChange={(e) => void update({ language: e.target.value })} aria-label="Spoken language">
          {LANGUAGES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <div className="faint hint">Applies to videos you transcribe from now on.</div>
      </div>

      <div className="field">
        <div className="row">
          <span className="eyebrow grow">Auto-clean removes pauses longer than</span>
          <span className="mono">{s.silenceMinGap.toFixed(1)} s</span>
        </div>
        <input
          type="range"
          min={0.3}
          max={2}
          step={0.1}
          value={s.silenceMinGap}
          onChange={(e) => void update({ silenceMinGap: Number(e.target.value) })}
          style={{ width: "100%" }}
          aria-label="Pause length"
        />
        <div className="faint hint">Lower values make a faster-paced edit.</div>
      </div>
    </Modal>
  );
}
