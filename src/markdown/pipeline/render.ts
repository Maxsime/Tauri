import markdownit, { type MarkdownIt, type Token } from "markdown-it";
import anchor from "markdown-it-anchor";
import { footnote } from "@mdit/plugin-footnote";
import { tasklist } from "@mdit/plugin-tasklist";
import { katex } from "@mdit/plugin-katex";
import { alert } from "@mdit/plugin-alert";
import { frontmatter } from "@mdit/plugin-frontmatter";
import { highlight } from "./highlight";
import { sanitize } from "./sanitize";
import { fr } from "../../strings/fr";

// MD-01…MD-06, MD-11. Produces sanitised HTML; DOM enhancements (Mermaid,
// table tools, copy buttons) run after insertion, in ../view.

export interface RenderOptions {
  baseDir: string;
  allowRemoteImages: boolean;
}

export interface RenderResult {
  html: string;
  frontmatter: Record<string, unknown> | null;
}

/** GitHub-like slugs, Unicode letters kept: "Mathématiques" → "mathématiques". */
export function slugify(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

let md: MarkdownIt | null = null;

function renderer(): MarkdownIt {
  if (md) return md;
  const m = markdownit({
    html: true,
    linkify: true,
    typographer: false,
    highlight: (code, info) => {
      const lang = info.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
      if (lang === "mermaid") {
        // Rendered lazily after insertion (MD-04); the source stays as text.
        return `<pre class="mermaid-src" data-lang="mermaid"><code>${escapeHtml(code)}</code></pre>`;
      }
      return highlight(code, info) ?? "";
    },
  });
  m.use(frontmatter, { parseTimestamps: false })
    .use(footnote)
    .use(tasklist, { disabled: true })
    .use(katex, {
      delimiters: "dollars",
      throwOnError: false,
      output: "htmlAndMathml",
      strict: "ignore",
    })
    .use(alert, { alertNames: ["note", "tip", "important", "warning", "caution"] })
    .use(anchor, { slugify, tabIndex: false });

  // Source line on every block, for scroll sync (MD-13) and position (APP-05).
  m.core.ruler.push("source_lines", (state) => {
    for (const t of state.tokens) {
      if (t.map && t.nesting >= 0 && t.block) t.attrSet("data-line", String(t.map[0] + 1));
    }
  });

  // Wide tables scroll inside their own wrapper (MD-02).
  m.renderer.rules.table_open = (tokens, idx, options, _env, self) =>
    `<div class="table-wrap">${self.renderToken(tokens, idx, options)}`;
  m.renderer.rules.table_close = (tokens, idx, options, _env, self) =>
    `${self.renderToken(tokens, idx, options)}</div>`;

  // Code blocks keep their language for the copy button.
  const fence = m.renderer.rules.fence;
  m.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const t = tokens[idx] as Token;
    const html = fence ? fence(tokens, idx, options, env, self) : "";
    const lang = escapeHtml(t.info.trim().split(/\s+/)[0] ?? "");
    const line = t.attrGet("data-line") ?? "";
    return `<div class="code-block" data-lang="${lang}" data-line="${line}">${html}</div>`;
  };

  // Alert titles in French.
  const titles: Record<string, string> = {
    note: "Remarque",
    tip: "Astuce",
    important: "Important",
    warning: "Attention",
    caution: "Prudence",
  };
  m.renderer.rules.alert_title = (tokens, idx) => {
    const t = tokens[idx] as Token;
    const kind = String(t.markup || t.info || "").toLowerCase();
    return `<p class="markdown-alert-title">${escapeHtml(titles[kind] ?? t.content)}</p>`;
  };
  md = m;
  return m;
}

function frontmatterTable(data: Record<string, unknown>): string {
  const rows = Object.entries(data)
    .map(([k, v]) => {
      const value = Array.isArray(v)
        ? v.map(String).join(", ")
        : v instanceof Date
          ? v.toISOString().slice(0, 10)
          : typeof v === "object" && v !== null
            ? JSON.stringify(v)
            : String(v);
      return `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(value)}</td></tr>`;
    })
    .join("");
  return `<details class="frontmatter"><summary>${fr.markdown.frontmatter}</summary><div class="table-wrap"><table>${rows}</table></div></details>`;
}

export interface PreparedMarkdown {
  frontmatter: Record<string, unknown> | null;
  /** Number of independently renderable parts. */
  parts: number;
  /** Renders and sanitises one part. Parts concatenate into the full document. */
  part: (index: number) => string;
}

// Parts are cut at top-level headings once they exceed this many characters,
// so a large file shows its first screen before the rest is sanitised (Q-03).
const PART_CHARS = 40_000;

export function prepareMarkdown(source: string, opts: RenderOptions): PreparedMarkdown {
  const m = renderer();
  const env: Record<string, unknown> = {};
  const tokens = m.parse(source, env);
  const fm = env.frontmatter as Record<string, unknown> | undefined;
  const hasFm = fm !== undefined && Object.keys(fm).length > 0;

  const bounds: [number, number][] = [];
  let start = 0;
  let size = 0;
  tokens.forEach((t, i) => {
    if (i > start && size >= PART_CHARS && t.type === "heading_open" && t.level === 0) {
      bounds.push([start, i]);
      start = i;
      size = 0;
    }
    size += t.content.length;
  });
  bounds.push([start, tokens.length]);

  return {
    frontmatter: hasFm ? fm : null,
    parts: bounds.length,
    part: (index) => {
      const [a, b] = bounds[index] ?? [0, 0];
      const head = index === 0 && hasFm ? frontmatterTable(fm) : "";
      return sanitize(head + m.renderer.render(tokens.slice(a, b), m.options, env), opts);
    },
  };
}

export function renderMarkdown(source: string, opts: RenderOptions): RenderResult {
  const p = prepareMarkdown(source, opts);
  let html = "";
  for (let i = 0; i < p.parts; i++) html += p.part(i);
  return { html, frontmatter: p.frontmatter };
}
