import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { reportError } from "../../io/errors";
import { prepareMarkdown, type RenderOptions } from "../pipeline/render";
import { addCodeCopy, addTableTools, markBlockedImages, renderMermaid } from "./enhance";
import type { EffectiveTheme } from "../../shell/theme";

// The HTML is already sanitised by the pipeline.
function setHtml(el: HTMLElement, html: string): void {
  el.innerHTML = html;
}

function appendHtml(el: HTMLElement, html: string): void {
  el.insertAdjacentHTML("beforeend", html);
}

/**
 * Renders Markdown into `root` imperatively: the first part synchronously, the
 * rest on later tasks so a large file shows its first screen quickly (Q-03).
 * Returns a counter bumped when the whole document is in place.
 */
export function useArticle(
  root: RefObject<HTMLElement | null>,
  source: string | null,
  opts: RenderOptions,
  theme: EffectiveTheme,
  onFirstPart?: () => void,
  onComplete?: () => void,
): number {
  const [version, setVersion] = useState(0);
  const { baseDir, allowRemoteImages } = opts;

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || source === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const doc = prepareMarkdown(source, { baseDir, allowRemoteImages });
      const enhance = () => {
        addCodeCopy(el);
        addTableTools(el);
        markBlockedImages(el);
      };
      setHtml(el, doc.part(0));
      enhance();
      onFirstPart?.();
      let next = 1;
      const finish = () => {
        renderMermaid(el, theme)
          .catch((e: unknown) => reportError(e))
          .finally(() => {
            if (cancelled) return;
            setVersion((v) => v + 1);
            onComplete?.();
          });
      };
      const step = () => {
        if (cancelled) return;
        if (next >= doc.parts) {
          finish();
          return;
        }
        try {
          appendHtml(el, doc.part(next++));
          enhance();
        } catch (e) {
          reportError(e);
        }
        timer = setTimeout(step, 0);
      };
      step();
    } catch (e) {
      reportError(e);
    }
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // Callbacks are intentionally excluded: they must not trigger a re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, source, baseDir, allowRemoteImages]);

  // Theme change: only diagrams depend on it.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>(".mermaid-diagram[data-source]").forEach((d) => {
      const pre = document.createElement("pre");
      pre.className = "mermaid-src";
      pre.textContent = d.dataset.source ?? "";
      d.replaceWith(pre);
    });
    renderMermaid(el, theme).catch((e: unknown) => reportError(e));
  }, [root, theme]);

  return version;
}
