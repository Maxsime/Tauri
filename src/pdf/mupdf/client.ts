import type { OpName, Ops, Request, Response } from "./worker";

// Shared MuPDF worker, started on first use and stopped when the last PDF
// tab releases it (CLAUDE.md: explicit release of workers).

let worker: Worker | null = null;
let users = 0;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

export class MupdfError extends Error {}

function start(): Worker {
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<Response>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data.value);
    else p.reject(new MupdfError(e.data.error));
  };
  w.onerror = (e) => {
    const err = new MupdfError(e.message || "MuPDF worker failed");
    for (const p of pending.values()) p.reject(err);
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return w;
}

export function acquireMupdf(): () => void {
  users++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users--;
    if (users === 0 && worker) {
      worker.terminate();
      worker = null;
      for (const p of pending.values()) p.reject(new MupdfError("MuPDF worker stopped"));
      pending.clear();
    }
  };
}

type Fn<K extends OpName> = Ops[K] extends (...a: infer A) => infer R ? [A, R] : never;

/**
 * Runs one MuPDF operation. Byte arguments are copied before transfer so the
 * caller keeps its own buffers (they feed the undo history).
 */
export function mupdf<K extends OpName>(op: K, ...args: Fn<K>[0]): Promise<Fn<K>[1]> {
  worker ??= start();
  const id = nextId++;
  const copied = (args as unknown[]).map((a) => (a instanceof Uint8Array ? a.slice() : a));
  const transfer = copied
    .filter((a): a is Uint8Array => a instanceof Uint8Array)
    .map((a) => a.buffer);
  const w = worker;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    w.postMessage({ id, op, args: copied } satisfies Request, transfer);
  });
}
