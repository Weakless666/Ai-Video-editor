import { useEffect } from "react";
import { init, useStore } from "./store";
import { Setup } from "./screens/Setup";
import { Home } from "./screens/Home";
import { Editor } from "./screens/Editor";
import { Jobs, Toasts } from "./components/Overlays";
import { SettingsDialog } from "./components/SettingsDialog";

export function App() {
  const screen = useStore((s) => s.screen);
  const dialog = useStore((s) => s.dialog);
  useEffect(() => {
    void init();
  }, []);
  return (
    <>
      {screen === "loading" && <div className="center muted">Loading…</div>}
      {screen === "setup" && <Setup />}
      {screen === "home" && <Home />}
      {screen === "editor" && <Editor />}
      {dialog === "settings" && <SettingsDialog />}
      <Jobs />
      <Toasts />
    </>
  );
}
