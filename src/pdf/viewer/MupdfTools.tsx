import { useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { fr } from "../../strings/fr";
import { reportError } from "../../io/errors";
import { useToasts } from "../../store/toasts";
import { prompt } from "../../shell/Prompt";
import { mupdf } from "../mupdf/client";
import type { NewAnnotation, PdfRect, Rgb } from "../mupdf/ops";
import type { PdfSession } from "../session";
import { SignaturePad } from "../panels/SignaturePad";
import type { PdfController } from "./controller";
import { normRect, pickOnPage, selectionRects } from "./interaction";

// MuPDF-backed tools: markup on selection, shapes, notes (PDF-12),
// signature (PDF-15), redaction (PDF-16), text retouch (PDF-17).

type Tool = "rect" | "ellipse" | "line" | "arrow" | "note" | "redact" | "retouch" | "signature";

function hexToRgb(h: string): Rgb {
  const n = Number.parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function MupdfTools({
  ctrl,
  session,
  container,
  confirmRewrite,
}: {
  ctrl: PdfController;
  session: PdfSession;
  container: HTMLElement;
  confirmRewrite: () => Promise<boolean>;
}) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [color, setColor] = useState("#d0021b");
  const [width, setWidth] = useState(2);
  const [signature, setSignature] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const fail = (e: unknown) => reportError(e, fr.pdf.operationFailed);
  const hint = (text: string) => useToasts.getState().push({ kind: "info", text });

  const add = (spec: NewAnnotation) =>
    session.run(async (b, pw) => (await mupdf("addAnnotation", b, spec, pw)).bytes);

  const markup = (kind: "Underline" | "StrikeOut") => {
    const byPage = selectionRects(ctrl);
    if (byPage.size === 0) {
      useToasts.getState().push({ kind: "warning", text: fr.pdf.noSelection });
      return;
    }
    window.getSelection()?.removeAllRanges();
    void (async () => {
      for (const [page, quads] of byPage) {
        await add({ kind, page, quads, color: hexToRgb(color) });
      }
    })().catch(fail);
  };

  /** Arms a picking tool; it stays active until Escape or another tool. */
  const arm = (t: Tool, payload?: Uint8Array) => {
    abort.current?.abort();
    if (tool === t && !payload) {
      setTool(null);
      return;
    }
    ctrl.setEditorMode(0);
    const ac = new AbortController();
    abort.current = ac;
    setTool(t);
    hint(
      t === "note"
        ? fr.pdf.clickHint
        : t === "redact"
          ? fr.pdf.redactHint
          : t === "retouch"
            ? fr.pdf.retouchHint
            : t === "signature"
              ? fr.pdf.signatureHint
              : fr.pdf.pickHint,
    );
    const shape = t === "note" ? "point" : t === "line" || t === "arrow" ? "line" : "rect";
    void (async () => {
      while (!ac.signal.aborted) {
        const picked = await pickOnPage(ctrl, container, shape, ac.signal);
        if (!picked) break;
        const { page, a, b } = picked;
        const rgb = hexToRgb(color);
        try {
          switch (t) {
            case "rect":
            case "ellipse":
              await add({
                kind: t === "rect" ? "Square" : "Circle",
                page,
                rect: normRect(a, b),
                color: rgb,
                width,
              });
              break;
            case "line":
            case "arrow":
              await add({
                kind: t === "line" ? "Line" : "Arrow",
                page,
                from: a,
                to: b,
                color: rgb,
                width,
              });
              break;
            case "note": {
              const contents = await prompt({
                title: fr.pdf.noteTitle,
                message: fr.pdf.noteMessage,
                multiline: true,
              });
              if (contents)
                await add({ kind: "Text", page, at: a, color: [1, 0.85, 0.2], contents });
              break;
            }
            case "redact":
              await add({ kind: "Redact", page, rect: normRect(a, b) });
              break;
            case "retouch":
              await retouch(page, normRect(a, b));
              ac.abort();
              break;
            case "signature":
              if (payload) {
                await session.run(
                  async (bytes, pw) =>
                    (await mupdf("addImageStamp", bytes, page, normRect(a, b), payload, pw)).bytes,
                );
              }
              ac.abort();
              break;
          }
        } catch (e) {
          fail(e);
        }
      }
      if (abort.current === ac) {
        abort.current = null;
        setTool(null);
      }
    })();
  };

  const retouch = async (page: number, rect: PdfRect) => {
    const sample = await session.query((b, pw) => mupdf("sampleText", b, page, rect, pw));
    if (!sample) {
      useToasts.getState().push({ kind: "warning", text: fr.pdf.retouchNoText });
      return;
    }
    const text = await prompt({
      title: fr.pdf.retouchTitle,
      message: fr.pdf.retouchMessage(sample.font, sample.size),
      initial: sample.text,
      multiline: true,
    });
    if (text === null) return;
    if (!(await confirmRewrite())) return;
    await session.run(
      async (b, pw) => (await mupdf("retouchText", b, page, rect, text, sample, pw)).bytes,
    );
  };

  const applyRedactions = async () => {
    try {
      const list = await session.query((b, pw) => mupdf("listAnnotations", b, pw));
      const n = list.filter((a) => a.type === "Redact").length;
      if (n === 0) {
        useToasts.getState().push({ kind: "warning", text: fr.pdf.noRedactions });
        return;
      }
      const ok = await ask(fr.pdf.applyRedactionsConfirm(n), {
        title: fr.pdf.redact,
        kind: "warning",
      });
      if (!ok || !(await confirmRewrite())) return;
      await session.run(async (b, pw) => (await mupdf("applyRedactions", b, pw)).bytes);
      useToasts.getState().push({ kind: "info", text: fr.pdf.redactionsApplied });
    } catch (e) {
      fail(e);
    }
  };

  const btn = (t: Tool, label: string, icon: string) => (
    <button
      type="button"
      className={tool === t ? "pressed" : ""}
      title={label}
      aria-label={label}
      aria-pressed={tool === t}
      onClick={() => arm(t)}
    >
      {icon}
    </button>
  );

  return (
    <>
      <span className="sep" />
      <span className="group">
        <button
          type="button"
          title={fr.pdf.toolUnderline}
          aria-label={fr.pdf.toolUnderline}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => markup("Underline")}
        >
          <u>S</u>
        </button>
        <button
          type="button"
          title={fr.pdf.toolStrike}
          aria-label={fr.pdf.toolStrike}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => markup("StrikeOut")}
        >
          <s>B</s>
        </button>
        {btn("rect", fr.pdf.toolRect, "▭")}
        {btn("ellipse", fr.pdf.toolEllipse, "◯")}
        {btn("line", fr.pdf.toolLine, "╱")}
        {btn("arrow", fr.pdf.toolArrow, "↗")}
        {btn("note", fr.pdf.toolNote, "🗨")}
        <input
          type="color"
          aria-label={fr.pdf.color}
          title={fr.pdf.color}
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
        <input
          type="number"
          min={1}
          max={20}
          value={width}
          aria-label={fr.pdf.thickness}
          title={fr.pdf.thickness}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (v > 0) setWidth(v);
          }}
        />
      </span>
      <span className="sep" />
      <span className="group">
        <button
          type="button"
          className={tool === "signature" ? "pressed" : ""}
          title={fr.pdf.signature}
          aria-label={fr.pdf.signature}
          onClick={() => setSignature(true)}
        >
          ✍
        </button>
        {btn("redact", fr.pdf.redact, "▇")}
        <button
          type="button"
          title={fr.pdf.applyRedactions}
          aria-label={fr.pdf.applyRedactions}
          onClick={() => void applyRedactions()}
        >
          ✔▇
        </button>
        {btn("retouch", fr.pdf.retouch, "✎T")}
      </span>
      {signature && (
        <SignaturePad
          onClose={() => setSignature(false)}
          onPlace={(png) => {
            setSignature(false);
            arm("signature", png);
          }}
        />
      )}
    </>
  );
}
