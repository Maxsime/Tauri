import { useCallback, useEffect, useRef, useState } from "react";
import "./markdown.css";
import { onFileChanged, readText, unwatchFile, watchFile, type DecodedText } from "../io/fs";
import { reportError } from "../io/errors";
import { dirName, samePath } from "../io/paths";
import { useSettings } from "../store/settings";
import { useTabs, type Tab } from "../store/tabs";
import { useToasts } from "../store/toasts";
import { fr } from "../strings/fr";
import { registerTabActions } from "../shell/tabActions";
import { FindBar } from "../shell/FindBar";
import { useEffectiveTheme } from "../shell/theme";
import { useArticle } from "./view/useArticle";
import {
  ANCHOR_EVENT,
  handleLinkClick,
  scrollToAnchor,
  type AnchorEventDetail,
} from "./view/links";
import { collectToc, Toc, type TocEntry } from "./view/Toc";
import { useFind } from "./view/useFind";

export interface MarkdownViewState {
  scrollTop?: number;
  zoom?: number;
  toc?: boolean;
  anchor?: string;
}

const ZOOM_STEPS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300];

function stepZoom(z: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_STEPS.find((s) => s > z) ?? z;
  return [...ZOOM_STEPS].reverse().find((s) => s < z) ?? z;
}

