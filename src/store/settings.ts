import { create } from "zustand";
import { loadStore, saveStore } from "../io/fs";
import { reportError } from "../io/errors";

export type ThemePref = "system" | "light" | "dark";
export type Accent = "blue" | "violet" | "green" | "amber" | "rose" | "graphite";
export type Density = "comfortable" | "compact";
export type DocFont = "sans" | "serif";
export type PdfPagesInDark = "normal" | "dim" | "invert";

export interface Settings {
  theme: ThemePref;
  accent: Accent;
  density: Density;
  /** MD-07: remote images are blocked unless this is set. */
  allowRemoteImages: boolean;
  /** MD-09: reading width in characters. */
  readingWidth: number;
  mdFont: DocFont;
  /** Base text size of the Markdown reader, px. */
  mdFontSize: number;
  mdLineHeight: number;
  pdfScrollMode: "vertical" | "wrapped" | "page";
  pdfSpread: "none" | "odd" | "even";
  /** How PDF pages look in the dark theme. */
  pdfPagesInDark: PdfPagesInDark;
  /** Annotation toolbar shown when a PDF opens. */
  pdfAnnotateBar: boolean;
  /** PDF sidebar shown when a PDF opens. */
  pdfSidebar: boolean;
  /** Author written into new annotations. */
  annotationAuthor: string;
  /** Default highlight opacity, 0.1…1. */
  highlightOpacity: number;
  highlightRounded: boolean;
  /** Ask before a link from a document opens in the browser. */
  confirmExternalLinks: boolean;
}

export const SETTINGS_DEFAULTS: Settings = {
  theme: "system",
  accent: "blue",
  density: "comfortable",
  allowRemoteImages: false,
  readingWidth: 80,
  mdFont: "sans",
  mdFontSize: 16,
  mdLineHeight: 1.65,
  pdfScrollMode: "vertical",
  pdfSpread: "none",
  pdfPagesInDark: "normal",
  pdfAnnotateBar: true,
  pdfSidebar: true,
  annotationAuthor: "",
  highlightOpacity: 0.4,
  highlightRounded: true,
  confirmExternalLinks: true,
};

const KEYS = Object.keys(SETTINGS_DEFAULTS) as (keyof Settings)[];

interface SettingsState extends Settings {
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

function persist(s: Settings): void {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) out[k] = s[k];
  saveStore("settings", out).catch((e: unknown) => reportError(e));
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...SETTINGS_DEFAULTS,
  loaded: false,
  load: async () => {
    try {
      const stored = await loadStore<Partial<Settings>>("settings");
      const clean: Record<string, unknown> = {};
      // Only known keys with the default's type survive (older or edited files).
      for (const k of KEYS) {
        const v = stored?.[k];
        if (v !== undefined && typeof v === typeof SETTINGS_DEFAULTS[k]) clean[k] = v;
      }
      set({ ...SETTINGS_DEFAULTS, ...(clean as Partial<Settings>), loaded: true });
    } catch (e) {
      set({ loaded: true });
      reportError(e);
    }
  },
  update: (patch) => {
    set(patch);
    persist(get());
  },
  reset: () => {
    set(SETTINGS_DEFAULTS);
    persist(get());
  },
}));
