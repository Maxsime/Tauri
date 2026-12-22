import * as mupdf from "mupdf";

// MuPDF operations on whole documents (PDF-12…PDF-18, P6, P7). Each call
// opens the bytes, applies one operation, saves and frees every MuPDF object
// (CLAUDE.md: explicit release). Runs in a worker in the app and directly in
// unit tests.

export type Point = [number, number];
/** Rectangle in PDF user space: [x0, y0, x1, y1], origin bottom-left. */
export type PdfRect = [number, number, number, number];
export type Rgb = [number, number, number];

export type ShapeKind = "Square" | "Circle" | "Line" | "Arrow";
export type MarkupKind = "Underline" | "StrikeOut" | "Highlight";
export type TextMarkupKind = MarkupKind | "Squiggly";

/** PDF-12: markup on a text selection, drawn with Liseuse's own appearance. */
export interface TextMarkup {
  kind: TextMarkupKind;
  author?: string;
  page: number;
  /** Selection rectangles, PDF space; snapped to the glyphs they cover. */
  rects: PdfRect[];
  color: Rgb;
  /** 0…1; highlights are also multiplied with the page, never opaque. */
  opacity: number;
  /** Rounded highlight ends (default true). */
  rounded?: boolean;
  contents?: string;
}

export type NewAnnotation = (
  | { kind: MarkupKind; page: number; quads: PdfRect[]; color: Rgb; contents?: string }
  | { kind: "Square" | "Circle"; page: number; rect: PdfRect; color: Rgb; width: number }
  | { kind: "Line" | "Arrow"; page: number; from: Point; to: Point; color: Rgb; width: number }
  | { kind: "Text"; page: number; at: Point; color: Rgb; contents: string }
  | { kind: "Redact"; page: number; rect: PdfRect }
) & { author?: string };

export interface AnnotationInfo {
  page: number;
  /** Indirect object number, stable across saves: identifies the annotation. */
  ref: number;
  type: string;
  contents: string;
  author: string;
  modified: string | null;
  color: Rgb | null;
  rect: PdfRect;
}

export interface SaveOptions {
  /** Full rewrite (garbage collection, compression) instead of incremental. */
  rewrite?: boolean;
  /** Burn annotations into page content (PDF-18). */
  flatten?: boolean;
}

export interface OpResult {
  bytes: Uint8Array;
  incremental: boolean;
}

const DEFAULT_AUTHOR = "Liseuse";
/** Marks annotations whose appearance Liseuse draws itself. */
const STYLE_KEY = "LiseuseStyle";
const IGNORED = new Set(["Widget", "Link", "Popup"]);

// ---------------------------------------------------------------------------
// Helpers

function openDoc(bytes: Uint8Array, password?: string): mupdf.PDFDocument {
  const doc = new mupdf.PDFDocument(bytes);
  if (doc.needsPassword()) {
    if (!password || doc.authenticatePassword(password) === 0) {
      doc.destroy();
      throw new Error("mupdf: password required or wrong");
    }
  }
  return doc;
}

type Mat = [number, number, number, number, number, number];

