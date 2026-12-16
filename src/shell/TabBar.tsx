import { useState } from "react";
import { useTabs } from "../store/tabs";
import { useSettings, type ThemePref } from "../store/settings";
import { fr } from "../strings/fr";
import { closeTab, openWithDialog } from "./documents";
import { Icon } from "./icons";
import { IconButton } from "./ui";
import { Preferences } from "./Preferences";

const THEME_CYCLE: Record<ThemePref, ThemePref> = {
  system: "light",
  light: "dark",
  dark: "system",
};
const THEME_ICON = { system: "monitor", light: "sun", dark: "moon" } as const;

export function TabBar() {
  const tabs = useTabs((s) => s.tabs);
  const activeId = useTabs((s) => s.activeId);
  const activate = useTabs((s) => s.activate);
  const theme = useSettings((s) => s.theme);
  const update = useSettings((s) => s.update);
  const [prefs, setPrefs] = useState(false);

  return (
    <header className="tabbar">
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tab"
            aria-selected={t.id === activeId}
            className={`tab${t.id === activeId ? " active" : ""}${t.dirty ? " dirty" : ""}`}
            title={t.dirty ? `${t.path} (${fr.tabs.modified})` : t.path}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                void closeTab(t.id);
              } else activate(t.id);
            }}
          >
            <span className={`tab-kind kind-${t.kind}`} aria-hidden>
              {t.kind === "markdown" ? "MD" : t.kind === "pdf" ? "PDF" : "?"}
            </span>
            <span className="tab-title">{t.title}</span>
            <button
              className="tab-close"
              aria-label={fr.tabs.close}
              title={fr.tabs.close}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => void closeTab(t.id)}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="tabbar-tools">
        <IconButton
          icon="folderOpen"
          label={`${fr.app.open} (Ctrl+O)`}
          onClick={() => void openWithDialog()}
        />
        <IconButton
          icon={THEME_ICON[theme]}
          label={`${fr.theme.label} : ${fr.theme[theme]}`}
          onClick={() => update({ theme: THEME_CYCLE[theme] })}
        />
        <IconButton icon="settings" label={fr.app.preferences} onClick={() => setPrefs(true)} />
      </div>
      {prefs && <Preferences onClose={() => setPrefs(false)} />}
    </header>
  );
}
