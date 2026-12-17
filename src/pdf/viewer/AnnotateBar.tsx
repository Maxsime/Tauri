import { useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { fr } from "../../strings/fr";
import { reportError } from "../../io/errors";
import { useSettings } from "../../store/settings";
import { useToasts } from "../../store/toasts";
import { prompt } from "../../shell/Prompt";
import { IconButton, Slider, Swatches } from "../../shell/ui";
import type { IconName } from "../../shell/icons";
import { mupdf } from "../mupdf/client";
import type { NewAnnotation, PdfRect, Rgb, TextMarkupKind } from "../mupdf/ops";
import type { PdfSession } from "../session";
import { SignaturePad } from "../panels/SignaturePad";
import { pdfjsLib } from "./pdfjs";
import type { PdfController } from "./controller";
import { normRect, pickOnPage, selectionRects } from "./interaction";
import { AnnotationMover, type MovableSelection } from "./AnnotationMover";

// The annotation toolbar (PDF-10, PDF-12, PDF-15…PDF-17): one tool at a time,
// one shared style (colour, size, opacity) remembered per tool.
// PDF.js draws free text, ink and the free highlighter; MuPDF does the rest.

const T = pdfjsLib.AnnotationEditorType;
const P = pdfjsLib.AnnotationEditorParamsType;

type ToolId =
  | "select"
  | "highlight"
  | "underline"
  | "strike"
  | "squiggly"
  | "text"
  | "ink"
  | "marker"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "note"
  | "signature"
  | "redact"
  | "retouch";

const MARKUP: Partial<Record<ToolId, TextMarkupKind>> = {
  highlight: "Highlight",
  underline: "Underline",
  strike: "StrikeOut",
  squiggly: "Squiggly",
};

const PDFJS_MODE: Partial<Record<ToolId, number>> = {
  text: T.FREETEXT,
  ink: T.INK,
  marker: T.INK,
};

interface Style {
  color: string;
  size: number;
  opacity: number;
}

const PALETTE = [
  { hex: "#fcc419", name: fr.pdf.colors.yellow },
  { hex: "#51cf66", name: fr.pdf.colors.green },
  { hex: "#339af0", name: fr.pdf.colors.blue },
  { hex: "#f06595", name: fr.pdf.colors.pink },
  { hex: "#ff922b", name: fr.pdf.colors.orange },
  { hex: "#e03131", name: fr.pdf.colors.red },
  { hex: "#7950f2", name: fr.pdf.colors.purple },
  { hex: "#212529", name: fr.pdf.colors.black },
];

function defaults(highlightOpacity: number): Partial<Record<ToolId, Style>> {
  return {
    highlight: { color: "#fcc419", size: 0, opacity: highlightOpacity },
    underline: { color: "#e03131", size: 0, opacity: 1 },
    strike: { color: "#e03131", size: 0, opacity: 1 },
    squiggly: { color: "#339af0", size: 0, opacity: 1 },
    text: { color: "#212529", size: 14, opacity: 1 },
    ink: { color: "#339af0", size: 2, opacity: 1 },
    marker: { color: "#fcc419", size: 16, opacity: highlightOpacity },
    rect: { color: "#e03131", size: 2, opacity: 1 },
    ellipse: { color: "#e03131", size: 2, opacity: 1 },
    line: { color: "#e03131", size: 2, opacity: 1 },
    arrow: { color: "#e03131", size: 2, opacity: 1 },
    note: { color: "#fcc419", size: 0, opacity: 1 },
  };
}

const SIZE_RANGE: Partial<Record<ToolId, [number, number, string]>> = {
  text: [8, 48, fr.pdf.fontSize],
  ink: [1, 12, fr.pdf.thickness],
  marker: [6, 32, fr.pdf.thickness],
  rect: [1, 12, fr.pdf.thickness],
  ellipse: [1, 12, fr.pdf.thickness],
  line: [1, 12, fr.pdf.thickness],
  arrow: [1, 12, fr.pdf.thickness],
};

const HAS_OPACITY = new Set<ToolId>(["highlight", "marker"]);

function hexToRgb(h: string): Rgb {
  const n = Number.parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export interface AnnotateBarProps {
  ctrl: PdfController;
  session: PdfSession;
  container: HTMLElement;
  /** Current PDF.js editor mode, reported by the viewer. */
  editorMode: number;
  confirmRewrite: () => Promise<boolean>;
}

export function AnnotateBar({
  ctrl,
  session,
  container,
  editorMode,
  confirmRewrite,
}: AnnotateBarProps) {
  const settings = useSettings();
  const [tool, setTool] = useState<ToolId>("select");
  const [styles, setStyles] = useState(() => defaults(useSettings.getState().highlightOpacity));
  // Armed tools read the style when they act, not when they were armed.
  const stylesRef = useRef(styles);
  const [signature, setSignature] = useState(false);
  // Signature, image or shape selected for moving and resizing.
  const [moving, setMoving] = useState<MovableSelection | null>(null);
  const abort = useRef<AbortController | null>(null);
  const author = settings.annotationAuthor.trim() || undefined;

  useEffect(() => () => abort.current?.abort(), []);

  // A PDF.js tool counts as active only while PDF.js is in its mode
  // (Escape or a click elsewhere leaves it).
  const pdfjsMode = PDFJS_MODE[tool];
  const shown: ToolId = pdfjsMode !== undefined && editorMode !== pdfjsMode ? "select" : tool;
  const style = styles[shown];

  const fail = (e: unknown) => reportError(e, fr.pdf.operationFailed);
  const hint = (text: string) => useToasts.getState().push({ kind: "info", text });

  const add = (spec: NewAnnotation) =>
    session.run(async (b, pw) => (await mupdf("addAnnotation", b, { ...spec, author }, pw)).bytes);

  /** Applies a text markup tool to the current selection, if any. */
  const applyMarkup = async (t: ToolId): Promise<boolean> => {
    const kind = MARKUP[t];
    const st = stylesRef.current[t];
    if (!kind || !st) return false;
    const byPage = selectionRects(ctrl);
    if (byPage.size === 0) return false;
    window.getSelection()?.removeAllRanges();
    for (const [page, rects] of byPage) {
      await session.run(
        async (b, pw) =>
          (
            await mupdf(
              "addTextMarkup",
              b,
              {
                kind,
                page,
                rects,
                color: hexToRgb(st.color),
                opacity: st.opacity,
                rounded: useSettings.getState().highlightRounded,
                author,
              },
              pw,
            )
          ).bytes,
      );
    }
    return true;
  };

  const pdfjsParams = (t: ToolId, st: Style) => {
    if (t === "text") {
      ctrl.setEditorParam(P.FREETEXT_COLOR, st.color);
      ctrl.setEditorParam(P.FREETEXT_SIZE, st.size);
    } else if (t === "ink" || t === "marker") {
      ctrl.setEditorParam(P.INK_COLOR, st.color);
      ctrl.setEditorParam(P.INK_THICKNESS, st.size);
      ctrl.setEditorParam(P.INK_OPACITY, st.opacity);
    }
  };

  const updateStyle = (patch: Partial<Style>) => {
    const t = shown;
    const next = { ...(styles[t] ?? { color: "#000000", size: 2, opacity: 1 }), ...patch };
    stylesRef.current = { ...stylesRef.current, [t]: next };
    setStyles(stylesRef.current);
    if (PDFJS_MODE[t] !== undefined) pdfjsParams(t, next);
  };

  const stop = () => {
    abort.current?.abort();
    abort.current = null;
  };

  const choose = (t: ToolId) => {
    // Clicking the active tool again returns to selection.
    const next = t === shown && t !== "select" ? "select" : t;
    stop();
    setMoving(null);
    setTool(next);
    const mode = PDFJS_MODE[next];
    ctrl.setEditorMode(mode ?? T.NONE);
    if (mode !== undefined) {
      const st = styles[next];
      if (st) queueMicrotask(() => pdfjsParams(next, st));
      return;
    }
    if (MARKUP[next]) armMarkup(next);
    else if (next !== "select" && next !== "signature") armPick(next);
  };

  /** Markup tools stay armed: every selection made is annotated on release. */
  const armMarkup = (t: ToolId) => {
    const ac = new AbortController();
    abort.current = ac;
    const run = () => {
      if (ac.signal.aborted) return;
      applyMarkup(t).catch(fail);
    };
    void applyMarkup(t)
      .then((done) => {
        if (!done) hint(fr.pdf.markupHint);
      })
      .catch(fail);
    container.addEventListener("pointerup", () => setTimeout(run, 0), { signal: ac.signal });
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          stop();
          setTool("select");
        }
      },
      { signal: ac.signal },
    );
  };

  /** Region tools: they stay active until Escape or another tool. */
  const armPick = (t: ToolId, payload?: Uint8Array) => {
    const ac = new AbortController();
    abort.current = ac;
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
        const st = stylesRef.current[t];
        const rgb = hexToRgb(st?.color ?? "#e03131");
        const width = st?.size ?? 2;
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
              if (contents) await add({ kind: "Text", page, at: a, color: rgb, contents });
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
                const rect = normRect(a, b);
                let ref = 0;
                await session.run(async (bytes, pw) => {
                  const r = await mupdf("addImageStamp", bytes, page, rect, payload, pw);
                  ref = r.ref;
                  return r.bytes;
                });
                // Selected straight away so it can be moved and resized.
                setMoving({ page, ref, type: "Stamp", rect });
                hint(fr.pdf.moverHint);
              }
              ac.abort();
              break;
            default:
              break;
          }
        } catch (e) {
          fail(e);
        }
      }
      if (abort.current === ac) {
        abort.current = null;
        setTool("select");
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

  const btn = (t: ToolId, icon: IconName, label: string) => (
    <IconButton
      icon={icon}
      label={label}
      role="radio"
      pressed={shown === t}
      keepSelection={!!MARKUP[t]}
      onClick={() => choose(t)}
    />
  );

  const range = SIZE_RANGE[shown];

  return (
    <div className="toolbar annotate-bar" role="toolbar" aria-label={fr.pdf.annotate}>
      <span className="group" role="radiogroup" aria-label={fr.pdf.annotate}>
        {btn("select", "cursor", fr.pdf.toolSelect)}
      </span>
      <span className="sep" />
      <span className="group" aria-label={fr.pdf.groupText}>
        {btn("highlight", "highlight", fr.pdf.toolHighlightText)}
        {btn("underline", "underline", fr.pdf.toolUnderline)}
        {btn("squiggly", "squiggly", fr.pdf.toolSquiggly)}
        {btn("strike", "strike", fr.pdf.toolStrike)}
      </span>
      <span className="sep" />
      <span className="group" aria-label={fr.pdf.groupDraw}>
        {btn("text", "text", fr.pdf.toolText)}
        {btn("ink", "pen", fr.pdf.toolInk)}
        {btn("marker", "marker", fr.pdf.toolMarker)}
        {btn("rect", "square", fr.pdf.toolRect)}
        {btn("ellipse", "ellipse", fr.pdf.toolEllipse)}
        {btn("line", "line", fr.pdf.toolLine)}
        {btn("arrow", "arrow", fr.pdf.toolArrow)}
        {btn("note", "note", fr.pdf.toolNote)}
      </span>
      <span className="sep" />
      <span className="group" aria-label={fr.pdf.groupInsert}>
        <IconButton
          icon="image"
          label={fr.pdf.toolImage}
          onClick={() => {
            stop();
            setTool("select");
            ctrl.addImage();
          }}
        />
        <IconButton
          icon="signature"
          label={fr.pdf.signature}
          pressed={shown === "signature"}
          onClick={() => {
            stop();
            ctrl.setEditorMode(T.NONE);
            setSignature(true);
          }}
        />
      </span>
      <span className="sep" />
      <span className="group" aria-label={fr.pdf.groupProtect}>
        {btn("redact", "redact", fr.pdf.redact)}
        <IconButton
          icon="redactApply"
          label={fr.pdf.applyRedactions}
          onClick={() => void applyRedactions()}
        />
        {btn("retouch", "retouch", fr.pdf.retouch)}
      </span>
      {style && (
        <>
          <span className="sep" />
          <span className="group style-group">
            <Swatches
              colors={PALETTE}
              value={style.color}
              label={fr.pdf.color}
              customLabel={fr.pdf.customColor}
              onChange={(color) => updateStyle({ color })}
            />
            {range && (
              <Slider
                label={range[2]}
                value={style.size}
                min={range[0]}
                max={range[1]}
                format={(v) => `${v} pt`}
                onChange={(size) => updateStyle({ size })}
              />
            )}
            {HAS_OPACITY.has(shown) && (
              <Slider
                label={fr.pdf.opacity}
                value={Math.round(style.opacity * 100)}
                min={10}
                max={100}
                step={5}
                format={(v) => `${v} %`}
                onChange={(v) => updateStyle({ opacity: v / 100 })}
              />
            )}
          </span>
        </>
      )}
      {moving && shown === "select" && (
        <IconButton
          icon="trash"
          label={fr.pdf.deleteSelection}
          onClick={() => {
            const m = moving;
            setMoving(null);
            session
              .run(async (b, pw) => (await mupdf("deleteAnnotation", b, m.page, m.ref, pw)).bytes)
              .catch(fail);
          }}
        />
      )}
      {shown === "select" && (
        <AnnotationMover
          ctrl={ctrl}
          session={session}
          container={container}
          selection={moving}
          onSelect={setMoving}
        />
      )}
      {editorMode > 0 && (
        <IconButton
          icon="trash"
          label={fr.pdf.deleteSelection}
          onClick={() => ctrl.editingAction("delete")}
        />
      )}
      {signature && (
        <SignaturePad
          onClose={() => setSignature(false)}
          onPlace={(png) => {
            setSignature(false);
            stop();
            setTool("signature");
            armPick("signature", png);
          }}
        />
      )}
    </div>
  );
}
