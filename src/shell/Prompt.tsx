import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { fr } from "../strings/fr";

// In-app modal text prompt (password, page number, text retouch…). The Tauri
// dialog plugin has no text input.

interface PromptRequest {
  title: string;
  message?: string;
  initial?: string;
  password?: boolean;
  multiline?: boolean;
  okLabel?: string;
  resolve: (value: string | null) => void;
}

const usePrompt = create<{ current: PromptRequest | null }>(() => ({ current: null }));

export function prompt(opts: Omit<PromptRequest, "resolve">): Promise<string | null> {
  return new Promise((resolve) => {
    usePrompt.getState().current?.resolve(null);
    usePrompt.setState({ current: { ...opts, resolve } });
  });
}

function close(value: string | null) {
  const cur = usePrompt.getState().current;
  usePrompt.setState({ current: null });
  cur?.resolve(value);
}

export function PromptHost() {
  const current = usePrompt((s) => s.current);
  return current ? (
    <PromptDialog key={current.title + (current.message ?? "")} req={current} />
  ) : null;
}

function PromptDialog({ req }: { req: PromptRequest }) {
  const [value, setValue] = useState(req.initial ?? "");
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && close(null)}
    >
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={req.title}
        onSubmit={(e) => {
          e.preventDefault();
          close(value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            close(null);
          }
        }}
      >
        <h2>{req.title}</h2>
        {req.message && <p>{req.message}</p>}
        {req.multiline ? (
          <textarea ref={input} rows={5} value={value} onChange={(e) => setValue(e.target.value)} />
        ) : (
          <input
            ref={input}
            type={req.password ? "password" : "text"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
        <div className="modal-buttons">
          <button type="button" onClick={() => close(null)}>
            {fr.dialogs.cancel}
          </button>
          <button type="submit" className="primary">
            {req.okLabel ?? fr.dialogs.confirm}
          </button>
        </div>
      </form>
    </div>
  );
}
