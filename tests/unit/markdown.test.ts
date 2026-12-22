// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderMarkdown, slugify } from "../../src/markdown/pipeline/render";
import { benchDocument } from "../../src/markdown/pipeline/bench";
import {
  compareCells,
  numericValue,
  sortTable,
  toMarkdown,
  toTsv,
} from "../../src/markdown/view/tables";

const BASE = "C:\\docs";
const render = (src: string, allowRemoteImages = false) =>
  renderMarkdown(src, { baseDir: BASE, allowRemoteImages }).html;

function dom(html: string): HTMLElement {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div;
}

describe("markdown pipeline", () => {
  it("renders GFM: tables, task lists, strikethrough, autolinks, footnotes", () => {
    const d = dom(
      render(
        "| a | b |\n|---|--:|\n| 1 | 2 |\n\n- [x] fait\n- [ ] à faire\n\n~~barré~~ https://example.org\n\nNote[^1]\n\n[^1]: texte",
      ),
    );
    expect(d.querySelector(".table-wrap > table")).not.toBeNull();
    expect(d.querySelectorAll('input[type="checkbox"][disabled]')).toHaveLength(2);
    expect(d.querySelector("s, del")?.textContent).toBe("barré");
    expect(d.querySelector('a[href="https://example.org"]')).not.toBeNull();
    expect(d.querySelector(".footnotes, section.footnotes, hr.footnotes-sep")).not.toBeNull();
  });

  it("renders the kit demo file without throwing", () => {
    const src = readFileSync(resolve(__dirname, "../fixtures/markdown/demo.md"), "utf8");
    const r = renderMarkdown(src, { baseDir: BASE, allowRemoteImages: false });
    const d = dom(r.html);
    expect(r.frontmatter?.titre).toBe("Démonstration du rendu Markdown");
    expect(d.querySelector("#tableaux")).not.toBeNull();
    expect(d.querySelectorAll(".markdown-alert")).toHaveLength(5);
    expect(d.querySelector(".markdown-alert-title")?.textContent).toBe("Remarque");
    expect(d.querySelectorAll(".katex").length).toBeGreaterThan(3);
    expect(d.querySelector("pre.mermaid-src")?.textContent).toContain("flowchart LR");
    expect(d.querySelector('.code-block[data-lang="vhdl"] .shiki')).not.toBeNull();
    expect(d.querySelector("details summary")).not.toBeNull();
  });

  it("renders inline and block maths", () => {
    const d = dom(render("$a^2$ et\n\n$$\n\\frac{1}{2}\n$$"));
    expect(d.querySelector(".katex")).not.toBeNull();
    expect(d.querySelector(".katex-display")).not.toBeNull();
    expect(d.querySelector("math")).not.toBeNull();
  });

  it("highlights every MD-05 language", () => {
    const langs = [
      "c",
      "cpp",
      "python",
      "rust",
      "typescript",
      "javascript",
      "vhdl",
      "verilog",
      "systemverilog",
      "latex",
      "bash",
      "powershell",
      "json",
      "yaml",
      "toml",
      "matlab",
      "diff",
    ];
    for (const l of langs) {
      const d = dom(render("```" + l + "\nx = 1\n```"));
      expect(d.querySelector(".shiki"), l).not.toBeNull();
    }
  });

  it("resolves local images through the restricted protocol and blocks remote ones", () => {
    const d = dom(render("![a](img/x%20y.png) ![b](https://evil.example/t.png) ![c](../up.png)"));
    const imgs = d.querySelectorAll("img");
    expect(imgs[0]?.getAttribute("src")).toBe(
      `http://liseuse-img.localhost/${encodeURIComponent("C:\\docs\\img\\x y.png")}`,
    );
    expect(imgs[1]?.getAttribute("src")).toBeNull();
    expect(imgs[1]?.getAttribute("data-blocked-src")).toBe("https://evil.example/t.png");
    expect(imgs[2]?.getAttribute("data-local-path")).toBe("C:\\up.png");
    const allowed = dom(render("![b](https://ok.example/t.png)", true));
    expect(allowed.querySelector("img")?.getAttribute("src")).toBe("https://ok.example/t.png");
  });

  it("ignores local paths written by the document itself", () => {
    const el = dom(
      render(
        '<img src="data:image/png;base64,AA==" data-local-path="C:\\secret.png" data-blocked-src="x">',
      ),
    );
    const img = el.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.hasAttribute("data-local-path")).toBe(false);
    expect(img?.hasAttribute("data-blocked-src")).toBe(false);
  });

  it("neutralises malicious HTML (MD-11)", () => {
    const evil = [
      "<script>alert(1)</script>",
      '<img src="x.png" onerror="alert(2)">',
      '<a href="javascript:alert(3)">x</a>',
      '<a href="JaVaScRiPt:alert(4)">y</a>',
      '<svg><script>alert(5)</script><a xlink:href="javascript:alert(6)"><text>z</text></a></svg>',
      '<svg><image href="https://evil.example/p.png"/></svg>',
      '<div style="background:url(https://evil.example/t.png)">s</div>',
      '<iframe src="https://evil.example"></iframe>',
      '<form action="https://evil.example"><input type="text" name="q"></form>',
      "<math><mtext><table><mglyph><style><img src=x onerror=alert(7)>",
      "[lien](javascript:alert(8))",
    ].join("\n\n");
    const html = render(evil);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/onerror/i);
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toMatch(/evil\.example/i);
    expect(html).not.toMatch(/<iframe|<form|type="text"/i);
  });

  it("renders CRLF input like LF input", () => {
    const lf = "# T\n\n| a |\n|---|\n| 1 |\n";
    expect(render(lf.replace(/\n/g, "\r\n"))).toBe(render(lf));
  });

  it("marks source lines for scroll sync", () => {
    const d = dom(render("# A\n\npara\n\n```c\nx\n```"));
    expect(d.querySelector("h1")?.getAttribute("data-line")).toBe("1");
    expect(d.querySelector("p")?.getAttribute("data-line")).toBe("3");
    expect(d.querySelector(".code-block")?.getAttribute("data-line")).toBe("5");
  });

  it("slugifies like GitHub, keeping accents", () => {
    expect(slugify("Mathématiques")).toBe("mathématiques");
    expect(slugify("Texte et liens")).toBe("texte-et-liens");
    expect(slugify("HTML brut !")).toBe("html-brut-");
  });

  it("renders a realistic 1 MB document (Q-03 regression guard)", () => {
    const big = benchDocument(1_000_000);
    expect(big.length).toBeGreaterThanOrEqual(1_000_000);
    const t0 = performance.now();
    render(big);
    // jsdom runs DOMPurify several times slower than WebView2; the real
    // budget (1 s) is measured in Chromium with bench.html (see TESTS.md).
    expect(performance.now() - t0).toBeLessThan(6000);
  });
});

