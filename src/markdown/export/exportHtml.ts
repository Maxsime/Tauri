import katexCss from "katex/dist/katex.min.css?raw";
import markdownCss from "../markdown.css?raw";
import exportCss from "./export.css?raw";
import { readFile } from "../../io/fs";
import { extension } from "../../io/paths";
import { mime } from "./mime";

// MD-14: standalone HTML. Styles, KaTeX fonts and local images are embedded
// as data URIs so the file opens offline anywhere.

const fontLoaders = import.meta.glob<string>("/node_modules/katex/dist/fonts/*.woff2", {
  query: "?inline",
  import: "default",
});

async function inlineKatexFonts(css: string): Promise<string> {
  const urls = new Map<string, string>();
  await Promise.all(
    Object.entries(fontLoaders).map(async ([path, load]) => {
      urls.set(path.slice(path.lastIndexOf("/") + 1), await load());
    }),
  );
  // Keep only the woff2 source of each @font-face, inlined.
  return css.replace(
    /src:url\(fonts\/([^)]+\.woff2)\) format\("woff2"\)[^;}]*/g,
    (_m, file: string) => {
      const data = urls.get(file);
      return data ? `src:url(${data}) format("woff2")` : _m;
    },
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Builds the export from the live rendered article (so Mermaid diagrams are
 * already SVG). Returns UTF-8 bytes ready to be written.
 */
export async function buildStandaloneHtml(
  article: HTMLElement,
  title: string,
): Promise<Uint8Array> {
  const clone = article.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(".block-tools").forEach((n) => n.remove());
  clone.removeAttribute("style");
  await Promise.all(
    Array.from(clone.querySelectorAll<HTMLImageElement>("img[data-local-path]")).map(
      async (img) => {
        const path = img.dataset.localPath ?? "";
        const type = mime(extension(path));
        if (!type) return;
        try {
          const bytes = await readFile(path);
          img.src = `data:${type};base64,${bytesToBase64(bytes)}`;
        } catch (e) {
          // Missing image: keep the alt text rather than failing the export.
          console.error("[export] image", path, e);
          img.removeAttribute("src");
        }
        img.removeAttribute("data-local-path");
      },
    ),
  );
  const katex = await inlineKatexFonts(katexCss);
  const md = markdownCss.replace(/@import[^;]+;/g, "");
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Liseuse">
<title>${escapeHtml(title)}</title>
<style>${exportCss}</style>
<style>${katex}</style>
<style>${md}</style>
</head>
<body>
<div class="print-target"><article class="markdown-body">
${clone.innerHTML}
</article></div>
</body>
</html>
`;
  return new TextEncoder().encode(html);
}
