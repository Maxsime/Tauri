import { lazy, Suspense } from "react";
import type { Tab } from "../store/tabs";
import { fr } from "../strings/fr";

// Modules load on demand to keep startup under Q-03's 1.5 s.
const MarkdownTab = lazy(() => import("../markdown/MarkdownTab"));
const PdfTab = lazy(() => import("../pdf/PdfTab"));

export function DocumentHost({ tab, active }: { tab: Tab; active: boolean }) {
  return (
    <section className="document" hidden={!active} aria-hidden={!active}>
      <Suspense fallback={<div className="placeholder">{fr.app.loading}</div>}>
        {tab.kind === "markdown" ? (
          <MarkdownTab tab={tab} active={active} />
        ) : tab.kind === "pdf" ? (
          <PdfTab tab={tab} active={active} />
        ) : (
          <div className="placeholder">{fr.app.unsupported(tab.title)}</div>
        )}
      </Suspense>
    </section>
  );
}
