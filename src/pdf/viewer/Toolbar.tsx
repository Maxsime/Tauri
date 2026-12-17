import { useState, type ReactNode } from "react";
import { fr } from "../../strings/fr";
import { Dropdown, IconButton, Segmented } from "../../shell/ui";

export interface PdfToolbarProps {
  page: number;
  pages: number;
  scale: number;
  modes: { scroll: number; spread: number };
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onPage: (n: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onScale: (v: string) => void;
  onRotate: (delta: number) => void;
  onScrollMode: (m: number) => void;
  onSpreadMode: (m: number) => void;
  onPrint: () => void;
  onFind: () => void;
  annotateOpen: boolean;
  onToggleAnnotate: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  dirty: boolean;
  onSave: () => void;
  /** Find bar, shown at the end of the row. */
  children?: ReactNode;
}

export function PdfToolbar(p: PdfToolbarProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="toolbar pdf-toolbar" role="toolbar">
      <IconButton
        icon="sidebar"
        label={fr.pdf.sidebar}
        pressed={p.sidebarOpen}
        onClick={p.onToggleSidebar}
      />
      <span className="sep" />
      <span className="group pager">
        <IconButton
          icon="chevronLeft"
          label={fr.pdf.previousPage}
          disabled={p.page <= 1}
          onClick={() => p.onPage(Math.max(1, p.page - 1))}
        />
        <input
          type="text"
          inputMode="numeric"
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
        <span className="muted page-total">/ {p.pages}</span>
        <IconButton
          icon="chevronRight"
          label={fr.pdf.nextPage}
          disabled={p.page >= p.pages}
          onClick={() => p.onPage(Math.min(p.pages, p.page + 1))}
        />
      </span>
      <span className="sep" />
      <span className="group">
        <IconButton icon="minus" label={fr.pdf.zoomOut} onClick={p.onZoomOut} />
        <select
          className="zoom-select"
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
        <IconButton icon="plus" label={fr.pdf.zoomIn} onClick={p.onZoomIn} />
      </span>
      <Dropdown icon="layout" label={fr.pdf.view}>
        {() => (
          <>
            <h3>{fr.pdf.viewRotate}</h3>
            <div className="menu-row">
              <IconButton
                icon="rotateLeft"
                label={fr.pdf.rotateLeft}
                text={fr.pdf.rotateLeft}
                onClick={() => p.onRotate(-90)}
              />
              <IconButton
                icon="rotateRight"
                label={fr.pdf.rotateRight}
                text={fr.pdf.rotateRight}
                onClick={() => p.onRotate(90)}
              />
            </div>
            <h3>{fr.pdf.viewScroll}</h3>
            <Segmented
              label={fr.pdf.viewScroll}
              value={p.modes.scroll}
              onChange={p.onScrollMode}
              options={[
                { value: 0, label: fr.pdf.scrollVertical },
                { value: 2, label: fr.pdf.scrollWrapped },
                { value: 3, label: fr.pdf.scrollPage },
              ]}
            />
            <h3>{fr.pdf.viewSpread}</h3>
            <Segmented
              label={fr.pdf.viewSpread}
              value={p.modes.spread}
              onChange={p.onSpreadMode}
              options={[
                { value: 0, label: fr.pdf.spreadNone },
                { value: 1, label: fr.pdf.spreadOdd },
                { value: 2, label: fr.pdf.spreadEven },
              ]}
            />
          </>
        )}
      </Dropdown>
      <span className="spacer" />
      {p.children}
      <IconButton icon="search" label={fr.pdf.find} onClick={p.onFind} />
      <IconButton icon="printer" label={fr.pdf.print} onClick={p.onPrint} />
      <span className="sep" />
      <IconButton
        icon="edit"
        label={fr.pdf.annotateBar}
        text={fr.pdf.annotate}
        pressed={p.annotateOpen}
        onClick={p.onToggleAnnotate}
      />
      <span className="sep" />
      <IconButton icon="undo" label={fr.pdf.undo} disabled={!p.canUndo} onClick={p.onUndo} />
      <IconButton icon="redo" label={fr.pdf.redo} disabled={!p.canRedo} onClick={p.onRedo} />
      <IconButton
        icon="save"
        label={fr.pdf.save}
        disabled={!p.dirty}
        primary={p.dirty}
        onClick={p.onSave}
      />
    </div>
  );
}