describe("tables", () => {
  it("parses French numbers", () => {
    expect(numericValue("1 234,56")).toBeCloseTo(1234.56);
    expect(numericValue("10 kΩ")).toBe(10);
    expect(numericValue("4,7 µH")).toBeCloseTo(4.7);
    expect(numericValue("—")).toBeNull();
    expect(compareCells("R10", "R2")).toBeGreaterThan(0);
  });

  it("exports TSV and Markdown", () => {
    const rows = [
      ["A", "B|c"],
      ["1\t2", "x\ny"],
    ];
    expect(toTsv(rows)).toBe("A\tB|c\r\n1 2\tx y");
    expect(toMarkdown(rows, ["left", "right"])).toBe(
      "| A | B\\|c |\n| :--- | ---: |\n| 1\t2 | x\ny |",
    );
  });

  it("sorts asc, desc, then restores", () => {
    const d = dom(render("| n |\n|---|\n| 10 |\n| 2 |\n| 33 |"));
    const table = d.querySelector("table") as HTMLTableElement;
    const col = () => Array.from(table.tBodies[0]!.rows).map((r) => r.cells[0]!.textContent);
    sortTable(table, 0);
    expect(col()).toEqual(["2", "10", "33"]);
    sortTable(table, 0);
    expect(col()).toEqual(["33", "10", "2"]);
    sortTable(table, 0);
    expect(col()).toEqual(["10", "2", "33"]);
  });
});
