import { useState, type ReactNode } from "react";
import { fr } from "../../strings/fr";

export interface PdfToolbarProps {
  page: number;
  pages: number;
  scale: number;
  modes: { scroll: number; spread: number };
  sidebar: "thumbs" | "outline" | null;
  onSidebar: (v: "thumbs" | "outline" | null) => void;
  onPage: (n: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onScale: (v: string) => void;
  onRotate: (delta: number) => void;
  onScrollMode: (m: number) => void;
  onSpreadMode: (m: number) => void;
  onPrint: () => void;
  children?: ReactNode;
}

export function PdfToolbar(p: PdfToolbarProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="pdf-toolbar">
      <button
        type="button"
        className={p.sidebar ? "pressed" : ""}
        title={fr.pdf.sidebar}
        aria-label={fr.pdf.sidebar}
        onClick={() => p.onSidebar(p.sidebar ? null : "thumbs")}
      >
        ☰
      </button>
      <span className="group">
        <button
          type="button"
          title={fr.pdf.previousPage}
          aria-label={fr.pdf.previousPage}
          onClick={() => p.onPage(Math.max(1, p.page - 1))}
        >
          ‹
        </button>
        <input
          className="page-input"
          aria-label={fr.pdf.pageInput}
          value={draft ?? String(p.page)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setDraft(null)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              const n = Number.parseInt(draft ?? "", 10);
              if (n >= 1 && n <= p.pages) p.onPage(n);
              setDraft(null);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <span className="muted">/ {p.pages}</span>
        <button
          type="button"
          title={fr.pdf.nextPage}
          aria-label={fr.pdf.nextPage}
          onClick={() => p.onPage(Math.min(p.pages, p.page + 1))}
        >
          ›
        </button>
      </span>
      <span className="group">
        <button
          type="button"
          title={fr.pdf.zoomOut}
          aria-label={fr.pdf.zoomOut}
          onClick={p.onZoomOut}
        >
          −
        </button>
        <select
          aria-label="Zoom"
          value=""
          onChange={(e) => e.target.value && p.onScale(e.target.value)}
        >
          <option value="">{fr.status.zoom(p.scale)}</option>
          <option value="page-fit">{fr.pdf.pageFit}</option>
          <option value="page-width">{fr.pdf.pageWidth}</option>
          <option value="auto">{fr.pdf.pageAuto}</option>
          <option value="page-actual">{fr.pdf.actualSize}</option>
          {[0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((s) => (
            <option key={s} value={String(s)}>
              {s * 100} %
            </option>
          ))}
        </select>
        <button type="button" title={fr.pdf.zoomIn} aria-label={fr.pdf.zoomIn} onClick={p.onZoomIn}>
          +
        </button>
      </span>
      <span className="group">
        <button
          type="button"
          title={fr.pdf.rotateLeft}
          aria-label={fr.pdf.rotateLeft}
          onClick={() => p.onRotate(-90)}
        >
          ⟲
        </button>
        <button
          type="button"
          title={fr.pdf.rotateRight}
          aria-label={fr.pdf.rotateRight}
          onClick={() => p.onRotate(90)}
        >
          ⟳
        </button>
      </span>
      <select
        aria-label={fr.pdf.scrollVertical}
        value={p.modes.scroll}
        onChange={(e) => p.onScrollMode(Number(e.target.value))}
      >
        <option value={0}>{fr.pdf.scrollVertical}</option>
        <option value={2}>{fr.pdf.scrollWrapped}</option>
        <option value={3}>{fr.pdf.scrollPage}</option>
      </select>
      <select
        aria-label={fr.pdf.spreadNone}
        value={p.modes.spread}
        onChange={(e) => p.onSpreadMode(Number(e.target.value))}
      >
        <option value={0}>{fr.pdf.spreadNone}</option>
        <option value={1}>{fr.pdf.spreadOdd}</option>
        <option value={2}>{fr.pdf.spreadEven}</option>
      </select>
      <button type="button" title={fr.pdf.print} aria-label={fr.pdf.print} onClick={p.onPrint}>
        🖨
      </button>
      {p.children}
    </div>
  );
}
