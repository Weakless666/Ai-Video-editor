import { useEffect, useState } from "react";
import { api } from "../api";
import { setDialog } from "../store";
import { Logo, Icon } from "./Icon";
import { Modal } from "./Modal";
import type { AppInfo } from "../../../shared/api";

const mod = api.platform === "darwin" ? "⌘" : "Ctrl";

const SHORTCUTS: [string, string[]][] = [
  ["Play / pause", ["Space"]],
  ["Previous / next frame", ["←", "→"]],
  ["Back / forward 1 second", ["⇧", "← →"]],
  ["Back / forward 5 seconds", ["J", "L"]],
  ["Mark in / mark out", ["I", "O"]],
  ["Cut the marked range or selected words", ["Delete"]],
  ["Clear the marked range", ["X"]],
  ["Mark a range on the timeline", ["⇧", "drag"]],
  ["Zoom the timeline", [mod, "wheel"]],
  ["Mute", ["M"]],
  ["Full screen preview", ["F"]],
  ["Undo", [mod, "Z"]],
  ["Redo", api.platform === "darwin" ? [mod, "⇧", "Z"] : [mod, "Y"]],
  ["Auto-clean pauses & fillers", [mod, "⇧", "C"]],
  ["Analyze with Claude", [mod, "⇧", "A"]],
  ["Switch tabs", [mod, "1–4"]],
  ["New project from video", [mod, "O"]],
  ["Export", [mod, "E"]],
  ["Settings", [mod, ","]],
];

export function ShortcutsDialog() {
  return (
    <Modal title="Keyboard shortcuts" onClose={() => setDialog(null)} width={480}>
      <div className="shortcuts" style={{ paddingBottom: 14 }}>
        {SHORTCUTS.map(([label, keys]) => (
          <div key={label} style={{ display: "contents" }}>
            <span className="muted">{label}</span>
            <span className="k">
              {keys.map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function AboutDialog() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    void api.app.info().then(setInfo);
  }, []);
  return (
    <Modal title="About" onClose={() => setDialog(null)} width={440}>
      <div className="col" style={{ alignItems: "flex-start", gap: 12, paddingBottom: 16 }}>
        <Logo size={44} />
        <h2 className="display">AI Video Editor</h2>
        <p>
          Edit talking-head videos by reviewing suggestions instead of scrubbing timelines. AI analysis by Claude, speech recognition by whisper.cpp, video
          processing by FFmpeg.
        </p>
        {info && (
          <div className="faint mono">
            v{info.version} · Electron {info.electron} · {info.platform}
          </div>
        )}
        <button className="sm" onClick={() => void api.app.openLogs()}>
          <Icon name="folder" size={14} /> Open logs folder
        </button>
      </div>
    </Modal>
  );
}
