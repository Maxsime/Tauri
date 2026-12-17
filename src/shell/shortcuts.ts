import { getCurrentWindow } from "@tauri-apps/api/window";
import { reportError } from "../io/errors";
import { useTabs } from "../store/tabs";
import { closeTab, openWithDialog } from "./documents";
import { tabActions } from "./tabActions";

// Central shortcut registry (APP-10). Text inputs keep their native undo/redo
// and find; document-level shortcuts go to the active tab's actions.

type Handler = (e: KeyboardEvent) => boolean | void;

function combo(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.shiftKey) parts.push("Shift");
  if (e.altKey) parts.push("Alt");
  parts.push(e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return parts.join("+");
}

function isEditable(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return (
    t.isContentEditable ||
    t.tagName === "INPUT" ||
    t.tagName === "TEXTAREA" ||
    t.tagName === "SELECT"
  );
}

function inCodeEditor(t: EventTarget | null): boolean {
  return t instanceof Element && t.closest(".cm-editor") !== null;
}

const active = () => tabActions(useTabs.getState().activeId);

async function toggleFullscreen(): Promise<void> {
  try {
    const w = getCurrentWindow();
    await w.setFullscreen(!(await w.isFullscreen()));
  } catch (e) {
    reportError(e);
  }
}

const bindings: Record<string, Handler> = {
  "Ctrl+O": () => void openWithDialog(),
  "Ctrl+S": () => void active()?.save?.(),
  "Ctrl+Shift+S": () => void active()?.saveAs?.(),
  "Ctrl+W": () => {
    const id = useTabs.getState().activeId;
    if (id) void closeTab(id);
  },
  "Ctrl+Tab": () => useTabs.getState().cycle(1),
  "Ctrl+Shift+Tab": () => useTabs.getState().cycle(-1),
  // Inside the Markdown editor, CodeMirror has its own search panel.
  "Ctrl+F": (e) => (inCodeEditor(e.target) ? false : active()?.find?.()),
  "Ctrl+P": () => active()?.print?.(),
  "Ctrl+E": () => active()?.toggleEdit?.(),
  "Ctrl+Z": (e) => (isEditable(e.target) ? false : active()?.undo?.()),
  "Ctrl+Y": (e) => (isEditable(e.target) ? false : active()?.redo?.()),
  "Ctrl+Shift+Z": (e) => (isEditable(e.target) ? false : active()?.redo?.()),
  "Ctrl+0": () => active()?.zoomReset?.(),
  "Ctrl+=": () => active()?.zoomIn?.(),
  "Ctrl++": () => active()?.zoomIn?.(),
  "Ctrl+Shift++": () => active()?.zoomIn?.(),
  "Ctrl+-": () => active()?.zoomOut?.(),
  F11: () => void toggleFullscreen(),
};

export function installShortcuts(): () => void {
  const onKey = (e: KeyboardEvent) => {
    const h = bindings[combo(e)];
    if (!h) return;
    if (h(e) === false) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // Ctrl+wheel and touchpad pinch (which WebView2 reports as Ctrl+wheel with
  // small deltas) zoom the document, never the whole webview. Deltas are
  // gathered and applied once per frame, around the pointer.
  let pending = 1;
  let frame = 0;
  let at: [number, number] = [0, 0];
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    pending *= Math.min(1.25, Math.max(0.8, Math.exp(-px * 0.01)));
    at = [e.clientX, e.clientY];
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const factor = pending;
      pending = 1;
      const a = active();
      if (a?.zoomBy) a.zoomBy(factor, at[0], at[1]);
      else if (factor > 1) a?.zoomIn?.();
      else if (factor < 1) a?.zoomOut?.();
    });
  };
  window.addEventListener("keydown", onKey, { capture: true });
  window.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    window.removeEventListener("keydown", onKey, { capture: true });
    window.removeEventListener("wheel", onWheel);
  };
}
