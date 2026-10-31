import { Component, type ErrorInfo, type ReactNode } from "react";
import { api } from "../api";
import { Icon } from "./Icon";

/** Last line of defence: a readable crash screen instead of a blank window. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    api.app.logError(`${error.message}\n${error.stack ?? ""}\n${info.componentStack ?? ""}`);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="center">
        <div className="crash col" style={{ gap: 14 }}>
          <Icon name="alert" size={28} />
          <h2 className="display">Something went wrong</h2>
          <p>Your project was saved before this happened. Reload to continue where you left off. If it keeps happening, send the logs folder to support.</p>
          <pre>{this.state.error.message}</pre>
          <div className="row">
            <button className="primary" onClick={() => location.reload()}>
              Reload
            </button>
            <button onClick={() => void api.app.openLogs()}>
              <Icon name="folder" /> Open logs folder
            </button>
          </div>
        </div>
      </div>
    );
  }
}

window.addEventListener("error", (e) => api.app.logError(`window.error: ${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener("unhandledrejection", (e) => api.app.logError(`unhandledrejection: ${String(e.reason?.stack ?? e.reason)}`));
