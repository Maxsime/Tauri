import { useEffect, useState } from "react";
import { IconButton } from "../../shell/ui";
import { fr } from "../../strings/fr";
import { reportError } from "../../io/errors";
import { prompt } from "../../shell/Prompt";
import { mupdf } from "../mupdf/client";
import type { AnnotationInfo, Rgb } from "../mupdf/ops";
import type { PdfSession } from "../session";
import type { PdfController } from "../viewer/controller";

// PDF-13: every annotation of the document, with go to, edit and delete.

function toHex(c: Rgb | null): string {
  if (!c) return "#000000";
  return `#${c
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function fromHex(h: string): Rgb {
  const n = Number.parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function AnnotationsPanel({
  ctrl,
  session,
  revision,
}: {
  ctrl: PdfController;
  session: PdfSession;
  revision: number;
}) {
  const [items, setItems] = useState<AnnotationInfo[] | null>(null);

  useEffect(() => {
    let alive = true;
    const bytes = ctrl.bytes;
    if (!bytes) return;
    mupdf("listAnnotations", bytes, ctrl.password)
      .then((list) => alive && setItems(list))
      .catch((e: unknown) => reportError(e, fr.pdf.operationFailed));
    return () => {
      alive = false;
    };
  }, [ctrl, revision]);

  const run = (fn: Parameters<PdfSession["run"]>[0]) =>
    session.run(fn).catch((e: unknown) => reportError(e, fr.pdf.operationFailed));

  if (items === null) return null;
  return (
    <div className="annot-panel">
      <p className="muted pad small">{fr.pdf.pendingAnnotations}</p>
      {items.length === 0 && <p className="muted pad">{fr.pdf.noAnnotations}</p>}
      <ul>
        {items.map((a) => (
          <li key={`${a.page}-${a.ref}`}>
            <div className="annot-head">
              <input
                type="color"
                className="annot-color"
                aria-label={fr.pdf.color}
                value={toHex(a.color)}
                onChange={(e) => {
                  const color = fromHex(e.target.value);
                  void run(
                    async (b, pw) =>
                      (await mupdf("updateAnnotation", b, a.page, a.ref, { color }, pw)).bytes,
                  );
                }}
              />
              <strong>{fr.pdf.annotationType[a.type] ?? a.type}</strong>
              <span className="annot-page">{fr.pdf.pageOf(a.page + 1)}</span>
            </div>
            {a.contents && <div className="annot-contents">{a.contents}</div>}
            {(a.author || a.modified) && (
              <div className="muted small">
                {a.author}
                {a.author && a.modified ? " · " : ""}
                {a.modified ? new Date(a.modified).toLocaleString("fr-FR") : ""}
              </div>
            )}
            <div className="annot-actions">
              <IconButton
                icon="eye"
                label={fr.pdf.goTo}
                text={fr.pdf.goTo}
                onClick={() => ctrl.scrollToPoint(a.page, a.rect[0], a.rect[3])}
              />
              <IconButton
                icon="edit"
                label={fr.pdf.edit}
                onClick={() =>
                  void prompt({
                    title: fr.pdf.editTitle,
                    message: fr.pdf.editMessage,
                    initial: a.contents,
                    multiline: true,
                  }).then((contents) => {
                    if (contents === null) return;
                    return run(
                      async (b, pw) =>
                        (await mupdf("updateAnnotation", b, a.page, a.ref, { contents }, pw)).bytes,
                    );
                  })
                }
              />
              <IconButton
                icon="trash"
                label={fr.pdf.delete}
                onClick={() =>
                  void run(
                    async (b, pw) => (await mupdf("deleteAnnotation", b, a.page, a.ref, pw)).bytes,
                  )
                }
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
