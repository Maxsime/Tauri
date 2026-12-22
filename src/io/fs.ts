import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

// The only module allowed to talk to the Rust file commands (APP-08).

export type TextEncoding = "utf8" | "utf8-bom" | "utf16-le" | "utf16-be";
export type LineEnding = "lf" | "crlf";

export interface DecodedText {
  text: string;
  encoding: TextEncoding;
  lineEnding: LineEnding;
  lossy: boolean;
}

export async function readFile(path: string): Promise<Uint8Array> {
  // `tauri::ipc::Response` arrives as a raw ArrayBuffer, never a JSON array.
  const buf = await invoke<ArrayBuffer>("read_file", { path });
  return new Uint8Array(buf);
}

export function readText(path: string): Promise<DecodedText> {
  return invoke<DecodedText>("read_text", { path });
}

export async function writeFile(path: string, data: Uint8Array): Promise<void> {
  await invoke("write_file", data, { headers: { "x-path": encodeURIComponent(path) } });
}

export async function writeText(
  path: string,
  text: string,
  encoding: TextEncoding,
  lineEnding: LineEnding,
): Promise<void> {
  await invoke("write_text", { path, text, encoding, lineEnding });
}

export function watchFile(path: string): Promise<void> {
  return invoke("watch_file", { path });
}

export function unwatchFile(path: string): Promise<void> {
  return invoke("unwatch_file", { path });
}

export function initialFiles(): Promise<string[]> {
  return invoke<string[]>("initial_files");
}

export async function loadStore<T>(key: string): Promise<T | null> {
  const json = await invoke<string | null>("load_store", { key });
  return json === null ? null : (JSON.parse(json) as T);
}

export function saveStore(key: string, value: unknown): Promise<void> {
  return invoke("save_store", { key, json: JSON.stringify(value) });
}

export function onFileChanged(cb: (path: string) => void): Promise<UnlistenFn> {
  return listen<{ path: string }>("file-changed", (e) => cb(e.payload.path));
}

export function onOpenFiles(cb: (paths: string[]) => void): Promise<UnlistenFn> {
  return listen<{ paths: string[] }>("open-files", (e) => cb(e.payload.paths));
}

/** URL of a local image served by the restricted `liseuse-img` protocol (MD-07). */
export function localImageUrl(absPath: string): string {
  // WebView2 maps custom schemes to http://<scheme>.localhost, WebKitGTK does not.
  if (absPath.startsWith("/")) return `liseuse-img://localhost/${encodeURIComponent(absPath)}`;
  return `http://liseuse-img.localhost/${encodeURIComponent(absPath)}`;
}
