// Find in rendered content (MD-09) using the CSS Custom Highlight API, so the
// DOM is never mutated (sorting, Mermaid and selection keep working).

const ALL = "liseuse-find";
const CURRENT = "liseuse-find-current";

export function findRanges(root: HTMLElement, query: string, matchCase: boolean): Range[] {
  if (!query) return [];
  const ranges: Range[] = [];
  const needle = matchCase ? query : query.toLocaleLowerCase("fr");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest(".block-tools, script, style, .katex-mathml")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent ?? "";
    const hay = matchCase ? text : text.toLocaleLowerCase("fr");
    let i = hay.indexOf(needle);
    while (i >= 0) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + needle.length);
      ranges.push(r);
      i = hay.indexOf(needle, i + needle.length);
    }
  }
  return ranges;
}

function registry(): HighlightRegistry | null {
  return typeof CSS !== "undefined" && "highlights" in CSS ? CSS.highlights : null;
}

export function paintHighlights(ranges: Range[], current: number): void {
  const reg = registry();
  if (!reg) return;
  reg.set(ALL, new Highlight(...ranges));
  const cur = ranges[current];
  if (cur) {
    reg.set(CURRENT, new Highlight(cur));
    const el = cur.startContainer.parentElement;
    el?.closest("details")?.setAttribute("open", "");
    el?.scrollIntoView({ block: "center" });
  } else reg.delete(CURRENT);
}

export function clearHighlights(): void {
  const reg = registry();
  reg?.delete(ALL);
  reg?.delete(CURRENT);
}
