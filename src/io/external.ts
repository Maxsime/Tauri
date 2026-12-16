import { ask } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useSettings } from "../store/settings";
import { useToasts } from "../store/toasts";
import { fr } from "../strings/fr";
import { reportError } from "./errors";

// Links found in documents are untrusted: only web and mail links leave the
// app, and by default the user sees the real destination before it opens.

const ALLOWED = new Set(["http:", "https:", "mailto:"]);

export interface ExternalTarget {
  /** Normalised URL handed to the system. */
  url: string;
  /** What the user is shown: the real host, or the address for mail. */
  shown: string;
}

/** Returns the link if it may leave the app, `null` otherwise. */
export function checkExternal(href: string): ExternalTarget | null {
  let u: URL;
  try {
    u = new URL(href.trim());
  } catch {
    return null;
  }
  if (!ALLOWED.has(u.protocol)) return null;
  if (u.protocol === "mailto:") return { url: u.href, shown: u.pathname };
  // "https://bank.example@evil.example" really goes to evil.example.
  if (u.username || u.password || !u.hostname) return null;
  return { url: u.href, shown: u.hostname };
}

export async function openExternal(href: string): Promise<void> {
  const target = checkExternal(href);
  if (!target) {
    useToasts.getState().push({ kind: "warning", text: fr.security.linkBlocked });
    console.warn(`[liseuse] blocked link: ${href}`);
    return;
  }
  try {
    if (useSettings.getState().confirmExternalLinks) {
      const ok = await ask(fr.security.confirmLink(target.shown, target.url), {
        title: fr.security.confirmLinkTitle,
        kind: "warning",
        okLabel: fr.security.openLink,
        cancelLabel: fr.security.cancel,
      });
      if (!ok) return;
    }
    await openUrl(target.url);
  } catch (e) {
    reportError(e);
  }
}
