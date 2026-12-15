// Dev-only: runs the real app in a plain browser with a mocked Tauri backend,
// so the UI can be exercised without the native shell. Not bundled in builds
// (dev.html is not a Vite build input).
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";

const params = new URLSearchParams(location.search);
const files = params.getAll("open");
const store = new Map<string, unknown>();
const written = new Map<string, Uint8Array>();

async function fetchBytes(path: string): Promise<Uint8Array> {
  const own = written.get(path);
  if (own) return own;
  const res = await fetch(`/@fs/${path.replace(/\\/g, "/")}`);
  if (!res.ok) throw { code: "not_found", message: path };
  return new Uint8Array(await res.arrayBuffer());
}

mockWindows("main");
mockIPC(
  async (cmd, payload) => {
    const args = (payload ?? {}) as Record<string, unknown>;
    switch (cmd) {
      case "initial_files":
        return files;
      case "load_store":
        return store.get(String(args.key)) ?? null;
      case "save_store":
        store.set(String(args.key), args.json);
        return null;
      case "read_file":
        return (await fetchBytes(String(args.path))).buffer;
      case "read_text": {
        const text = new TextDecoder().decode(await fetchBytes(String(args.path)));
        return {
          text: text.replace(/\r\n/g, "\n"),
          encoding: "utf8",
          lineEnding: "lf",
          lossy: false,
        };
      }
      case "write_file":
        // Raw body: the path travels in a header the mock does not see.
        if (payload instanceof Uint8Array) written.set("last", payload);
        return null;
      case "write_text":
        console.info("[harness] write", cmd, args);
        return null;
      case "plugin:dialog|message":
        // Dev harness: ask/confirm dialogs answer yes.
        return "Yes";
      default:
        return null;
    }
  },
  { shouldMockEvents: true },
);
(window as unknown as { __liseuseWritten: typeof written }).__liseuseWritten = written;

await import("../main");
