import { loadStore, saveStore } from "../io/fs";
import { reportError } from "../io/errors";
import { samePath } from "../io/paths";
import { create } from "zustand";
import { useTabs } from "./tabs";

// APP-04: open tabs with their view state, plus the recent files list.

interface SessionFile {
  version: 1;
  tabs: { path: string; viewState?: unknown }[];
  activePath: string | null;
  recents: string[];
}

const MAX_RECENTS = 15;

interface RecentsState {
  recents: string[];
  add: (path: string) => void;
  clear: () => void;
}

export const useRecents = create<RecentsState>((set, get) => ({
  recents: [],
  add: (path) => {
    const rest = get().recents.filter((p) => !samePath(p, path));
    set({ recents: [path, ...rest].slice(0, MAX_RECENTS) });
    scheduleSave();
  },
  clear: () => {
    set({ recents: [] });
    scheduleSave();
  },
}));

export async function loadSession(): Promise<SessionFile | null> {
  try {
    const s = await loadStore<SessionFile>("session");
    if (!s || s.version !== 1) return null;
    useRecents.setState({ recents: s.recents ?? [] });
    return s;
  } catch (e) {
    reportError(e);
    return null;
  }
}

function snapshot(): SessionFile {
  const { tabs, activeId } = useTabs.getState();
  return {
    version: 1,
    tabs: tabs
      .filter((t) => t.kind !== "unsupported")
      .map((t) => ({ path: t.path, viewState: t.viewState })),
    activePath: tabs.find((t) => t.id === activeId)?.path ?? null,
    recents: useRecents.getState().recents,
  };
}

let timer: ReturnType<typeof setTimeout> | undefined;

export function scheduleSave(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    void saveSessionNow();
  }, 1000);
}

export async function saveSessionNow(): Promise<void> {
  clearTimeout(timer);
  try {
    await saveStore("session", snapshot());
  } catch (e) {
    reportError(e);
  }
}

/** Saves whenever tabs change (open, close, view state). */
export function trackSession(): () => void {
  return useTabs.subscribe((s, prev) => {
    if (s.tabs !== prev.tabs || s.activeId !== prev.activeId) scheduleSave();
  });
}
