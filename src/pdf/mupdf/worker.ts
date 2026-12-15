/// <reference lib="webworker" />
import type * as OpsModule from "./ops";

// MuPDF runs off the UI thread (WASM, heavy page operations). The module is
// imported dynamically: MuPDF initialises with a top-level await, and the
// message handler must be installed before that, or early messages are lost.
const opsReady = import("./ops");

export type Ops = typeof OpsModule;
export type OpName = {
  [K in keyof Ops]: Ops[K] extends (...args: never[]) => unknown ? K : never;
}[keyof Ops];

export interface Request {
  id: number;
  op: OpName;
  args: unknown[];
}

export type Response =
  { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string };

function transferables(v: unknown): Transferable[] {
  if (v instanceof Uint8Array) return [v.buffer];
  if (v && typeof v === "object" && "bytes" in v && v.bytes instanceof Uint8Array) {
    return [v.bytes.buffer];
  }
  return [];
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const { id, op, args } = e.data;
  try {
    const ops = await opsReady;
    const fn = ops[op] as (...a: unknown[]) => unknown;
    const value = fn(...args);
    (self as DedicatedWorkerGlobalScope).postMessage(
      { id, ok: true, value } satisfies Response,
      transferables(value),
    );
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    (self as DedicatedWorkerGlobalScope).postMessage({ id, ok: false, error } satisfies Response);
  }
};
