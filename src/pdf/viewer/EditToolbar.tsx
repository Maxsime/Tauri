import { useState } from "react";
import { pdfjsLib } from "./pdfjs";
import { fr } from "../../strings/fr";
import type { PdfController } from "./controller";

const T = pdfjsLib.AnnotationEditorType;
const P = pdfjsLib.AnnotationEditorParamsType;

// PDF-10: PDF.js native editors. Comments and signatures go through MuPDF
// (see PROGRESS.md decisions): their PDF.js managers are not exported.
const TOOLS: Array<{ mode: number; label: string; icon: string }> = [
  { mode: T.NONE, label: fr.pdf.toolSelect, icon: "↖" },
  { mode: T.FREETEXT, label: fr.pdf.toolText, icon: "T" },
  { mode: T.INK, label: fr.pdf.toolInk, icon: "✎" },
  { mode: T.HIGHLIGHT, label: fr.pdf.toolHighlight, icon: "▌" },
];

const DEFAULTS = {
  [T.FREETEXT]: { color: "#000000", size: 12 },
  [T.INK]: { color: "#d0021b", size: 2 },
  [T.HIGHLIGHT]: { color: "#ffff98", size: 12 },
} as Record<number, { color: string; size: number }>;

export interface EditToolbarProps {
  ctrl: PdfController;
  mode: number;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  children?: React.ReactNode;
}

export function EditToolbar(props: EditToolbarProps) {
  const { ctrl, mode, dirty, onSave, children } = props;
  const [params, setParams] = useState(DEFAULTS);
  const current = params[mode];

  const setColor = (color: string) => {
    setParams((p) => ({ ...p, [mode]: { ...p[mode]!, color } }));
    const type =
      mode === T.FREETEXT ? P.FREETEXT_COLOR : mode === T.INK ? P.INK_COLOR : P.HIGHLIGHT_COLOR;
    ctrl.setEditorParam(type, color);
  };
  const setSize = (size: number) => {
    setParams((p) => ({ ...p, [mode]: { ...p[mode]!, size } }));
    const type =
      mode === T.FREETEXT
        ? P.FREETEXT_SIZE
        : mode === T.INK
          ? P.INK_THICKNESS
          : P.HIGHLIGHT_THICKNESS;
    ctrl.setEditorParam(type, size);
  };
  const choose = (m: number) => {
    ctrl.setEditorMode(m);
    const d = params[m];
    if (!d) return;
    // Apply remembered parameters to the newly chosen tool.
    queueMicrotask(() => {
      if (m === T.FREETEXT) {
        ctrl.setEditorParam(P.FREETEXT_COLOR, d.color);
        ctrl.setEditorParam(P.FREETEXT_SIZE, d.size);
      } else if (m === T.INK) {
        ctrl.setEditorParam(P.INK_COLOR, d.color);
        ctrl.setEditorParam(P.INK_THICKNESS, d.size);
      } else if (m === T.HIGHLIGHT) {
        ctrl.setEditorParam(P.HIGHLIGHT_COLOR, d.color);
        ctrl.setEditorParam(P.HIGHLIGHT_THICKNESS, d.size);
      }
    });
  };

  return (
    <div className="pdf-toolbar pdf-edit-toolbar">
      <span className="group" role="radiogroup">
        {TOOLS.map((t) => (
          <button
            key={t.mode}
            type="button"
            role="radio"
            aria-checked={mode === t.mode}
            className={mode === t.mode ? "pressed" : ""}
            title={t.label}
            aria-label={t.label}
            onClick={() => choose(t.mode)}
          >
            {t.icon}
          </button>
        ))}
        <button
          type="button"
          className={mode === T.STAMP ? "pressed" : ""}
          title={fr.pdf.toolImage}
          aria-label={fr.pdf.toolImage}
          onClick={() => ctrl.addImage()}
        >
          🖼
        </button>
      </span>
      {current && (
        <span className="group">
          <input
            type="color"
            aria-label={fr.pdf.color}
            title={fr.pdf.color}
            value={current.color}
            onChange={(e) => setColor(e.target.value)}
          />
          <label title={mode === T.FREETEXT ? fr.pdf.fontSize : fr.pdf.thickness}>
            <input
              type="number"
              min={mode === T.FREETEXT ? 5 : 1}
              max={mode === T.FREETEXT ? 100 : mode === T.INK ? 20 : 24}
              value={current.size}
              aria-label={mode === T.FREETEXT ? fr.pdf.fontSize : fr.pdf.thickness}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v > 0) setSize(v);
              }}
            />
          </label>
        </span>
      )}
      <span className="group">
        <button
          type="button"
          title={fr.pdf.undo}
          aria-label={fr.pdf.undo}
          disabled={!props.canUndo}
          onClick={props.onUndo}
        >
          ↶
        </button>
        <button
          type="button"
          title={fr.pdf.redo}
          aria-label={fr.pdf.redo}
          disabled={!props.canRedo}
          onClick={props.onRedo}
        >
          ↷
        </button>
        <button
          type="button"
          title={fr.pdf.deleteSelection}
          aria-label={fr.pdf.deleteSelection}
          onClick={() => ctrl.editingAction("delete")}
        >
          🗑
        </button>
      </span>
      {children}
      <button
        type="button"
        className={dirty ? "primary" : ""}
        disabled={!dirty}
        title={fr.pdf.save}
        aria-label={fr.pdf.save}
        onClick={onSave}
      >
        💾
      </button>
    </div>
  );
}
