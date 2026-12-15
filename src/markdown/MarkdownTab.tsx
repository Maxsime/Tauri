import { useEffect, useState } from "react";
import { readText, type DecodedText } from "../io/fs";
import { reportError } from "../io/errors";
import { useTabs, type Tab } from "../store/tabs";
import { fr } from "../strings/fr";

// P0 placeholder: raw text. Replaced by the rendered view in P1.
export default function MarkdownTab({ tab }: { tab: Tab; active: boolean }) {
  const [doc, setDoc] = useState<DecodedText | null>(null);
  useEffect(() => {
    let cancelled = false;
    readText(tab.path)
      .then((d) => {
        if (cancelled) return;
        setDoc(d);
        useTabs.getState().setStatus(tab.id, {
          encoding: `${fr.status.encoding[d.encoding]} · ${fr.status.lineEnding[d.lineEnding]}`,
        });
      })
      .catch((e: unknown) => reportError(e, fr.errors.openFailed(tab.title)));
    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.path, tab.title]);
  if (!doc) return <div className="placeholder">{fr.app.loading}</div>;
  return <pre className="raw-text">{doc.text}</pre>;
}