function apply(m: Mat, [x, y]: Point): Point {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function invert(m: Mat): Mat {
  return mupdf.Matrix.invert(m) as Mat;
}

/** PDF user space → MuPDF page space (top-left origin, rotation applied). */
function toFitz(page: mupdf.PDFPage): (p: Point) => Point {
  const m = page.getTransform() as Mat;
  return (p) => apply(m, p);
}

function rectToFitz(page: mupdf.PDFPage, r: PdfRect): [number, number, number, number] {
  const f = toFitz(page);
  const a = f([r[0], r[1]]);
  const b = f([r[2], r[3]]);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

function rectToPdf(page: mupdf.PDFPage, r: number[]): PdfRect {
  const m = invert(page.getTransform() as Mat);
  const a = apply(m, [r[0] ?? 0, r[1] ?? 0]);
  const b = apply(m, [r[2] ?? 0, r[3] ?? 0]);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

/** Quad (8 numbers: ul, ur, ll, lr) from a PDF-space rectangle. */
function quadFromRect(page: mupdf.PDFPage, r: PdfRect): mupdf.Quad {
  const [x0, y0, x1, y1] = rectToFitz(page, r);
  return [x0, y0, x1, y0, x0, y1, x1, y1];
}

function refOf(annot: mupdf.PDFAnnotation): number {
  return annot.getObject().asIndirect();
}

function save(doc: mupdf.PDFDocument, opts: SaveOptions = {}): OpResult {
  if (opts.flatten) doc.bake(true, false);
  const incremental = !opts.rewrite && !opts.flatten && doc.canBeSavedIncrementally();
  const buf = doc.saveToBuffer(incremental ? "incremental" : "garbage=compact,compress");
  try {
    return { bytes: buf.asUint8Array().slice(), incremental };
  } finally {
    buf.destroy();
  }
}

function withDoc<T>(
  bytes: Uint8Array,
  password: string | undefined,
  fn: (doc: mupdf.PDFDocument) => T,
): T {
  const doc = openDoc(bytes, password);
  try {
    return fn(doc);
  } finally {
    doc.destroy();
  }
}

function withPage<T>(doc: mupdf.PDFDocument, index: number, fn: (p: mupdf.PDFPage) => T): T {
  const page = doc.loadPage(index);
  try {
    return fn(page);
  } finally {
    page.destroy();
  }
}

function findAnnotation(page: mupdf.PDFPage, ref: number): mupdf.PDFAnnotation {
  const a = page.getAnnotations().find((x) => refOf(x) === ref);
  if (!a) throw new Error(`mupdf: annotation ${ref} not found`);
  return a;
}

// ---------------------------------------------------------------------------
// Annotations (PDF-12, PDF-13)

export function listAnnotations(bytes: Uint8Array, password?: string): AnnotationInfo[] {
  return withDoc(bytes, password, (doc) => {
    const out: AnnotationInfo[] = [];
    const n = doc.countPages();
    for (let i = 0; i < n; i++) {
      withPage(doc, i, (page) => {
        for (const a of page.getAnnotations()) {
          const type = a.getType();
          if (IGNORED.has(type)) continue;
          const color = a.getColor();
          let modified: string | null;
          try {
            const d = a.getModificationDate();
            modified = d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
          } catch {
            modified = null; // no /M entry
          }
          out.push({
            page: i,
            ref: refOf(a),
            type,
            contents: a.getContents(),
            author: a.hasAuthor() ? a.getAuthor() : "",
            modified,
            color: color.length === 3 ? (color as Rgb) : null,
            rect: rectToPdf(page, a.getBounds()),
          });
        }
      });
    }
    return out;
  });
}

export function addAnnotation(
  bytes: Uint8Array,
  spec: NewAnnotation,
  password?: string,
): OpResult & { ref: number } {
  return withDoc(bytes, password, (doc) => {
    const ref = withPage(doc, spec.page, (page) => {
      const f = toFitz(page);
      const type = spec.kind === "Arrow" ? "Line" : spec.kind;
      const a = page.createAnnotation(type);
      a.setAuthor(spec.author || DEFAULT_AUTHOR);
      a.setModificationDate(new Date());
      switch (spec.kind) {
        case "Underline":
        case "StrikeOut":
        case "Highlight":
          a.setColor(spec.color);
          a.setQuadPoints(spec.quads.map((q) => quadFromRect(page, q)));
          if (spec.contents) a.setContents(spec.contents);
          break;
        case "Square":
        case "Circle":
          a.setColor(spec.color);
          a.setBorderWidth(spec.width);
          a.setRect(rectToFitz(page, spec.rect));
          break;
        case "Line":
        case "Arrow":
          a.setColor(spec.color);
          a.setBorderWidth(spec.width);
          a.setLine(f(spec.from), f(spec.to));
          if (spec.kind === "Arrow") a.setLineEndingStyles("None", "OpenArrow");
          break;
        case "Text": {
          const [x, y] = f(spec.at);
          a.setRect([x, y, x + 20, y + 20]);
          a.setColor(spec.color);
          a.setIcon("Comment");
          a.setContents(spec.contents);
          break;
        }
        case "Redact":
          a.setRect(rectToFitz(page, spec.rect));
          break;
      }
      a.update();
      return refOf(a);
    });
    return { ...save(doc), ref };
  });
}

// ---------------------------------------------------------------------------
// Text markup with a softer look: snapped to glyphs, gaps between lines,
// rounded translucent highlights, underlines clear of the descenders.

/** One horizontal run of selected glyphs, PDF space. */
interface Run {
  x0: number;
  x1: number;
  /** Baseline. */
  base: number;
  size: number;
}

/** Vertical extent of the stored quad, in font sizes from the baseline. */
const QUAD_BELOW = 0.24;
const QUAD_ABOVE = 0.8;

function insideAny(rects: PdfRect[], [x, y]: Point): boolean {
  const t = 1;
  return rects.some((r) => x >= r[0] - t && x <= r[2] + t && y >= r[1] - t && y <= r[3] + t);
}

/** Selected glyph runs; falls back to the raw rectangles on image-only pages. */
function selectedRuns(page: mupdf.PDFPage, rects: PdfRect[]): Run[] {
  const back = invert(page.getTransform() as Mat);
  const runs: Run[] = [];
  let cur: Run | null = null;
  const flush = () => {
    if (cur && cur.x1 > cur.x0) runs.push(cur);
    cur = null;
  };
  const st = page.toStructuredText("preserve-whitespace");
  try {
    st.walk({
      beginLine: flush,
      endLine: flush,
      onChar: (c, origin, _font, size, quad) => {
        const pts: Point[] = [0, 2, 4, 6].map((k) => apply(back, [quad[k] ?? 0, quad[k + 1] ?? 0]));
        const cx = pts.reduce((a, q) => a + q[0], 0) / 4;
        const cy = pts.reduce((a, q) => a + q[1], 0) / 4;
        if (!insideAny(rects, [cx, cy])) {
          flush();
          return;
        }
        const base = apply(back, origin)[1];
        const xs = pts.map((q) => q[0]);
        const blank = c.trim() === "";
        if (!cur || Math.abs(cur.base - base) > size * 0.3) {
          flush();
          if (blank) return;
          cur = { x0: Math.min(...xs), x1: Math.max(...xs), base, size };
          return;
        }
        if (blank) return; // spaces never extend a run's ends
        cur.x0 = Math.min(cur.x0, ...xs);
        cur.x1 = Math.max(cur.x1, ...xs);
        cur.size = Math.max(cur.size, size);
      },
    });
  } finally {
    st.destroy();
  }
  flush();
  if (runs.length > 0) return runs;
  return rects.map((r) => {
    const size = (r[3] - r[1]) / (QUAD_BELOW + QUAD_ABOVE);
    return { x0: r[0], x1: r[2], base: r[1] + QUAD_BELOW * size, size };
  });
}

function runQuadPdf(r: Run, kind: TextMarkupKind): PdfRect {
  const pad = kind === "Highlight" ? r.size * 0.12 : 0;
  return [r.x0 - pad, r.base - QUAD_BELOW * r.size, r.x1 + pad, r.base + QUAD_ABOVE * r.size];
}

function runFromQuad(q: PdfRect, kind: TextMarkupKind): Run {
  const size = (q[3] - q[1]) / (QUAD_BELOW + QUAD_ABOVE);
  const pad = kind === "Highlight" ? size * 0.12 : 0;
  return { x0: q[0] + pad, x1: q[2] - pad, base: q[1] + QUAD_BELOW * size, size };
}

const num = (n: number) => (Math.round(n * 100) / 100).toString();

function roundedRect(x0: number, y0: number, x1: number, y1: number, r: number): string {
  const k = 0.5523 * r;
  const p = (...v: number[]) => v.map(num).join(" ");
  return [
    `${p(x0 + r, y0)} m`,
    `${p(x1 - r, y0)} l`,
    `${p(x1 - r + k, y0, x1, y0 + r - k, x1, y0 + r)} c`,
    `${p(x1, y1 - r)} l`,
    `${p(x1, y1 - r + k, x1 - r + k, y1, x1 - r, y1)} c`,
    `${p(x0 + r, y1)} l`,
    `${p(x0 + r - k, y1, x0, y1 - r + k, x0, y1 - r)} c`,
    `${p(x0, y0 + r)} l`,
    `${p(x0, y0 + r - k, x0 + r - k, y0, x0 + r, y0)} c`,
    "h",
  ].join("\n");
}

function wave(x0: number, x1: number, y: number, amp: number, len: number): string {
  const parts = [`${num(x0)} ${num(y)} m`];
  let x = x0;
  let up = true;
  while (x < x1) {
    const nx = Math.min(x + len / 2, x1);
    const cy = y + (up ? amp : -amp) * 1.3;
    parts.push(`${num((x + nx) / 2)} ${num(cy)} ${num(nx)} ${num(y)} v`);
    x = nx;
    up = !up;
  }
  return parts.join("\n");
}

function markupKind(a: mupdf.PDFAnnotation): TextMarkupKind {
  const t = a.getType();
  return t === "Highlight" || t === "Underline" || t === "StrikeOut" || t === "Squiggly"
    ? t
    : "Highlight";
}

function isLiseuseStyled(a: mupdf.PDFAnnotation): boolean {
  return a.getObject().get(STYLE_KEY).isName();
}

/** Writes the annotation's appearance stream from its quads, colour, opacity. */
function drawMarkupAppearance(
  doc: mupdf.PDFDocument,
  page: mupdf.PDFPage,
  a: mupdf.PDFAnnotation,
): void {
  const kind = markupKind(a);
  const obj = a.getObject();
  const rounded = obj.get(STYLE_KEY).asName() !== "square";
  const back = invert(page.getTransform() as Mat);
  const quads = a.getQuadPoints().map((q) => {
    const pts: Point[] = [0, 2, 4, 6].map((k) => apply(back, [q[k] ?? 0, q[k + 1] ?? 0]));
    const xs = pts.map((v) => v[0]);
    const ys = pts.map((v) => v[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as PdfRect;
  });
  if (quads.length === 0) return;
  const color = a.getColor();
  const [r, g, b] = color.length === 3 ? color : [1, 0.9, 0.2];
  const opacity = a.getOpacity();
  const rgb = `${num(r ?? 0)} ${num(g ?? 0)} ${num(b ?? 0)}`;
  const ops: string[] = ["q", "/GS0 gs"];
  let bbox: PdfRect = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x0: number, y0: number, x1: number, y1: number) => {
    bbox = [
      Math.min(bbox[0], x0),
      Math.min(bbox[1], y0),
      Math.max(bbox[2], x1),
      Math.max(bbox[3], y1),
    ];
  };
  if (kind === "Highlight") {
    ops.push(`${rgb} rg`);
    for (const q of quads) {
      const rad = rounded ? Math.min((q[3] - q[1]) * 0.28, (q[2] - q[0]) / 2) : 0;
      ops.push(roundedRect(q[0], q[1], q[2], q[3], rad));
      grow(q[0], q[1], q[2], q[3]);
    }
    ops.push("f");
  } else {
    ops.push(`${rgb} RG`, "1 J", "1 j");
    for (const q of quads) {
      const run = runFromQuad(q, kind);
      const w = Math.max(0.6, run.size * 0.065);
      ops.push(`${num(w)} w`);
      if (kind === "Squiggly") {
        const y = run.base - run.size * 0.17;
        const amp = run.size * 0.05;
        ops.push(wave(run.x0, run.x1, y, amp, run.size * 0.32), "S");
        grow(run.x0 - w, y - amp * 2 - w, run.x1 + w, y + amp * 2 + w);
      } else {
        const y = kind === "Underline" ? run.base - run.size * 0.14 : run.base + run.size * 0.3;
        ops.push(`${num(run.x0)} ${num(y)} m`, `${num(run.x1)} ${num(y)} l`, "S");
        grow(run.x0 - w, y - w, run.x1 + w, y + w);
      }
    }
  }
  ops.push("Q");
  const gs = doc.newDictionary();
  gs.put("Type", doc.newName("ExtGState"));
  gs.put("ca", opacity);
  gs.put("CA", opacity);
  if (kind === "Highlight") gs.put("BM", doc.newName("Multiply"));
  const ext = doc.newDictionary();
  ext.put("GS0", gs);
  const res = doc.newDictionary();
  res.put("ExtGState", ext);
  // Content, BBox and Rect all in PDF user space, with an identity form matrix,
  // so viewers map the form onto the Rect without any scaling.
  a.setAppearance(null, null, [1, 0, 0, 1, 0, 0], bbox, res, ops.join("\n"));
  const rect = doc.newArray();
  for (const v of bbox) rect.push(v);
  obj.put("Rect", rect);
}

/** PDF-12: highlight, underline, strike-out or squiggly on selected text. */
export function addTextMarkup(
  bytes: Uint8Array,
  spec: TextMarkup,
  password?: string,
): OpResult & { ref: number } {
  return withDoc(bytes, password, (doc) => {
    const ref = withPage(doc, spec.page, (page) => {
      const runs = selectedRuns(page, spec.rects);
      const a = page.createAnnotation(spec.kind);
      a.setAuthor(spec.author || DEFAULT_AUTHOR);
      a.setModificationDate(new Date());
      a.setColor(spec.color);
      a.setOpacity(Math.min(1, Math.max(0.05, spec.opacity)));
      a.setQuadPoints(runs.map((r) => quadFromRect(page, runQuadPdf(r, spec.kind))));
      if (spec.contents) a.setContents(spec.contents);
      a.getObject().put(STYLE_KEY, doc.newName(spec.rounded === false ? "square" : "round"));
      a.update();
      drawMarkupAppearance(doc, page, a);
      return refOf(a);
    });
    return { ...save(doc), ref };
  });
}

export function updateAnnotation(
  bytes: Uint8Array,
  page: number,
  ref: number,
  changes: { contents?: string; color?: Rgb },
  password?: string,
): OpResult {
  return withDoc(bytes, password, (doc) => {
    withPage(doc, page, (p) => {
      const a = findAnnotation(p, ref);
      if (changes.contents !== undefined) a.setContents(changes.contents);
      if (changes.color) a.setColor(changes.color);
      a.setModificationDate(new Date());
      a.update();
      if (isLiseuseStyled(a)) drawMarkupAppearance(doc, p, a);
    });
    return save(doc);
  });
}

/** Moves or resizes an annotation (signature, shape, stamp) to `rect`. */
export function moveAnnotation(
  bytes: Uint8Array,
  page: number,
  ref: number,
  rect: PdfRect,
  password?: string,
): OpResult {
  return withDoc(bytes, password, (doc) => {
    withPage(doc, page, (p) => {
      const a = findAnnotation(p, ref);
      a.setRect(rectToFitz(p, rect));
      a.setModificationDate(new Date());
      a.update();
    });
    return save(doc);
  });
}

export function deleteAnnotation(
  bytes: Uint8Array,
  page: number,
  ref: number,
  password?: string,
): OpResult {
  return withDoc(bytes, password, (doc) => {
    withPage(doc, page, (p) => p.deleteAnnotation(findAnnotation(p, ref)));
    return save(doc);
  });
}

/** Save As options: flatten and/or full rewrite (PDF-18, PDF-21). */
export function rewrite(bytes: Uint8Array, opts: SaveOptions, password?: string): OpResult {
  return withDoc(bytes, password, (doc) => save(doc, { rewrite: true, ...opts }));
}

// ---------------------------------------------------------------------------
// Pages (PDF-14)

export function rotatePages(
  bytes: Uint8Array,
  pages: number[],
  delta: number,
  password?: string,
): OpResult {
  return withDoc(bytes, password, (doc) => {
    for (const i of pages) {
      const obj = doc.findPage(i);
      const current = obj.getInheritable("Rotate").asNumber() || 0;
      obj.put("Rotate", (((current + delta) % 360) + 360) % 360);
    }
    return save(doc);
  });
}

export function deletePages(bytes: Uint8Array, pages: number[], password?: string): OpResult {
  return withDoc(bytes, password, (doc) => {
    if (pages.length >= doc.countPages()) throw new Error("mupdf: cannot delete every page");
    for (const i of [...pages].sort((a, b) => b - a)) doc.deletePage(i);
    return save(doc);
  });
}

/** `order` lists the old page indexes in their new order. */
export function reorderPages(bytes: Uint8Array, order: number[], password?: string): OpResult {
  return withDoc(bytes, password, (doc) => {
    doc.rearrangePages(order);
    return save(doc);
  });
}

/** Inserts a blank page at `at`, sized like its neighbour (A4 if none). */
export function insertBlankPage(bytes: Uint8Array, at: number, password?: string): OpResult {
  return withDoc(bytes, password, (doc) => {
    const ref = Math.min(Math.max(at - 1, 0), doc.countPages() - 1);
    let box: [number, number, number, number] = [0, 0, 595, 842];
    if (ref >= 0) {
      const mb = doc.findPage(ref).getInheritable("MediaBox");
      if (mb.isArray() && mb.length === 4) {
        box = [0, 1, 2, 3].map((k) => mb.get(k).asNumber()) as typeof box;
      }
    }
    const page = doc.addPage(box, 0, {}, "");
    doc.insertPage(at, page);
    return save(doc);
  });
}

/** Appends (or inserts at `at`) every page of `other`. */
export function mergeDocument(
  bytes: Uint8Array,
  other: Uint8Array,
  at: number,
  password?: string,
  otherPassword?: string,
): OpResult {
  return withDoc(bytes, password, (doc) =>
    withDoc(other, otherPassword, (src) => {
      const n = src.countPages();
      const map = doc.newGraftMap();
      try {
        for (let i = 0; i < n; i++) map.graftPage(at + i, src, i);
      } finally {
        map.destroy();
      }
      return save(doc);
    }),
  );
}

/** New document holding only `pages` (in order), fully written. */
export function extractPages(bytes: Uint8Array, pages: number[], password?: string): Uint8Array {
  return withDoc(bytes, password, (src) => {
    const out = new mupdf.PDFDocument();
    try {
      const map = out.newGraftMap();
      try {
        pages.forEach((p, i) => map.graftPage(i, src, p));
      } finally {
        map.destroy();
      }
      return save(out, { rewrite: true }).bytes;
    } finally {
      out.destroy();
    }
  });
}

// ---------------------------------------------------------------------------
// Signature, redaction, text retouch (PDF-15…PDF-17, PDF-22)

/** Places an image (PNG bytes) as a Stamp annotation: visual signature. */
export function addImageStamp(
  bytes: Uint8Array,
  page: number,
  rect: PdfRect,
  png: Uint8Array,
  password?: string,
): OpResult & { ref: number } {
  return withDoc(bytes, password, (doc) => {
    const image = new mupdf.Image(png);
    try {
      const ref = withPage(doc, page, (p) => {
        const a = p.createAnnotation("Stamp");
        a.setAuthor(DEFAULT_AUTHOR);
        a.setModificationDate(new Date());
        a.setRect(rectToFitz(p, rect));
        a.setStampImage(image);
        a.update();
        return refOf(a);
      });
      return { ...save(doc), ref };
    } finally {
      image.destroy();
    }
  });
}

/**
 * Applies every Redact annotation: the content under them is removed, then
 * the document is fully rewritten so no earlier revision keeps it (PDF-22).
 */
export function applyRedactions(bytes: Uint8Array, password?: string): OpResult {
  return withDoc(bytes, password, (doc) => {
    const n = doc.countPages();
    for (let i = 0; i < n; i++) {
      withPage(doc, i, (p) => {
        if (p.getAnnotations().some((a) => a.getType() === "Redact")) {
          p.applyRedactions(
            true,
            mupdf.PDFPage.REDACT_IMAGE_PIXELS,
            mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_COVERED,
            mupdf.PDFPage.REDACT_TEXT_REMOVE,
          );
        }
      });
    }
    return save(doc, { rewrite: true });
  });
}

export interface TextSample {
  text: string;
  /** Font size in points of the first character. */
  size: number;
  color: Rgb;
  font: string;
  /** Baseline origin of the first character, PDF space. */
  origin: Point;
}

/** Text under a PDF-space rectangle, with its dominant style (PDF-17). */
export function sampleText(
  bytes: Uint8Array,
  page: number,
  rect: PdfRect,
  password?: string,
): TextSample | null {
  return withDoc(bytes, password, (doc) =>
    withPage(doc, page, (p) => {
      const area = rectToFitz(p, rect);
      const st = p.toStructuredText("preserve-whitespace");
      try {
        let text = "";
        let first: TextSample | null = null;
        const inv = invert(p.getTransform() as Mat);
        let lastY: number | null = null;
        st.walk({
          onChar(c, origin, font, size, quad, color) {
            const cx = (quad[0] + quad[6]) / 2;
            const cy = (quad[1] + quad[7]) / 2;
            if (cx < area[0] || cx > area[2] || cy < area[1] || cy > area[3]) return;
            if (lastY !== null && Math.abs(origin[1] - lastY) > size * 0.5) text += "\n";
            lastY = origin[1];
            text += c;
            first ??= {
              text: "",
              size,
              color: (color.length === 3 ? color : [0, 0, 0]) as Rgb,
              font: font.getName(),
              origin: apply(inv, origin as Point),
            };
          },
        });
        if (!first) return null;
        return { ...(first as TextSample), text: text.trim() };
      } finally {
        st.destroy();
      }
    }),
  );
}

/** Closest of the 14 standard fonts for an embedded font name. */
export function standardFontFor(name: string): string {
  const n = name.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi/.test(n);
  const italic = /italic|oblique/.test(n);
  let family: "Helvetica" | "Times" | "Courier" = "Helvetica";
  if (/times|serif|roman|georgia|garamond|cambria|minion|book/.test(n) && !/sans/.test(n)) {
    family = "Times";
  } else if (/courier|mono|consol|code/.test(n)) family = "Courier";
  if (family === "Times") {
    if (bold && italic) return "Times-BoldItalic";
    if (bold) return "Times-Bold";
    if (italic) return "Times-Italic";
    return "Times-Roman";
  }
  if (bold && italic) return `${family}-BoldOblique`;
  if (bold) return `${family}-Bold`;
  if (italic) return `${family}-Oblique`;
  return family;
}

/** WinAnsi codes of the common characters outside Latin-1. */
const WIN_ANSI: Record<string, number> = {
  "€": 0x80,
  "‚": 0x82,
  ƒ: 0x83,
  "„": 0x84,
  "…": 0x85,
  "†": 0x86,
  "‡": 0x87,
  ˆ: 0x88,
  "‰": 0x89,
  Š: 0x8a,
  "‹": 0x8b,
  Ž: 0x8e,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "˜": 0x98,
  "™": 0x99,
  š: 0x9a,
  "›": 0x9b,
  ž: 0x9e,
  Œ: 0x8c,
  œ: 0x9c,
  Ÿ: 0x9f,
};

function pdfLiteral(s: string): string {
  // WinAnsi literal; characters it cannot encode become "?".
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 63;
    const mapped = WIN_ANSI[ch];
    const c =
      mapped !== undefined
        ? String.fromCharCode(mapped)
        : code > 255 || (code >= 0x80 && code < 0xa0)
          ? "?"
          : ch;
    out += c === "\\" || c === "(" || c === ")" ? `\\${c}` : c;
  }
  return `(${out})`;
}

/**
 * Experimental text retouch (PDF-17): redacts the original area, then writes
 * `text` with a standard font of the sampled size and colour.
 */
export function retouchText(
  bytes: Uint8Array,
  page: number,
  rect: PdfRect,
  text: string,
  style: { size: number; color: Rgb; font: string; origin: Point },
  password?: string,
): OpResult {
  return withDoc(bytes, password, (doc) => {
    withPage(doc, page, (p) => {
      const r = p.createAnnotation("Redact");
      r.setRect(rectToFitz(p, rect));
      r.update();
      // Only this redaction: other pending Redact annotations stay pending.
      r.applyRedaction(
        0,
        mupdf.PDFPage.REDACT_IMAGE_NONE,
        mupdf.PDFPage.REDACT_LINE_ART_NONE,
        mupdf.PDFPage.REDACT_TEXT_REMOVE,
      );
      const pageObj = p.getObject();
      const fontName = standardFontFor(style.font);
      let res = pageObj.getInheritable("Resources");
      if (!res.isDictionary()) {
        res = doc.newDictionary();
        pageObj.put("Resources", res);
      }
      let fonts = res.get("Font");
      if (!fonts.isDictionary()) {
        fonts = doc.newDictionary();
        res.put("Font", fonts);
      }
      const font = doc.addObject(doc.newDictionary());
      font.put("Type", doc.newName("Font"));
      font.put("Subtype", doc.newName("Type1"));
      font.put("BaseFont", doc.newName(fontName));
      font.put("Encoding", doc.newName("WinAnsiEncoding"));
      const key = `LsRt${Date.now().toString(36)}`;
      fonts.put(key, font);
      const [cr, cg, cb] = style.color;
      const lines = text.split("\n");
      let ops = `q BT /${key} ${style.size} Tf ${cr} ${cg} ${cb} rg ${style.size * 1.2} TL `;
      ops += `1 0 0 1 ${style.origin[0]} ${style.origin[1]} Tm `;
      ops += lines.map((l, i) => (i === 0 ? "" : "T* ") + `${pdfLiteral(l)} Tj`).join(" ");
      ops += " ET Q\n";
      // Latin-1 bytes: the font uses WinAnsiEncoding.
      const raw = Uint8Array.from(ops, (ch) => ch.charCodeAt(0) & 0xff);
      const stream = doc.addStream(raw, {});
      const contents = pageObj.get("Contents");
      if (contents.isArray()) contents.push(stream);
      else {
        const arr = doc.newArray();
        if (!contents.isNull()) arr.push(contents);
        arr.push(stream);
        pageObj.put("Contents", arr);
      }
    });
    // Redaction removed content: a full rewrite is required (PDF-22).
    return save(doc, { rewrite: true });
  });
}
