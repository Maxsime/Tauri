import { useTabs } from "../store/tabs";
import { useSettings, type ThemePref } from "../store/settings";
import { fr } from "../strings/fr";
import { closeTab, openWithDialog } from "./documents";

export function TabBar() {
  const tabs = useTabs((s) => s.tabs);
  const activeId = useTabs((s) => s.activeId);
  const activate = useTabs((s) => s.activate);
  const theme = useSettings((s) => s.theme);
  const update = useSettings((s) => s.update);

  return (
    <header className="tabbar" role="tablist">
      <div className="tabs">
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tab"
            aria-selected={t.id === activeId}
            className={`tab${t.id === activeId ? " active" : ""}`}
            title={t.path}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                void closeTab(t.id);
              } else activate(t.id);
            }}
          >
            <span className={`tab-kind kind-${t.kind}`} aria-hidden />
            <span className="tab-title">{t.title}</span>
            {t.dirty && (
              <span className="tab-dirty" title={fr.tabs.modified}>
                ●
              </span>
            )}
            <button
              className="tab-close"
              aria-label={fr.tabs.close}
              title={fr.tabs.close}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => void closeTab(t.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="tabbar-tools">
        <button className="tool" onClick={() => void openWithDialog()} title="Ctrl+O">
          {fr.app.open}
        </button>
        <label className="tool">
          <span className="visually-hidden">{fr.theme.label}</span>
          <select
            value={theme}
            aria-label={fr.theme.label}
            onChange={(e) => update({ theme: e.target.value as ThemePref })}
          >
            <option value="system">{fr.theme.system}</option>
            <option value="light">{fr.theme.light}</option>
            <option value="dark">{fr.theme.dark}</option>
          </select>
        </label>
      </div>
    </header>
  );
}
