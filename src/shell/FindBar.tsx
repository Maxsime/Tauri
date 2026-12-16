import { useEffect, useRef } from "react";
import { fr } from "../strings/fr";
import { Icon } from "./icons";
import { IconButton } from "./ui";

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
      <Icon name="search" size={16} />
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
      <IconButton icon="chevronUp" label={fr.find.previous} onClick={p.onPrevious} />
      <IconButton icon="chevronDown" label={fr.find.next} onClick={p.onNext} />
      <IconButton
        icon="text"
        label={fr.find.matchCase}
        text="Aa"
        pressed={p.matchCase}
        onClick={() => p.onMatchCase(!p.matchCase)}
      />
      <IconButton icon="close" label={fr.find.close} onClick={p.onClose} />
    </div>
  );
}
