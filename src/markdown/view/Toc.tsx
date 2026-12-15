import { fr } from "../../strings/fr";

export interface TocEntry {
  id: string;
  level: number;
  text: string;
}

export function collectToc(root: HTMLElement): TocEntry[] {
  return Array.from(root.querySelectorAll<HTMLElement>("h1[id], h2[id], h3[id], h4[id]")).map(
    (h) => ({
      id: h.id,
      level: Number(h.tagName.slice(1)),
      text: h.textContent ?? "",
    }),
  );
}

export function Toc({ entries, onGo }: { entries: TocEntry[]; onGo: (id: string) => void }) {
  return (
    <nav className="toc" aria-label={fr.markdown.toc}>
      <h2>{fr.markdown.toc}</h2>
      {entries.length === 0 ? (
        <p className="muted">{fr.markdown.tocEmpty}</p>
      ) : (
        <ul>
          {entries.map((e) => (
            <li key={e.id} style={{ paddingLeft: `${(e.level - 1) * 12}px` }}>
              <button className="link" onClick={() => onGo(e.id)} title={e.text}>
                {e.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
