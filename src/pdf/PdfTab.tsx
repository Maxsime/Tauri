import { useCallback, useEffect, useRef, useState } from "react";
import "./pdf.css";
import { openUrl } from "@tauri-apps/plugin-opener";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { onFileChanged, readFile, unwatchFile, watchFile, writeFile } from "../io/fs";
import { baseName, samePath } from "../io/paths";
import { reportError } from "../io/errors";
import { useSettings } from "../store/settings";
import { useTabs, type Tab } from "../store/tabs";
import { useToasts } from "../store/toasts";
import { fr } from "../strings/fr";
import { registerTabActions } from "../shell/tabActions";
import { FindBar } from "../shell/FindBar";
import { prompt } from "../shell/Prompt";
import { PasswordCancelled, PdfController, type PdfViewState } from "./viewer/controller";
import { printPdf } from "./viewer/print";
import { Outline, ThumbnailList } from "./viewer/Sidebar";
import { PdfToolbar } from "./viewer/Toolbar";
import { EditToolbar } from "./viewer/EditToolbar";

const SCROLL_MODES = { vertical: 0, wrapped: 2, page: 3 } as const;
const SPREAD_MODES = { none: 0, odd: 1, even: 2 } as const;

export default function PdfTab({ tab, active }: { tab: Tab; active: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const viewerDiv = useRef<HTMLDivElement>(null);
  const ctrl = useRef<PdfController | null>(null);
  const [ready, setReady] = useState<PdfController | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [scale, setScale] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [modes, setModes] = useState({ scroll: 0, spread: 0 });
  const [sidebar, setSidebar] = useState<"thumbs" | "outline" | null>("thumbs");
  const [findOpen, setFindOpen] = useState(false);
  const [findKey, setFindKey] = useState(0);
  const [query, setQuery] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [found, setFound] = useState({ current: 0, total: 0 });
  const [failed, setFailed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [editorMode, setEditorMode] = useState(0);
  const dirtyRef = useRef(false);
  const signedWarned = useRef(false);

  const markDirty = useCallback(
    (v: boolean) => {
      dirtyRef.current = v;
      setDirty(v);
      useTabs.getState().setDirty(tab.id, v);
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
              openUrl(url).catch((e: unknown) => reportError(e));
            },
            onModified: (m) => markDirty(m),
            onEditorMode: (m) => setEditorMode(m),
          },
          0,
        );
        created = c;
        if (disposed) {
          await c.destroy();
          return;
        }
        ctrl.current = c;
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
        if (!signedWarned.current && (await c.isSigned())) {
          signedWarned.current = true;
          useToasts.getState().push({ kind: "warning", text: fr.pdf.signed });
        }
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
      setReady(null);
      if (created) void created.destroy().catch((e: unknown) => reportError(e));
    };
    // The viewer lives as long as the tab; viewState is only read at start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tab.path]);

  // Refresh the layout when the tab becomes visible again (it had no size).
  useEffect(() => {
    if (active && ready) ready.viewer.update();
  }, [active, ready]);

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
          await ready.reload(await readFile(tab.path));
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

  /** PDF-21: PDF.js writes an incremental update; the view is then reloaded. */
  const writeTo = useCallback(
    async (path: string): Promise<boolean> => {
      const c = ctrl.current;
      if (!c?.pdf) return false;
      try {
        const bytes = await c.serialize();
        await writeFile(path, bytes);
        await c.reload(bytes);
        markDirty(false);
        useToasts.getState().push({ kind: "info", text: fr.pdf.saved(baseName(path)) });
        return true;
      } catch (e) {
        reportError(e, fr.pdf.saveFailed(baseName(path)));
        return false;
      }
    },
    [markDirty],
  );

  const save = useCallback(() => writeTo(tab.path), [writeTo, tab.path]);

  const saveAs = useCallback(async (): Promise<boolean> => {
    try {
      const target = await saveDialog({
        title: fr.pdf.saveAsTitle,
        defaultPath: tab.path,
        filters: [{ name: fr.dialogs.filterPdf, extensions: ["pdf"] }],
      });
      if (!target) return false;
      const ok = await writeTo(target);
      if (ok && !samePath(target, tab.path)) useTabs.getState().rename(tab.id, target);
      return ok;
    } catch (e) {
      reportError(e);
      return false;
    }
  }, [writeTo, tab.id, tab.path]);

  useEffect(
    () =>
      registerTabActions(tab.id, {
        save,
        saveAs,
        undo: () => ctrl.current?.editingAction("undo"),
        redo: () => ctrl.current?.editingAction("redo"),
        find: () => {
          setFindOpen(true);
          setFindKey((k) => k + 1);
        },
        print: () => void print(),
        zoomIn: () => ctrl.current?.zoomIn(),
        zoomOut: () => ctrl.current?.zoomOut(),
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
        sidebar={sidebar}
        onSidebar={setSidebar}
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
      {ready && (
        <EditToolbar ctrl={ready} mode={editorMode} dirty={dirty} onSave={() => void save()} />
      )}
      <div className="pdf-body">
        {sidebar && ready?.pdf && (
          <aside className="pdf-sidebar">
            <div className="pdf-sidebar-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={sidebar === "thumbs"}
                onClick={() => setSidebar("thumbs")}
              >
                {fr.pdf.thumbnails}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebar === "outline"}
                onClick={() => setSidebar("outline")}
              >
                {fr.pdf.outline}
              </button>
            </div>
            {sidebar === "thumbs" ? (
              <ThumbnailList
                pdf={ready.pdf}
                currentPage={page}
                rotation={rotation}
                revision={0}
                onGo={(n) => ready.goToPage(n)}
              />
            ) : (
              <Outline pdf={ready.pdf} onDest={(d) => ready.goToDestination(d)} />
            )}
          </aside>
        )}
        <div className="pdf-container" ref={container} tabIndex={0}>
          <div className="pdfViewer" ref={viewerDiv} />
        </div>
        {!ready && !failed && <div className="placeholder overlay">{fr.app.loading}</div>}
      </div>
    </div>
  );
}
