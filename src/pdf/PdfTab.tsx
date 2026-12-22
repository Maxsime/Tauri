import { useCallback, useEffect, useRef, useState } from "react";
import "./pdf.css";
import { ask, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openExternal } from "../io/external";
import { onFileChanged, readFile, unwatchFile, watchFile, writeFile } from "../io/fs";
import { baseName, samePath } from "../io/paths";
import { reportError } from "../io/errors";
import { useSettings } from "../store/settings";
import { useTabs, type Tab } from "../store/tabs";
import { useToasts } from "../store/toasts";
import { fr } from "../strings/fr";
import { registerTabActions } from "../shell/tabActions";
import { FindBar } from "../shell/FindBar";
import { chooseOptions, prompt } from "../shell/Prompt";
import { PasswordCancelled, PdfController, type PdfViewState } from "./viewer/controller";
import { printPdf } from "./viewer/print";
import { Outline, ThumbnailList } from "./viewer/Sidebar";
import { PdfToolbar } from "./viewer/Toolbar";
import { AnnotateBar } from "./viewer/AnnotateBar";
import { Icon, type IconName } from "../shell/icons";
import { PdfSession, type SessionState } from "./session";
import { acquireMupdf, mupdf } from "./mupdf/client";
import { AnnotationsPanel } from "./panels/AnnotationsPanel";
import { PagesPanel } from "./panels/PagesPanel";

const SCROLL_MODES = { vertical: 0, wrapped: 2, page: 3 } as const;
const SPREAD_MODES = { none: 0, odd: 1, even: 2 } as const;

type SidebarView = "thumbs" | "outline" | "annotations" | "pages";

