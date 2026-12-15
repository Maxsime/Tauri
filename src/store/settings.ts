import { create } from "zustand";
import { loadStore, saveStore } from "../io/fs";
import { reportError } from "../io/errors";

export type ThemePref = "system" | "light" | "dark";

export interface Settings {
  theme: ThemePref;
  /** MD-07: remote images are blocked unless this is set. */
  allowRemoteImages: boolean;
  /** MD-09: reading width in characters. */
  readingWidth: number;
  pdfScrollMode: "vertical" | "wrapped" | "page";
  pdfSpread: "none" | "odd" | "even";
}

const DEFAULTS: Settings = {
  theme: "system",
  allowRemoteImages: false,
  readingWidth: 80,
  pdfScrollMode: "vertical",
  pdfSpread: "none",
};

interface SettingsState extends Settings {
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => void;
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULTS,
  loaded: false,
  load: async () => {
    try {
      const stored = await loadStore<Partial<Settings>>("settings");
      set({ ...DEFAULTS, ...(stored ?? {}), loaded: true });
    } catch (e) {
      set({ loaded: true });
      reportError(e);
    }
  },
  update: (patch) => {
    set(patch);
    const { theme, allowRemoteImages, readingWidth, pdfScrollMode, pdfSpread } = get();
    saveStore("settings", {
      theme,
      allowRemoteImages,
      readingWidth,
      pdfScrollMode,
      pdfSpread,
    }).catch((e: unknown) => reportError(e));
  },
}));
