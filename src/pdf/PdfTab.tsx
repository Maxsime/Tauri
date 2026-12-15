import type { Tab } from "../store/tabs";
import { fr } from "../strings/fr";

// P0 placeholder, replaced by the PDF.js viewer in P3.
export default function PdfTab({ tab }: { tab: Tab; active: boolean }) {
  return (
    <div className="placeholder">
      {tab.title} · {fr.status.pdf}
    </div>
  );
}
