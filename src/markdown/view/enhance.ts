import { fr } from "../../strings/fr";
import { reportError } from "../../io/errors";
import { columnAligns, sortTable, tableRows, toMarkdown, toTsv } from "./tables";

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Clipboard API may be refused outside a user gesture; fall back.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (!ok) throw new Error("clipboard unavailable");
  }
}

function button(
  label: string,
  title: string,
  onClick: (b: HTMLButtonElement) => void,
): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.title = title;
  b.addEventListener("click", (e) => {
    e.preventDefault();
    onClick(b);
  });
  return b;
}

function flash(b: HTMLButtonElement, label: string): void {
  const old = b.textContent;
  b.textContent = fr.markdown.copied;
  setTimeout(() => (b.textContent = old ?? label), 1200);
}

function copyWithFeedback(b: HTMLButtonElement, label: string, text: string): void {
  copyText(text)
    .then(() => flash(b, label))
    .catch((e: unknown) => reportError(e));
}

/** Copy button on code blocks (MD-05). */
export function addCodeCopy(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>(".code-block").forEach((block) => {
    if (block.querySelector(":scope > .block-tools")) return;
    const tools = document.createElement("div");
    tools.className = "block-tools";
    tools.appendChild(
      button(fr.markdown.copy, fr.markdown.copy, (b) =>
        copyWithFeedback(b, fr.markdown.copy, block.querySelector("pre")?.textContent ?? ""),
      ),
    );
    block.prepend(tools);
  });
}

/** Table toolbar and sortable headers (MD-02). */
export function addTableTools(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>(".table-wrap").forEach((wrap) => {
    const table = wrap.querySelector("table");
    if (!table || wrap.querySelector(":scope > .block-tools") || wrap.closest(".frontmatter"))
      return;
    const tools = document.createElement("div");
    tools.className = "block-tools";
    tools.append(
      button(fr.markdown.copyTsv, fr.markdown.copyTsv, (b) =>
        copyWithFeedback(b, fr.markdown.copyTsv, toTsv(tableRows(table))),
      ),
      button(fr.markdown.copyMarkdown, fr.markdown.copyMarkdown, (b) =>
        copyWithFeedback(
          b,
          fr.markdown.copyMarkdown,
          toMarkdown(tableRows(table), columnAligns(table)),
        ),
      ),
    );
    wrap.prepend(tools);
    table.querySelectorAll("thead th").forEach((th, i) => {
      th.classList.add("sortable");
      th.setAttribute("title", fr.markdown.sortHint);
      th.addEventListener("click", () => sortTable(table, i));
    });
  });
}

export function markBlockedImages(root: HTMLElement): void {
  root.querySelectorAll<HTMLImageElement>("img.blocked-image").forEach((img) => {
    const src = img.dataset.blockedSrc ?? "";
    img.alt = img.alt || fr.markdown.blockedImage(src);
    img.title = fr.markdown.blockedImage(src);
  });
}

let mermaidSeq = 0;

/** MD-04: Mermaid is imported only when a diagram is present. */
export async function renderMermaid(root: HTMLElement, theme: "light" | "dark"): Promise<void> {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>("pre.mermaid-src"));
  if (blocks.length === 0) return;
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: theme === "dark" ? "dark" : "default",
    fontFamily: "Segoe UI, sans-serif",
  });
  for (const pre of blocks) {
    const code = pre.textContent ?? "";
    const host = document.createElement("div");
    host.className = "mermaid-diagram";
    host.dataset.source = code;
    try {
      const { svg } = await mermaid.render(`mmd-${++mermaidSeq}`, code);
      host.innerHTML = svg;
    } catch (e) {
      host.classList.add("mermaid-error");
      host.textContent = `${fr.markdown.mermaidError} : ${e instanceof Error ? e.message : String(e)}`;
      console.error("[mermaid]", e);
    }
    const block = pre.closest(".code-block") ?? pre;
    block.replaceWith(host);
  }
}
