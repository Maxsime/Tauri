import type { PDFDocumentProxy, PDFDocumentLoadingTask } from "pdfjs-dist";
import type {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import { loadViewer, pdfjsLib, PDF_ASSETS } from "./pdfjs";
import { hasByteRange } from "./sigscan";

export interface PdfViewState {
  page?: number;
  /** Offset of the viewport top inside the page, as a fraction of its height. */
  offset?: number;
  scale?: string;
  rotation?: number;
  scrollMode?: number;
  spreadMode?: number;
}

export interface FindState {
  current: number;
  total: number;
}

export interface ControllerEvents {
  onPage: (page: number, total: number) => void;
  onScale: (percent: number) => void;
  onFind: (state: FindState) => void;
  onViewChange: () => void;
  /** Resolves with the password, or null to cancel. */
  askPassword: (retry: boolean) => Promise<string | null>;
  onExternalLink: (url: string) => void;
  /** Unsaved PDF.js changes (form values, editors) appeared or were cleared. */
  onModified: (modified: boolean) => void;
  /** Something was typed or ticked in the document; PDF.js only signals the first change. */
  onInput: () => void;
  onEditorMode: (mode: number) => void;
  /** PDF.js undo/redo availability for its own editors (PDF-25). */
  onEditorHistory: (canUndo: boolean, canRedo: boolean) => void;
}

export class PasswordCancelled extends Error {
  constructor() {
    super("password entry cancelled");
  }
}

type Listener = [string, (e: never) => void];

/**
 * Owns one PDF.js document and its viewer components (PDF-01…PDF-06). All
 * resources are released by `destroy()` (CLAUDE.md: explicit release).
 */
export class PdfController {
  readonly eventBus: EventBus;
  readonly linkService: PDFLinkService;
  readonly findController: PDFFindController;
  readonly viewer: PDFViewer;
  pdf: PDFDocumentProxy | null = null;
  /** Bytes of the loaded document (PDF.js takes ownership of its own copy). */
  bytes: Uint8Array | null = null;
  private task: PDFDocumentLoadingTask | null = null;
  private listeners: Listener[] = [];
  private lastQuery = "";
  private lastCase = false;
  private destroyed = false;
  private abort = new AbortController();
  private resizeObserver: ResizeObserver;
  editorMode = 0;
  /** PDF.js holds drawings, text boxes or images that are not part of `bytes`. */
  hasEditors = false;
  /** Password the document was opened with, reused by MuPDF. */
  password: string | undefined;

  /**
   * PDF.js stores form values, drawings, or annotations of the document that
   * were changed, which `bytes` lacks. Asked for rather than followed: some
   * changes are signalled late, or not at all.
   */
  get hasChanges(): boolean {
    return !!this.pdf?.annotationStorage.serializable.map;
  }

  static async create(
    container: HTMLDivElement,
    viewerDiv: HTMLDivElement,
    events: ControllerEvents,
    editorMode: number,
  ): Promise<PdfController> {
    const mod = await loadViewer();
    return new PdfController(mod, container, viewerDiv, events, editorMode);
  }

  private constructor(
    mod: Awaited<ReturnType<typeof loadViewer>>,
    private container: HTMLDivElement,
    viewerDiv: HTMLDivElement,
    private events: ControllerEvents,
    editorMode: number,
  ) {
    this.eventBus = new mod.EventBus();
    this.linkService = new mod.PDFLinkService({ eventBus: this.eventBus });
    this.findController = new mod.PDFFindController({
      eventBus: this.eventBus,
      linkService: this.linkService,
    });
    this.viewer = new mod.PDFViewer({
      container,
      viewer: viewerDiv,
      eventBus: this.eventBus,
      linkService: this.linkService,
      findController: this.findController,
      annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
      annotationEditorMode: editorMode,
      imageResourcesPath: PDF_ASSETS.imageResourcesPath,
      enablePrintAutoRotate: true,
      enableAutoLinking: true,
      // Required by the highlight editor (named colours, PDF.js defaults).
      annotationEditorHighlightColors:
        "yellow=#FFFF98,green=#53FFBC,blue=#80EBFF,pink=#FFCBE6,red=#FF4F5F",
    });
    this.linkService.setViewer(this.viewer);

    this.on("pagechanging", (e: { pageNumber: number }) =>
      this.events.onPage(e.pageNumber, this.viewer.pagesCount),
    );
    this.on("scalechanging", (e: { scale: number }) => {
      this.events.onScale(e.scale * 100);
      this.events.onViewChange();
    });
    this.on("rotationchanging", () => this.events.onViewChange());
    this.on("annotationeditormodechanged", (e: { mode: number }) => {
      this.editorMode = e.mode;
      this.events.onEditorMode(e.mode);
    });
    this.on(
      "editingstateschanged",
      (e: { details: { hasSomethingToUndo?: boolean; hasSomethingToRedo?: boolean } }) =>
        this.events.onEditorHistory(!!e.details.hasSomethingToUndo, !!e.details.hasSomethingToRedo),
    );
    this.on("updatefindmatchescount", (e: { matchesCount: FindState }) =>
      this.events.onFind(e.matchesCount),
    );
    this.on("updatefindcontrolstate", (e: { matchesCount?: FindState }) => {
      if (e.matchesCount) this.events.onFind(e.matchesCount);
    });

    // External links must open in the browser, never inside the webview.
    container.addEventListener(
      "click",
      (e) => {
        const a = (e.target as Element | null)?.closest("a");
        const href = a?.getAttribute("href");
        if (!a || !href || href.startsWith("#")) return;
        // Nothing in a PDF may navigate the webview: every other link is
        // stopped here and checked by the shell before it leaves the app.
        e.preventDefault();
        e.stopPropagation();
        this.events.onExternalLink(href);
      },
      { capture: true, signal: this.abort.signal },
    );
    // Keep fitted zoom levels fitted when the container size changes
    // (window resize, sidebar toggled), as the PDF.js application does.
    // Deferred to the next frame: resizing inside the observer callback
    // would trigger a "ResizeObserver loop" error.
    let frame = 0;
    this.resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const v = this.viewer.currentScaleValue;
        if (this.pdf && (v === "auto" || v === "page-width" || v === "page-fit")) {
          this.viewer.currentScaleValue = v;
        }
      });
    });
    this.resizeObserver.observe(container);
    container.addEventListener(
      "input",
      (e) => {
        this.events.onInput();
        // The text of a box being typed is stored only once the box is left.
        const box = (e.target as Element | null)?.closest(".annotationEditorLayer");
        if (box) this.events.onModified(true);
      },
      { signal: this.abort.signal },
    );
    container.addEventListener("scroll", () => this.events.onViewChange(), {
      passive: true,
      signal: this.abort.signal,
    });
  }

  private on<T>(name: string, fn: (e: T) => void): void {
    this.eventBus.on(name, fn);
    this.listeners.push([name, fn as (e: never) => void]);
  }

  /** Loads `data` (ownership transferred to PDF.js) and restores `view`. */
  async open(data: Uint8Array, view?: PdfViewState): Promise<void> {
    const task = pdfjsLib.getDocument({
      // A copy: the worker detaches the buffer it receives.
      data: data.slice(),
      cMapUrl: PDF_ASSETS.cMapUrl,
      cMapPacked: true,
      standardFontDataUrl: PDF_ASSETS.standardFontDataUrl,
      wasmUrl: PDF_ASSETS.wasmUrl,
      iccUrl: PDF_ASSETS.iccUrl,
      enableXfa: false,
    });
    this.task = task;
    let retry = false;
    task.onPassword = (update: (pw: string) => void, reason: number) => {
      // A reload of a document already unlocked reuses its password.
      if (this.password && reason === pdfjsLib.PasswordResponses.NEED_PASSWORD && !retry) {
        retry = true;
        update(this.password);
        return;
      }
      void this.events.askPassword(retry).then((pw) => {
        retry = true;
        if (pw === null) {
          void task.destroy();
          return;
        }
        this.password = pw;
        update(pw);
      });
    };
    let pdf: PDFDocumentProxy;
    try {
      pdf = await task.promise;
    } catch (e) {
      if (task.destroyed) throw new PasswordCancelled();
      throw e;
    }
    if (this.destroyed) {
      await pdf.loadingTask.destroy();
      return;
    }
    const pagesInit = new Promise<void>((resolve) => {
      const done = () => {
        this.eventBus.off("pagesinit", done);
        resolve();
      };
      this.eventBus.on("pagesinit", done);
    });
    const previous = this.pdf;
    this.pdf = pdf;
    // Only now: if loading fails, the document still displayed keeps its own bytes.
    this.bytes = data;
    this.viewer.setDocument(pdf);
    this.linkService.setDocument(pdf, null);
    if (previous) await previous.loadingTask.destroy();
    // Typed as `null` in the declarations although they are callbacks.
    const storage = pdf.annotationStorage as unknown as {
      onSetModified: (() => void) | null;
      onResetModified: (() => void) | null;
      onAnnotationEditor: ((type: string | null) => void) | null;
    };
    this.hasEditors = false;
    storage.onAnnotationEditor = (type) => (this.hasEditors = type !== null);
    const onReset = () => this.events.onModified(false);
    storage.onResetModified = onReset;
    storage.onSetModified = () => {
      if (this.hasChanges) {
        this.events.onModified(true);
        return;
      }
      // An editing tool only took over the annotations already in the document.
      // The flag is lowered, unnoticed, so that a real change raises it again.
      storage.onResetModified = null;
      pdf.annotationStorage.resetModified();
      storage.onResetModified = onReset;
    };
    this.events.onModified(false);
    await pagesInit;
    this.restoreView(view);
    this.events.onPage(this.viewer.currentPageNumber, this.viewer.pagesCount);
  }

  getViewState(): PdfViewState {
    const page = this.viewer.currentPageNumber;
    const pv = this.viewer.getPageView(page - 1) as { div?: HTMLElement } | undefined;
    const div = pv?.div;
    const offset =
      div && div.clientHeight > 0
        ? (this.container.scrollTop - div.offsetTop) / div.clientHeight
        : 0;
    return {
      page,
      offset,
      scale: this.viewer.currentScaleValue,
      rotation: this.viewer.pagesRotation,
      scrollMode: this.viewer.scrollMode,
      spreadMode: this.viewer.spreadMode,
    };
  }

  restoreView(v?: PdfViewState): void {
    this.viewer.currentScaleValue = v?.scale ?? "auto";
    if (v?.rotation) this.viewer.pagesRotation = v.rotation;
    if (v?.scrollMode !== undefined) this.viewer.scrollMode = v.scrollMode;
    if (v?.spreadMode !== undefined) this.viewer.spreadMode = v.spreadMode;
    const page = Math.min(Math.max(v?.page ?? 1, 1), this.viewer.pagesCount);
    this.viewer.currentPageNumber = page;
    const div = (this.viewer.getPageView(page - 1) as { div?: HTMLElement } | undefined)?.div;
    if (div && v?.offset) this.container.scrollTop = div.offsetTop + v.offset * div.clientHeight;
  }

  zoomIn(): void {
    this.viewer.increaseScale();
  }

  zoomOut(): void {
    this.viewer.decreaseScale();
  }

  /** Gathered pinch factor not yet large enough for a 1 % scale change. */
  private pinch = 1;

  /** Smooth zoom by `factor`, keeping the point under the cursor in place. */
  zoomBy(factor: number, clientX: number, clientY: number): void {
    const scale = this.viewer.currentScale;
    this.pinch *= factor;
    // PDF.js rounds scales to 1 %: keep tiny pinch steps until they count.
    const target = Math.min(10, Math.max(0.1, Math.round(scale * this.pinch * 100) / 100));
    if (target === scale) return;
    this.pinch = 1;
    this.viewer.updateScale({
      scaleFactor: target / scale,
      origin: [clientX, clientY],
      drawingDelay: 250,
    });
  }

  setScale(value: string): void {
    this.viewer.currentScaleValue = value;
  }

  rotate(delta: number): void {
    this.viewer.pagesRotation = (this.viewer.pagesRotation + delta + 360) % 360;
  }

  setScrollMode(mode: number): void {
    this.viewer.scrollMode = mode;
  }

  setSpreadMode(mode: number): void {
    this.viewer.spreadMode = mode;
  }

  /** Scrolls so that the PDF-space point (x, y) of page index `page` is visible. */
  scrollToPoint(page: number, x: number, y: number): void {
    this.viewer.scrollPageIntoView({
      pageNumber: page + 1,
      destArray: [null, { name: "XYZ" }, x, y, null],
      allowNegativeOffset: true,
    });
  }

  goToPage(page: number): void {
    this.linkService.goToPage(page);
  }

  goToDestination(dest: string | unknown[]): void {
    void this.linkService.goToDestination(dest as string);
  }

  find(query: string, caseSensitive: boolean, previous = false): void {
    const again = query === this.lastQuery && caseSensitive === this.lastCase;
    this.lastQuery = query;
    this.lastCase = caseSensitive;
    this.eventBus.dispatch("find", {
      source: this,
      type: again ? "again" : "",
      query,
      caseSensitive,
      entireWord: false,
      highlightAll: true,
      findPrevious: previous,
      matchDiacritics: false,
    });
  }

  clearFind(): void {
    this.lastQuery = "";
    this.eventBus.dispatch("findbarclose", { source: this });
  }

  /** Reloads new bytes in place, keeping page, zoom and position (PDF-24). */
  async reload(data: Uint8Array): Promise<void> {
    const view = this.getViewState();
    const mode = this.editorMode;
    await this.open(data, view);
    if (mode > 0) this.setEditorMode(mode);
  }

  setEditorMode(mode: number): void {
    this.viewer.annotationEditorMode = { mode };
  }

  setEditorParam(type: number, value: unknown): void {
    this.eventBus.dispatch("switchannotationeditorparams", { source: this, type, value });
  }

  /** Image editor: opens the image picker and places it in the page centre. */
  addImage(): void {
    this.setEditorMode(pdfjsLib.AnnotationEditorType.STAMP);
    this.setEditorParam(pdfjsLib.AnnotationEditorParamsType.CREATE, undefined);
  }

  editingAction(name: "undo" | "redo" | "delete" | "selectAll"): void {
    this.eventBus.dispatch("editingaction", { source: this, name });
  }

  /**
   * Leaves the current editing tool so that drawings and text boxes in
   * progress are committed to the annotation storage.
   */
  async commitEditors(): Promise<void> {
    if (this.editorMode <= 0) return;
    const changed = new Promise<void>((resolve) => {
      const done = () => {
        this.eventBus.off("annotationeditormodechanged", done);
        resolve();
      };
      this.eventBus.on("annotationeditormodechanged", done);
      setTimeout(done, 1000);
    });
    this.setEditorMode(pdfjsLib.AnnotationEditorType.NONE);
    await changed;
  }

  /** PDF.js serialisation of form values and editors (incremental update). */
  async serialize(): Promise<Uint8Array> {
    if (!this.pdf) throw new Error("no document");
    await this.commitEditors();
    return this.pdf.saveDocument();
  }

  /** Detects digital signatures (PDF-23): signed signature fields. */
  async isSigned(): Promise<boolean> {
    const fields = await this.pdf?.getFieldObjects();
    if (fields) {
      for (const list of fields.values()) {
        for (const f of list as Array<{ type?: string; value?: unknown }>) {
          if (f.type === "signature" && f.value) return true;
        }
      }
    }
    return this.bytes ? hasByteRange(this.bytes) : false;
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.abort.abort();
    this.resizeObserver.disconnect();
    for (const [name, fn] of this.listeners) this.eventBus.off(name, fn);
    this.listeners = [];
    this.viewer.setDocument(null as unknown as PDFDocumentProxy);
    this.linkService.setDocument(null, null);
    const pdf = this.pdf;
    this.pdf = null;
    if (pdf) await pdf.loadingTask.destroy();
    if (this.task && !this.task.destroyed) await this.task.destroy();
  }
}
