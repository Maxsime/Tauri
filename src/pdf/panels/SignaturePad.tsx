import { useEffect, useRef, useState } from "react";
import { fr } from "../../strings/fr";
import { loadStore, saveStore } from "../../io/fs";
import { reportError } from "../../io/errors";
import { useToasts } from "../../store/toasts";

// PDF-15: visual signatures (no certificate), drawn or imported, stored
// locally as PNG data URLs in the app data directory and reusable.

const STORE_KEY = "signatures";
const MAX_SIGNATURES = 8;

async function loadSignatures(): Promise<string[]> {
  const v = await loadStore<unknown>(STORE_KEY);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export function dataUrlToBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(",") + 1);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Converts any image file to a PNG data URL with transparent white. */
async function imageFileToPng(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1200 / bmp.width);
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("canvas 2d context unavailable");
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    bmp.close();
  }
}

export function SignaturePad({
  onPlace,
  onClose,
}: {
  onPlace: (png: Uint8Array) => void;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [empty, setEmpty] = useState(true);
  const drawing = useRef(false);

  useEffect(() => {
    loadSignatures()
      .then(setSaved)
      .catch((e: unknown) => reportError(e));
  }, []);

  const persist = (list: string[]) => {
    setSaved(list);
    saveStore(STORE_KEY, list).catch((e: unknown) => reportError(e));
  };

  const ctx = () => canvas.current?.getContext("2d") ?? null;

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const c = e.currentTarget;
    return [
      ((e.clientX - r.left) * c.width) / r.width,
      ((e.clientY - r.top) * c.height) / r.height,
    ] as const;
  };

  const clear = () => {
    const c = canvas.current;
    ctx()?.clearRect(0, 0, c?.width ?? 0, c?.height ?? 0);
    setEmpty(true);
  };

  /** Crops the drawing to its ink and returns it as a PNG data URL. */
  const cropped = (): string | null => {
    const c = canvas.current;
    const g = ctx();
    if (!c || !g) return null;
    const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
    let x0 = width;
    let y0 = height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if ((data[(y * width + x) * 4 + 3] ?? 0) > 0) {
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
          if (x > x1) x1 = x;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return null;
    const pad = 6;
    x0 = Math.max(0, x0 - pad);
    y0 = Math.max(0, y0 - pad);
    x1 = Math.min(width - 1, x1 + pad);
    y1 = Math.min(height - 1, y1 + pad);
    const out = document.createElement("canvas");
    out.width = x1 - x0 + 1;
    out.height = y1 - y0 + 1;
    out.getContext("2d")?.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  };

  const place = (url: string) => onPlace(dataUrlToBytes(url));

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal signature-modal"
        role="dialog"
        aria-modal="true"
        aria-label={fr.pdf.signatureTitle}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <h2>{fr.pdf.signatureTitle}</h2>
        {saved.length > 0 && (
          <>
            <p>{fr.pdf.signatureSaved}</p>
            <div className="signature-list">
              {saved.map((url, i) => (
                <div key={i} className="signature-item">
                  <img src={url} alt="" />
                  <button type="button" className="primary" onClick={() => place(url)}>
                    {fr.pdf.signaturePlace}
                  </button>
                  <button type="button" onClick={() => persist(saved.filter((_, k) => k !== i))}>
                    {fr.pdf.signatureDelete}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        <p>{fr.pdf.signatureDraw}</p>
        <canvas
          ref={canvas}
          className="signature-canvas"
          width={900}
          height={300}
          onPointerDown={(e) => {
            const g = ctx();
            if (!g) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.current = true;
            const [x, y] = pos(e);
            g.lineWidth = 4 * (e.pressure > 0 && e.pointerType === "pen" ? e.pressure * 1.6 : 1);
            g.lineCap = "round";
            g.lineJoin = "round";
            g.strokeStyle = "#0b1f4b";
            g.beginPath();
            g.moveTo(x, y);
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            const g = ctx();
            if (!g) return;
            const [x, y] = pos(e);
            if (e.pointerType === "pen" && e.pressure > 0) g.lineWidth = 2 + e.pressure * 5;
            g.lineTo(x, y);
            g.stroke();
            setEmpty(false);
          }}
          onPointerUp={() => {
            drawing.current = false;
          }}
        />
        <div className="modal-buttons">
          <button type="button" onClick={clear}>
            {fr.pdf.signatureClear}
          </button>
          <label className="button-like">
            {fr.pdf.signatureImport}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                imageFileToPng(f)
                  .then((url) => {
                    persist([url, ...saved].slice(0, MAX_SIGNATURES));
                    place(url);
                  })
                  .catch((err: unknown) => reportError(err));
              }}
            />
          </label>
          <span className="spacer" />
          <button type="button" onClick={onClose}>
            {fr.dialogs.cancel}
          </button>
          <button
            type="button"
            className="primary"
            disabled={empty}
            onClick={() => {
              const url = cropped();
              if (!url) {
                useToasts.getState().push({ kind: "warning", text: fr.pdf.signatureEmpty });
                return;
              }
              persist([url, ...saved].slice(0, MAX_SIGNATURES));
              place(url);
            }}
          >
            {fr.pdf.signatureSave}
          </button>
        </div>
      </div>
    </div>
  );
}
