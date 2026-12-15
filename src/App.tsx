import { useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { initialFiles, onOpenFiles } from "./io/fs";
import { reportError } from "./io/errors";
import { loadSession, trackSession } from "./store/session";
import { useSettings } from "./store/settings";
import { useTabs } from "./store/tabs";
import { installCloseGuard, openPaths } from "./shell/documents";
import { installShortcuts } from "./shell/shortcuts";
import { useEffectiveTheme } from "./shell/theme";
import { TabBar } from "./shell/TabBar";
import { StatusBar } from "./shell/StatusBar";
import { Toasts } from "./shell/Toasts";
import { Welcome } from "./shell/Welcome";
import { DocumentHost } from "./shell/DocumentHost";
import { PromptHost } from "./shell/Prompt";
import { fr } from "./strings/fr";

async function bootstrap(): Promise<void> {
  await useSettings.getState().load();
  const session = await loadSession();
  if (session) {
    openPaths(
      session.tabs.map((t) => t.path),
      session.tabs.map((t) => t.viewState),
    );
    const active = useTabs.getState().tabs.find((t) => t.path === session.activePath);
    if (active) useTabs.getState().activate(active.id);
  }
  // Files from the command line win over the restored session for focus.
  const args = await initialFiles();
  if (args.length > 0) openPaths(args);
}

export function App() {
  const [ready, setReady] = useState(false);
  useEffectiveTheme();
  const tabs = useTabs((s) => s.tabs);
  const activeId = useTabs((s) => s.activeId);

  useEffect(() => {
    const cleanups: (() => void)[] = [installShortcuts()];
    let disposed = false;
    const keep = (p: Promise<() => void>) =>
      p.then((un) => (disposed ? un() : cleanups.push(un))).catch((e: unknown) => reportError(e));

    bootstrap()
      .catch((e: unknown) => reportError(e, fr.errors.sessionRestore))
      .finally(() => {
        if (disposed) return;
        setReady(true);
        cleanups.push(trackSession());
      });
    keep(onOpenFiles((paths) => openPaths(paths)));
    keep(installCloseGuard());
    keep(
      getCurrentWebview().onDragDropEvent((e) => {
        if (e.payload.type === "drop" && e.payload.paths.length > 0) openPaths(e.payload.paths);
      }),
    );
    return () => {
      disposed = true;
      cleanups.forEach((c) => c());
    };
  }, []);

  return (
    <div className="app">
      <TabBar />
      <main className="content">
        {!ready ? (
          <div className="placeholder">{fr.app.loading}</div>
        ) : tabs.length === 0 ? (
          <Welcome />
        ) : (
          tabs.map((t) => <DocumentHost key={t.id} tab={t} active={t.id === activeId} />)
        )}
      </main>
      <StatusBar />
      <Toasts />
      <PromptHost />
    </div>
  );
}
