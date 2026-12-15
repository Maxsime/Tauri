import type { PDFDocumentProxy, PDFDocumentLoadingTask } from "pdfjs-dist";
import type {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import { loadViewer, pdfjsLib, PDF_ASSETS } from "./pdfjs";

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
  private task: PDFDocumentLoadingTask | null = null;
  private listeners: Listener[] = [];
  private lastQuery = "";
  private lastCase = false;
  private destroyed = false;
  private abort = new AbortController();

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
        if (/^(https?|mailto):/i.test(href)) {
          e.preventDefault();
          e.stopPropagation();
          this.events.onExternalLink(href);
        }
      },
      { capture: true, signal: this.abort.signal },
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
      data,
      cMapUrl: PDF_ASSETS.cMapUrl,
      cMapPacked: true,
      standardFontDataUrl: PDF_ASSETS.standardFontDataUrl,
      wasmUrl: PDF_ASSETS.wasmUrl,
      iccUrl: PDF_ASSETS.iccUrl,
      enableXfa: false,
    });
    this.task = task;
    let retry = false;
    task.onPassword = (update: (pw: string) => void) => {
      void this.events.askPassword(retry).then((pw) => {
        retry = true;
        if (pw === null) {
          void task.destroy();
          return;
        }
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
    this.viewer.setDocument(pdf);
    this.linkService.setDocument(pdf, null);
    if (previous) await previous.loadingTask.destroy();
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

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.abort.abort();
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
