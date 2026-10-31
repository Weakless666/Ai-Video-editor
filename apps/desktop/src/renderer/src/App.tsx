import { useEffect } from "react";
import { api } from "./api";
import { init, useStore } from "./store";
import { Setup } from "./screens/Setup";
import { Home } from "./screens/Home";
import { Editor } from "./screens/Editor";
import { Jobs, Toasts } from "./components/Overlays";
import { SettingsDialog } from "./components/SettingsDialog";
import { AboutDialog, ShortcutsDialog } from "./components/InfoDialogs";
import { ErrorBoundary } from "./components/ErrorBoundary";

document.documentElement.classList.add(`platform-${api.platform}`);

export function App() {
  const screen = useStore((s) => s.screen);
  const dialog = useStore((s) => s.dialog);
  useEffect(() => {
    void init();
  }, []);
  return (
    <ErrorBoundary>
      {screen === "loading" && <div className="center faint">Loading…</div>}
      {screen === "setup" && <Setup />}
      {screen === "home" && <Home />}
      {screen === "editor" && <Editor />}
      {dialog === "settings" && <SettingsDialog />}
      {dialog === "shortcuts" && <ShortcutsDialog />}
      {dialog === "about" && <AboutDialog />}
      <Jobs />
      <Toasts />
    </ErrorBoundary>
  );
}