export default function PdfTab({ tab, active }: { tab: Tab; active: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const viewerDiv = useRef<HTMLDivElement>(null);
  const ctrl = useRef<PdfController | null>(null);
  const session = useRef<PdfSession | null>(null);
  const [ready, setReady] = useState<PdfController | null>(null);
  const [sess, setSess] = useState<PdfSession | null>(null);
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [scale, setScale] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [modes, setModes] = useState({ scroll: 0, spread: 0 });
  const [sidebar, setSidebar] = useState<SidebarView | null>(() =>
    useSettings.getState().pdfSidebar ? "thumbs" : null,
  );
  const [lastSidebar, setLastSidebar] = useState<SidebarView>("thumbs");
  // Opening or folding the panel is remembered for the next document.
  const openSidebar = (view: SidebarView | null) => {
    setSidebar(view);
    if (view) setLastSidebar(view);
    if (useSettings.getState().pdfSidebar !== (view !== null))
      useSettings.getState().update({ pdfSidebar: view !== null });
  };
  const sidebarViews = [
    ["thumbs", fr.pdf.thumbnails, "thumbnails"],
    ["outline", fr.pdf.outline, "bookmark"],
    ["annotations", fr.pdf.annotations, "annotations"],
    ["pages", fr.pdf.pages, "pages"],
  ] as const satisfies ReadonlyArray<readonly [SidebarView, string, IconName]>;
  const [annotateOpen, setAnnotateOpen] = useState(() => useSettings.getState().pdfAnnotateBar);
  const [findOpen, setFindOpen] = useState(false);
  const [findKey, setFindKey] = useState(0);
  const [query, setQuery] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [found, setFound] = useState({ current: 0, total: 0 });
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<SessionState>({
    dirty: false,
    canUndo: false,
    canRedo: false,
    revision: 0,
  });
  const [editorMode, setEditorMode] = useState(0);
  const dirtyRef = useRef(false);
  const signed = useRef(false);

  const onSessionChange = useCallback(
    (s: SessionState) => {
      dirtyRef.current = s.dirty;
      setState(s);
      useTabs.getState().setDirty(tab.id, s.dirty);
    },
    [tab.id],
  );

  const saveView = useCallback(() => {
    const c = ctrl.current;
    if (!c?.pdf) return;
    useTabs.getState().setViewState(tab.id, c.getViewState());
  }, [tab.id]);

  // Create the viewer, load the file, restore the view (PDF-01, PDF-04).
  useEffect(() => {
    const host = container.current;
    const inner = viewerDiv.current;
    if (!host || !inner) return;
    let disposed = false;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    let created: PdfController | null = null;
    const releaseMupdf = acquireMupdf();
    const settings = useSettings.getState();
    void (async () => {
      try {
        const c = await PdfController.create(
          host,
          inner,
          {
            onPage: (n, total) => {
              setPage(n);
              setPages(total);
              useTabs.getState().setStatus(tab.id, { position: fr.status.page(n, total) });
            },
            onScale: (pct) => {
              setScale(pct);
              useTabs.getState().setStatus(tab.id, { zoom: pct });
            },
            onFind: (s) => setFound(s),
            onViewChange: () => {
              clearTimeout(saveTimer);
              saveTimer = setTimeout(saveView, 400);
            },
            askPassword: (retry) =>
              prompt({
                title: fr.pdf.passwordTitle,
                message: retry ? fr.pdf.passwordRetry : fr.pdf.password(tab.title),
                password: true,
                okLabel: fr.pdf.open,
              }),
            onExternalLink: (url) => {
              void openExternal(url);
            },
            onModified: (m) => session.current?.setPdfjsModified(m),
            onInput: () => session.current?.noteInput(),
            onEditorMode: (m) => setEditorMode(m),
            onEditorHistory: (u, r) => session.current?.setPdfjsHistory(u, r),
          },
          0,
        );
        created = c;
        if (disposed) {
          await c.destroy();
          return;
        }
        ctrl.current = c;
        session.current = new PdfSession(c, onSessionChange);
        const bytes = await readFile(tab.path);
        const initial = (tab.viewState ?? {}) as PdfViewState;
        await c.open(bytes, {
          scrollMode: SCROLL_MODES[settings.pdfScrollMode],
          spreadMode: SPREAD_MODES[settings.pdfSpread],
          ...initial,
        });
        if (disposed) return;
        setRotation(c.viewer.pagesRotation);
        setModes({ scroll: c.viewer.scrollMode, spread: c.viewer.spreadMode });
        useTabs.getState().setStatus(tab.id, { encoding: fr.status.pdf });
        setReady(c);
        setSess(session.current);
        signed.current = await c.isSigned();
        if (signed.current) useToasts.getState().push({ kind: "warning", text: fr.pdf.signed });
      } catch (e) {
        if (disposed) return;
        setFailed(true);
        if (e instanceof PasswordCancelled) return;
        reportError(e, fr.pdf.loadFailed(tab.title));
      }
    })();
    return () => {
      disposed = true;
      clearTimeout(saveTimer);
      ctrl.current = null;
      session.current = null;
      setReady(null);
      setSess(null);
      if (created) void created.destroy().catch((e: unknown) => reportError(e));
      releaseMupdf();
    };
    // The viewer lives as long as the tab; viewState is only read at start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tab.path]);

  // Refresh the layout when the tab becomes visible again (it had no size).
  useEffect(() => {
    if (active && ready) ready.viewer.update();
  }, [active, ready]);

  // External changes: reload unless there are unsaved edits (APP-07).
  useEffect(() => {
    if (!ready) return;
    watchFile(tab.path).catch((e: unknown) => reportError(e));
    const un = onFileChanged((p) => {
      if (!samePath(p, tab.path)) return;
      if (dirtyRef.current) {
        useToasts.getState().push({ kind: "warning", text: fr.pdf.changedOnDiskDirty });
        return;
      }
      void (async () => {
        try {
          await session.current?.replace(await readFile(tab.path));
          useToasts.getState().push({ kind: "info", text: fr.pdf.reloaded(tab.title) });
        } catch (e) {
          reportError(e, fr.pdf.loadFailed(tab.title));
        }
      })();
    });
    return () => {
      unwatchFile(tab.path).catch((e: unknown) => reportError(e));
      void un.then((f) => f());
    };
  }, [ready, tab.path, tab.title]);

  /** PDF-23: a full rewrite of a signed document asks first. */
  const confirmRewrite = useCallback(async (): Promise<boolean> => {
    if (!signed.current) return true;
    return ask(fr.pdf.signedRewrite, { title: fr.pdf.rewriteTitle, kind: "warning" });
  }, []);

  /** Save: incremental update (PDF-21), or the rewrite a redaction requires. */
  const save = useCallback(async (): Promise<boolean> => {
    const s = session.current;
    if (!s) return false;
    try {
      await s.save((bytes) => writeFile(tab.path, bytes));
      useToasts.getState().push({ kind: "info", text: fr.pdf.saved(tab.title) });
      return true;
    } catch (e) {
      reportError(e, fr.pdf.saveFailed(tab.title));
      return false;
    }
  }, [tab.path, tab.title]);

  /** Save As with options: flatten (PDF-18), full optimised rewrite (PDF-21). */
  const saveAs = useCallback(async (): Promise<boolean> => {
    const s = session.current;
    if (!s) return false;
    try {
      const opts = await chooseOptions({
        title: fr.pdf.saveAsOptionsTitle,
        checks: [
          { key: "flatten", label: fr.pdf.flatten, value: false },
          { key: "rewrite", label: fr.pdf.fullRewrite, value: false },
        ],
      });
      if (!opts) return false;
      const transform = opts.flatten || opts.rewrite;
      if (transform && !(await confirmRewrite())) return false;
      const target = await saveDialog({
        title: fr.pdf.saveAsTitle,
        defaultPath: tab.path,
        filters: [{ name: fr.dialogs.filterPdf, extensions: ["pdf"] }],
      });
      if (!target) return false;
      await s.save(
        (bytes) => writeFile(target, bytes),
        transform
          ? async (b, pw) =>
              (await mupdf("rewrite", b, { flatten: !!opts.flatten, rewrite: true }, pw)).bytes
          : undefined,
      );
      if (!samePath(target, tab.path)) useTabs.getState().rename(tab.id, target);
      useToasts.getState().push({
        kind: "info",
        text: transform ? fr.pdf.savedRewrite(baseName(target)) : fr.pdf.saved(baseName(target)),
      });
      return true;
    } catch (e) {
      reportError(e, fr.pdf.saveFailed(tab.title));
      return false;
    }
  }, [confirmRewrite, tab.id, tab.path, tab.title]);

  const doFind = useCallback(
    (q: string, cs: boolean, previous = false) => {
      if (!ready) return;
      if (q) ready.find(q, cs, previous);
      else {
        ready.clearFind();
        setFound({ current: 0, total: 0 });
      }
    },
    [ready],
  );

  const print = useCallback(async () => {
    const c = ctrl.current;
    if (!c?.pdf) return;
    const toasts = useToasts.getState();
    try {
      await printPdf(c.pdf, c.viewer.pagesRotation, (done, total) => {
        if (done === total || done % 10 === 0)
          toasts.push({ kind: "info", text: fr.pdf.printing(done, total) });
      });
    } catch (e) {
      reportError(e, fr.pdf.printFailed);
    }
  }, []);

  useEffect(
    () =>
      registerTabActions(tab.id, {
        save,
        saveAs,
        undo: () => void session.current?.undo().catch((e: unknown) => reportError(e)),
        redo: () => void session.current?.redo().catch((e: unknown) => reportError(e)),
        find: () => {
          setFindOpen(true);
          setFindKey((k) => k + 1);
        },
        print: () => void print(),
        zoomIn: () => ctrl.current?.zoomIn(),
        zoomOut: () => ctrl.current?.zoomOut(),
        zoomBy: (f, x, y) => ctrl.current?.zoomBy(f, x, y),
        zoomReset: () => ctrl.current?.setScale("page-width"),
        dispose: () => void ctrl.current?.destroy(),
      }),
    [tab.id, print, save, saveAs],
  );

  return (
    <div className={`pdf-tab${active ? " active" : ""}`}>
      <PdfToolbar
        page={page}
        pages={pages}
        scale={scale}
        modes={modes}
        sidebarOpen={sidebar !== null}
        onToggleSidebar={() => openSidebar(sidebar === null ? lastSidebar : null)}
        onPage={(n) => ready?.goToPage(n)}
        onZoomIn={() => ready?.zoomIn()}
        onZoomOut={() => ready?.zoomOut()}
        onScale={(v) => ready?.setScale(v)}
        onRotate={(d) => {
          ready?.rotate(d);
          setRotation((r) => (r + d + 360) % 360);
        }}
        onScrollMode={(m) => {
          ready?.setScrollMode(m);
          setModes((s) => ({ ...s, scroll: m }));
        }}
        onSpreadMode={(m) => {
          ready?.setSpreadMode(m);
          setModes((s) => ({ ...s, spread: m }));
        }}
        onPrint={() => void print()}
        onFind={() => {
          setFindOpen(true);
          setFindKey((k) => k + 1);
        }}
        annotateOpen={annotateOpen}
        onToggleAnnotate={() => {
          if (annotateOpen) ready?.setEditorMode(0);
          setAnnotateOpen((v) => !v);
        }}
        canUndo={state.canUndo}
        canRedo={state.canRedo}
        onUndo={() => void sess?.undo().catch((e: unknown) => reportError(e))}
        onRedo={() => void sess?.redo().catch((e: unknown) => reportError(e))}
        dirty={state.dirty}
        onSave={() => void save()}
      >
        {findOpen && (
          <FindBar
            query={query}
            matchCase={matchCase}
            current={found.current}
            total={found.total}
            focusKey={findKey}
            onQuery={(q) => {
              setQuery(q);
              doFind(q, matchCase);
            }}
            onMatchCase={(v) => {
              setMatchCase(v);
              doFind(query, v);
            }}
            onNext={() => doFind(query, matchCase)}
            onPrevious={() => doFind(query, matchCase, true)}
            onClose={() => {
              setFindOpen(false);
              ready?.clearFind();
            }}
          />
        )}
      </PdfToolbar>
      {annotateOpen && ready && sess && containerEl && (
        <AnnotateBar
          ctrl={ready}
          session={sess}
          container={containerEl}
          editorMode={editorMode}
          confirmRewrite={confirmRewrite}
        />
      )}
      <div className="pdf-body">
        {!sidebar && ready?.pdf && (
          <nav className="pdf-rail" aria-label={fr.pdf.sidebar}>
            <button
              type="button"
              className="pdf-rail-toggle"
              title={fr.pdf.sidebarExpand}
              aria-label={fr.pdf.sidebarExpand}
              onClick={() => openSidebar(lastSidebar)}
            >
              <Icon name="chevronRight" size={16} />
            </button>
            {sidebarViews.map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => openSidebar(key)}
              >
                <Icon name={icon} size={17} />
              </button>
            ))}
          </nav>
        )}
        {sidebar && ready?.pdf && sess && (
          <aside className="pdf-sidebar">
            <div className="pdf-sidebar-tabs" role="tablist">
              {sidebarViews.map(([key, label, icon]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  title={label}
                  aria-label={label}
                  aria-selected={sidebar === key}
                  onClick={() => openSidebar(key)}
                >
                  <Icon name={icon} size={17} />
                </button>
              ))}
            </div>
            <div className="pdf-sidebar-title">
              <span>
                {
                  {
                    thumbs: fr.pdf.thumbnails,
                    outline: fr.pdf.outline,
                    annotations: fr.pdf.annotations,
                    pages: fr.pdf.pages,
                  }[sidebar]
                }
              </span>
              <button
                type="button"
                className="pdf-sidebar-collapse"
                title={fr.pdf.sidebarCollapse}
                aria-label={fr.pdf.sidebarCollapse}
                onClick={() => openSidebar(null)}
              >
                <Icon name="chevronLeft" size={16} />
              </button>
            </div>
            {sidebar === "thumbs" && (
              <ThumbnailList
                pdf={ready.pdf}
                currentPage={page}
                rotation={rotation}
                revision={state.revision}
                onGo={(n) => ready.goToPage(n)}
              />
            )}
            {sidebar === "outline" && (
              <Outline
                key={state.revision}
                pdf={ready.pdf}
                onDest={(d) => ready.goToDestination(d)}
              />
            )}
            {sidebar === "annotations" && (
              <AnnotationsPanel ctrl={ready} session={sess} revision={state.revision} />
            )}
            {sidebar === "pages" && (
              <PagesPanel
                pdf={ready.pdf}
                session={sess}
                current={page}
                rotation={rotation}
                revision={state.revision}
                path={tab.path}
                onGo={(n) => ready.goToPage(n)}
              />
            )}
          </aside>
        )}
        <div
          className="pdf-container"
          ref={(el) => {
            container.current = el;
            setContainerEl(el);
          }}
          tabIndex={0}
        >
          <div className="pdfViewer" ref={viewerDiv} />
        </div>
        {!ready && !failed && <div className="placeholder overlay">{fr.app.loading}</div>}
      </div>
    </div>
  );
}
