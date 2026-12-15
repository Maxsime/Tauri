// MD-13: preview ↔ editor mapping through the `data-line` attributes set by
// the renderer on every block.

function blocks(article: HTMLElement): HTMLElement[] {
  return Array.from(article.querySelectorAll<HTMLElement>("[data-line]"));
}

/** Scrolls `scroller` so the block for source `line` sits at the top. */
export function scrollPreviewToLine(
  scroller: HTMLElement,
  article: HTMLElement,
  line: number,
): void {
  const all = blocks(article);
  if (all.length === 0) return;
  let before: HTMLElement | undefined;
  let after: HTMLElement | undefined;
  for (const el of all) {
    const l = Number(el.dataset.line);
    if (l <= line) before = el;
    else {
      after = el;
      break;
    }
  }
  const top = (el: HTMLElement) =>
    el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  if (!before) {
    scroller.scrollTop = 0;
    return;
  }
  // Interpolate between the two surrounding blocks for smooth tracking.
  const l0 = Number(before.dataset.line);
  const y0 = top(before);
  if (!after) {
    scroller.scrollTop = y0;
    return;
  }
  const l1 = Number(after.dataset.line);
  const y1 = top(after);
  scroller.scrollTop = y0 + ((y1 - y0) * (line - l0)) / Math.max(1, l1 - l0);
}

/** First source line visible at the top of the preview. */
export function previewTopLine(scroller: HTMLElement, article: HTMLElement): number {
  const limit = scroller.getBoundingClientRect().top;
  for (const el of blocks(article)) {
    if (el.getBoundingClientRect().bottom > limit) return Number(el.dataset.line) || 1;
  }
  return 1;
}
