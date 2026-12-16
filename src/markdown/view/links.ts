import { openExternal } from "../../io/external";
import { baseName, kindOf, resolveRelative } from "../../io/paths";
import { openPaths } from "../../shell/documents";
import { useToasts } from "../../store/toasts";
import { fr } from "../../strings/fr";

// MD-08: anchors scroll in place, local documents open in a tab, web links
// go to the default browser. Nothing navigates the webview itself.

export function scrollToAnchor(root: HTMLElement, fragment: string): boolean {
  let id = fragment;
  try {
    id = decodeURIComponent(fragment);
  } catch {
    /* keep raw fragment */
  }
  const target =
    root.querySelector(`[id="${CSS.escape(id)}"]`) ??
    root.querySelector(`[name="${CSS.escape(id)}"]`);
  if (!target) return false;
  target.closest("details")?.setAttribute("open", "");
  target.scrollIntoView({ block: "start" });
  return true;
}

export function handleLinkClick(e: MouseEvent, root: HTMLElement, baseDir: string): void {
  const a = (e.target as Element | null)?.closest("a");
  if (!a || !root.contains(a)) return;
  const href = a.getAttribute("href");
  e.preventDefault();
  if (!href) return;
  if (href.startsWith("#")) {
    scrollToAnchor(root, href.slice(1));
    return;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^[a-z]:[\\/]/i.test(href)) {
    // Any scheme (http, mailto, file, ms-…): checked and confirmed first.
    void openExternal(href);
    return;
  }
  const [pathPart = "", fragment] = href.split("#", 2);
  const abs = resolveRelative(baseDir, pathPart);
  if (!abs) return;
  if (kindOf(abs) === "unsupported") {
    useToasts
      .getState()
      .push({ kind: "warning", text: fr.markdown.linkUnsupported(baseName(abs)) });
    return;
  }
  openPaths([abs], [fragment ? { anchor: fragment } : undefined]);
  // Already-open tabs ignore the view state above: tell them directly.
  if (fragment)
    window.dispatchEvent(
      new CustomEvent(ANCHOR_EVENT, { detail: { path: abs, anchor: fragment } }),
    );
}

export const ANCHOR_EVENT = "liseuse:anchor";

export interface AnchorEventDetail {
  path: string;
  anchor: string;
}
