import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import * as mupdf from "mupdf";
import * as ops from "../../src/pdf/mupdf/ops";

const dir = join(__dirname, "..", "fixtures", "generated");
const fixture = (n: string): Uint8Array => new Uint8Array(readFileSync(join(dir, n)));

beforeAll(() => {
  if (!existsSync(join(dir, "caviardage.pdf"))) {
    execFileSync(process.execPath, [join(__dirname, "..", "..", "scripts", "gen-fixtures.mjs")]);
  }
});

function pageText(bytes: Uint8Array, page = 0): string {
  const doc = new mupdf.PDFDocument(bytes);
  try {
    const p = doc.loadPage(page);
    const st = p.toStructuredText("preserve-whitespace");
    const t = st.asText();
    st.destroy();
    p.destroy();
    return t;
  } finally {
    doc.destroy();
  }
}

function startsWith(a: Uint8Array, prefix: Uint8Array): boolean {
  if (a.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (a[i] !== prefix[i]) return false;
  return true;
}

/** RGB of the page at a PDF-space point, rendered at 2×. */
function pixelAt(bytes: Uint8Array, x: number, y: number, page = 0): [number, number, number] {
  const doc = new mupdf.PDFDocument(bytes);
  try {
    const p = doc.loadPage(page);
    const pix = p.toPixmap([2, 0, 0, 2, 0, 0], mupdf.ColorSpace.DeviceRGB, false, true);
    const h = p.getBounds()[3] ?? 0;
    const px = Math.round(x * 2);
    const py = Math.round((h - y) * 2);
    const n = pix.getNumberOfComponents();
    const i = py * pix.getStride() + px * n;
    const d = pix.getPixels();
    const rgb: [number, number, number] = [d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0];
    pix.destroy();
    p.destroy();
    return rgb;
  } finally {
    doc.destroy();
  }
}

function appearanceOf(bytes: Uint8Array, ref: number): string {
  const doc = new mupdf.PDFDocument(bytes);
  try {
    const p = doc.loadPage(0);
    const a = p.getAnnotations().find((x) => x.getObject().asIndirect() === ref);
    const s = a?.getObject().get("AP").get("N").readStream().asString() ?? "";
    p.destroy();
    return s;
  } finally {
    doc.destroy();
  }
}

describe("Text markup appearance (PDF-12)", () => {
  const yellow: [number, number, number] = [1, 0.9, 0.2];
  // "Montant : 12 345,67 EUR", Helvetica 12 pt, baseline 710, from x = 56.
  const line: [number, number, number, number] = [50, 704, 220, 724];

  it("draws a translucent, rounded highlight with gaps above and below", () => {
    const r = ops.addTextMarkup(fixture("caviardage.pdf"), {
      kind: "Highlight",
      page: 0,
      rects: [line],
      color: yellow,
      opacity: 0.4,
    });
    expect(r.incremental).toBe(true);
    const ap = appearanceOf(r.bytes, r.ref);
    expect(ap).toContain("/GS0 gs");
    expect(ap).toMatch(/ c\n/); // rounded corners
    // Below the baseline, inside the band: tinted, not opaque.
    const inside = pixelAt(r.bytes, 62, 708);
    expect(inside[0]).toBeGreaterThan(230);
    expect(inside[2]).toBeLessThan(200);
    expect(inside[2]).toBeGreaterThan(140);
    // Clear of the text: the band stops short of the line box.
    expect(pixelAt(r.bytes, 120, 721.5)[2]).toBeGreaterThan(245);
    expect(pixelAt(r.bytes, 120, 705.5)[2]).toBeGreaterThan(245);
    // The corner is rounded off.
    expect(pixelAt(r.bytes, 54.8, 707.3)[2]).toBeGreaterThan(245);
    expect(ops.listAnnotations(r.bytes).map((a) => a.type)).toEqual(["Highlight"]);
  });

  it("keeps its look through colour changes and later operations", () => {
    const r = ops.addTextMarkup(fixture("caviardage.pdf"), {
      kind: "Highlight",
      page: 0,
      rects: [line],
      color: yellow,
      opacity: 0.4,
    });
    const recoloured = ops.updateAnnotation(r.bytes, 0, r.ref, { color: [0.4, 0.8, 1] }).bytes;
    const more = ops.addAnnotation(recoloured, {
      kind: "Square",
      page: 0,
      rect: [300, 300, 400, 400],
      color: [1, 0, 0],
      width: 2,
    }).bytes;
    const ap = appearanceOf(more, r.ref);
    expect(ap).toContain("/GS0 gs");
    expect(ap).toContain("0.4 0.8 1 rg");
  });

  it("underlines below the descenders and squiggles", () => {
    const u = ops.addTextMarkup(fixture("caviardage.pdf"), {
      kind: "Underline",
      page: 0,
      rects: [line],
      color: [0, 0, 1],
      opacity: 1,
    });
    const under = pixelAt(u.bytes, 100, 708.3);
    expect(under[2]).toBeGreaterThan(under[0] + 100);
    expect(pixelAt(u.bytes, 100, 705.5)[0]).toBeGreaterThan(245);
    const s = ops.addTextMarkup(fixture("caviardage.pdf"), {
      kind: "Squiggly",
      page: 0,
      rects: [line],
      color: [0, 0, 1],
      opacity: 1,
    });
    expect(appearanceOf(s.bytes, s.ref)).toMatch(/ v\n/);
    expect(ops.listAnnotations(s.bytes).map((a) => a.type)).toEqual(["Squiggly"]);
  });
});

describe("MuPDF annotations (PDF-12, PDF-13, PDF-20, PDF-21)", () => {
  it("adds every annotation kind incrementally, lists, edits and deletes", () => {
    const original = fixture("texte-12p.pdf");
    let bytes = original;
    const red: ops.Rgb = [1, 0, 0];
    const kinds: ops.NewAnnotation[] = [
      { kind: "Underline", page: 0, quads: [[56, 760, 300, 772]], color: red },
      { kind: "StrikeOut", page: 0, quads: [[56, 740, 300, 752]], color: red },
      { kind: "Square", page: 0, rect: [100, 100, 200, 160], color: red, width: 2 },
      { kind: "Circle", page: 0, rect: [220, 100, 320, 160], color: red, width: 2 },
      { kind: "Line", page: 1, from: [100, 300], to: [300, 320], color: red, width: 1 },
      { kind: "Arrow", page: 1, from: [100, 350], to: [300, 370], color: red, width: 1 },
      { kind: "Text", page: 1, at: [400, 700], color: [1, 0.8, 0], contents: "Note autonome" },
    ];
    for (const k of kinds) {
      const r = ops.addAnnotation(bytes, k);
      expect(r.incremental).toBe(true);
      expect(startsWith(r.bytes, bytes)).toBe(true);
      bytes = r.bytes;
    }
    expect(startsWith(bytes, original)).toBe(true);
    const list = ops.listAnnotations(bytes);
    expect(list.map((a) => a.type)).toEqual([
      "Underline",
      "StrikeOut",
      "Square",
      "Circle",
      "Line",
      "Line",
      "Text",
    ]);
    const note = list.find((a) => a.type === "Text")!;
    expect(note.contents).toBe("Note autonome");
    expect(note.author).toBe("Liseuse");
    // Rectangle round-trips to PDF space.
    const sq = list.find((a) => a.type === "Square")!;
    expect(Math.abs(sq.rect[0] - 100)).toBeLessThan(3);
    expect(Math.abs(sq.rect[3] - 160)).toBeLessThan(3);

    bytes = ops.updateAnnotation(bytes, note.page, note.ref, { contents: "Modifiée" }).bytes;
    expect(ops.listAnnotations(bytes).find((a) => a.ref === note.ref)?.contents).toBe("Modifiée");
    bytes = ops.deleteAnnotation(bytes, sq.page, sq.ref).bytes;
    expect(ops.listAnnotations(bytes).some((a) => a.ref === sq.ref)).toBe(false);
  });

  it("flattens annotations on Save As (PDF-18)", () => {
    let bytes = fixture("texte-12p.pdf");
    bytes = ops.addAnnotation(bytes, {
      kind: "Square",
      page: 0,
      rect: [100, 100, 200, 160],
      color: [0, 0, 1],
      width: 2,
    }).bytes;
    const flat = ops.rewrite(bytes, { flatten: true });
    expect(flat.incremental).toBe(false);
    expect(ops.listAnnotations(flat.bytes)).toHaveLength(0);
  });

  it("opens password-protected documents", () => {
    const bytes = fixture("protege-mdp-liseuse.pdf");
    expect(() => ops.listAnnotations(bytes)).toThrow();
    expect(ops.listAnnotations(bytes, "liseuse")).toEqual([]);
    const r = ops.addAnnotation(
      bytes,
      { kind: "Text", page: 0, at: [100, 100], color: [1, 1, 0], contents: "x" },
      "liseuse",
    );
    expect(ops.listAnnotations(r.bytes, "liseuse")).toHaveLength(1);
  });
});

describe("MuPDF pages (PDF-14)", () => {
  const count = (b: Uint8Array) => {
    const d = new mupdf.PDFDocument(b);
    const n = d.countPages();
    d.destroy();
    return n;
  };

  it("rotates, deletes, reorders, inserts, merges and extracts", () => {
    let b = fixture("texte-12p.pdf");
    b = ops.rotatePages(b, [0], 90).bytes;
    const d = new mupdf.PDFDocument(b);
    expect(d.findPage(0).getInheritable("Rotate").asNumber()).toBe(90);
    d.destroy();

    b = ops.deletePages(b, [1, 2], undefined).bytes;
    expect(count(b)).toBe(10);
    expect(pageText(b, 1)).toContain("Page 4 / 12");

    b = ops.reorderPages(b, [1, 0, ...Array.from({ length: 8 }, (_, i) => i + 2)]).bytes;
    expect(pageText(b, 0)).toContain("Page 4 / 12");

    b = ops.insertBlankPage(b, 1).bytes;
    expect(count(b)).toBe(11);
    expect(pageText(b, 1).trim()).toBe("");

    b = ops.mergeDocument(b, fixture("fusion-3p.pdf"), 11).bytes;
    expect(count(b)).toBe(14);
    expect(pageText(b, 11)).toContain("Page 1 / 3");

    const ex = ops.extractPages(b, [11, 13]);
    expect(count(ex)).toBe(2);
    expect(pageText(ex, 1)).toContain("Page 3 / 3");
  });

  it("refuses to delete every page", () => {
    expect(() => ops.deletePages(fixture("fusion-3p.pdf"), [0, 1, 2])).toThrow();
  });
});

describe("MuPDF redaction and retouch (PDF-16, PDF-17, PDF-22)", () => {
  it("really removes redacted text and rewrites the whole file", () => {
    let b = fixture("caviardage.pdf");
    expect(pageText(b)).toContain("FR76");
    b = ops.addAnnotation(b, { kind: "Redact", page: 0, rect: [50, 735, 560, 755] }).bytes;
    const r = ops.applyRedactions(b);
    expect(r.incremental).toBe(false);
    expect(pageText(r.bytes)).not.toContain("FR76");
    expect(pageText(r.bytes)).toContain("Montant");
    // No earlier revision kept: the raw file no longer holds the text.
    expect(Buffer.from(r.bytes).toString("latin1")).not.toContain("FR76");
    expect(ops.listAnnotations(r.bytes)).toHaveLength(0);
  });

  it("samples style and rewrites text in place", () => {
    // A pending redaction elsewhere must survive the retouch untouched.
    const b = ops.addAnnotation(fixture("caviardage.pdf"), {
      kind: "Redact",
      page: 0,
      rect: [50, 735, 560, 755],
    }).bytes;
    const rect: ops.PdfRect = [50, 675, 400, 697];
    const s = ops.sampleText(b, 0, rect);
    expect(s?.text).toBe("Texte en Times a retoucher.");
    expect(s?.size).toBeCloseTo(14, 0);
    expect(s?.color[2]).toBeCloseTo(0.6, 1);
    expect(ops.standardFontFor(s!.font)).toBe("Times-Roman");
    const r = ops.retouchText(b, 0, rect, "Texte retouché, 5 € l’œuvre ‹Škoda 3 ‰›.", s!);
    const t = pageText(r.bytes);
    expect(t).toContain("Texte retouché, 5 € l’œuvre ‹Škoda 3 ‰›.");
    expect(t).not.toContain("a retoucher");
    expect(t).toContain("Montant");
    expect(t).toContain("FR76");
    expect(ops.listAnnotations(r.bytes).map((a) => a.type)).toEqual(["Redact"]);
  });

  it("places an image stamp (visual signature)", () => {
    const png = fixture("../markdown/img/test-image.png");
    const r = ops.addImageStamp(fixture("fusion-3p.pdf"), 0, [300, 100, 450, 160], png);
    expect(r.incremental).toBe(true);
    expect(ops.listAnnotations(r.bytes).map((a) => a.type)).toEqual(["Stamp"]);
  });

  it("moves and resizes a placed signature, image included", () => {
    const png = fixture("../markdown/img/test-image.png");
    const r = ops.addImageStamp(fixture("fusion-3p.pdf"), 0, [300, 100, 450, 160], png);
    expect(pixelAt(r.bytes, 375, 130)).not.toEqual([255, 255, 255]);
    const m = ops.moveAnnotation(r.bytes, 0, r.ref, [100, 400, 400, 520], undefined);
    const [info] = ops.listAnnotations(m.bytes);
    expect(info?.rect.map(Math.round)).toEqual([100, 400, 400, 520]);
    // The image follows the new rectangle and is scaled to it.
    expect(pixelAt(m.bytes, 375, 130)).toEqual([255, 255, 255]);
    expect(pixelAt(m.bytes, 250, 460)).not.toEqual([255, 255, 255]);
    expect(pixelAt(m.bytes, 110, 410)).not.toEqual([255, 255, 255]);
  });
});
