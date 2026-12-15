// MD-02: sort by header click (display only) and copy as TSV or Markdown.

export function cellText(cell: Element): string {
  return (cell.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function tableRows(table: HTMLTableElement): string[][] {
  return Array.from(table.rows).map((r) => Array.from(r.cells).map(cellText));
}

/** Excel splits on tabs and newlines: strip them from cell content. */
export function toTsv(rows: string[][]): string {
  return rows.map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\r\n");
}

export function toMarkdown(rows: string[][], aligns: (string | null)[] = []): string {
  if (rows.length === 0) return "";
  const esc = (c: string) => c.replace(/\|/g, "\\|");
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => esc(r[i] ?? ""));
  const sep = Array.from({ length: width }, (_, i) => {
    const a = aligns[i];
    return a === "center" ? ":---:" : a === "right" ? "---:" : a === "left" ? ":---" : "---";
  });
  const [head, ...body] = rows;
  return [pad(head ?? []), sep, ...body.map(pad)].map((r) => `| ${r.join(" | ")} |`).join("\n");
}

/** Parses "1 234,56", "10 kΩ", "-3.5" …; null when the cell is not numeric. */
export function numericValue(s: string): number | null {
  const m = /^[-+\u2212]?[\d\s\u00a0\u202f]*[.,]?\d+/.exec(s.trim());
  if (!m) return null;
  const n = Number(
    m[0]
      .replace(/[\s\u00a0\u202f]/g, "")
      .replace(",", ".")
      .replace("\u2212", "-"),
  );
  return Number.isFinite(n) ? n : null;
}

export function compareCells(a: string, b: string): number {
  const na = numericValue(a);
  const nb = numericValue(b);
  if (na !== null && nb !== null && na !== nb) return na - nb;
  return a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" });
}

const ORIGINAL = new WeakMap<HTMLTableSectionElement, HTMLTableRowElement[]>();

/** Cycles ascending → descending → original order. */
export function sortTable(table: HTMLTableElement, col: number): "asc" | "desc" | null {
  const body = table.tBodies[0];
  if (!body) return null;
  if (!ORIGINAL.has(body)) ORIGINAL.set(body, Array.from(body.rows));
  const prev = table.dataset.sortCol === String(col) ? table.dataset.sortDir : undefined;
  const dir = prev === undefined ? "asc" : prev === "asc" ? "desc" : null;
  let rows: HTMLTableRowElement[];
  if (dir === null) {
    rows = ORIGINAL.get(body) ?? [];
    delete table.dataset.sortCol;
    delete table.dataset.sortDir;
  } else {
    rows = Array.from(body.rows).sort((ra, rb) => {
      const c = compareCells(cellText(ra.cells[col] ?? ra), cellText(rb.cells[col] ?? rb));
      return dir === "asc" ? c : -c;
    });
    table.dataset.sortCol = String(col);
    table.dataset.sortDir = dir;
  }
  for (const r of rows) body.appendChild(r);
  table.querySelectorAll("th").forEach((th, i) => {
    th.setAttribute(
      "aria-sort",
      dir && i === col ? (dir === "asc" ? "ascending" : "descending") : "none",
    );
  });
  return dir;
}

export function columnAligns(table: HTMLTableElement): (string | null)[] {
  const head = table.tHead?.rows[0];
  if (!head) return [];
  return Array.from(head.cells).map((c) => {
    const style = (c as HTMLElement).style.textAlign;
    return style || c.getAttribute("align");
  });
}
