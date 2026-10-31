import type { CaptionSettings } from "@ave/engine/core";
import { updateProject, useStore } from "../store";

const STYLES: { id: CaptionSettings["style"]; label: string; preview: React.ReactNode }[] = [
  { id: "clean", label: "Clean", preview: <span className="cap-clean">Simple and readable</span> },
  { id: "bold", label: "Bold", preview: <span className="cap-bold">Big and punchy</span> },
  {
    id: "karaoke",
    label: "Karaoke",
    preview: (
      <span className="cap-karaoke">
        Word by <em>word</em>
      </span>
    ),
  },
  { id: "minimal", label: "Boxed", preview: <span className="cap-minimal">Subtle box</span> },
];

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function CaptionsPanel() {
  const c = useStore((s) => s.project!.captions);
  const set = (patch: Partial<CaptionSettings>) => updateProject((p) => ({ ...p, captions: { ...p.captions, ...patch } }));
  return (
    <div className="tabbody">
      <p style={{ marginBottom: 20 }}>Captions come from the transcript and follow your cuts automatically. Choose whether to burn them in when you export.</p>
      <div className="field">
        <span className="eyebrow">Style</span>
        <div className="styles" role="radiogroup" aria-label="Caption style">
          {STYLES.map((s) => (
            <div
              key={s.id}
              role="radio"
              aria-checked={c.style === s.id}
              tabIndex={0}
              className={`stylecard ${c.style === s.id ? "sel" : ""}`}
              onClick={() => set({ style: s.id })}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && set({ style: s.id })}
            >
              <span className="lbl">{s.label}</span>
              {s.preview}
            </div>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="eyebrow">Position</span>
        <Seg
          label="Position"
          value={c.position}
          options={[
            ["bottom", "Bottom"],
            ["middle", "Middle"],
            ["top", "Top"],
          ]}
          onChange={(position) => set({ position })}
        />
      </div>
      <div className="field">
        <span className="eyebrow">Size</span>
        <Seg
          label="Size"
          value={c.size}
          options={[
            ["small", "Small"],
            ["medium", "Medium"],
            ["large", "Large"],
          ]}
          onChange={(size) => set({ size })}
        />
      </div>
      <p className="faint">Check the Transcript tab for misheard names before exporting. Claude flags likely mistakes when you analyze.</p>
    </div>
  );
}
