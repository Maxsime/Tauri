import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fr } from "../../strings/fr";
import { reportError } from "../../io/errors";
import { mupdf } from "../mupdf/client";
import type { AnnotationInfo, PdfRect } from "../mupdf/ops";
import type { PdfSession } from "../session";
import type { PdfController } from "./controller";

// Selecting a placed signature, image or shape with the selection tool: a
// frame with handles moves and resizes it, Delete removes it, Escape leaves.
// MuPDF rewrites the annotation once the drag ends (one undo step).

/** Annotation types MuPDF can move and rescale as a whole. */
const MOVABLE = new Set(["Stamp", "Square", "Circle"]);

export interface MovableSelection {
  page: number;
  ref: number;
  type: string;
  rect: PdfRect;
}

interface PageViewLike {
  div: HTMLElement;
  viewport: {
    convertToPdfPoint: (x: number, y: number) => number[];
    convertToViewportPoint: (x: number, y: number) => number[];
  };
}

type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MIN = 12;

function pageView(ctrl: PdfController, page: number): PageViewLike | null {
  return (ctrl.viewer.getPageView(page) as PageViewLike | undefined) ?? null;
}

function boxOf(pv: PageViewLike, rect: PdfRect): Box {
  const [x0 = 0, y0 = 0] = pv.viewport.convertToViewportPoint(rect[0], rect[1]);
  const [x1 = 0, y1 = 0] = pv.viewport.convertToViewportPoint(rect[2], rect[3]);
  return {
    left: Math.min(x0, x1),
    top: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0),
  };
}

function rectOf(pv: PageViewLike, b: Box): PdfRect {
  const [ax = 0, ay = 0] = pv.viewport.convertToPdfPoint(b.left, b.top);
  const [bx = 0, by = 0] = pv.viewport.convertToPdfPoint(b.left + b.width, b.top + b.height);
  return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
}

/** New box for a drag of (dx, dy) on `handle`; corners keep the ratio. */
function dragBox(start: Box, handle: Handle, dx: number, dy: number, keepRatio: boolean): Box {
  if (handle === "move") return { ...start, left: start.left + dx, top: start.top + dy };
  let { left, top, width, height } = start;
  if (handle.includes("e")) width = Math.max(MIN, start.width + dx);
  if (handle.includes("w")) width = Math.max(MIN, start.width - dx);
  if (handle.includes("s")) height = Math.max(MIN, start.height + dy);
  if (handle.includes("n")) height = Math.max(MIN, start.height - dy);
  if (keepRatio && handle.length === 2 && start.height > 0) {
    const ratio = start.width / start.height;
    if (width / ratio > height) height = width / ratio;
    else width = height * ratio;
  }
  if (handle.includes("w")) left = start.left + start.width - width;
  if (handle.includes("n")) top = start.top + start.height - height;
  return { left, top, width, height };
}

export interface AnnotationMoverProps {
  ctrl: PdfController;
  session: PdfSession;
  container: HTMLElement;
  selection: MovableSelection | null;
  onSelect: (s: MovableSelection | null) => void;
}

