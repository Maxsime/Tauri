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

export type NewAnnotation =
  | { kind: MarkupKind; page: number; quads: PdfRect[]; color: Rgb; contents?: string }
  | { kind: "Square" | "Circle"; page: number; rect: PdfRect; color: Rgb; width: number }
  | { kind: "Line" | "Arrow"; page: number; from: Point; to: Point; color: Rgb; width: number }
  | { kind: "Text"; page: number; at: Point; color: Rgb; contents: string }
  | { kind: "Redact"; page: number; rect: PdfRect };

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

const AUTHOR = "Liseuse";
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
      a.setAuthor(AUTHOR);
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
        a.setAuthor(AUTHOR);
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
  const suffix = family === "Helvetica" ? "Oblique" : "Oblique";
  if (bold && italic) return `${family}-Bold${suffix}`;
  if (bold) return `${family}-Bold`;
  if (italic) return `${family}-${suffix}`;
  return family;
}

/** WinAnsi codes of the common characters outside Latin-1. */
const WIN_ANSI: Record<string, number> = {
  "€": 0x80,
  "‚": 0x82,
  "„": 0x84,
  "…": 0x85,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "™": 0x99,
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
