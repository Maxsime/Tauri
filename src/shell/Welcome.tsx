import { useRecents } from "../store/session";
import { baseName, dirName } from "../io/paths";
import { fr } from "../strings/fr";
import { openPaths, openWithDialog } from "./documents";

export function Welcome() {
  const recents = useRecents((s) => s.recents);
  const clear = useRecents((s) => s.clear);
  return (
    <div className="welcome">
      <h1>{fr.app.welcomeTitle}</h1>
      <p>{fr.app.welcomeHint}</p>
      <button className="primary" onClick={() => void openWithDialog()}>
        {fr.app.open}
      </button>
      <section className="recents">
        <h2>{fr.app.recents}</h2>
        {recents.length === 0 ? (
          <p className="muted">{fr.app.noRecents}</p>
        ) : (
          <>
            <ul>
              {recents.map((p) => (
                <li key={p}>
                  <button className="link" onClick={() => openPaths([p])} title={p}>
                    <strong>{baseName(p)}</strong> <span className="muted">{dirName(p)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button className="link muted" onClick={clear}>
              {fr.app.clearRecents}
            </button>
          </>
        )}
      </section>
    </div>
  );
}
