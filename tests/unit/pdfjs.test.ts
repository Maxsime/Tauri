import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("PDF.js", () => {
  // The event bus accepts any name: after a renaming, a listener is just never called.
  it("knows every event the viewer listens to or sends", () => {
    const controller = read("src/pdf/viewer/controller.ts");
    const names = [...controller.matchAll(/(?:\bon|dispatch)(?:<[^>]*>)?\(\s*"([a-z]+)"/g)].map(
      (match) => match[1],
    );
    expect(names).toContain("editingstateschanged");
    expect(names).toContain("editingaction");
    const library =
      read("node_modules/pdfjs-dist/build/pdf.mjs") +
      read("node_modules/pdfjs-dist/web/pdf_viewer.mjs");
    expect(names.filter((name) => !library.includes(`"${name}"`))).toEqual([]);
  });
});
