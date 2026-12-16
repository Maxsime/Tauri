import { useEffect, useState } from "react";
import { useSettings } from "../store/settings";

export type EffectiveTheme = "light" | "dark";

const query = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Applies the theme to <html data-theme> and follows Windows live (APP-05). */
export function useEffectiveTheme(): EffectiveTheme {
  const pref = useSettings((s) => s.theme);
  const [systemDark, setSystemDark] = useState(() => query().matches);
  useEffect(() => {
    const mq = query();
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const effective: EffectiveTheme = pref === "system" ? (systemDark ? "dark" : "light") : pref;
  const accent = useSettings((s) => s.accent);
  const density = useSettings((s) => s.density);
  const pdfPages = useSettings((s) => s.pdfPagesInDark);
  useEffect(() => {
    const d = document.documentElement.dataset;
    d.theme = effective;
    d.accent = accent;
    d.density = density;
    d.pdfPages = pdfPages;
  }, [effective, accent, density, pdfPages]);
  return effective;
}

export function currentTheme(): EffectiveTheme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}
