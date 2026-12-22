import { useTabs } from "../store/tabs";
import { fr } from "../strings/fr";

export function StatusBar() {
  const tab = useTabs((s) => s.tabs.find((t) => t.id === s.activeId));
  if (!tab) return <footer className="statusbar" />;
  const format =
    tab.kind === "markdown" ? fr.status.markdown : tab.kind === "pdf" ? fr.status.pdf : "";
  const { position, zoom, encoding } = tab.status;
  return (
    <footer className="statusbar">
      <span>{format}</span>
      {position && <span>{position}</span>}
      {zoom !== undefined && <span>{fr.status.zoom(zoom)}</span>}
      {encoding && <span>{encoding}</span>}
      <span className="status-path" title={tab.path}>
        {/* The bar is right-to-left to cut long paths on the left: isolate the path itself. */}
        <bdi dir="ltr">{tab.path}</bdi>
      </span>
    </footer>
  );
}
