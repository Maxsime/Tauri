import { create } from "zustand";
import { baseName, kindOf, samePath, type DocKind } from "../io/paths";

/** Per-tab info shown in the status bar (APP-05). */
export interface TabStatus {
  position?: string;
  zoom?: number;
  encoding?: string;
}

export interface Tab {
  id: string;
  path: string;
  title: string;
  kind: DocKind;
  dirty: boolean;
  /** Opaque, module-owned state restored with the session (scroll, page, zoom). */
  viewState?: unknown;
  status: TabStatus;
}

interface TabsState {
  tabs: Tab[];
  activeId: string | null;
  /** Opens or focuses `path`; returns the tab id. */
  open: (path: string, viewState?: unknown, activate?: boolean) => string;
  remove: (id: string) => void;
  activate: (id: string) => void;
  cycle: (delta: number) => void;
  setDirty: (id: string, dirty: boolean) => void;
  setViewState: (id: string, viewState: unknown) => void;
  setStatus: (id: string, status: TabStatus) => void;
  rename: (id: string, path: string) => void;
}

let seq = 0;

export const useTabs = create<TabsState>((set, get) => ({
  tabs: [],
  activeId: null,
  open: (path, viewState, activate = true) => {
    const existing = get().tabs.find((t) => samePath(t.path, path));
    if (existing) {
      if (activate) set({ activeId: existing.id });
      return existing.id;
    }
    const id = `tab-${++seq}`;
    const tab: Tab = {
      id,
      path,
      title: baseName(path),
      kind: kindOf(path),
      dirty: false,
      viewState,
      status: {},
    };
    set((s) => ({ tabs: [...s.tabs, tab], activeId: activate || !s.activeId ? id : s.activeId }));
    return id;
  },
  remove: (id) =>
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.id === id);
      if (idx < 0) return s;
      const tabs = s.tabs.filter((t) => t.id !== id);
      let activeId = s.activeId;
      if (activeId === id) {
        const next = tabs[Math.min(idx, tabs.length - 1)];
        activeId = next ? next.id : null;
      }
      return { tabs, activeId };
    }),
  activate: (id) => set({ activeId: id }),
  cycle: (delta) => {
    const { tabs, activeId } = get();
    if (tabs.length < 2) return;
    const idx = tabs.findIndex((t) => t.id === activeId);
    const next = tabs[(idx + delta + tabs.length) % tabs.length];
    if (next) set({ activeId: next.id });
  },
  setDirty: (id, dirty) =>
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === id && t.dirty !== dirty ? { ...t, dirty } : t)),
    })),
  setViewState: (id, viewState) =>
    set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, viewState } : t)) })),
  setStatus: (id, status) =>
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === id ? { ...t, status: { ...t.status, ...status } } : t)),
    })),
  rename: (id, path) =>
    set((s) => ({
      tabs: s.tabs.map((t) => (t.id === id ? { ...t, path, title: baseName(path) } : t)),
    })),
}));

export function activeTab(): Tab | undefined {
  const { tabs, activeId } = useTabs.getState();
  return tabs.find((t) => t.id === activeId);
}