export default function MarkdownTab({ tab, active }: { tab: Tab; active: boolean }) {
  const initial = (tab.viewState ?? {}) as MarkdownViewState;
  const [doc, setDoc] = useState<DecodedText | null>(null);
  const [zoom, setZoom] = useState(initial.zoom ?? 100);
  const [showToc, setShowToc] = useState(initial.toc ?? true);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const allowRemote = useSettings((s) => s.allowRemoteImages);
  const readingWidth = useSettings((s) => s.readingWidth);
  const updateSettings = useSettings((s) => s.update);
  const theme = useEffectiveTheme();
  const scroller = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLElement>(null);
  const pendingScroll = useRef<number | undefined>(initial.scrollTop);
  const pendingAnchor = useRef<string | undefined>(initial.anchor);
  const baseDir = dirName(tab.path);

  const load = useCallback(
    async (keepScroll: boolean) => {
      try {
        const d = await readText(tab.path);
        if (keepScroll && scroller.current) pendingScroll.current = scroller.current.scrollTop;
        setDoc(d);
        useTabs.getState().setStatus(tab.id, {
          encoding: `${fr.status.encoding[d.encoding] ?? d.encoding} · ${fr.status.lineEnding[d.lineEnding] ?? d.lineEnding}`,
        });
        if (d.lossy) useToasts.getState().push({ kind: "warning", text: fr.markdown.lossy });
      } catch (e) {
        reportError(e, fr.errors.openFailed(tab.title));
      }
    },
    [tab.id, tab.path, tab.title],
  );

  // Initial load, file watching and reload on external change (MD-10).
  useEffect(() => {
    // State is set after the disk read resolves, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
    watchFile(tab.path).catch((e: unknown) => reportError(e));
    const un = onFileChanged((p) => {
      if (samePath(p, tab.path)) void load(true);
    });
    return () => {
      unwatchFile(tab.path).catch((e: unknown) => reportError(e));
      void un.then((f) => f());
    };
  }, [load, tab.path]);

  const restoreScroll = useCallback(() => {
    const root = article.current;
    if (!root) return;
    if (pendingAnchor.current && scrollToAnchor(root, pendingAnchor.current)) {
      pendingAnchor.current = undefined;
    } else if (pendingScroll.current !== undefined && scroller.current) {
      const sc = scroller.current;
      sc.scrollTop = pendingScroll.current;
      // Content may still be arriving: keep the target until it is reachable.
      if (Math.abs(sc.scrollTop - pendingScroll.current) < 2) pendingScroll.current = undefined;
    }
  }, []);

  const version = useArticle(
    article,
    doc?.text ?? null,
    { baseDir, allowRemoteImages: allowRemote },
    theme,
    restoreScroll,
    () => {
      if (article.current) setToc(collectToc(article.current));
      restoreScroll();
      pendingScroll.current = undefined;
    },
  );

  // Anchor requests for an already-open tab.
  useEffect(() => {
    const onAnchor = (e: Event) => {
      const d = (e as CustomEvent<AnchorEventDetail>).detail;
      if (samePath(d.path, tab.path) && article.current) scrollToAnchor(article.current, d.anchor);
    };
    window.addEventListener(ANCHOR_EVENT, onAnchor);
    return () => window.removeEventListener(ANCHOR_EVENT, onAnchor);
  }, [tab.path]);

  const find = useFind(article, active, version);

  // Status bar line + persisted view state, throttled to animation frames.
  const onScroll = useCallback(() => {
    const sc = scroller.current;
    const root = article.current;
    if (!sc || !root) return;
    const top = sc.getBoundingClientRect().top;
    let line = 1;
    for (const el of root.querySelectorAll<HTMLElement>("[data-line]")) {
      if (el.getBoundingClientRect().bottom > top) {
        line = Number(el.dataset.line) || 1;
        break;
      }
    }
    useTabs.getState().setStatus(tab.id, { position: fr.status.line(line) });
  }, [tab.id]);

  useEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    let frame = 0;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const handler = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(onScroll);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        const vs: MarkdownViewState = { scrollTop: sc.scrollTop, zoom, toc: showToc };
        useTabs.getState().setViewState(tab.id, vs);
      }, 400);
    };
    sc.addEventListener("scroll", handler, { passive: true });
    handler();
    return () => {
      sc.removeEventListener("scroll", handler);
      cancelAnimationFrame(frame);
      clearTimeout(saveTimer);
    };
  }, [onScroll, tab.id, zoom, showToc]);

  useEffect(() => {
    useTabs.getState().setStatus(tab.id, { zoom });
  }, [tab.id, zoom]);

  useEffect(
    () =>
      registerTabActions(tab.id, {
        find: find.show,
        print: () => window.print(),
        zoomIn: () => setZoom((z) => stepZoom(z, 1)),
        zoomOut: () => setZoom((z) => stepZoom(z, -1)),
        zoomReset: () => setZoom(100),
      }),
    [tab.id, find.show],
  );

  return (
    <div className={`md-tab${active ? " print-target" : ""}`}>
      <div className="md-toolbar">
        <button
          type="button"
          onClick={() => setShowToc((v) => !v)}
          title={showToc ? fr.markdown.hideToc : fr.markdown.showToc}
        >
          ☰
        </button>
        <label>
          {fr.markdown.width}{" "}
          <input
            type="range"
            min={50}
            max={160}
            step={10}
            value={readingWidth}
            onChange={(e) => updateSettings({ readingWidth: Number(e.target.value) })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={allowRemote}
            onChange={(e) => updateSettings({ allowRemoteImages: e.target.checked })}
          />{" "}
          {fr.markdown.remoteImages} :{" "}
          {allowRemote ? fr.markdown.remoteAllowed : fr.markdown.remoteBlocked}
        </label>
        {find.open && <FindBar {...find.bar} />}
      </div>
      <div className="md-body">
        {showToc && (
          <Toc
            entries={toc}
            onGo={(id) => article.current && scrollToAnchor(article.current, id)}
          />
        )}
        <div className="md-scroller" ref={scroller}>
          <article
            ref={article}
            className="markdown-body"
            style={{ maxWidth: `${readingWidth}ch`, fontSize: `${zoom}%` }}
            onClick={(e) =>
              article.current && handleLinkClick(e.nativeEvent, article.current, baseDir)
            }
          />
          {!doc && <div className="placeholder">{fr.app.loading}</div>}
        </div>
      </div>
    </div>
  );
}
