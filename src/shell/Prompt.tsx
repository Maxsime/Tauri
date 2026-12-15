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
  /** Checkboxes shown instead of the text field (option dialogs). */
  checks?: Array<{ key: string; label: string; value: boolean }>;
  resolve: (value: string | null, checks?: Record<string, boolean>) => void;
}

const usePrompt = create<{ current: PromptRequest | null }>(() => ({ current: null }));

export function prompt(opts: Omit<PromptRequest, "resolve">): Promise<string | null> {
  return new Promise((resolve) => {
    usePrompt.getState().current?.resolve(null);
    usePrompt.setState({ current: { ...opts, resolve } });
  });
}

/** Option dialog: resolves with the checkbox values, or null if cancelled. */
export function chooseOptions(opts: {
  title: string;
  message?: string;
  okLabel?: string;
  checks: Array<{ key: string; label: string; value: boolean }>;
}): Promise<Record<string, boolean> | null> {
  return new Promise((resolve) => {
    usePrompt.getState().current?.resolve(null);
    usePrompt.setState({
      current: { ...opts, resolve: (v, checks) => resolve(v === null ? null : (checks ?? {})) },
    });
  });
}

function close(value: string | null, checks?: Record<string, boolean>) {
  const cur = usePrompt.getState().current;
  usePrompt.setState({ current: null });
  cur?.resolve(value, checks);
}

export function PromptHost() {
  const current = usePrompt((s) => s.current);
  return current ? (
    <PromptDialog key={current.title + (current.message ?? "")} req={current} />
  ) : null;
}

function PromptDialog({ req }: { req: PromptRequest }) {
  const [value, setValue] = useState(req.initial ?? "");
  const [checks, setChecks] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((req.checks ?? []).map((c) => [c.key, c.value])),
  );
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
          close(value, checks);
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
        {req.checks ? (
          req.checks.map((c) => (
            <label key={c.key} className="modal-check">
              <input
                type="checkbox"
                checked={checks[c.key] ?? false}
                onChange={(e) => setChecks((v) => ({ ...v, [c.key]: e.target.checked }))}
              />{" "}
              {c.label}
            </label>
          ))
        ) : req.multiline ? (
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
