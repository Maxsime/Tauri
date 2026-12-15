import { fr } from "../strings/fr";
import { useToasts } from "../store/toasts";

/** Shape of errors serialised by the Rust side (`AppError`). */
export interface AppErrorInfo {
  code: string;
  message: string;
}

export function isAppError(e: unknown): e is AppErrorInfo {
  return (
    typeof e === "object" &&
    e !== null &&
    typeof (e as AppErrorInfo).code === "string" &&
    typeof (e as AppErrorInfo).message === "string"
  );
}

export function userMessage(e: unknown): string {
  if (isAppError(e)) {
    const known = (fr.errors as Record<string, unknown>)[e.code];
    if (typeof known === "string") return known;
  }
  return fr.errors.unknown;
}

function technical(e: unknown): string {
  if (isAppError(e)) return `${e.code}: ${e.message}`;
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

/** No error is swallowed: every failure is logged and shown to the user. */
export function reportError(e: unknown, context?: string): void {
  const detail = technical(e);
  console.error(`[liseuse]${context ? ` ${context}:` : ""} ${detail}`, e);
  const head = context ? `${context} ` : "";
  useToasts.getState().push({ kind: "error", text: `${head}${userMessage(e)}`, detail });
}
