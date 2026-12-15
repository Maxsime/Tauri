import { ask, open as openDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { reportError } from "../io/errors";
import { saveSessionNow, useRecents } from "../store/session";
import { useTabs } from "../store/tabs";
import { fr } from "../strings/fr";
import { tabActions } from "./tabActions";

export function openPaths(paths: string[], viewStates?: (unknown | undefined)[]): void {
  const { open } = useTabs.getState();
  paths.forEach((p, i) => {
    open(p, viewStates?.[i], i === paths.length - 1);
    useRecents.getState().add(p);
  });
}

export async function openWithDialog(): Promise<void> {
  try {
    const picked = await openDialog({
      title: fr.dialogs.openTitle,
      multiple: true,
      directory: false,
      filters: [
        { name: fr.dialogs.filterAll, extensions: ["md", "markdown", "pdf"] },
        { name: fr.dialogs.filterMarkdown, extensions: ["md", "markdown", "mdown", "mkd"] },
        { name: fr.dialogs.filterPdf, extensions: ["pdf"] },
      ],
    });
    if (!picked) return;
    openPaths(Array.isArray(picked) ? picked : [picked]);
  } catch (e) {
    reportError(e);
  }
}

/** APP-06: asks before discarding changes. Returns true if the tab was closed. */
export async function closeTab(id: string): Promise<boolean> {
  const tab = useTabs.getState().tabs.find((t) => t.id === id);
  if (!tab) return false;
  if (tab.dirty) {
    const ok = await ask(fr.dialogs.unsavedTab(tab.title), {
      title: fr.dialogs.warning,
      kind: "warning",
      okLabel: fr.dialogs.discard,
      cancelLabel: fr.dialogs.cancel,
    });
    if (!ok) return false;
  }
  try {
    tabActions(id)?.dispose?.();
  } catch (e) {
    reportError(e);
  }
  useTabs.getState().remove(id);
  return true;
}

let closing = false;

/** Window close: confirm if anything is unsaved, persist the session, then quit. */
export async function installCloseGuard(): Promise<() => void> {
  const win = getCurrentWindow();
  return win.onCloseRequested(async (event) => {
    if (closing) return;
    const dirty = useTabs.getState().tabs.filter((t) => t.dirty);
    if (dirty.length > 0) {
      const ok = await ask(fr.dialogs.unsavedApp(dirty.length), {
        title: fr.dialogs.warning,
        kind: "warning",
        okLabel: fr.dialogs.discard,
        cancelLabel: fr.dialogs.cancel,
      });
      if (!ok) {
        event.preventDefault();
        return;
      }
    }
    closing = true;
    await saveSessionNow();
  });
}