export function AnnotationMover({
  ctrl,
  session,
  container,
  selection,
  onSelect,
}: AnnotationMoverProps) {
  // Page views are rebuilt after each MuPDF change: re-render to re-attach.
  const [, setTick] = useState(0);
  const [live, setLive] = useState<Box | null>(null);
  // PDF.js empties a page's div when it redraws it: the frame lives in a
  // host of ours, put back into the page whenever it went missing.
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.className = "annot-mover-host";
    return el;
  });
  const selRef = useRef(selection);
  useEffect(() => {
    selRef.current = selection;
  }, [selection]);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    ctrl.eventBus.on("pagerendered", bump);
    ctrl.eventBus.on("pagesinit", bump);
    ctrl.eventBus.on("scalechanging", bump);
    ctrl.eventBus.on("rotationchanging", bump);
    return () => {
      ctrl.eventBus.off("pagerendered", bump);
      ctrl.eventBus.off("pagesinit", bump);
      ctrl.eventBus.off("scalechanging", bump);
      ctrl.eventBus.off("rotationchanging", bump);
    };
  }, [ctrl]);

  // A click on a page picks the topmost movable annotation under it.
  useEffect(() => {
    const ac = new AbortController();
    let down: { x: number; y: number } | null = null;
    container.addEventListener(
      "pointerdown",
      (e) => {
        down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
      },
      { signal: ac.signal },
    );
    container.addEventListener(
      "pointerup",
      (e) => {
        if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
        const target = e.target as Element;
        if (target.closest(".annot-mover")) return;
        const pageEl = target.closest<HTMLElement>(".page[data-page-number]");
        if (!pageEl) return;
        const page = Number(pageEl.dataset.pageNumber) - 1;
        const pv = pageView(ctrl, page);
        if (!pv) return;
        const box = pv.div.getBoundingClientRect();
        const [x = 0, y = 0] = pv.viewport.convertToPdfPoint(
          e.clientX - box.left,
          e.clientY - box.top,
        );
        void session
          .query((b, pw) => mupdf("listAnnotations", b, pw))
          .then((list: AnnotationInfo[]) => {
            const hit = list
              .filter(
                (a) =>
                  a.page === page &&
                  MOVABLE.has(a.type) &&
                  x >= a.rect[0] &&
                  x <= a.rect[2] &&
                  y >= a.rect[1] &&
                  y <= a.rect[3],
              )
              .pop();
            onSelect(hit ? { page, ref: hit.ref, type: hit.type, rect: hit.rect } : null);
          })
          .catch((err: unknown) => reportError(err));
      },
      { signal: ac.signal },
    );
    window.addEventListener(
      "keydown",
      (e) => {
        const sel = selRef.current;
        if (!sel) return;
        const el = document.activeElement;
        if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
        if (e.key === "Escape") onSelect(null);
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          onSelect(null);
          void session
            .run(async (b, pw) => (await mupdf("deleteAnnotation", b, sel.page, sel.ref, pw)).bytes)
            .catch((err: unknown) => reportError(err));
        }
      },
      { signal: ac.signal },
    );
    return () => ac.abort();
  }, [ctrl, session, container, onSelect]);

  const pv = selection ? pageView(ctrl, selection.page) : null;
  const attached = !!pv?.div.isConnected;

  useLayoutEffect(() => {
    if (selection && pv && attached && host.parentElement !== pv.div) pv.div.append(host);
    if (!selection) host.remove();
  });
  useEffect(() => () => host.remove(), [host]);

  // After a reload the page views come back a little later: check again.
  useEffect(() => {
    if (!selection || attached) return;
    const t = setTimeout(() => setTick((n) => n + 1), 120);
    return () => clearTimeout(t);
  });

  if (!selection || !pv || !attached) return null;
  const box = live ?? boxOf(pv, selection.rect);

  const startDrag = (handle: Handle) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const start = boxOf(pv, selection.rect);
    const sx = e.clientX;
    const sy = e.clientY;
    let last = start;
    const move = (ev: PointerEvent) => {
      last = dragBox(start, handle, ev.clientX - sx, ev.clientY - sy, selection.type === "Stamp");
      setLive(last);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (last === start) {
        setLive(null);
        return;
      }
      const rect = rectOf(pv, last);
      const sel = selection;
      void session
        .run(async (b, pw) => (await mupdf("moveAnnotation", b, sel.page, sel.ref, rect, pw)).bytes)
        .then(() => onSelect({ ...sel, rect }))
        .catch((err: unknown) => reportError(err))
        .finally(() => setLive(null));
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  return createPortal(
    <div
      className="annot-mover"
      role="group"
      aria-label={fr.pdf.moverLabel}
      title={fr.pdf.moverHint}
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
      onPointerDown={startDrag("move")}
    >
      {HANDLES.map((h) => (
        <span key={h} className={`annot-handle ${h}`} onPointerDown={startDrag(h)} />
      ))}
    </div>,
    host,
  );
}
