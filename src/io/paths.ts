// Path helpers. Paths stay as strings: the UI never touches the disk. Windows
// paths are the main case; absolute POSIX paths come from the Linux packages.

function isPosix(p: string): boolean {
  return p.startsWith("/") && !p.startsWith("//");
}

export function baseName(p: string): string {
  const i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
  return i >= 0 ? p.slice(i + 1) : p;
}

export function dirName(p: string): string {
  const i = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/"));
  return i >= 0 ? p.slice(0, i) : "";
}

export function extension(p: string): string {
  const b = baseName(p);
  const i = b.lastIndexOf(".");
  return i > 0 ? b.slice(i + 1).toLowerCase() : "";
}

export type DocKind = "markdown" | "pdf" | "unsupported";

const MD_EXT = new Set(["md", "markdown", "mdown", "mkd", "mkdn"]);

export function kindOf(p: string): DocKind {
  const ext = extension(p);
  if (MD_EXT.has(ext)) return "markdown";
  if (ext === "pdf") return "pdf";
  return "unsupported";
}

/** Same file: case-insensitive as on NTFS, exact for POSIX paths. */
export function samePath(a: string, b: string): boolean {
  if (isPosix(a) || isPosix(b)) return a === b;
  return normalise(a) === normalise(b);
}

export function normalise(p: string): string {
  return p.replace(/\//g, "\\").toLowerCase();
}

/**
 * Resolves `rel` (URL-style, `/` separators, possibly percent-encoded) against
 * the directory `baseDir`. Returns null when it is not a local relative path.
 */
export function resolveRelative(baseDir: string, rel: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(rel) || rel.startsWith("//")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    decoded = rel;
  }
  const posix = isPosix(baseDir);
  const parts = posix ? baseDir.split("/") : baseDir.replace(/\//g, "\\").split("\\");
  const isAbsolute = decoded.startsWith("/") || decoded.startsWith("\\");
  const segs = decoded.split(/[\\/]/);
  const out = isAbsolute ? parts.slice(0, 1) : [...parts];
  for (const s of segs) {
    if (s === "" || s === ".") continue;
    if (s === "..") {
      if (out.length > 1) out.pop();
    } else out.push(s);
  }
  return out.join(posix ? "/" : "\\");
}
