// Each document view registers the actions it supports; global shortcuts
// dispatch to the active tab's actions (APP-10). Modules plug in here.

export interface TabActions {
  save?: () => Promise<boolean>;
  saveAs?: () => Promise<boolean>;
  find?: () => void;
  print?: () => void;
  undo?: () => void;
  redo?: () => void;
  zoomIn?: () => void;
  zoomOut?: () => void;
  zoomReset?: () => void;
  /** Continuous zoom (touchpad pinch, Ctrl+wheel) around a client point. */
  zoomBy?: (factor: number, clientX: number, clientY: number) => void;
  toggleEdit?: () => void;
  /** Called before the tab closes, to free resources (PDF.js, workers). */
  dispose?: () => void;
}

const registry = new Map<string, TabActions>();

export function registerTabActions(tabId: string, actions: TabActions): () => void {
  registry.set(tabId, actions);
  return () => {
    if (registry.get(tabId) === actions) registry.delete(tabId);
  };
}

export function tabActions(tabId: string | null | undefined): TabActions | undefined {
  return tabId ? registry.get(tabId) : undefined;
}
