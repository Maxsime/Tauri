import { useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { ask, open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { fr } from "../../strings/fr";
import { readFile, writeFile } from "../../io/fs";
import { baseName } from "../../io/paths";
import { reportError } from "../../io/errors";
import { useToasts } from "../../store/toasts";
import { mupdf } from "../mupdf/client";
import type { PdfSession } from "../session";
import { ThumbnailList } from "../viewer/Sidebar";

// PDF-14: page management on the thumbnails: rotate, delete, reorder by drag
// and drop, insert a blank page, merge another PDF, extract to a new file.

/** New order after moving 1-based page `from` before 1-based page `to`. */
export function moveOrder(count: number, from: number, to: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i).filter((i) => i !== from - 1);
  const at = order.indexOf(to - 1);
  order.splice(at < 0 ? order.length : at, 0, from - 1);
  return order;
}

export function PagesPanel({
  pdf,
  session,
  current,
  rotation,
  revision,
  path,
  onGo,
}: {
  pdf: PDFDocumentProxy;
  session: PdfSession;
  current: number;
  rotation: number;
  revision: number;
  path: string;
  onGo: (page: number) => void;
}) {
  const [selection, setSelection] = useState<Set<number>>(new Set());
  const selected = (): number[] =>
    selection.size > 0 ? [...selection].sort((a, b) => a - b) : [current];

  const run = (fn: Parameters<PdfSession["run"]>[0]) =>
    session
      .run(fn)
      .then(() => setSelection(new Set()))
      .catch((e: unknown) => reportError(e, fr.pdf.operationFailed));

  const rotate = (delta: number) => {
    const pages = selected().map((p) => p - 1);
    void run(async (b, pw) => (await mupdf("rotatePages", b, pages, delta, pw)).bytes);
  };

  const remove = async () => {
    const pages = selected();
    if (pages.length >= pdf.numPages) {
      useToasts.getState().push({ kind: "warning", text: fr.pdf.cannotDeleteAll });
      return;
    }
    const ok = await ask(fr.pdf.confirmDeletePages(pages.length), {
      title: fr.pdf.pages,
      kind: "warning",
    });
    if (!ok) return;
    await run(
      async (b, pw) =>
        (
          await mupdf(
            "deletePages",
            b,
            pages.map((p) => p - 1),
            pw,
          )
        ).bytes,
    );
  };

  const insertBlank = () => {
    const after = Math.max(...selected());
    void run(async (b, pw) => (await mupdf("insertBlankPage", b, after, pw)).bytes);
  };

  const merge = async () => {
    try {
      const picked = await openDialog({
        title: fr.pdf.mergeTitle,
        multiple: false,
        directory: false,
        filters: [{ name: fr.dialogs.filterPdf, extensions: ["pdf"] }],
      });
      if (typeof picked !== "string") return;
      const other = await readFile(picked);
      const at = Math.max(...selected());
      await run(async (b, pw) => (await mupdf("mergeDocument", b, other, at, pw, undefined)).bytes);
    } catch (e) {
      reportError(e, fr.pdf.operationFailed);
    }
  };

  const extract = async () => {
    try {
      const pages = selected().map((p) => p - 1);
      const target = await saveDialog({
        title: fr.pdf.extractTitle,
        defaultPath: path.replace(/\.pdf$/i, "") + "-extrait.pdf",
        filters: [{ name: fr.dialogs.filterPdf, extensions: ["pdf"] }],
      });
      if (!target) return;
      const bytes = await session.query((b, pw) => mupdf("extractPages", b, pages, pw));
      await writeFile(target, bytes);
      useToasts.getState().push({ kind: "info", text: fr.pdf.extracted(baseName(target)) });
    } catch (e) {
      reportError(e, fr.pdf.operationFailed);
    }
  };

  return (
    <div className="pages-panel">
      <div className="pages-actions">
        <button type="button" title={fr.pdf.rotatePagesLeft} onClick={() => rotate(-90)}>
          ⟲
        </button>
        <button type="button" title={fr.pdf.rotatePagesRight} onClick={() => rotate(90)}>
          ⟳
        </button>
        <button type="button" title={fr.pdf.deletePages} onClick={() => void remove()}>
          🗑
        </button>
        <button type="button" title={fr.pdf.insertBlank} onClick={insertBlank}>
          ＋
        </button>
        <button type="button" title={fr.pdf.merge} onClick={() => void merge()}>
          ⧉
        </button>
        <button type="button" title={fr.pdf.extract} onClick={() => void extract()}>
          ⇪
        </button>
      </div>
      <p className="muted small pad">{fr.pdf.pagesHint}</p>
      <ThumbnailList
        pdf={pdf}
        currentPage={current}
        rotation={rotation}
        revision={revision}
        selection={selection}
        onGo={(n, e) => {
          if (e?.ctrlKey || e?.shiftKey) {
            setSelection((s) => {
              const next = new Set(s);
              if (next.has(n)) next.delete(n);
              else next.add(n);
              return next;
            });
            return;
          }
          setSelection(new Set());
          onGo(n);
        }}
        onDragStart={(n, e) => {
          e.dataTransfer.setData("application/x-liseuse-page", String(n));
          e.dataTransfer.effectAllowed = "move";
        }}
        onDrop={(n, e) => {
          e.preventDefault();
          const from = Number(e.dataTransfer.getData("application/x-liseuse-page"));
          if (!from || from === n) return;
          const order = moveOrder(pdf.numPages, from, n);
          void run(async (b, pw) => (await mupdf("reorderPages", b, order, pw)).bytes);
        }}
      />
    </div>
  );
}
