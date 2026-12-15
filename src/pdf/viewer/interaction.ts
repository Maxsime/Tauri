import type { PdfController } from "./controller";
import type { PdfRect, Point } from "../mupdf/ops";

// Pointer interactions used by the MuPDF tools: drag a region or a line,
// click a point, or read the current text selection, all converted to PDF
// user space through the page viewport.

interface PageViewLike {
  div: HTMLElement;
  viewport: { convertToPdfPoint: (x: number, y: number) => number[] };
}

function pageView(ctrl: PdfController, index: number): PageViewLike | null {
  return (ctrl.viewer.getPageView(index) as PageViewLike | undefined) ?? null;
}

function pageIndexOf(el: Element | null): number | null {
  const page = el?.closest<HTMLElement>(".page[data-page-number]");
  if (!page) return null;
  return Number(page.dataset.pageNumber) - 1;
}

function toPdf(pv: PageViewLike, clientX: number, clientY: number): Point {
  const box = pv.div.getBoundingClientRect();
  const [x = 0, y = 0] = pv.viewport.convertToPdfPoint(clientX - box.left, clientY - box.top);
  return [x, y];
}

export interface Picked {
  page: number;
  a: Point;
  b: Point;
}

/**
 * Waits for the user to drag on a page (`rect`/`line`) or click (`point`).
 * Resolves with null on Escape or on `signal` abort.
 */
export function pickOnPage(
  ctrl: PdfController,
  container: HTMLElement,
  shape: "rect" | "line" | "point",
  signal: AbortSignal,
): Promise<Picked | null> {
  return new Promise((resolve) => {
    const ac = new AbortController();
    const opts = { signal: ac.signal, capture: true };
    let start: { page: number; pv: PageViewLike; x: number; y: number } | null = null;
    let band: HTMLElement | null = null;
    container.classList.add("picking");

    const finish = (v: Picked | null) => {
      ac.abort();
      band?.remove();
      container.classList.remove("picking");
      resolve(v);
    };
    signal.addEventListener("abort", () => finish(null), { once: true });

    container.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) return;
        const page = pageIndexOf(e.target as Element);
        if (page === null) return;
        const pv = pageView(ctrl, page);
        if (!pv) return;
        e.preventDefault();
        e.stopPropagation();
        start = { page, pv, x: e.clientX, y: e.clientY };
        if (shape === "point") return;
        band = document.createElement("div");
        band.className = shape === "rect" ? "pick-band" : "pick-band line";
        pv.div.append(band);
      },
      opts,
    );
    container.addEventListener(
      "pointermove",
      (e) => {
        if (!start || !band) return;
        const box = start.pv.div.getBoundingClientRect();
        const x0 = start.x - box.left;
        const y0 = start.y - box.top;
        const x1 = e.clientX - box.left;
        const y1 = e.clientY - box.top;
        if (shape === "rect") {
          Object.assign(band.style, {
            left: `${Math.min(x0, x1)}px`,
            top: `${Math.min(y0, y1)}px`,
            width: `${Math.abs(x1 - x0)}px`,
            height: `${Math.abs(y1 - y0)}px`,
          });
        } else {
          const len = Math.hypot(x1 - x0, y1 - y0);
          const angle = Math.atan2(y1 - y0, x1 - x0);
          Object.assign(band.style, {
            left: `${x0}px`,
            top: `${y0}px`,
            width: `${len}px`,
            transform: `rotate(${angle}rad)`,
          });
        }
      },
      opts,
    );
    container.addEventListener(
      "pointerup",
      (e) => {
        if (!start) return;
        e.preventDefault();
        e.stopPropagation();
        const a = toPdf(start.pv, start.x, start.y);
        const b = toPdf(start.pv, e.clientX, e.clientY);
        const tiny = Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4;
        if (shape !== "point" && tiny) {
          // A simple click: ignore and wait for a real drag.
          band?.remove();
          band = null;
          start = null;
          return;
        }
        finish({ page: start.page, a, b });
      },
      opts,
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          finish(null);
        }
      },
      opts,
    );
  });
}

export function normRect(a: Point, b: Point): PdfRect {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

/** Rectangles of the current text selection, grouped by page, PDF space. */
export function selectionRects(ctrl: PdfController): Map<number, PdfRect[]> {
  const out = new Map<number, PdfRect[]>();
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return out;
  for (let i = 0; i < sel.rangeCount; i++) {
    for (const r of Array.from(sel.getRangeAt(i).getClientRects())) {
      if (r.width < 1 || r.height < 1) continue;
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const page = pageIndexOf(el);
      if (page === null) continue;
      const pv = pageView(ctrl, page);
      if (!pv) continue;
      const a = toPdf(pv, r.left, r.top);
      const b = toPdf(pv, r.right, r.bottom);
      const list = out.get(page) ?? [];
      list.push(normRect(a, b));
      out.set(page, list);
    }
  }
  return out;
}
