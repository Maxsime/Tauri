// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/io/fs", () => ({
  readFile: vi.fn(async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
  localImageUrl: (p: string) => `http://liseuse-img.localhost/${encodeURIComponent(p)}`,
}));

const { buildStandaloneHtml } = await import("../../src/markdown/export/exportHtml");
const { renderMarkdown } = await import("../../src/markdown/pipeline/render");

describe("standalone HTML export (MD-14)", () => {
  it("embeds styles, KaTeX fonts and local images; drops UI chrome", async () => {
    const { html } = renderMarkdown("# T\n\n$x^2$\n\n![i](img/a.png)", {
      baseDir: "C:\\d",
      allowRemoteImages: false,
    });
    const article = document.createElement("article");
    article.innerHTML = html + '<div class="block-tools"><button>Copier</button></div>';
    const bytes = await buildStandaloneHtml(article, "Titre <test>");
    const out = new TextDecoder().decode(bytes);
    expect(out).toContain("<title>Titre &#60;test&#62;</title>");
    expect(out).toContain('src="data:image/png;base64,iVBORw=="');
    expect(out).not.toContain("liseuse-img.localhost");
    expect(out).not.toContain('block-tools"><button');
    expect(out).toMatch(/@font-face\{[^}]*src:url\(data:font\/woff2;base64,/);
    expect(out).not.toMatch(/url\(fonts\//);
    expect(out).not.toContain("@import");
  });
});

describe("signature detection (PDF-23)", () => {
  it("finds a /ByteRange signature dictionary in raw bytes", async () => {
    const { hasByteRange } = await import("../../src/pdf/viewer/sigscan");
    const enc = new TextEncoder();
    expect(hasByteRange(enc.encode("<< /Type /Sig /ByteRange [0 1 2 3] >>"))).toBe(true);
    expect(hasByteRange(enc.encode("<< /Type /Annot /Subtype /Ink >>"))).toBe(false);
  });
});
