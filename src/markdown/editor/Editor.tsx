import { useEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";

// MD-13: CodeMirror 6, colours taken from the app's CSS variables so it follows
// the theme without an extra theme package.
const appTheme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "var(--bg)", color: "var(--fg)" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.5" },
  ".cm-gutters": {
    backgroundColor: "var(--bg-alt)",
    color: "var(--fg-muted)",
    borderRight: "1px solid var(--border)",
  },
  ".cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--accent) 6%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--bg-hover)" },
  ".cm-cursor": { borderLeftColor: "var(--fg)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in srgb, var(--accent) 30%, transparent) !important",
  },
  ".cm-panels": { backgroundColor: "var(--bg-alt)", color: "var(--fg)" },
  ".cm-searchMatch": { backgroundColor: "#ffe08a66" },
});

export interface EditorProps {
  /** Initial text; later changes of this prop replace the document (reload). */
  value: string;
  onChange: (text: string) => void;
  /** Reports the first visible source line (1-based) on scroll. */
  onTopLine: (line: number) => void;
  onCursorLine: (line: number) => void;
  viewRef: React.MutableRefObject<EditorView | null>;
}

export function Editor({ value, onChange, onTopLine, onCursorLine, viewRef }: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onChange, onTopLine, onCursorLine });
  useEffect(() => {
    callbacks.current = { onChange, onTopLine, onCursorLine };
  });

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          markdown(),
          EditorView.lineWrapping,
          appTheme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) callbacks.current.onChange(u.state.doc.toString());
            if (u.selectionSet || u.docChanged) {
              const line = u.state.doc.lineAt(u.state.selection.main.head).number;
              callbacks.current.onCursorLine(line);
            }
          }),
          EditorView.domEventHandlers({
            scroll: (_e, v) => {
              const block = v.lineBlockAtHeight(v.scrollDOM.scrollTop);
              callbacks.current.onTopLine(v.state.doc.lineAt(block.from).number);
            },
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The view is created once; `value` updates are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // External reload: replace the document only if it differs.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || view.state.doc.toString() === value) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, [value, viewRef]);

  return <div className="md-editor" ref={host} />;
}

/** Scrolls the editor so `line` is at the top. */
export function scrollEditorToLine(view: EditorView, line: number): void {
  const l = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines)));
  const block = view.lineBlockAt(l.from);
  view.scrollDOM.scrollTop = block.top;
}
