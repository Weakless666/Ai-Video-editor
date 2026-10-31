import type { CaptionSettings } from "@ave/engine/core";
import { updateProject, useStore } from "../store";

const STYLES: { id: CaptionSettings["style"]; label: string; preview: React.ReactNode }[] = [
  { id: "clean", label: "Clean", preview: <span className="cap-clean">Simple and readable</span> },
  { id: "bold", label: "Bold", preview: <span className="cap-bold">Big & punchy</span> },
  {
    id: "karaoke",
    label: "Karaoke",
    preview: (
      <span className="cap-karaoke">
        Word by <em>word</em>
      </span>
    ),
  },
  { id: "minimal", label: "Minimal box", preview: <span className="cap-minimal">Subtle box</span> },
];

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => (
        <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>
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
      <p>Captions are generated from the transcript and follow your edits automatically. Choose "Burn in" or ".srt file" when you export.</p>
      <div className="section-h">Style</div>
      <div className="styles">
        {STYLES.map((s) => (
          <div key={s.id} className={`stylecard ${c.style === s.id ? "sel" : ""}`} onClick={() => set({ style: s.id })} title={s.label}>
            {s.preview}
          </div>
        ))}
      </div>
      <div className="section-h">Position</div>
      <Seg value={c.position} options={[["bottom", "Bottom"], ["middle", "Middle"], ["top", "Top"]]} onChange={(position) => set({ position })} />
      <div className="section-h">Size</div>
      <Seg value={c.size} options={[["small", "Small"], ["medium", "Medium"], ["large", "Large"]]} onChange={(size) => set({ size })} />
      <p className="faint" style={{ marginTop: 16 }}>
        Tip: check the Transcript tab for misheard words before exporting; Claude can find them for you.
      </p>
    </div>
  );
}
