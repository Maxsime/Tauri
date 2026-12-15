import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { fr } from "../../strings/fr";
import { reportError } from "../../io/errors";

// PDF-03: custom thumbnails (PDFThumbnailViewer is not part of the exported
// components) and outline.

const THUMB_WIDTH = 120;

interface ThumbProps {
  pdf: PDFDocumentProxy;
  page: number;
  rotation: number;
  current: boolean;
  /** Changes when page content changes (edits), to re-render. */
  revision: number;
  onGo: (page: number, e?: React.MouseEvent) => void;
  onDragStart?: (page: number, e: React.DragEvent) => void;
  onDrop?: (page: number, e: React.DragEvent) => void;
  onContextMenu?: (page: number, e: React.MouseEvent) => void;
  selected?: boolean;
}

function Thumbnail(p: ThumbProps) {
  const holder = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    void (async () => {
      try {
        const page = await p.pdf.getPage(p.page);
        if (cancelled || !canvas.current) return;
        const base = page.getViewport({ scale: 1, rotation: page.rotate + p.rotation });
        const viewport = page.getViewport({
          scale: THUMB_WIDTH / base.width,
          rotation: page.rotate + p.rotation,
        });
        const c = canvas.current;
        const ratio = window.devicePixelRatio || 1;
        c.width = Math.floor(viewport.width * ratio);
        c.height = Math.floor(viewport.height * ratio);
        c.style.width = `${Math.floor(viewport.width)}px`;
        c.style.height = `${Math.floor(viewport.height)}px`;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        task = page.render({
          canvas: c,
          canvasContext: ctx,
          viewport,
          transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
        });
        await task.promise;
      } catch (e) {
        if ((e as { name?: string }).name !== "RenderingCancelledException") reportError(e);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, p.pdf, p.page, p.rotation, p.revision]);

  return (
    <button
      ref={holder}
      type="button"
      className={`thumb${p.current ? " current" : ""}${p.selected ? " selected" : ""}`}
      onClick={(e) => p.onGo(p.page, e)}
      draggable={!!p.onDragStart}
      onDragStart={(e) => p.onDragStart?.(p.page, e)}
      onDragOver={(e) => p.onDrop && e.preventDefault()}
      onDrop={(e) => p.onDrop?.(p.page, e)}
      onContextMenu={(e) => p.onContextMenu?.(p.page, e)}
      aria-label={fr.pdf.thumbnail(p.page)}
      aria-current={p.current ? "page" : undefined}
    >
      <canvas ref={canvas} />
      <span>{p.page}</span>
    </button>
  );
}

export interface ThumbnailListProps {
  pdf: PDFDocumentProxy;
  currentPage: number;
  rotation: number;
  revision: number;
  onGo: (page: number, e?: React.MouseEvent) => void;
  selection?: Set<number>;
  onDragStart?: ThumbProps["onDragStart"];
  onDrop?: ThumbProps["onDrop"];
  onContextMenu?: ThumbProps["onContextMenu"];
}

export function ThumbnailList(p: ThumbnailListProps) {
  const list = useRef<HTMLDivElement>(null);
  // Keep the current page's thumbnail in view.
  useEffect(() => {
    list.current
      ?.querySelector(".thumb.current")
      ?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [p.currentPage]);
  return (
    <div className="thumbs" ref={list}>
      {Array.from({ length: p.pdf.numPages }, (_, i) => (
        <Thumbnail
          key={i + 1}
          pdf={p.pdf}
          page={i + 1}
          rotation={p.rotation}
          revision={p.revision}
          current={p.currentPage === i + 1}
          selected={p.selection?.has(i + 1)}
          onGo={p.onGo}
          onDragStart={p.onDragStart}
          onDrop={p.onDrop}
          onContextMenu={p.onContextMenu}
        />
      ))}
    </div>
  );
}

export interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  url?: string | null;
  items: OutlineNode[];
}

export function Outline({
  pdf,
  onDest,
}: {
  pdf: PDFDocumentProxy;
  onDest: (dest: string | unknown[]) => void;
}) {
  const [items, setItems] = useState<OutlineNode[] | null>(null);
  useEffect(() => {
    let alive = true;
    pdf
      .getOutline()
      .then((o) => alive && setItems((o as OutlineNode[] | null) ?? []))
      .catch((e: unknown) => reportError(e));
    return () => {
      alive = false;
    };
  }, [pdf]);
  if (items === null) return null;
  if (items.length === 0) return <p className="muted pad">{fr.pdf.noOutline}</p>;
  return <OutlineTree items={items} onDest={onDest} />;
}

function OutlineTree({
  items,
  onDest,
}: {
  items: OutlineNode[];
  onDest: (dest: string | unknown[]) => void;
}) {
  return (
    <ul className="outline">
      {items.map((it, i) => (
        <li key={i}>
          {it.items.length > 0 ? (
            <details>
              <summary>
                <OutlineLink item={it} onDest={onDest} />
              </summary>
              <OutlineTree items={it.items} onDest={onDest} />
            </details>
          ) : (
            <OutlineLink item={it} onDest={onDest} />
          )}
        </li>
      ))}
    </ul>
  );
}

function OutlineLink({
  item,
  onDest,
}: {
  item: OutlineNode;
  onDest: (dest: string | unknown[]) => void;
}) {
  return (
    <button
      type="button"
      className="link"
      onClick={(e) => {
        e.preventDefault();
        if (item.dest) onDest(item.dest);
      }}
    >
      {item.title}
    </button>
  );
}
