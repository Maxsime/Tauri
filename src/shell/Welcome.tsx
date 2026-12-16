import { useRecents } from "../store/session";
import { baseName, dirName } from "../io/paths";
import { fr } from "../strings/fr";
import { openPaths, openWithDialog } from "./documents";
import { Icon } from "./icons";

export function Welcome() {
  const recents = useRecents((s) => s.recents);
  const clear = useRecents((s) => s.clear);
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="welcome-head">
          <div className="welcome-logo" aria-hidden>
            <Icon name="bookmark" size={28} />
          </div>
          <div>
            <h1>{fr.app.name}</h1>
            <p>{fr.app.tagline}</p>
          </div>
        </div>
        <div className="dropzone">
          <Icon name="file" size={28} />
          <p>{fr.app.dropHint}</p>
          <button className="primary" onClick={() => void openWithDialog()}>
            <Icon name="folderOpen" size={16} />
            {fr.app.open}
          </button>
        </div>
        <section className="recents">
          <div className="recents-head">
            <h2>{fr.app.recents}</h2>
            {recents.length > 0 && (
              <button className="link muted" onClick={clear}>
                {fr.app.clearRecents}
              </button>
            )}
          </div>
          {recents.length === 0 ? (
            <p className="empty">{fr.app.noRecents}</p>
          ) : (
            <ul>
              {recents.map((p) => {
                const pdf = p.toLowerCase().endsWith(".pdf");
                return (
                  <li key={p}>
                    <button className="recent-item" onClick={() => openPaths([p])} title={p}>
                      <span className={`tab-kind kind-${pdf ? "pdf" : "markdown"}`} aria-hidden>
                        {pdf ? "PDF" : "MD"}
                      </span>
                      <span className="recent-text">
                        <strong>{baseName(p)}</strong>
                        <span>{dirName(p)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
