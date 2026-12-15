import { useEffect, useRef } from "react";
import { fr } from "../strings/fr";

export interface FindBarProps {
  query: string;
  matchCase: boolean;
  current: number;
  total: number;
  onQuery: (q: string) => void;
  onMatchCase: (v: boolean) => void;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  /** Bumped by the parent each time Ctrl+F is pressed, to refocus. */
  focusKey: number;
}

export function FindBar(p: FindBarProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [p.focusKey]);
  return (
    <div className="findbar" role="search">
      <input
        ref={input}
        type="search"
        placeholder={fr.find.placeholder}
        value={p.query}
        onChange={(e) => p.onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (e.shiftKey) p.onPrevious();
            else p.onNext();
          } else if (e.key === "Escape") {
            e.preventDefault();
            p.onClose();
          }
        }}
      />
      <span className="find-count">{p.query ? fr.find.count(p.current, p.total) : ""}</span>
      <button
        type="button"
        onClick={p.onPrevious}
        title={fr.find.previous}
        aria-label={fr.find.previous}
      >
        ↑
      </button>
      <button type="button" onClick={p.onNext} title={fr.find.next} aria-label={fr.find.next}>
        ↓
      </button>
      <label className="find-case" title={fr.find.matchCase}>
        <input
          type="checkbox"
          checked={p.matchCase}
          onChange={(e) => p.onMatchCase(e.target.checked)}
        />
        Aa
      </label>
      <button type="button" onClick={p.onClose} title={fr.find.close} aria-label={fr.find.close}>
        ×
      </button>
    </div>
  );
}
